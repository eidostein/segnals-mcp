/**
 * Tests for account tools: get_account, get_subscription, list_connections
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { SegnalsClient } from "../../src/client.js";
import { registerAccountTools } from "../../src/tools/account.js";

function createMockClient(): SegnalsClient {
  return new SegnalsClient({
    apiKey: "sk_live_testkey1234567890",
    apiBase: "https://api.test.segnals.com",
    timeoutMs: 5000,
    maxRetries: 0,
  });
}

function extractToolHandlers(client: SegnalsClient) {
  const handlers: Record<string, (...args: any[]) => any> = {};
  const mockServer = {
    tool: (...args: any[]) => {
      const name = args[0] as string;
      const handler = args[args.length - 1] as (...a: any[]) => any;
      handlers[name] = handler;
    },
  } as unknown as McpServer;
  registerAccountTools(mockServer, client);
  return handlers;
}

describe("Account tools", () => {
  let client: SegnalsClient;
  let handlers: Record<string, (...args: any[]) => any>;

  beforeEach(() => {
    vi.restoreAllMocks();
    client = createMockClient();
    handlers = extractToolHandlers(client);
  });

  describe("segnals_get_account", () => {
    it("calls GET /user/me and returns account details", async () => {
      const mockFetch = vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            username: "testuser",
            tier: "gold",
            subscription_ends_at: "2026-12-31",
            trial_expires_at: null,
            language: "en",
            has_completed_onboarding: true,
          }),
          { status: 200 },
        ),
      );
      vi.stubGlobal("fetch", mockFetch);

      const result = await handlers.segnals_get_account({});
      const data = JSON.parse(result.content[0].text);

      expect(data.username).toBe("testuser");
      expect(data.tier).toBe("gold");
      expect(mockFetch.mock.calls[0][0]).toContain("/user/me");
    });
  });

  describe("segnals_get_subscription", () => {
    it("calls GET /user/billing", async () => {
      const mockFetch = vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ plan: "gold", active: true }), { status: 200 }),
      );
      vi.stubGlobal("fetch", mockFetch);

      const result = await handlers.segnals_get_subscription({});
      const data = JSON.parse(result.content[0].text);

      expect(data.plan).toBe("gold");
      expect(mockFetch.mock.calls[0][0]).toContain("/user/billing");
    });
  });

  describe("segnals_list_connections", () => {
    it("calls GET /user/connections-status and returns booleans only", async () => {
      const mockFetch = vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            connections: { mt5: true, bybit: false, phemex: false, telegram: true },
          }),
          { status: 200 },
        ),
      );
      vi.stubGlobal("fetch", mockFetch);

      const result = await handlers.segnals_list_connections({});
      const data = JSON.parse(result.content[0].text);

      expect(data.connections.mt5).toBe(true);
      expect(data.connections.bybit).toBe(false);
      expect(data.connections.telegram).toBe(true);

      // Verify it calls the safe endpoint, not /connections
      expect(mockFetch.mock.calls[0][0]).toContain("/user/connections-status");
      expect(mockFetch.mock.calls[0][0]).not.toMatch(/\/connections$/);

      // Verify no secrets in output
      const text = result.content[0].text;
      expect(text).not.toContain("api_key");
      expect(text).not.toContain("secret");
      expect(text).not.toContain("password");
      expect(data.links.add_mt5).toBe("https://segnals.com/settings?tab=connections&section=mt5");
      expect(data.links.add_crypto).toBe("https://segnals.com/settings?tab=connections&section=crypto");
      expect(data.links.add_telegram).toBe("https://segnals.com/settings?tab=connections&section=telegram");
      expect(data.links.create_bot).toBe("https://segnals.com/bots-manager?create=true");
      expect(data.note).toContain("https://segnals.com/settings?tab=connections&section=mt5");
      expect(data.note).not.toMatch(/https:\/\/segnals\.com(?![/?a-zA-Z0-9])/);
    });
  });

  describe("segnals_get_account_risk_limits", () => {
    it("calls GET /user/risk-limits and returns evaluated_at, limits, and human-only note", async () => {
      const payload = {
        status: "success",
        evaluated_at: "2026-12-16T06:00:00+00:00",
        limits: [
          {
            id: 7,
            exchange: "mt5",
            account_scope: "acct_123",
            enabled: true,
            daily_max_loss_pct: 5,
            weekly_max_loss_pct: 12,
            daily_max_loss_usd: 500,
            auto_pause_bots: true,
            daily_pnl_usd: -120.5,
            weekly_pnl_usd: -240,
            is_tripped: false,
            tripped_reason: null,
            headroom_pct: 75.9,
          },
        ],
      };
      const mockFetch = vi.fn().mockResolvedValue(new Response(JSON.stringify(payload), { status: 200 }));
      vi.stubGlobal("fetch", mockFetch);

      const result = await handlers.segnals_get_account_risk_limits({});
      const data = JSON.parse(result.content[0].text);

      expect(mockFetch.mock.calls[0][0]).toBe("https://api.test.segnals.com/user/risk-limits");
      expect(data.evaluated_at).toBe(payload.evaluated_at);
      expect(data.limits).toHaveLength(1);
      expect(data.limits[0].is_tripped).toBe(false);
      expect(data.limits[0].headroom_pct).toBe(75.9);
      expect(data.limits[0].auto_pause_bots).toBe(true);
      expect(data.note).toContain("human-only");
      expect(data.note).toContain("https://segnals.com/settings?tab=risk");
      expect(data.links.risk_limits).toBe("https://segnals.com/settings?tab=risk");
    });

    it("surfaces API errors cleanly", async () => {
      const mockFetch = vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ error: "missing_scope", message: "read:account required" }), { status: 403 }),
      );
      vi.stubGlobal("fetch", mockFetch);

      const result = await handlers.segnals_get_account_risk_limits({});
      expect(result.isError).toBe(true);
    });
  });
});
