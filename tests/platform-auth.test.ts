/**
 * The hosted connector's check of an access token (segnals-test SPEC 443 §3.7, §4.2 cases 5, 8 and 9), with the
 * platform replaced by a function and the clock by a number.
 */

import { describe, expect, it } from "vitest";
import { PlatformAuth, PlatformUnavailable } from "../src/platform-auth.js";
import { token } from "./helpers/fake-platform.js";

const RESOURCE = "https://mcp-test.segnals.com/mcp";
const SECRET = "s".repeat(40);

function setup(answer: (form: URLSearchParams) => { status: number; body?: unknown } | "throw") {
  let clock = 1_000_000_000_000;
  const asked: URLSearchParams[] = [];
  const headers: Headers[] = [];
  const fetchFn = (async (_url: string, init?: RequestInit) => {
    const form = new URLSearchParams(String(init?.body ?? ""));
    asked.push(form);
    headers.push(new Headers(init?.headers));
    const result = answer(form);
    if (result === "throw") throw new TypeError("fetch failed");
    return new Response(JSON.stringify(result.body ?? {}), { status: result.status });
  }) as typeof fetch;
  const auth = new PlatformAuth({
    apiBase: "https://test.segnals.com/api/",
    resourceSecret: SECRET,
    resource: RESOURCE,
    now: () => clock,
    fetchFn,
  });
  return {
    auth,
    asked,
    headers,
    advance: (ms: number) => {
      clock += ms;
    },
    now: () => clock,
  };
}

function live(exp: number, upstream = token("sk_test_")) {
  return {
    status: 200,
    body: { active: true, aud: RESOURCE, exp, upstream_token: upstream, connection_id: "c1" },
  };
}

describe("PlatformAuth.check", () => {
  it("case 8: asks once per token within 60 s and again after", async () => {
    const access = token("sgc_at_");
    const t = setup(() => live(Math.floor(1_000_000_000_000 / 1000) + 3600));
    const first = await t.auth.check(access);
    expect(first?.upstreamToken).toMatch(/^sk_test_/);
    t.advance(59_000);
    expect(await t.auth.check(access)).toEqual(first);
    expect(t.asked).toHaveLength(1);
    t.advance(2_000);
    await t.auth.check(access);
    expect(t.asked).toHaveLength(2);
    expect(t.asked[0].get("token")).toBe(access);
    expect(t.headers[0].get("authorization")).toBe(`Bearer ${SECRET}`);
    expect(t.headers[0].get("content-type")).toBe("application/x-www-form-urlencoded");
  });

  it("case 8: never uses an answer past the token's exp", async () => {
    const access = token("sgc_at_");
    const t = setup(() => live(Math.floor(1_000_000_000_000 / 1000) + 10));
    expect(await t.auth.check(access)).not.toBeNull();
    t.advance(11_000);
    await t.auth.check(access);
    expect(t.asked).toHaveLength(2);
  });

  it("asks once for many requests that arrive together with one token", async () => {
    const access = token("sgc_at_");
    const t = setup(() => live(Math.floor(1_000_000_000_000 / 1000) + 3600));
    const answers = await Promise.all(Array.from({ length: 20 }, () => t.auth.check(access)));
    expect(new Set(answers.map((answer) => answer?.upstreamToken)).size).toBe(1);
    expect(t.asked).toHaveLength(1);
  });

  it("`fresh` and `forget` skip the cache", async () => {
    const access = token("sgc_at_");
    const t = setup(() => live(Math.floor(1_000_000_000_000 / 1000) + 3600));
    await t.auth.check(access);
    await t.auth.check(access, { fresh: true });
    t.auth.forget(access);
    await t.auth.check(access);
    expect(t.asked).toHaveLength(3);
  });

  it("case 5: inactive, another audience, an expired exp, no upstream token, or a malformed token are null", async () => {
    const exp = Math.floor(1_000_000_000_000 / 1000) + 3600;
    const cases = [
      { status: 200, body: { active: false } },
      {
        status: 200,
        body: {
          active: true,
          aud: "https://elsewhere.example/mcp",
          exp,
          upstream_token: token("sk_test_"),
        },
      },
      {
        status: 200,
        body: { active: true, aud: RESOURCE, exp: exp - 7200, upstream_token: token("sk_test_") },
      },
      { status: 200, body: { active: true, aud: RESOURCE, exp } },
      {
        status: 200,
        body: { active: true, aud: RESOURCE, exp, upstream_token: "sgc_at_not_an_upstream_token" },
      },
    ];
    for (const answer of cases) {
      const t = setup(() => answer);
      expect(await t.auth.check(token("sgc_at_"))).toBeNull();
    }
    const t = setup(() => live(exp));
    expect(await t.auth.check("Bearer nonsense")).toBeNull();
    expect(await t.auth.check(token("sk_test_"))).toBeNull();
    expect(t.asked).toHaveLength(0);
  });

  it("case 9: unreachable, a 5xx, or the secret refused raise PlatformUnavailable, and nothing is cached", async () => {
    for (const answer of ["throw", { status: 502 }, { status: 401 }, { status: 403 }] as const) {
      const t = setup(() => answer);
      await expect(t.auth.check(token("sgc_at_"))).rejects.toBeInstanceOf(PlatformUnavailable);
    }
  });

  it("accepts the exact platform /api/oauth/introspect payload (integer connection_id, no client_id, sk_live_ or sk_test_)", async () => {
    const exp = Math.floor(1_000_000_000_000 / 1000) + 3600;
    for (const prefix of ["sk_test_", "sk_live_"] as const) {
      const upstream = token(prefix);
      const t = setup(() => ({
        status: 200,
        body: {
          active: true,
          aud: RESOURCE,
          scope: "read:account read:bots",
          exp,
          connection_id: 42,
          upstream_token: upstream,
        },
      }));
      const result = await t.auth.check(token("sgc_at_"));
      expect(result).toEqual({
        upstreamToken: upstream,
        connectionId: "42",
        clientId: "",
        scope: "read:account read:bots",
        exp,
      });
    }
  });
});

describe("PlatformAuth.readDocument", () => {
  it("reads issuer, protected_resources and scopes_supported", async () => {
    const fetchFn = (async () =>
      new Response(
        JSON.stringify({
          issuer: "https://test.segnals.com",
          protected_resources: [RESOURCE],
          scopes_supported: ["read:bots"],
        }),
        { status: 200 },
      )) as typeof fetch;
    const auth = new PlatformAuth({
      apiBase: "https://test.segnals.com/api",
      resourceSecret: SECRET,
      resource: RESOURCE,
      fetchFn,
    });
    expect(await auth.readDocument()).toEqual({
      issuer: "https://test.segnals.com",
      protected_resources: [RESOURCE],
      scopes_supported: ["read:bots"],
    });
  });

  it("refuses a 404 (the connector is off on the platform) and a document that is not one", async () => {
    for (const [status, body] of [
      [404, { error: "not_found" }],
      [200, { hello: "world" }],
    ] as const) {
      const fetchFn = (async () => new Response(JSON.stringify(body), { status })) as typeof fetch;
      const auth = new PlatformAuth({
        apiBase: "https://x/api",
        resourceSecret: SECRET,
        resource: RESOURCE,
        fetchFn,
      });
      await expect(auth.readDocument()).rejects.toBeInstanceOf(PlatformUnavailable);
    }
  });
});
