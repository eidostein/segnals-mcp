/**
 * Tests for the API client.
 *
 * Mocks the global fetch to verify:
 * - Correct auth header
 * - Retry on 5xx
 * - Error mapping (401, 403, 429)
 * - Key never appears in error messages
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { randomBytes } from "node:crypto";
import { SegnalsClient } from "../src/client.js";
import {
  ApiKeyError,
  ForbiddenError,
  ScopeError,
  RateLimitError,
  ServerError,
} from "../src/errors.js";
import type { SegnalsConfig } from "../src/config.js";

function createClient(overrides: Partial<SegnalsConfig> = {}): SegnalsClient {
  return new SegnalsClient({
    apiKey: "sk_live_testkey1234567890",
    apiBase: "https://api.test.segnals.com",
    timeoutMs: 5000,
    maxRetries: 2,
    ...overrides,
  });
}

function jsonResponse(status: number, body: Record<string, unknown>, headers?: Record<string, string>): Response {
  const responseHeaders = new Headers(headers);
  responseHeaders.set("Content-Type", "application/json");
  return new Response(JSON.stringify(body), { status, headers: responseHeaders });
}

describe("SegnalsClient", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe("Authentication header", () => {
    it("sends the correct Authorization header", async () => {
      const mockFetch = vi.fn().mockResolvedValue(jsonResponse(200, { ok: true }));
      vi.stubGlobal("fetch", mockFetch);

      const client = createClient();
      await client.get("/auth/me");

      expect(mockFetch).toHaveBeenCalledTimes(1);
      const [, options] = mockFetch.mock.calls[0];
      expect(options.headers.Authorization).toBe("Bearer sk_live_testkey1234567890");
    });

    it("sends extra headers, and none of them replaces the client's own, whatever its case", async () => {
      const mockFetch = vi.fn().mockResolvedValue(jsonResponse(200, { ok: true }));
      vi.stubGlobal("fetch", mockFetch);
      // A fake key made at run time, so no key-shaped literal sits in the repository.
      const key = `sk_live_${randomBytes(12).toString("hex")}`;

      const client = createClient({ apiKey: key });
      await client.request("/fleet/plans/p1/apply", {
        method: "POST",
        headers: {
          "Idempotency-Key": "segnals-mcp-apply-p1",
          authorization: "Bearer someone-else",
          ACCEPT: "text/html",
          "content-type": "text/plain",
        },
      });

      const [, options] = mockFetch.mock.calls[0];
      expect(options.headers).toEqual({
        "Idempotency-Key": "segnals-mcp-apply-p1",
        Authorization: `Bearer ${key}`,
        Accept: "application/json",
      });
    });

    it("sends a request once when it is told no retries, whatever the client's own", async () => {
      const mockFetch = vi.fn().mockResolvedValue(jsonResponse(502, { message: "bad gateway" }));
      vi.stubGlobal("fetch", mockFetch);

      const client = createClient({ maxRetries: 2 });
      await expect(client.request("/fleet/stop-all", { method: "POST", retries: 0 })).rejects.toBeInstanceOf(
        ServerError,
      );
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it("sets Accept: application/json", async () => {
      const mockFetch = vi.fn().mockResolvedValue(jsonResponse(200, { ok: true }));
      vi.stubGlobal("fetch", mockFetch);

      const client = createClient();
      await client.get("/auth/me");

      const [, options] = mockFetch.mock.calls[0];
      expect(options.headers.Accept).toBe("application/json");
    });
  });

  describe("URL construction", () => {
    it("concatenates base URL and path", async () => {
      const mockFetch = vi.fn().mockResolvedValue(jsonResponse(200, {}));
      vi.stubGlobal("fetch", mockFetch);

      const client = createClient();
      await client.get("/bots/");

      const [url] = mockFetch.mock.calls[0];
      expect(url).toBe("https://api.test.segnals.com/bots/");
    });

    it("appends query parameters", async () => {
      const mockFetch = vi.fn().mockResolvedValue(jsonResponse(200, {}));
      vi.stubGlobal("fetch", mockFetch);

      const client = createClient();
      await client.get("/bots/trades", { limit: 20, bot_id: 42 });

      const [url] = mockFetch.mock.calls[0];
      expect(url).toContain("limit=20");
      expect(url).toContain("bot_id=42");
    });

    it("skips undefined params", async () => {
      const mockFetch = vi.fn().mockResolvedValue(jsonResponse(200, {}));
      vi.stubGlobal("fetch", mockFetch);

      const client = createClient();
      await client.get("/bots/trades", { limit: undefined, bot_id: 42 });

      const [url] = mockFetch.mock.calls[0];
      expect(url).not.toContain("limit");
      expect(url).toContain("bot_id=42");
    });
  });

  describe("Error mapping", () => {
    it("throws ApiKeyError on 401", async () => {
      const mockFetch = vi.fn().mockResolvedValue(
        jsonResponse(401, { error: "invalid_api_key", message: "Invalid or revoked API key" }),
      );
      vi.stubGlobal("fetch", mockFetch);

      const client = createClient();

      await expect(client.get("/auth/me")).rejects.toThrow(ApiKeyError);
      await expect(client.get("/auth/me")).rejects.toThrow(/invalid/i);
    });

    it("throws ScopeError on 403 with required scope", async () => {
      const mockFetch = vi.fn().mockResolvedValue(
        jsonResponse(403, {
          error: "insufficient_scope",
          message: "This action requires the 'read:bots' scope",
          required: "read:bots",
        }),
      );
      vi.stubGlobal("fetch", mockFetch);

      const client = createClient();

      try {
        await client.get("/bots/");
        expect.fail("Should have thrown");
      } catch (e) {
        expect(e).toBeInstanceOf(ScopeError);
        expect((e as ScopeError).requiredScope).toBe("read:bots");
        expect((e as ScopeError).message).toContain("read:bots");
      }
    });

    it("names each scope when a route accepts one of several", async () => {
      const body = { error: "insufficient_scope", required: ["write:bots", "write:strategies"] };
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse(403, body)));

      const error = await createClient()
        .put("/bots/42", { config: {} })
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(ScopeError);
      expect((error as ScopeError).message).toContain("`write:bots` or `write:strategies`");
    });

    // The API also answers 403 for a protected bot, a tier limit or a frozen account.
    it.each<[Record<string, string>, string]>([
      [{ msg: "Bot 42 is protected: an API key cannot change it." }, "Bot 42 is protected"],
      [
        { error: "route_denied", message: "This endpoint is not accessible via API key" },
        "This endpoint is not accessible via API key",
      ],
    ])("shows the API's own message on a 403 that names no scope: %o", async (body, says) => {
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse(403, body)));

      const error = await createClient()
        .put("/bots/42", { config: {} })
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(ForbiddenError);
      expect(error).not.toBeInstanceOf(ScopeError);
      expect((error as ForbiddenError).message).toContain(says);
      expect((error as ForbiddenError).message).not.toMatch(/scope/i);
    });

    it("says a 403 gave no reason when it gave none, and only then hints at scopes", async () => {
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse(403, {})));

      const error = await createClient()
        .get("/bots/")
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(ForbiddenError);
      expect((error as ForbiddenError).message).toMatch(/gave no reason/);
      expect((error as ForbiddenError).message).toMatch(/scope/);
    });

    it("throws RateLimitError on 429", async () => {
      const mockFetch = vi.fn().mockResolvedValue(
        jsonResponse(429, { error: "rate_limit_exceeded", retry_after: 30 }, { "Retry-After": "30" }),
      );
      vi.stubGlobal("fetch", mockFetch);

      const client = createClient();

      try {
        await client.get("/bots/");
        expect.fail("Should have thrown");
      } catch (e) {
        expect(e).toBeInstanceOf(RateLimitError);
        expect((e as RateLimitError).retryAfter).toBe(30);
      }
    });

    it("does not retry on 4xx errors", async () => {
      const mockFetch = vi.fn().mockResolvedValue(
        jsonResponse(401, { error: "invalid_api_key", message: "bad key" }),
      );
      vi.stubGlobal("fetch", mockFetch);

      const client = createClient({ maxRetries: 3 });

      await expect(client.get("/auth/me")).rejects.toThrow(ApiKeyError);
      expect(mockFetch).toHaveBeenCalledTimes(1); // No retries
    });
  });

  describe("Retry behavior", () => {
    it("retries on 5xx errors", async () => {
      const mockFetch = vi
        .fn()
        .mockResolvedValueOnce(jsonResponse(503, { message: "Service unavailable" }))
        .mockResolvedValueOnce(jsonResponse(200, { ok: true }));
      vi.stubGlobal("fetch", mockFetch);

      const client = createClient({ maxRetries: 2 });
      // Speed up retries for tests
      vi.spyOn(client as any, "sleep").mockResolvedValue(undefined);

      const result = await client.get("/bots/");
      expect(result).toEqual({ ok: true });
      expect(mockFetch).toHaveBeenCalledTimes(2);
    });

    it("throws ServerError after exhausting retries", async () => {
      const mockFetch = vi.fn().mockResolvedValue(jsonResponse(500, { message: "Internal error" }));
      vi.stubGlobal("fetch", mockFetch);

      const client = createClient({ maxRetries: 1 });
      vi.spyOn(client as any, "sleep").mockResolvedValue(undefined);

      await expect(client.get("/bots/")).rejects.toThrow(ServerError);
      expect(mockFetch).toHaveBeenCalledTimes(2); // initial + 1 retry
    });

    it("retries on network errors", async () => {
      const mockFetch = vi
        .fn()
        .mockRejectedValueOnce(new TypeError("fetch failed"))
        .mockResolvedValueOnce(jsonResponse(200, { ok: true }));
      vi.stubGlobal("fetch", mockFetch);

      const client = createClient({ maxRetries: 2 });
      vi.spyOn(client as any, "sleep").mockResolvedValue(undefined);

      const result = await client.get("/bots/");
      expect(result).toEqual({ ok: true });
      expect(mockFetch).toHaveBeenCalledTimes(2);
    });
  });

  describe("PATCH convenience method", () => {
    it("sends PATCH with JSON body and Content-Type header", async () => {
      const mockFetch = vi.fn().mockResolvedValue(
        jsonResponse(200, { msg: "Capital updated", capital: 1000, currency: "USD", required_minimum: 0 }),
      );
      vi.stubGlobal("fetch", mockFetch);

      const client = createClient();
      const result = await client.patch("/bots/42/capital", { capital: 1000, currency: "USD" });

      expect(result).toEqual({ msg: "Capital updated", capital: 1000, currency: "USD", required_minimum: 0 });
      const [url, options] = mockFetch.mock.calls[0];
      expect(url).toBe("https://api.test.segnals.com/bots/42/capital");
      expect(options.method).toBe("PATCH");
      expect(options.headers["Content-Type"]).toBe("application/json");
      expect(JSON.parse(options.body)).toEqual({ capital: 1000, currency: "USD" });
    });
  });

  describe("Security", () => {
    it("never includes the API key in error messages", async () => {
      const apiKey = "sk_live_supersecretkey12345";
      const mockFetch = vi.fn().mockResolvedValue(
        jsonResponse(401, { error: "invalid_api_key", message: "bad key" }),
      );
      vi.stubGlobal("fetch", mockFetch);

      const client = createClient({ apiKey });

      try {
        await client.get("/auth/me");
        expect.fail("Should have thrown");
      } catch (e) {
        const error = e as Error;
        expect(error.message).not.toContain(apiKey);
        expect(error.message).not.toContain("supersecretkey");
      }
    });
  });
});
