/**
 * Tests for bots tools: list_bots, get_bot, get_bot_logs, get_strategy_schema, explain_config
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { SegnalsClient } from "../../src/client.js";
import { registerBotsTools } from "../../src/tools/bots.js";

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
  registerBotsTools(mockServer, client);
  return handlers;
}

describe("Bots tools", () => {
  let client: SegnalsClient;
  let handlers: Record<string, (...args: any[]) => any>;

  beforeEach(() => {
    vi.restoreAllMocks();
    client = createMockClient();
    handlers = extractToolHandlers(client);
  });

  describe("segnals_list_bots", () => {
    it("calls GET /bots/ and returns summaries", async () => {
      const mockFetch = vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            bots: [
              { id: 1, name: "BTC Scalper", exchange: "bybit", status: "running", symbol: "BTCUSDT" },
              { id: 2, name: "ETH Grid", exchange: "bybit", status: "stopped", symbol: "ETHUSDT" },
            ],
          }),
          { status: 200 },
        ),
      );
      vi.stubGlobal("fetch", mockFetch);

      const result = await handlers.segnals_list_bots({});
      const data = JSON.parse(result.content[0].text);

      expect(data.total).toBe(2);
      expect(data.bots[0].name).toBe("BTC Scalper");
      expect(data.bots[1].status).toBe("stopped");
    });

    it("handles array response format", async () => {
      const mockFetch = vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify([
            { id: 1, name: "Bot1", exchange: "mt5", status: "running" },
          ]),
          { status: 200 },
        ),
      );
      vi.stubGlobal("fetch", mockFetch);

      const result = await handlers.segnals_list_bots({});
      const data = JSON.parse(result.content[0].text);

      expect(data.total).toBe(1);
    });
  });

  describe("segnals_get_bot", () => {
    it("calls GET /bots/<id>", async () => {
      const mockFetch = vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            bot: { id: 42, name: "My Bot", exchange: "bybit", status: "running", config: { leverage: 5 } },
          }),
          { status: 200 },
        ),
      );
      vi.stubGlobal("fetch", mockFetch);

      const result = await handlers.segnals_get_bot({ bot_id: 42 });
      const data = JSON.parse(result.content[0].text);

      expect(data.id).toBe(42);
      expect(data.config.leverage).toBe(5);
      expect(mockFetch.mock.calls[0][0]).toContain("/bots/42");
    });

    it("passes through declared_capital, declared_capital_currency, and capital_confirmed when present", async () => {
      const mockFetch = vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            bot: {
              id: 42,
              name: "My Bot",
              exchange: "mt5",
              status: "stopped",
              declared_capital: 2500,
              declared_capital_currency: "USD",
              capital_confirmed: true,
              config: {},
            },
          }),
          { status: 200 },
        ),
      );
      vi.stubGlobal("fetch", mockFetch);

      const result = await handlers.segnals_get_bot({ bot_id: 42 });
      const data = JSON.parse(result.content[0].text);

      expect(data.declared_capital).toBe(2500);
      expect(data.declared_capital_currency).toBe("USD");
      expect(data.capital_confirmed).toBe(true);
    });
  });

  describe("segnals_get_bot_capital", () => {
    it("calls GET /bots/<id>/capital and returns capital, floor, and currency options", async () => {
      const payload = {
        bot_id: 42,
        capital: 1000,
        currency: "USC",
        save_currency: "USC",
        currencies: ["USD", "USC"],
        max_drawdown: 12.5,
        required_minimum: 25,
        segments: [],
        works_with: null,
      };
      const mockFetch = vi.fn().mockResolvedValue(new Response(JSON.stringify(payload), { status: 200 }));
      vi.stubGlobal("fetch", mockFetch);

      const result = await handlers.segnals_get_bot_capital({ bot_id: 42 });
      const data = JSON.parse(result.content[0].text);

      expect(data).toEqual(payload);
      expect(mockFetch.mock.calls[0][0]).toBe("https://api.test.segnals.com/bots/42/capital");
    });
  });

  describe("segnals_get_bot_logs", () => {
    it("calls GET /bots/<id>/logs", async () => {
      const mockFetch = vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ logs: ["entry1", "entry2"] }), { status: 200 }),
      );
      vi.stubGlobal("fetch", mockFetch);

      const result = await handlers.segnals_get_bot_logs({ bot_id: 42 });
      const data = JSON.parse(result.content[0].text);

      expect(data.logs).toHaveLength(2);
      expect(mockFetch.mock.calls[0][0]).toContain("/bots/42/logs");
    });
  });

  describe("segnals_explain_config", () => {
    function stubBot(config: Record<string, unknown>) {
      const mockFetch = vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({ bot: { id: 42, name: "Bot", exchange: "bybit", status: "stopped", config } }),
          { status: 200 },
        ),
      );
      vi.stubGlobal("fetch", mockFetch);
    }

    it("flags martingale and high leverage from the nested keys", async () => {
      stubBot({
        MARTINGALE: { ENABLED: true },
        TRADING_PARAMS: { LEVERAGE: 20 },
        STOP_LOSS: { TYPE: "percentage", VALUE_PCT: 0.5 },
      });

      const result = await handlers.segnals_explain_config({ bot_id: 42 });
      const data = JSON.parse(result.content[0].text);

      expect(data.warnings.some((w: string) => w.includes("MARTINGALE.ENABLED"))).toBe(true);
      expect(data.warnings.some((w: string) => w.includes("TRADING_PARAMS.LEVERAGE"))).toBe(true);
      expect(data.warnings.some((w: string) => /stop-loss/i.test(w))).toBe(false);
    });

    it("warns when the stop-loss is 0", async () => {
      stubBot({ TRADING_PARAMS: { LEVERAGE: 3 }, STOP_LOSS: { TYPE: "percentage", VALUE_PCT: 0 } });

      const result = await handlers.segnals_explain_config({ bot_id: 42 });
      const data = JSON.parse(result.content[0].text);

      expect(data.warnings).toHaveLength(1);
      expect(data.warnings[0]).toContain("Stop-loss is 0");
    });

    it("shows no warnings for safe config", async () => {
      stubBot({
        MARTINGALE: { ENABLED: false },
        TRADING_PARAMS: { LEVERAGE: 3 },
        STOP_LOSS: { TYPE: "percentage", VALUE_PCT: 2 },
      });

      const result = await handlers.segnals_explain_config({ bot_id: 42 });
      const data = JSON.parse(result.content[0].text);

      expect(data.warnings).toHaveLength(1);
      expect(data.warnings[0]).toContain("No high-risk");
    });

    it("warns on hedge martingale, grid without basket SL, and news trade with tight HEDGE_SL_PCT", async () => {
      stubBot({
        HEDGE_MARTINGALE_ENABLED: true,
        GRID_STRATEGY: { ENABLED: true, BASKET_SL_USD: 0 },
        NEWS_TRADE: { ENABLED: true },
        HEDGE_SL_PCT: 0.15,
        STOP_LOSS: { TYPE: "percentage", VALUE_PCT: 1.5 },
      });

      const result = await handlers.segnals_explain_config({ bot_id: 42 });
      const data = JSON.parse(result.content[0].text);

      expect(data.warnings.some((w: string) => w.includes("HEDGE_MARTINGALE_ENABLED"))).toBe(true);
      expect(data.warnings.some((w: string) => w.includes("GRID_STRATEGY.BASKET_SL_USD"))).toBe(true);
      expect(data.warnings.some((w: string) => w.includes("HEDGE_SL_PCT"))).toBe(true);
      expect(data.warnings.some((w: string) => /recovery/i.test(w))).toBe(false);
    });
  });

  describe("segnals_get_tv_webhook_status", () => {
    it("calls GET /bots/<id>/tv-webhook/status with optional clamped limit and zero secrets", async () => {
      const payload = {
        configured: true,
        bot_id: 42,
        bot_status: "running",
        enabled: true,
        enforce_tv_ip_allowlist: true,
        allowed_actions: ["buy", "sell", "close"],
        max_signal_age_sec: 30,
        queue_depth: 1,
        queue_ttl_sec: 60,
        executed_count: 14,
        rejected_count: 2,
        telemetry_available: true,
        consumer_status: {
          executed_count: 14,
          rejected_count: 2,
          last_signal_id: "sig-123",
          last_action: "buy",
          last_symbol: "BTCUSDT",
          last_status: "executed",
          last_reason: null,
          last_processed_at: "2026-12-16T05:55:00Z",
        },
        recent_deliveries: [
          {
            received_at: "2026-12-16T05:55:00Z",
            status: "accepted",
            reason: null,
            action: "buy",
            symbol: "BTCUSDT",
            signal_id: "sig-123",
            auth_mode: "hmac",
          },
        ],
      };
      const mockFetch = vi.fn().mockResolvedValue(new Response(JSON.stringify(payload), { status: 200 }));
      vi.stubGlobal("fetch", mockFetch);

      const result = await handlers.segnals_get_tv_webhook_status({ bot_id: 42, limit: 10 });
      const data = JSON.parse(result.content[0].text);

      expect(mockFetch.mock.calls[0][0]).toBe("https://api.test.segnals.com/bots/42/tv-webhook/status?limit=10");
      expect(data).toEqual(payload);
      expect(result.content[0].text).not.toContain("webhook_url");
      expect(result.content[0].text).not.toContain("token_id");
    });

    it("clamps limit into 1..50 and omits query param when limit is undefined", async () => {
      const mockFetch = vi.fn().mockImplementation(
        () => new Response(JSON.stringify({ configured: false, bot_id: 42 }), { status: 200 }),
      );
      vi.stubGlobal("fetch", mockFetch);

      await handlers.segnals_get_tv_webhook_status({ bot_id: 42 });
      expect(mockFetch.mock.calls[0][0]).toBe("https://api.test.segnals.com/bots/42/tv-webhook/status");

      await handlers.segnals_get_tv_webhook_status({ bot_id: 42, limit: 999 });
      expect(mockFetch.mock.calls[1][0]).toBe("https://api.test.segnals.com/bots/42/tv-webhook/status?limit=50");

      await handlers.segnals_get_tv_webhook_status({ bot_id: 42, limit: 0 });
      expect(mockFetch.mock.calls[2][0]).toBe("https://api.test.segnals.com/bots/42/tv-webhook/status?limit=1");
    });

    it("passes through optional telemetry_available=false cleanly when Redis telemetry is unavailable", async () => {
      const mockFetch = vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            configured: true,
            bot_id: 42,
            bot_status: "running",
            enabled: true,
            telemetry_available: false,
            queue_depth: 0,
            queue_ttl_sec: 0,
            executed_count: 0,
            rejected_count: 0,
            recent_deliveries: [],
          }),
          { status: 200 },
        ),
      );
      vi.stubGlobal("fetch", mockFetch);

      const result = await handlers.segnals_get_tv_webhook_status({ bot_id: 42 });
      const data = JSON.parse(result.content[0].text);
      expect(data.telemetry_available).toBe(false);
    });
  });
});
