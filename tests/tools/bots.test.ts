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
  });
});
