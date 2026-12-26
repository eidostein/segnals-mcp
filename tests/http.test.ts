/**
 * The hosted connector over HTTP (segnals-test SPEC 443 §4.2, with §9.6 case 18), against a stand-in platform.
 *
 * Each case names the SPEC case it delivers. The server runs on a loopback port with plain http, which the settings
 * allow on loopback only; everything else is what runs behind https://mcp.segnals.com/mcp.
 */

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { request as httpRequest, type IncomingHttpHeaders } from "node:http";
import { createServer as createNetServer, type AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Accounts } from "../src/accounts.js";
import { SegnalsClient } from "../src/client.js";
import {
  createHostedServer,
  HttpConfigError,
  loadHttpSettings,
  MAX_BODY_BYTES,
  SERVER_VERSION,
  type HostedServer,
  type LogLine,
} from "../src/http.js";
import { acceptsHtml, escapeHtml, renderLandingPage } from "../src/landing.js";
import { registerAllTools } from "../src/tools/index.js";
import { FakePlatform, token, type FakeConnection } from "./helpers/fake-platform.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const ACCEPT = "application/json, text/event-stream";

interface Answer {
  status: number;
  headers: IncomingHttpHeaders;
  text: string;
}

let platform: FakePlatform;
let hosted: HostedServer;
let logs: LogLine[];
let port: number;
let publicUrl: string;

async function freePort(): Promise<number> {
  const probe = createNetServer();
  await new Promise<void>((resolve) => probe.listen(0, "127.0.0.1", resolve));
  const { port: free } = probe.address() as AddressInfo;
  await new Promise<void>((resolve) => probe.close(() => resolve()));
  return free;
}

async function startHosted(env: Record<string, string> = {}, listed = true): Promise<void> {
  port = await freePort();
  publicUrl = `http://127.0.0.1:${port}/mcp`;
  platform.protectedResources = listed ? [publicUrl] : ["https://someone-else.example/mcp"];
  const settings = loadHttpSettings({
    SEGNALS_MCP_PUBLIC_URL: publicUrl,
    SEGNALS_API_BASE: platform.apiBase,
    SEGNALS_RESOURCE_SECRET: platform.secret,
    PORT: String(port),
    HOST: "127.0.0.1",
    ...env,
  });
  logs = [];
  hosted = createHostedServer(settings, { log: (line) => logs.push(line), documentRetryMs: 0 });
  await new Promise<void>((resolve) => hosted.server.listen(port, "127.0.0.1", resolve));
  await hosted.readPlatformDocument();
}

function send(
  method: string,
  path: string,
  headers: Record<string, string> = {},
  body?: string | Buffer,
): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const req = httpRequest(
      { host: "127.0.0.1", port, method, path, headers: { host: `127.0.0.1:${port}`, ...headers } },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () =>
          resolve({
            status: res.statusCode ?? 0,
            headers: res.headers,
            text: Buffer.concat(chunks).toString(),
          }),
        );
      },
    );
    req.on("error", reject);
    if (body !== undefined) req.write(body);
    req.end();
  });
}

let nextId = 1;

function rpc(
  access: string | null,
  method: string,
  params: Record<string, unknown> = {},
  headers: Record<string, string> = {},
) {
  return send(
    "POST",
    "/mcp",
    {
      "Content-Type": "application/json",
      Accept: ACCEPT,
      ...(access === null ? {} : { Authorization: `Bearer ${access}` }),
      ...headers,
    },
    JSON.stringify({ jsonrpc: "2.0", id: nextId++, method, params }),
  );
}

/** The text a tool answered, and whether it is an error. */
async function callTool(
  connection: FakeConnection,
  name: string,
): Promise<{ text: string; isError: boolean }> {
  const answer = await rpc(connection.access, "tools/call", { name, arguments: {} });
  expect(answer.status, answer.text).toBe(200);
  const { result } = JSON.parse(answer.text) as {
    result: { content: { text: string }[]; isError?: boolean };
  };
  return {
    text: result.content.map((part) => part.text).join("\n"),
    isError: result.isError === true,
  };
}

beforeEach(async () => {
  process.env.SEGNALS_MCP_TRANSPORT = "http";
  platform = new FakePlatform();
  await platform.start();
  await startHosted();
});

afterEach(async () => {
  await hosted.close();
  await platform.stop();
  delete process.env.SEGNALS_MCP_TRANSPORT;
});

describe("settings (case 2)", () => {
  const base = () => ({
    SEGNALS_MCP_PUBLIC_URL: "https://mcp-test.segnals.com/mcp",
    SEGNALS_RESOURCE_SECRET: "r".repeat(40),
  });

  it("refuses to start with a key of its own", () => {
    expect(() => loadHttpSettings({ ...base(), SEGNALS_API_KEY: token("sk_test_") })).toThrow(
      HttpConfigError,
    );
    expect(() =>
      loadHttpSettings({ ...base(), SEGNALS_ACCOUNTS_FILE: "/tmp/accounts.json" }),
    ).toThrow(HttpConfigError);
  });

  it("refuses plain http off loopback, a URL without a path, and a short secret", () => {
    expect(() =>
      loadHttpSettings({ ...base(), SEGNALS_MCP_PUBLIC_URL: "http://mcp.example/mcp" }),
    ).toThrow(HttpConfigError);
    expect(() =>
      loadHttpSettings({ ...base(), SEGNALS_MCP_PUBLIC_URL: "https://mcp.example/" }),
    ).toThrow(HttpConfigError);
    expect(() => loadHttpSettings({ ...base(), SEGNALS_RESOURCE_SECRET: "short" })).toThrow(
      HttpConfigError,
    );
    const ok = loadHttpSettings(base());
    expect(ok.publicHost).toBe("mcp-test.segnals.com");
    expect(ok.allowedOrigins).toEqual([
      "https://claude.ai",
      "https://chatgpt.com",
      "https://chat.openai.com",
      "https://antigravity.google",
      "https://antigravity.google.com",
      "https://mcp-test.segnals.com",
    ]);
    const custom = loadHttpSettings({
      ...base(),
      SEGNALS_MCP_ALLOWED_ORIGINS: "https://antigravity.google/, https://antigravity.google.com ",
    });
    expect(custom.allowedOrigins).toEqual([
      "https://antigravity.google",
      "https://antigravity.google.com",
      "https://mcp-test.segnals.com",
    ]);
    expect(ok.maxRetries).toBe(1);
    expect(ok.timeoutMs).toBe(20_000);
  });

  it("exits at start in http mode with SEGNALS_API_KEY set, and on an unknown transport", () => {
    const run = (env: Record<string, string>) =>
      spawnSync(process.execPath, ["--import", "tsx", "src/index.ts"], {
        cwd: ROOT,
        env: { PATH: process.env.PATH ?? "", ...base(), ...env },
        encoding: "utf8",
        timeout: 30_000,
      });
    const withKey = run({ SEGNALS_MCP_TRANSPORT: "http", SEGNALS_API_KEY: token("sk_test_") });
    expect(withKey.status).toBe(1);
    expect(withKey.stderr).toContain("must not be set with SEGNALS_MCP_TRANSPORT=http");
    const unknown = run({ SEGNALS_MCP_TRANSPORT: "websocket" });
    expect(unknown.status).toBe(1);
    expect(unknown.stderr).toContain('SEGNALS_MCP_TRANSPORT must be "stdio" or "http"');
  });
});

describe("root landing & discovery page (GET / and HEAD /)", () => {
  it("GET / with Accept: text/html returns 200 branded HTML with strict security headers", async () => {
    const answer = await send("GET", "/", {
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    });
    expect(answer.status).toBe(200);
    expect(answer.headers["content-type"]).toBe("text/html; charset=utf-8");
    expect(answer.headers["cache-control"]).toBe("no-store");
    expect(answer.headers["vary"]).toBe("Accept");
    expect(answer.headers["x-content-type-options"]).toBe("nosniff");
    expect(answer.headers["x-frame-options"]).toBe("DENY");
    expect(answer.headers["referrer-policy"]).toBe("no-referrer");
    expect(answer.headers["content-security-policy"]).toBe(
      "default-src 'none'; style-src 'unsafe-inline'",
    );

    expect(answer.text).toContain("Segnals Hosted MCP Server");
    expect(answer.text).toContain("Online · OAuth 2.1 + PKCE");
    expect(answer.text).toContain(`v${SERVER_VERSION}`);
    expect(answer.text).toContain(publicUrl);
    expect(answer.text).toContain("/mcp");
    expect(answer.text).toContain("/.well-known/oauth-protected-resource");
    expect(answer.text).toContain("/healthz");
    expect(answer.text).toContain("https://segnals.com/docs/mcp-and-ai-agents");
    expect(answer.text).toContain("https://segnals.com");
    expect(answer.text).toContain("https://github.com/eidostein/segnals-mcp");
    expect(answer.text).toContain(
      "https://glama.ai/mcp/connectors/io.github.eidostein/segnals-mcp",
    );
    expect(answer.text).toContain("Glama Connector Directory");
    expect(answer.text).toContain("https://www.youtube.com/@segnalsapp");
    expect(answer.text).toContain("Official YouTube Channel");
    expect(answer.text).toContain("https://www.youtube.com/watch?v=vNk04i5qi60");
    expect(answer.text).toContain("https://www.youtube.com/watch?v=q_B50rY0mz0");
    expect(answer.text).toContain("Claude, ChatGPT &amp; Antigravity MCP Trading Bot Setup (OAuth)");
    expect(answer.text).toContain("MCP Trading-Bot: Claude, ChatGPT &amp; Antigravity (OAuth Setup)");
    expect(answer.text).toContain("50 Annotated Tools");
    expect(answer.text).toContain("Read-Only Default Scopes");
    expect(answer.text).toContain("Non-Custodial");
    expect(answer.text).toContain("Zero Credentials Exposed");
    expect(answer.text).toContain("https://segnals.com/start?focus=ai");
    expect(answer.text).toContain("https://algopath.academy/en/fast-track");
    expect(answer.text).toContain("https://algopath.academy/en/go-live");
    expect(answer.text).toContain("2-Tap Mobile Phone Setup");
    expect(answer.text).toContain("Claude (iOS / Android / Web)");
    expect(answer.text).toContain("ChatGPT (Mobile / Web)");

    // Zero eager third-party iframes and zero executable scripts (only structured application/ld+json).
    expect(answer.text).not.toMatch(/<iframe\b/i);
    const scriptTags = [...answer.text.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
    expect(scriptTags).toHaveLength(1);
    expect(scriptTags[0][1]).toContain('type="application/ld+json"');

    const jsonLd = JSON.parse(scriptTags[0][2]) as {
      "@context": string;
      "@graph": Array<Record<string, unknown>>;
    };
    expect(jsonLd["@context"]).toBe("https://schema.org");
    const org = jsonLd["@graph"].find((n) => n["@type"] === "Organization");
    expect(org?.sameAs).toContain("https://www.youtube.com/@segnalsapp");

    const videos = jsonLd["@graph"].filter((n) => n["@type"] === "VideoObject");
    expect(videos).toHaveLength(2);
    expect(videos[0]).toMatchObject({
      inLanguage: "en",
      duration: "PT3M20S",
      uploadDate: "2026-12-16T00:00:00Z",
      name: "Claude, ChatGPT & Antigravity MCP Trading Bot Setup (OAuth)",
      contentUrl: "https://www.youtube.com/watch?v=vNk04i5qi60",
      embedUrl: "https://www.youtube-nocookie.com/embed/vNk04i5qi60",
      thumbnailUrl: ["https://i.ytimg.com/vi/vNk04i5qi60/hqdefault.jpg"],
    });
    expect(videos[1]).toMatchObject({
      inLanguage: "de",
      duration: "PT2M42S",
      uploadDate: "2026-12-16T00:00:00Z",
      name: "MCP Trading-Bot: Claude, ChatGPT & Antigravity (OAuth Setup)",
      contentUrl: "https://www.youtube.com/watch?v=q_B50rY0mz0",
      embedUrl: "https://www.youtube-nocookie.com/embed/q_B50rY0mz0",
      thumbnailUrl: ["https://i.ytimg.com/vi/q_B50rY0mz0/hqdefault.jpg"],
    });
  });

  it("GET / with Accept: application/json (or default */*) returns 200 JSON descriptor", async () => {
    for (const headers of [
      { Accept: "application/json" },
      { Accept: "*/*" },
      {} as Record<string, string>,
    ]) {
      const answer = await send("GET", "/", headers);
      expect(answer.status).toBe(200);
      expect(answer.headers["content-type"]).toBe("application/json; charset=utf-8");
      expect(answer.headers["cache-control"]).toBe("no-store");
      expect(answer.headers["x-content-type-options"]).toBe("nosniff");
      expect(answer.headers["x-frame-options"]).toBe("DENY");
      expect(answer.headers["referrer-policy"]).toBe("no-referrer");
      expect(answer.headers["content-security-policy"]).toBe(
        "default-src 'none'; style-src 'unsafe-inline'",
      );

      const body = JSON.parse(answer.text);
      expect(body).toEqual({
        name: "segnals-mcp",
        version: SERVER_VERSION,
        transport: "streamable-http",
        mcp_endpoint: publicUrl,
        oauth_protected_resource: `http://127.0.0.1:${port}/.well-known/oauth-protected-resource`,
        health: `http://127.0.0.1:${port}/healthz`,
        docs: "https://segnals.com/docs/mcp-and-ai-agents",
        website: "https://segnals.com",
        links: {
          docs: "https://segnals.com/docs/mcp-and-ai-agents",
          website: "https://segnals.com",
          github: "https://github.com/eidostein/segnals-mcp",
          glama: "https://glama.ai/mcp/connectors/io.github.eidostein/segnals-mcp",
          youtube: "https://www.youtube.com/@segnalsapp",
        },
      });
    }
  });

  it("HEAD / returns 200 with empty body and matching headers for HTML and JSON", async () => {
    const htmlHead = await send("HEAD", "/", { Accept: "text/html" });
    expect(htmlHead.status).toBe(200);
    expect(htmlHead.headers["content-type"]).toBe("text/html; charset=utf-8");
    expect(Number(htmlHead.headers["content-length"])).toBeGreaterThan(0);
    expect(htmlHead.text).toBe("");

    const jsonHead = await send("HEAD", "/", { Accept: "application/json" });
    expect(jsonHead.status).toBe(200);
    expect(jsonHead.headers["content-type"]).toBe("application/json; charset=utf-8");
    expect(Number(jsonHead.headers["content-length"])).toBeGreaterThan(0);
    expect(jsonHead.text).toBe("");
  });

  it("keeps unknown paths 404, rejects non-GET/HEAD on / with 405, and never reflects query/Host XSS", async () => {
    const unknown = await send("GET", "/nonexistent");
    expect(unknown.status).toBe(404);
    expect(JSON.parse(unknown.text)).toEqual({ error: "not_found" });

    const postRoot = await send("POST", "/");
    expect(postRoot.status).toBe(405);
    expect(postRoot.headers["allow"]).toBe("GET, HEAD");

    const foreignHost = await send("GET", "/", {
      host: "evil.example",
      Accept: "text/html",
    });
    expect(foreignHost.status).toBe(403);

    const xssQuery = await send("GET", "/?x=<script>alert(1)</script>", {
      Accept: "text/html",
    });
    expect(xssQuery.status).toBe(200);
    expect(xssQuery.text).not.toContain("<script>");

    // Direct escaping and Accept negotiation guards
    expect(escapeHtml(`<script>"'&</script>`)).toBe(
      "&lt;script&gt;&quot;&#39;&amp;&lt;/script&gt;",
    );
    const rendered = renderLandingPage({
      version: `0.3.1"><script>`,
      publicUrl: `https://mcp.segnals.com/mcp?a=1&b=<tag>`,
      publicOrigin: "https://mcp.segnals.com",
      resourcePath: "/mcp",
      toolCount: 50,
      ready: false,
    });
    expect(rendered).not.toContain("<script>");
    expect(rendered).toContain("Starting · OAuth 2.1 + PKCE");
    expect(acceptsHtml("text/html")).toBe(true);
    expect(acceptsHtml("text/html;q=0")).toBe(false);
    expect(acceptsHtml("application/json")).toBe(false);
    expect(acceptsHtml(undefined)).toBe(false);
  });
});

describe("sign-in documents (cases 3, 4, 15)", () => {
  it("case 3: no token answers 401 with the protected-resource address", async () => {
    const answer = await rpc(null, "tools/list");
    expect(answer.status).toBe(401);
    expect(answer.headers["www-authenticate"]).toBe(
      `Bearer resource_metadata="http://127.0.0.1:${port}/.well-known/oauth-protected-resource/mcp"`,
    );
  });

  it("case 4: the protected-resource document names this URL and the platform as its one authorization server", async () => {
    for (const path of [
      "/.well-known/oauth-protected-resource/mcp",
      "/.well-known/oauth-protected-resource/MCP",
      "/.well-known/oauth-protected-resource/mcp/",
      "/.well-known/oauth-protected-resource/MCP/",
      "/.well-known/oauth-protected-resource",
      "/.well-known/oauth-protected-resource/",
    ]) {
      const answer = await send("GET", path);
      expect(answer.status, path).toBe(200);
      const document = JSON.parse(answer.text);
      expect(document.resource).toBe(publicUrl);
      expect(document.authorization_servers).toEqual([platform.issuer]);
      expect(document.bearer_methods_supported).toEqual(["header"]);
    }
  });

  it("case 15: publishes no authorization server document of its own", async () => {
    expect((await send("GET", "/.well-known/oauth-authorization-server")).status).toBe(404);
  });
});

describe("tokens (cases 5, 6, 7, 9)", () => {
  it("case 5: an inactive token, a token for another resource and a malformed one answer 401", async () => {
    const inactive = platform.connect("ann", { active: false });
    const elsewhere = platform.connect("bob", { aud: "https://another.example/mcp" });
    for (const access of [inactive.access, elsewhere.access, "not-a-token", token("sk_test_")]) {
      const answer = await rpc(access, "tools/list");
      expect(answer.status).toBe(401);
      expect(answer.headers["www-authenticate"]).toContain('error="invalid_token"');
    }
  });

  it("case 6: a tool's API call carries the upstream token and never the access token", async () => {
    const ann = platform.connect("ann");
    const { text, isError } = await callTool(ann, "segnals_whoami");
    expect(isError).toBe(false);
    expect(text).toContain('"username": "ann"');
    expect(platform.apiCalls.length).toBeGreaterThan(0);
    expect(platform.apiCalls.every((call) => call.authorization === `Bearer ${ann.upstream}`)).toBe(
      true,
    );
    expect(platform.apiCalls.some((call) => JSON.stringify(call).includes(ann.access))).toBe(false);
  });

  it("case 7: fifty pairs of simultaneous calls each act as their own user", async () => {
    const ann = platform.connect("ann");
    const bob = platform.connect("bob");
    const pairs = await Promise.all(
      Array.from({ length: 50 }, () =>
        Promise.all([callTool(ann, "segnals_whoami"), callTool(bob, "segnals_whoami")]),
      ),
    );
    expect(pairs).toHaveLength(50);
    for (const [forAnn, forBob] of pairs) {
      expect(forAnn.text).toContain('"username": "ann"');
      expect(forBob.text).toContain('"username": "bob"');
    }
    expect(platform.apiCalls).toHaveLength(100);
    expect(platform.introspections).toBe(2); // one check per token, the rest from the cache
  });

  it("case 9: the platform unreachable, failing or refusing this server's secret answers 503, never 401", async () => {
    for (const fault of ["down", 500, 401] as const) {
      const ann = platform.connect("ann"); // a new token each time: nothing cached
      platform.introspectFault = fault;
      const answer = await rpc(ann.access, "tools/list");
      expect(answer.status, String(fault)).toBe(503);
      expect(answer.headers["www-authenticate"]).toBeUndefined();
    }
  });
});

describe("requests (case 10)", () => {
  it("serves HTML on GET/HEAD /mcp (and /MCP, /mcp/, /MCP/) for browsers, keeps non-HTML GET/DELETE 405, and routes POST /MCP identically", async () => {
    const ann = platform.connect("ann");
    const auth = { Authorization: `Bearer ${ann.access}` };

    for (const mcpPath of ["/mcp", "/MCP", "/mcp/", "/MCP/"]) {
      const htmlGet = await send("GET", mcpPath, {
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      });
      expect(htmlGet.status, `GET ${mcpPath}`).toBe(200);
      expect(htmlGet.headers["content-type"]).toBe("text/html; charset=utf-8");
      expect(htmlGet.headers["x-frame-options"]).toBe("DENY");
      expect(htmlGet.headers["content-security-policy"]).toBe(
        "default-src 'none'; style-src 'unsafe-inline'",
      );
      expect(htmlGet.text).toContain("Segnals Hosted MCP Server");
      expect(htmlGet.text).toContain(publicUrl);

      const htmlHead = await send("HEAD", mcpPath, { Accept: "text/html" });
      expect(htmlHead.status, `HEAD ${mcpPath}`).toBe(200);
      expect(htmlHead.headers["content-type"]).toBe("text/html; charset=utf-8");
      expect(Number(htmlHead.headers["content-length"])).toBeGreaterThan(0);
      expect(htmlHead.text).toBe("");

      const unauthPost = await send(
        "POST",
        mcpPath,
        { "Content-Type": "application/json", Accept: ACCEPT },
        JSON.stringify({ jsonrpc: "2.0", id: nextId++, method: "initialize", params: {} }),
      );
      expect(unauthPost.status, `unauth POST ${mcpPath}`).toBe(401);
      expect(unauthPost.headers["www-authenticate"]).toBe(
        `Bearer resource_metadata="http://127.0.0.1:${port}/.well-known/oauth-protected-resource/mcp"`,
      );

      const authPost = await send(
        "POST",
        mcpPath,
        { ...auth, "Content-Type": "application/json", Accept: ACCEPT },
        JSON.stringify({ jsonrpc: "2.0", id: nextId++, method: "tools/list", params: {} }),
      );
      expect(authPost.status, `auth POST ${mcpPath}`).toBe(200);
    }

    // Non-HTML GET and DELETE on /mcp still answer 405 Allow: POST
    for (const headers of [
      auth,
      { ...auth, Accept: "application/json" },
      { ...auth, Accept: "text/event-stream" },
    ]) {
      const nonHtmlGet = await send("GET", "/mcp", headers);
      expect(nonHtmlGet.status).toBe(405);
      expect(nonHtmlGet.headers["allow"]).toBe("POST");
      expect(JSON.parse(nonHtmlGet.text)).toEqual({ error: "method_not_allowed" });
    }
    expect((await send("DELETE", "/mcp", auth)).status).toBe(405);

    // Double trailing slash is not matched by optional single trailing slash normalization
    expect((await send("GET", "/mcp//", { Accept: "text/html" })).status).toBe(404);
    expect(
      (await rpc(ann.access, "tools/list", {}, { Origin: "https://evil.example" })).status,
    ).toBe(403);
    expect((await rpc(ann.access, "tools/list", {}, { host: "evil.example" })).status).toBe(403);
    expect((await rpc(ann.access, "tools/list", {}, { Origin: "https://claude.ai" })).status).toBe(
      200,
    );
    expect(
      (await rpc(ann.access, "tools/list", {}, { Origin: "https://antigravity.google" })).status,
    ).toBe(200);
    expect(
      (await rpc(ann.access, "tools/list", {}, { Origin: "https://antigravity.google.com" }))
        .status,
    ).toBe(200);
    expect(
      (await rpc(null, "tools/list", {}, { Origin: "https://antigravity.google" })).status,
    ).toBe(401);
    expect(
      (await rpc(null, "tools/list", {}, { Origin: "https://antigravity.google.com" })).status,
    ).toBe(401);
    expect((await rpc(ann.access, "tools/list")).status).toBe(200);
    const big = Buffer.alloc(MAX_BODY_BYTES + 1, 0x20);
    const tooBig = await send(
      "POST",
      "/mcp",
      { ...auth, "Content-Type": "application/json", Accept: ACCEPT },
      big,
    );
    expect(tooBig.status).toBe(413);
  });
});

describe("start (case 11)", () => {
  it("serves nothing while the platform does not list this server, and says so with both values", async () => {
    await hosted.close();
    await startHosted({}, false);
    const ann = platform.connect("ann");
    expect((await rpc(ann.access, "tools/list")).status).toBe(503);
    const health = JSON.parse((await send("GET", "/healthz")).text);
    expect(health).toMatchObject({ transport: "http", ready: false });
    const refused = logs.find((line) => line.event === "platform_document_refused");
    expect(refused?.this_server).toBe(publicUrl);
    expect(refused?.platform_lists).toBe("https://someone-else.example/mcp");
    expect(platform.introspections).toBe(0);
  });

  it("serves nothing until the platform has answered at all", async () => {
    await hosted.close();
    platform.documentStatus = 502;
    await startHosted();
    expect(hosted.state.ready).toBe(false);
    expect((await rpc(platform.connect("ann").access, "tools/list")).status).toBe(503);
    platform.documentStatus = 200;
    await hosted.readPlatformDocument();
    expect(hosted.state.ready).toBe(true);
    expect((await rpc(platform.connect("bob").access, "tools/list")).status).toBe(200);
  });
});

describe("tools (cases 13, 14, 16, 17)", () => {
  it("case 13: tools/list over HTTP answers the same names as the local server", async () => {
    const local = new McpServer({ name: "segnals-mcp", version: "test" });
    registerAllTools(
      local,
      Accounts.single(
        new SegnalsClient({
          apiKey: token("sk_test_"),
          apiBase: "https://api.test",
          timeoutMs: 1000,
          maxRetries: 0,
        }),
      ),
    );
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await local.connect(serverSide);
    const mcp = new Client({ name: "test", version: "test" });
    await mcp.connect(clientSide);
    const expected = (await mcp.listTools()).tools.map((tool) => tool.name).sort();

    const answer = await rpc(platform.connect("ann").access, "tools/list");
    const names = (JSON.parse(answer.text).result.tools as { name: string }[])
      .map((tool) => tool.name)
      .sort();
    expect(expected.length).toBeGreaterThan(30);
    expect(names).toEqual(expected);
  });

  it("case 14: the API refusing a cached upstream token asks again once; an ended connection answers 401 next", async () => {
    const ann = platform.connect("ann");
    expect((await callTool(ann, "segnals_whoami")).isError).toBe(false);
    expect(platform.introspections).toBe(1);

    ann.api = "refuse";
    ann.active = false;
    const refused = await callTool(ann, "segnals_whoami");
    expect(refused.isError).toBe(true);
    expect(platform.introspections).toBe(2);
    const next = await rpc(ann.access, "tools/list");
    expect(next.status).toBe(401);
    expect(next.headers["www-authenticate"]).toContain("resource_metadata=");
    expect(platform.introspections).toBe(3);
  });

  it("case 14: a connection still live is tried once more with the fresh upstream token", async () => {
    const bob = platform.connect("bob");
    expect((await callTool(bob, "segnals_whoami")).isError).toBe(false);
    const stale = bob.upstream;
    bob.upstream = token("sk_test_"); // the platform's upstream secret rotated
    platform.apiCalls.length = 0;
    const again = await callTool(bob, "segnals_whoami");
    expect(again.isError).toBe(false);
    expect(again.text).toContain('"username": "bob"');
    expect(platform.apiCalls.map((call) => call.authorization)).toEqual([
      `Bearer ${stale}`,
      `Bearer ${bob.upstream}`,
    ]);
  });

  it("case 16: an API call that does not answer in time is tried once more and no more", async () => {
    await hosted.close();
    await startHosted({ SEGNALS_TIMEOUT_MS: "50" });
    const slow = platform.connect("slow", { api: "hang" });
    const answer = await callTool(slow, "segnals_whoami");
    expect(answer.isError).toBe(true);
    expect(platform.apiCalls.filter((call) => call.path === "/api/user/me")).toHaveLength(2);
  });

  it("case 17: capabilities say http, and a refusal says to connect again instead of SEGNALS_API_KEY", async () => {
    const ann = platform.connect("ann");
    const capabilities = await callTool(ann, "segnals_get_capabilities");
    expect(capabilities.text).toContain('"transport": "http"');

    const lacking = platform.connect("cat", { api: "scope" });
    const scope = await callTool(lacking, "segnals_whoami");
    expect(scope.isError).toBe(true);
    expect(scope.text).toContain("control:bots");
    expect(scope.text).toContain("Settings → Connectors");
    expect(scope.text).not.toContain("SEGNALS_API_KEY");

    const ended = platform.connect("dan", { api: "refuse" });
    const refused = await callTool(ended, "segnals_whoami");
    expect(refused.isError).toBe(true);
    expect(refused.text).toContain("Settings → Connectors");
    expect(refused.text).not.toContain("SEGNALS_API_KEY");
  });
});

describe("a whole session with the SDK's own client, and what it leaves behind (cases 12, 18)", () => {
  it("connects, lists, calls, and no token or secret is in a tool result or a log line", async () => {
    // Planted first: the log search must find a value put there on purpose.
    const marker = `marker-${randomBytes(6).toString("hex")}`;
    await hosted.close();
    platform.issuer = `https://platform.test/${marker}`;
    await startHosted();

    const ann = platform.connect("ann");
    const transport = new StreamableHTTPClientTransport(new URL(publicUrl), {
      requestInit: { headers: { Authorization: `Bearer ${ann.access}` } },
    });
    const mcp = new Client({ name: "e2e", version: "1" });
    await mcp.connect(transport);
    const tools = await mcp.listTools();
    expect(tools.tools.some((tool) => tool.name === "segnals_whoami")).toBe(true);
    const whoami = await mcp.callTool({ name: "segnals_whoami", arguments: {} });
    const capabilities = await mcp.callTool({ name: "segnals_get_capabilities", arguments: {} });
    await mcp.close();
    const results = JSON.stringify([whoami, capabilities]);
    expect(results).toContain('\\"username\\": \\"ann\\"');

    expect(logs.length).toBeGreaterThan(3);
    const logged = JSON.stringify(logs);
    expect(logged).toContain(marker);
    expect(logs.some((line) => line.tool === "segnals_whoami" && line.status === 200)).toBe(true);
    for (const secret of [ann.access, ann.upstream, platform.secret]) {
      expect(logged).not.toContain(secret);
      expect(results).not.toContain(secret);
    }
  });
});
