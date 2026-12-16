/**
 * Tests for write bot tools — two-step confirmation, risk detection, safety.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { SegnalsClient } from "../../src/client.js";
import { ForbiddenError } from "../../src/errors.js";
import {
  CHART_PATTERNS,
  CRYPTO_NEWS_EVENT_TYPES,
  CRYPTO_PATTERN_TIMEFRAMES,
  FX_CURRENCIES,
  MT5_EA_TIMEFRAMES,
  PATTERN_RECOGNITION_EXCHANGES,
  registerWriteBotTools,
} from "../../src/tools/write-bots.js";

// Every API call in this file is a spy on the client; a call that reaches fetch is a bug.
beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("network call not mocked")));
});

function createMockClient(): SegnalsClient {
  return new SegnalsClient({
    apiKey: "sk_live_testkey12345678",
    apiBase: "https://segnals.com/api",
    timeoutMs: 5000,
    maxRetries: 0,
  });
}

function createTestHarness() {
  const server = new McpServer({ name: "test", version: "0.1.0" });
  const client = createMockClient();
  const handlers = new Map<string, (args: any) => Promise<any>>();

  const origTool = server.tool.bind(server) as any;
  vi.spyOn(server, "tool").mockImplementation((...args: any[]) => {
    const name = args[0] as string;
    const handler = args[args.length - 1] as (args: any) => Promise<any>;
    handlers.set(name, handler);
    return origTool(...args);
  });

  registerWriteBotTools(server, client);
  return { server, client, handlers };
}

describe("segnals_create_bot", () => {
  it("returns preview without mutation when confirm=false", async () => {
    const { handlers, client } = createTestHarness();
    const postSpy = vi.spyOn(client, "post");

    const handler = handlers.get("segnals_create_bot");
    if (!handler) throw new Error("Tool not registered");
    const result = await handler({ exchange: "bybit", confirm: false });

    expect(postSpy).not.toHaveBeenCalled();
    const data = JSON.parse(result.content[0].text);
    expect(data.action).toBe("create_bot");
    expect(data.preview).toContain("BYBIT");
    expect(data.preview).toContain("will NOT begin trading");
    expect(data.disclaimer).toContain("SOFTWARE TOOL");
    expect(data.instruction).toContain("confirm: true");
  });

  it("calls API when confirm=true", async () => {
    const { handlers, client } = createTestHarness();
    vi.spyOn(client, "post").mockResolvedValue({ msg: "Bot created successfully", bot_id: 42 });

    const handler = handlers.get("segnals_create_bot");
    if (!handler) throw new Error("Tool not registered");
    const result = await handler({ exchange: "bybit", confirm: true });

    const data = JSON.parse(result.content[0].text);
    expect(data.executed).toBe(true);
    expect(data.bot_id).toBe(42);
    expect(data.disclaimer).toContain("SOFTWARE TOOL");
    expect(client.post).toHaveBeenCalledWith("/bots/create", { exchange: "bybit", client: "mcp" });
  });
});

describe("segnals_update_bot", () => {
  // What GET /bots/<id> answers for a bot with safe settings.
  const STORED = {
    bot: {
      id: 1,
      name: "Bot",
      exchange: "bybit",
      status: "stopped",
      config: {
        MARTINGALE: { ENABLED: false },
        TRADING_PARAMS: { LEVERAGE: 5 },
        STOP_LOSS: { TYPE: "percentage", VALUE_PCT: 0.5 },
      },
    },
  };

  it("flags risky config in preview", async () => {
    const { handlers, client } = createTestHarness();
    const putSpy = vi.spyOn(client, "put");
    vi.spyOn(client, "get").mockResolvedValue(STORED);

    const handler = handlers.get("segnals_update_bot");
    if (!handler) throw new Error("Tool not registered");
    const result = await handler({
      bot_id: 1,
      config: { MARTINGALE: { ENABLED: true }, TRADING_PARAMS: { LEVERAGE: 25 } },
      confirm: false,
    });

    expect(putSpy).not.toHaveBeenCalled();
    expect(client.get).toHaveBeenCalledWith("/bots/1");
    const data = JSON.parse(result.content[0].text);
    expect(data.warnings.some((w: string) => w.includes("MARTINGALE.ENABLED"))).toBe(true);
    expect(data.warnings.some((w: string) => w.includes("25x (TRADING_PARAMS.LEVERAGE)"))).toBe(true);
  });

  // The update names no stop-loss; the bot has one. Judging the update alone said "no stop-loss".
  it("does not report a missing stop-loss when the stored config has one", async () => {
    const { handlers, client } = createTestHarness();
    vi.spyOn(client, "get").mockResolvedValue(STORED);

    const handler = handlers.get("segnals_update_bot");
    if (!handler) throw new Error("Tool not registered");
    const result = await handler({
      bot_id: 1,
      config: { TRADING_PARAMS: { LEVERAGE: 3 } },
      confirm: false,
    });

    const data = JSON.parse(result.content[0].text);
    expect(data.warnings).toEqual([]);
    expect(data.warnings_basis).toContain("stored config with this update applied");
  });

  it("warns when the update sets the stop-loss to 0", async () => {
    const { handlers, client } = createTestHarness();
    vi.spyOn(client, "get").mockResolvedValue(STORED);

    const handler = handlers.get("segnals_update_bot");
    if (!handler) throw new Error("Tool not registered");
    const result = await handler({
      bot_id: 1,
      config: { STOP_LOSS: { VALUE_PCT: 0 } },
      confirm: false,
    });

    const data = JSON.parse(result.content[0].text);
    expect(data.warnings).toHaveLength(1);
    expect(data.warnings[0]).toContain("Stop-loss is 0");
  });

  it("judges the update alone, and says so, when the bot cannot be read", async () => {
    const { handlers, client } = createTestHarness();
    vi.spyOn(client, "get").mockRejectedValue(new Error("This key lacks the required scope"));

    const handler = handlers.get("segnals_update_bot");
    if (!handler) throw new Error("Tool not registered");
    const result = await handler({
      bot_id: 1,
      config: { MARTINGALE: { ENABLED: true } },
      confirm: false,
    });

    const data = JSON.parse(result.content[0].text);
    expect(data.warnings).toHaveLength(1);
    expect(data.warnings[0]).toContain("MARTINGALE.ENABLED");
    expect(data.warnings_basis).toContain("could not be read");
  });

  it("rejects exchange credentials in config", async () => {
    const { handlers, client } = createTestHarness();
    const getSpy = vi.spyOn(client, "get");
    const handler = handlers.get("segnals_update_bot");
    if (!handler) throw new Error("Tool not registered");
    const result = await handler({
      bot_id: 1,
      config: { API_KEY: "secret123", TRADING_PARAMS: { LEVERAGE: 5 } },
      confirm: false,
    });

    const data = JSON.parse(result.content[0].text);
    expect(data.preview).toContain("REJECTED");
    expect(data.rejected_keys).toContain("API_KEY");
    expect(getSpy).not.toHaveBeenCalled();
  });

  it("calls PUT when confirm=true", async () => {
    const { handlers, client } = createTestHarness();
    vi.spyOn(client, "put").mockResolvedValue({ msg: "Bot updated" });

    const handler = handlers.get("segnals_update_bot");
    if (!handler) throw new Error("Tool not registered");
    const result = await handler({
      bot_id: 5,
      name: "My Bot",
      config: { TRADING_PARAMS: { LEVERAGE: 3 } },
      confirm: true,
    });

    const data = JSON.parse(result.content[0].text);
    expect(data.executed).toBe(true);
    expect(client.put).toHaveBeenCalledWith("/bots/5", {
      name: "My Bot",
      config: { TRADING_PARAMS: { LEVERAGE: 3 } },
      client: "mcp",
    });
  });
});

describe("segnals_start_bot", () => {
  it("mentions cold-start in preview", async () => {
    const { handlers } = createTestHarness();
    const handler = handlers.get("segnals_start_bot");
    if (!handler) throw new Error("Tool not registered");
    const result = await handler({ bot_id: 1, confirm: false });

    const data = JSON.parse(result.content[0].text);
    expect(data.preview).toContain("warming_up");
    expect(data.preview).toContain("cold-start");
    expect(data.disclaimer).toContain("SOFTWARE TOOL");
  });

  it("calls control API when confirm=true", async () => {
    const { handlers, client } = createTestHarness();
    vi.spyOn(client, "post").mockResolvedValue({ status: "starting" });

    const handler = handlers.get("segnals_start_bot");
    if (!handler) throw new Error("Tool not registered");
    const result = await handler({ bot_id: 7, confirm: true });

    const data = JSON.parse(result.content[0].text);
    expect(data.executed).toBe(true);
    expect(data.status).toBe("starting");
    expect(data.disclaimer).toContain("SOFTWARE TOOL");
    expect(client.post).toHaveBeenCalledWith("/bots/7/control", { action: "start", client: "mcp" });
  });
});

describe("segnals_stop_bot", () => {
  it("executes without confirmation (safe action)", async () => {
    const { handlers, client } = createTestHarness();
    vi.spyOn(client, "post").mockResolvedValue({ status: "stopped" });

    const handler = handlers.get("segnals_stop_bot");
    if (!handler) throw new Error("Tool not registered");
    const result = await handler({ bot_id: 3 });

    const data = JSON.parse(result.content[0].text);
    expect(data.executed).toBe(true);
    expect(data.status).toBe("stopped");
  });
});

describe("segnals_restart_bot", () => {
  it("warns about streak reset in preview", async () => {
    const { handlers } = createTestHarness();
    const handler = handlers.get("segnals_restart_bot");
    if (!handler) throw new Error("Tool not registered");
    const result = await handler({ bot_id: 1, confirm: false });

    const data = JSON.parse(result.content[0].text);
    expect(data.warnings.some((w: string) => w.includes("streak"))).toBe(true);
  });
});

describe("segnals_delete_bot", () => {
  it("warns about permanence in preview", async () => {
    const { handlers, client } = createTestHarness();
    vi.spyOn(client, "get").mockResolvedValue({
      bot: { name: "TestBot", exchange: "bybit", status: "stopped" },
    });

    const handler = handlers.get("segnals_delete_bot");
    if (!handler) throw new Error("Tool not registered");
    const result = await handler({ bot_id: 10, confirm: false });

    const data = JSON.parse(result.content[0].text);
    expect(data.preview).toContain("PERMANENTLY");
    expect(data.warnings[0]).toContain("PERMANENT");
    expect(data.preview).toContain("TestBot");
  });

  it("calls DELETE when confirm=true", async () => {
    const { handlers, client } = createTestHarness();
    vi.spyOn(client, "del").mockResolvedValue({ msg: "Bot deleted" });

    const handler = handlers.get("segnals_delete_bot");
    if (!handler) throw new Error("Tool not registered");
    const result = await handler({ bot_id: 10, confirm: true });

    const data = JSON.parse(result.content[0].text);
    expect(data.executed).toBe(true);
    expect(client.del).toHaveBeenCalledWith("/bots/10");
  });
});

function getHandler(handlers: Map<string, (args: any) => Promise<any>>, name: string) {
  const handler = handlers.get(name);
  if (!handler) throw new Error(`Tool not registered: ${name}`);
  return handler;
}

describe("segnals_set_bot_capital", () => {
  it("previews without mutation and warns when proposed USC capital is below USD drawdown floor", async () => {
    const { handlers, client } = createTestHarness();
    const patchSpy = vi.spyOn(client, "patch");
    vi.spyOn(client, "get").mockResolvedValue({
      bot_id: 42,
      capital: null,
      currency: null,
      save_currency: "USC",
      required_minimum: 50,
    });

    const handler = getHandler(handlers, "segnals_set_bot_capital");
    // 2000 USC = $20 USD < $50 USD required_minimum
    const result = await handler({ bot_id: 42, capital: 2000, currency: "USC", confirm: false });

    expect(patchSpy).not.toHaveBeenCalled();
    const data = JSON.parse(result.content[0].text);
    expect(data.action).toBe("set_bot_capital");
    expect(data.currency).toBe("USC");
    expect(data.required_minimum_usd).toBe(50);
    expect(data.warnings.some((w: string) => w.includes("2x drawdown floor"))).toBe(true);
    expect(data.instruction).toContain("confirm: true");
  });

  it("propagates use_fleet_plans error on preview for master keys", async () => {
    const { handlers, client } = createTestHarness();
    const err = new ForbiddenError("Use fleet plans");
    err.apiError = "use_fleet_plans";
    vi.spyOn(client, "get").mockRejectedValue(err);

    const handler = getHandler(handlers, "segnals_set_bot_capital");
    const result = await handler({ bot_id: 42, capital: 1000, confirm: false });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("segnals_plan_fleet");
  });

  it("calls PATCH /bots/<id>/capital when confirm=true", async () => {
    const { handlers, client } = createTestHarness();
    vi.spyOn(client, "patch").mockResolvedValue({
      msg: "Capital updated",
      capital: 1500,
      currency: "USD",
      required_minimum: 100,
    });

    const handler = getHandler(handlers, "segnals_set_bot_capital");
    const result = await handler({
      bot_id: 42,
      capital: 1500,
      currency: "USD",
      note: "Initial allocation",
      confirm: true,
    });

    const data = JSON.parse(result.content[0].text);
    expect(data.executed).toBe(true);
    expect(data.capital).toBe(1500);
    expect(data.currency).toBe("USD");
    expect(client.patch).toHaveBeenCalledWith("/bots/42/capital", {
      capital: 1500,
      currency: "USD",
      note: "Initial allocation",
    });
  });

  it("omits currency on PATCH when caller lets the backend inherit the bot/account currency", async () => {
    const { handlers, client } = createTestHarness();
    vi.spyOn(client, "patch").mockResolvedValue({
      msg: "Capital updated",
      capital: 1000,
      currency: "USC",
      required_minimum: 0,
    });

    const handler = getHandler(handlers, "segnals_set_bot_capital");
    const result = await handler({ bot_id: 42, capital: 1000, confirm: true });

    const data = JSON.parse(result.content[0].text);
    expect(data.executed).toBe(true);
    expect(data.currency).toBe("USC");
    expect(client.patch).toHaveBeenCalledWith("/bots/42/capital", { capital: 1000 });
  });
});

describe("segnals_set_pattern_recognition", () => {
  it("exposes the exact 14 hardened chart patterns, supported exchanges, and timeframe sets", () => {
    expect(CHART_PATTERNS).toEqual([
      "rising_wedge",
      "parabolic_blowoff",
      "distribution_range",
      "bear_flag",
      "head_and_shoulders",
      "ascending_channel",
      "sfp_high",
      "falling_wedge",
      "inverse_head_and_shoulders",
      "double_bottom",
      "cup_and_handle",
      "bull_flag",
      "ascending_triangle",
      "accumulation_range",
    ]);
    expect([...PATTERN_RECOGNITION_EXCHANGES].sort()).toEqual(["bybit", "mt5", "phemex"]);
    expect(MT5_EA_TIMEFRAMES.has("h1")).toBe(true);
    expect(MT5_EA_TIMEFRAMES.has("2h")).toBe(false);
    expect(CRYPTO_PATTERN_TIMEFRAMES.has("2h")).toBe(true);
    expect(CRYPTO_PATTERN_TIMEFRAMES.has("3m")).toBe(true);
    expect(CRYPTO_PATTERN_TIMEFRAMES.has("1w")).toBe(true);
    expect(CRYPTO_PATTERN_TIMEFRAMES.has("h1")).toBe(false);
  });

  it("previews MT5 pattern config cleanly and never writes SELECTION_MODE", async () => {
    const { handlers, client } = createTestHarness();
    const putSpy = vi.spyOn(client, "put");
    vi.spyOn(client, "get").mockResolvedValue({
      bot: { id: 12, name: "FX Bot", exchange: "mt5", status: "stopped", config: {} },
    });

    const handler = getHandler(handlers, "segnals_set_pattern_recognition");
    const result = await handler({
      bot_id: 12,
      enabled: true,
      selected_patterns: ["bull_flag", "double_bottom", "bull_flag"],
      minimum_confidence: 75,
      timeframe: "1h",
      lookback_periods: 60,
      pattern_recency_candles: 3,
      lookback_hours: 12,
      confirm: false,
    });

    expect(putSpy).not.toHaveBeenCalled();
    const data = JSON.parse(result.content[0].text);
    expect(data.action).toBe("set_pattern_recognition");
    expect(data.warnings).toEqual([]);
    expect(data.written).toEqual({
      PATTERN_RECOGNITION: {
        ENABLED: true,
        SELECTED_PATTERNS: ["bull_flag", "double_bottom"],
        MINIMUM_CONFIDENCE: 75,
        TIMEFRAME: "1h",
        LOOKBACK_PERIODS: 60,
        PATTERN_RECENCY_CANDLES: 3,
        LOOKBACK_HOURS: 12,
      },
    });
    expect(data.written.PATTERN_RECOGNITION.SELECTION_MODE).toBeUndefined();
  });

  it("warns when enabling PATTERN_RECOGNITION without any selected_patterns", async () => {
    const { handlers, client } = createTestHarness();
    vi.spyOn(client, "get").mockResolvedValue({
      bot: { id: 12, name: "FX Bot", exchange: "mt5", status: "stopped", config: {} },
    });

    const handler = getHandler(handlers, "segnals_set_pattern_recognition");
    const result = await handler({ bot_id: 12, enabled: true, confirm: false });

    const data = JSON.parse(result.content[0].text);
    expect(data.warnings.some((w: string) => w.includes("No selected_patterns"))).toBe(true);
  });

  it("refuses invalid MT5 EA timeframe before writing", async () => {
    const { handlers, client } = createTestHarness();
    const putSpy = vi.spyOn(client, "put");
    vi.spyOn(client, "get").mockResolvedValue({
      bot: { id: 12, name: "FX Bot", exchange: "mt5", status: "stopped", config: {} },
    });

    const handler = getHandler(handlers, "segnals_set_pattern_recognition");
    const result = await handler({
      bot_id: 12,
      enabled: true,
      selected_patterns: ["bull_flag"],
      timeframe: "2h",
      confirm: true,
    });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("not a valid MT5 EA timeframe");
    expect(putSpy).not.toHaveBeenCalled();
  });

  it("refuses Crypto-only pattern_scan_min_interval_s on MT5 bots before writing", async () => {
    const { handlers, client } = createTestHarness();
    const putSpy = vi.spyOn(client, "put");
    vi.spyOn(client, "get").mockResolvedValue({
      bot: { id: 12, name: "FX Bot", exchange: "mt5", status: "stopped", config: {} },
    });

    const handler = getHandler(handlers, "segnals_set_pattern_recognition");
    const result = await handler({
      bot_id: 12,
      enabled: true,
      selected_patterns: ["bull_flag"],
      pattern_scan_min_interval_s: 30,
      confirm: true,
    });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Crypto-only");
    expect(putSpy).not.toHaveBeenCalled();
  });

  it("previews and writes PATTERN_RECOGNITION on Bybit without inactivity warning", async () => {
    const { handlers, client } = createTestHarness();
    const putSpy = vi.spyOn(client, "put").mockResolvedValue({ msg: "Bot updated" });
    vi.spyOn(client, "get").mockResolvedValue({
      bot: { id: 20, name: "Bybit Bot", exchange: "bybit", status: "stopped", config: {} },
    });

    const handler = getHandler(handlers, "segnals_set_pattern_recognition");
    const previewRes = await handler({
      bot_id: 20,
      enabled: true,
      selected_patterns: ["bull_flag", "sfp_high"],
      timeframe: "2h",
      pattern_scan_min_interval_s: 30,
      confirm: false,
    });

    expect(putSpy).not.toHaveBeenCalled();
    const preview = JSON.parse(previewRes.content[0].text);
    expect(preview.warnings).toEqual([]);
    expect(preview.preview).toContain("BYBIT");
    expect(preview.written).toEqual({
      PATTERN_RECOGNITION: {
        ENABLED: true,
        SELECTED_PATTERNS: ["bull_flag", "sfp_high"],
        TIMEFRAME: "2h",
        PATTERN_SCAN_MIN_INTERVAL_S: 30,
      },
    });

    const execRes = await handler({
      bot_id: 20,
      enabled: true,
      selected_patterns: ["bull_flag", "sfp_high"],
      timeframe: "2h",
      pattern_scan_min_interval_s: 30,
      confirm: true,
    });

    const exec = JSON.parse(execRes.content[0].text);
    expect(exec.executed).toBe(true);
    expect(exec.warnings).toEqual([]);
    expect(putSpy).toHaveBeenCalledWith("/bots/20", {
      config: {
        PATTERN_RECOGNITION: {
          ENABLED: true,
          SELECTED_PATTERNS: ["bull_flag", "sfp_high"],
          TIMEFRAME: "2h",
          PATTERN_SCAN_MIN_INTERVAL_S: 30,
        },
      },
      client: "mcp",
    });
  });

  it("previews and writes PATTERN_RECOGNITION on Phemex without inactivity warning", async () => {
    const { handlers, client } = createTestHarness();
    const putSpy = vi.spyOn(client, "put").mockResolvedValue({ msg: "Bot updated" });
    vi.spyOn(client, "get").mockResolvedValue({
      bot: { id: 21, name: "Phemex Bot", exchange: "phemex", status: "stopped", config: {} },
    });

    const handler = getHandler(handlers, "segnals_set_pattern_recognition");
    const result = await handler({
      bot_id: 21,
      enabled: true,
      selected_patterns: ["double_bottom"],
      timeframe: "15m",
      confirm: true,
    });

    const data = JSON.parse(result.content[0].text);
    expect(data.executed).toBe(true);
    expect(data.warnings).toEqual([]);
    expect(putSpy).toHaveBeenCalledWith("/bots/21", {
      config: {
        PATTERN_RECOGNITION: {
          ENABLED: true,
          SELECTED_PATTERNS: ["double_bottom"],
          TIMEFRAME: "15m",
        },
      },
      client: "mcp",
    });
  });

  it("refuses invalid or silent-fallback Crypto timeframe before writing", async () => {
    const { handlers, client } = createTestHarness();
    const putSpy = vi.spyOn(client, "put");
    vi.spyOn(client, "get").mockResolvedValue({
      bot: { id: 20, name: "Bybit Bot", exchange: "bybit", status: "stopped", config: {} },
    });

    const handler = getHandler(handlers, "segnals_set_pattern_recognition");
    for (const badTf of ["h1", "m15", "90m", "bogus"]) {
      const result = await handler({
        bot_id: 20,
        enabled: true,
        selected_patterns: ["bull_flag"],
        timeframe: badTf,
        confirm: true,
      });
      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain("not a valid Crypto timeframe");
    }
    expect(putSpy).not.toHaveBeenCalled();
  });

  it("fails closed on unsupported exchanges before writing", async () => {
    const { handlers, client } = createTestHarness();
    const putSpy = vi.spyOn(client, "put");
    const handler = getHandler(handlers, "segnals_set_pattern_recognition");

    for (const badExchange of ["grid", "binance", ""]) {
      vi.spyOn(client, "get").mockResolvedValueOnce({
        bot: { id: 30, name: "Other Bot", exchange: badExchange, status: "stopped", config: {} },
      });

      const result = await handler({
        bot_id: 30,
        enabled: true,
        selected_patterns: ["bull_flag"],
        confirm: true,
      });
      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain("unsupported exchange");
    }
    expect(putSpy).not.toHaveBeenCalled();
  });

  it("fails closed when bot exchange cannot be verified (GET /bots/<id> fails)", async () => {
    const { handlers, client } = createTestHarness();
    const putSpy = vi.spyOn(client, "put");
    vi.spyOn(client, "get").mockRejectedValue(new ForbiddenError("This key lacks the required scope (`read:bots`)"));

    const handler = getHandler(handlers, "segnals_set_pattern_recognition");
    const result = await handler({
      bot_id: 31,
      enabled: true,
      selected_patterns: ["bull_flag"],
      confirm: true,
    });

    expect(result.isError).toBe(true);
    expect(putSpy).not.toHaveBeenCalled();
  });

  it("writes PATTERN_RECOGNITION via PUT /bots/<id> when confirm=true", async () => {
    const { handlers, client } = createTestHarness();
    vi.spyOn(client, "get").mockResolvedValue({
      bot: { id: 12, name: "FX Bot", exchange: "mt5", status: "stopped", config: {} },
    });
    vi.spyOn(client, "put").mockResolvedValue({ msg: "Bot updated" });

    const handler = getHandler(handlers, "segnals_set_pattern_recognition");
    const result = await handler({
      bot_id: 12,
      enabled: true,
      selected_patterns: ["rising_wedge"],
      timeframe: "H1",
      confirm: true,
    });

    const data = JSON.parse(result.content[0].text);
    expect(data.executed).toBe(true);
    expect(client.put).toHaveBeenCalledWith("/bots/12", {
      config: {
        PATTERN_RECOGNITION: {
          ENABLED: true,
          SELECTED_PATTERNS: ["rising_wedge"],
          TIMEFRAME: "H1",
        },
      },
      client: "mcp",
    });
  });
});

describe("segnals_set_news_trade", () => {
  it("matches backend currency and crypto event-type sets", () => {
    expect(FX_CURRENCIES).toHaveLength(27);
    expect(CRYPTO_NEWS_EVENT_TYPES).toHaveLength(16);
  });

  it("refuses cross-engine parameters before calling the API (mt5, bybit, phemex)", async () => {
    const { handlers, client } = createTestHarness();
    const putSpy = vi.spyOn(client, "put");

    const handler = getHandler(handlers, "segnals_set_news_trade");
    const badMt5 = await handler({
      bot_id: 12,
      engine: "mt5",
      enabled: true,
      event_types: ["listing"],
      confirm: true,
    });
    const badBybit = await handler({
      bot_id: 20,
      engine: "bybit",
      enabled: true,
      impact: ["high"],
      confirm: true,
    });
    const badPhemex = await handler({
      bot_id: 21,
      engine: "phemex",
      enabled: true,
      currencies: ["USD"],
      confirm: true,
    });

    expect(badMt5.isError).toBe(true);
    expect(badMt5.content[0].text).toContain("event_types");
    expect(badBybit.isError).toBe(true);
    expect(badBybit.content[0].text).toContain("impact");
    expect(badPhemex.isError).toBe(true);
    expect(badPhemex.content[0].text).toContain("currencies");
    expect(putSpy).not.toHaveBeenCalled();
  });

  it("surfaces MT5 conflict warnings and Demo/Live disclosure without obsolete DEMO ONLY refusal", async () => {
    const { handlers, client } = createTestHarness();
    const putSpy = vi.spyOn(client, "put");
    vi.spyOn(client, "get").mockResolvedValue({
      bot: {
        id: 12,
        name: "FX Bot",
        exchange: "mt5",
        status: "stopped",
        config: {
          MT5_SERVER: "TegasFX-Live",
          HEDGE_MODE: false,
          MARTINGALE: { ENABLED: true },
          NEWS_FILTER: { ENABLED: true },
          HEDGE_SL_PCT: 0.1,
        },
      },
    });

    const handler = getHandler(handlers, "segnals_set_news_trade");
    const result = await handler({
      bot_id: 12,
      engine: "mt5",
      enabled: true,
      impact: ["high", "medium"],
      currencies: ["USD", "EUR"],
      entry_delay_seconds: 5,
      entry_window_seconds: 120,
      max_spread_pct: 0.15,
      time_exit_minutes: 30,
      confirm: false,
    });

    expect(putSpy).not.toHaveBeenCalled();
    const data = JSON.parse(result.content[0].text);
    expect(data.account_mode).toBe("live");
    expect(data.preview).toContain("LIVE (real-money)");
    expect(data.warnings.some((w: string) => w.includes("DEMO ONLY"))).toBe(false);
    expect(data.warnings.some((w: string) => w.includes("REAL-MONEY RISK DISCLOSURE"))).toBe(true);
    expect(data.warnings.some((w: string) => w.includes("HEDGE_MODE"))).toBe(true);
    expect(data.warnings.some((w: string) => w.includes("Martingale"))).toBe(true);
    expect(data.warnings.some((w: string) => w.includes("NEWS_FILTER"))).toBe(true);
    expect(data.warnings.some((w: string) => w.includes("HEDGE_SL_PCT"))).toBe(true);
  });

  it("discloses DEMO mode cleanly for Bybit Demo without real-money warning", async () => {
    const { handlers, client } = createTestHarness();
    vi.spyOn(client, "get").mockResolvedValue({
      bot: {
        id: 24,
        name: "Bybit Demo",
        exchange: "bybit",
        status: "stopped",
        config: { HEDGE_MODE: true, NETWORK: "demo", HEDGE_SL_PCT: 0.5 },
      },
    });

    const handler = getHandler(handlers, "segnals_set_news_trade");
    const result = await handler({
      bot_id: 24,
      engine: "bybit",
      enabled: true,
      event_types: ["listing"],
      confirm: false,
    });

    const data = JSON.parse(result.content[0].text);
    expect(data.account_mode).toBe("demo");
    expect(data.preview).toContain("DEMO");
    expect(data.warnings).toEqual([]);
  });

  it("discloses LIVE real-money risk on Bybit Mainnet and Phemex without refusing non-demo", async () => {
    const { handlers, client } = createTestHarness();
    vi.spyOn(client, "get")
      .mockResolvedValueOnce({
        bot: {
          id: 25,
          name: "Bybit Mainnet",
          exchange: "bybit",
          status: "stopped",
          config: { HEDGE_MODE: true, NETWORK: "mainnet", HEDGE_SL_PCT: 0.4 },
        },
      })
      .mockResolvedValueOnce({
        bot: {
          id: 26,
          name: "Phemex Live",
          exchange: "phemex",
          status: "stopped",
          config: { HEDGE_MODE: true, HEDGE_SL_PCT: 0.2 },
        },
      });

    const handler = getHandler(handlers, "segnals_set_news_trade");
    const bybitRes = await handler({
      bot_id: 25,
      engine: "bybit",
      enabled: true,
      event_types: ["listing"],
      confirm: false,
    });
    const bybitData = JSON.parse(bybitRes.content[0].text);
    expect(bybitData.account_mode).toBe("live");
    expect(bybitData.preview).toContain("LIVE (real-money)");
    expect(bybitData.warnings.some((w: string) => w.includes("REAL-MONEY RISK DISCLOSURE"))).toBe(true);
    expect(bybitData.warnings.some((w: string) => w.includes("demo only"))).toBe(false);

    const phemexRes = await handler({
      bot_id: 26,
      engine: "phemex",
      enabled: true,
      event_types: ["listing_perp", "hack_exploit"],
      confirm: false,
    });
    const phemexData = JSON.parse(phemexRes.content[0].text);
    expect(phemexData.account_mode).toBe("live");
    expect(phemexData.preview).toContain("PHEMEX NEWS_TRADE");
    expect(phemexData.preview).toContain("LIVE (real-money)");
    expect(phemexData.warnings.some((w: string) => w.includes("REAL-MONEY RISK DISCLOSURE"))).toBe(true);
    expect(phemexData.warnings.some((w: string) => w.includes("HEDGE_SL_PCT"))).toBe(true);
  });

  it("writes Bybit and Phemex NEWS_TRADE via PUT /bots/<id> when confirm=true", async () => {
    const { handlers, client } = createTestHarness();
    vi.spyOn(client, "put").mockResolvedValue({ msg: "Bot updated" });

    const handler = getHandler(handlers, "segnals_set_news_trade");
    const bybitResult = await handler({
      bot_id: 25,
      engine: "bybit",
      enabled: true,
      event_types: ["listing", "listing_perp", "hack_exploit"],
      max_age_seconds: 180,
      time_exit_minutes: 60,
      min_confidence: 0.75,
      confirm: true,
    });

    const bybitData = JSON.parse(bybitResult.content[0].text);
    expect(bybitData.executed).toBe(true);
    expect(client.put).toHaveBeenCalledWith("/bots/25", {
      config: {
        NEWS_TRADE: {
          ENABLED: true,
          EVENT_TYPES: ["listing", "listing_perp", "hack_exploit"],
          MAX_AGE_SECONDS: 180,
          MIN_CONFIDENCE: 0.75,
          TIME_EXIT_MINUTES: 60,
        },
      },
      client: "mcp",
    });

    const phemexResult = await handler({
      bot_id: 26,
      engine: "phemex",
      enabled: true,
      event_types: ["listing", "regulatory"],
      max_age_seconds: 240,
      time_exit_minutes: 45,
      min_confidence: 0.8,
      confirm: true,
    });
    const phemexData = JSON.parse(phemexResult.content[0].text);
    expect(phemexData.executed).toBe(true);
    expect(phemexData.engine).toBe("phemex");
    expect(client.put).toHaveBeenCalledWith("/bots/26", {
      config: {
        NEWS_TRADE: {
          ENABLED: true,
          EVENT_TYPES: ["listing", "regulatory"],
          MAX_AGE_SECONDS: 240,
          MIN_CONFIDENCE: 0.8,
          TIME_EXIT_MINUTES: 45,
        },
      },
      client: "mcp",
    });
  });
});

describe("segnals_set_news_filter", () => {
  it("writes MT5 NEWS_FILTER via PUT /bots/<id> without confirmation and passes backend warning", async () => {
    const { handlers, client } = createTestHarness();
    vi.spyOn(client, "put").mockResolvedValue({
      msg: "Bot updated",
      warning: "News pause works on MT5 bots only",
    });

    const handler = getHandler(handlers, "segnals_set_news_filter");
    const result = await handler({
      bot_id: 12,
      enabled: true,
      impact: ["high", "medium", "high"],
      minutes_before: 15,
      minutes_after: 30,
      currencies: ["USD", "EUR", "USD"],
    });

    const data = JSON.parse(result.content[0].text);
    expect(data.executed).toBe(true);
    expect(data.warning).toContain("MT5 bots only");
    expect(client.put).toHaveBeenCalledWith("/bots/12", {
      config: {
        NEWS_FILTER: {
          ENABLED: true,
          IMPACT: ["high", "medium"],
          MINUTES_BEFORE: 15,
          MINUTES_AFTER: 30,
          CURRENCIES: ["USD", "EUR"],
        },
      },
      client: "mcp",
    });
  });
});

describe("segnals_set_swap_filter", () => {
  it("writes MT5 SWAP_FILTER with default max_swap -5.0 when enabled and no confirmation required", async () => {
    const { handlers, client } = createTestHarness();
    vi.spyOn(client, "get").mockResolvedValue({
      bot: { id: 12, name: "MT5 Bot", exchange: "mt5", status: "stopped", config: {} },
    });
    vi.spyOn(client, "put").mockResolvedValue({ msg: "Bot updated" });

    const handler = getHandler(handlers, "segnals_set_swap_filter");
    const result = await handler({ bot_id: 12, enabled: true });
    const data = JSON.parse(result.content[0].text);

    expect(data.executed).toBe(true);
    expect(client.put).toHaveBeenCalledWith("/bots/12", {
      config: { SWAP_FILTER: { ENABLED: true, MAX_SWAP: -5 } },
      client: "mcp",
    });
  });

  it("writes custom max_swap <= 0 and allows disabling without clobbering MAX_SWAP", async () => {
    const { handlers, client } = createTestHarness();
    vi.spyOn(client, "get").mockResolvedValue({
      bot: { id: 12, name: "MT5 Bot", exchange: "mt5", status: "stopped", config: {} },
    });
    vi.spyOn(client, "put").mockResolvedValue({ msg: "Bot updated" });

    const handler = getHandler(handlers, "segnals_set_swap_filter");
    await handler({ bot_id: 12, enabled: true, max_swap: -3.25 });
    expect(client.put).toHaveBeenCalledWith("/bots/12", {
      config: { SWAP_FILTER: { ENABLED: true, MAX_SWAP: -3.25 } },
      client: "mcp",
    });

    await handler({ bot_id: 12, enabled: false });
    expect(client.put).toHaveBeenCalledWith("/bots/12", {
      config: { SWAP_FILTER: { ENABLED: false } },
      client: "mcp",
    });
  });

  it("refuses positive or non-finite max_swap and refuses non-MT5 bots", async () => {
    const { handlers, client } = createTestHarness();
    const putSpy = vi.spyOn(client, "put");
    vi.spyOn(client, "get").mockResolvedValue({
      bot: { id: 25, name: "Bybit Bot", exchange: "bybit", status: "stopped", config: {} },
    });

    const handler = getHandler(handlers, "segnals_set_swap_filter");
    const badPos = await handler({ bot_id: 12, enabled: true, max_swap: 1.5 });
    const badNaN = await handler({ bot_id: 12, enabled: true, max_swap: Number.NaN });
    const badExch = await handler({ bot_id: 25, enabled: true, max_swap: -5 });

    expect(badPos.isError).toBe(true);
    expect(badPos.content[0].text).toContain("<= 0");
    expect(badNaN.isError).toBe(true);
    expect(badExch.isError).toBe(true);
    expect(badExch.content[0].text).toContain("MT5-only");
    expect(putSpy).not.toHaveBeenCalled();
  });
});

describe("segnals_set_multi_tp", () => {
  it("validates targets strictly before calling the API", async () => {
    const { handlers, client } = createTestHarness();
    const putSpy = vi.spyOn(client, "put");
    const handler = getHandler(handlers, "segnals_set_multi_tp");

    // Missing targets when enabled
    const missing = await handler({ bot_id: 42, enabled: true, confirm: true });
    expect(missing.isError).toBe(true);

    // Fewer than 2 targets when enabled
    const oneTarget = await handler({
      bot_id: 42,
      enabled: true,
      targets: [{ profit_pct: 1, size_pct: 100 }],
      confirm: true,
    });
    expect(oneTarget.isError).toBe(true);
    expect(oneTarget.content[0].text).toContain("at least 2");

    // More than 5 targets
    const sixTargets = await handler({
      bot_id: 42,
      enabled: true,
      targets: [
        { profit_pct: 1, size_pct: 20 },
        { profit_pct: 2, size_pct: 20 },
        { profit_pct: 3, size_pct: 20 },
        { profit_pct: 4, size_pct: 15 },
        { profit_pct: 5, size_pct: 15 },
        { profit_pct: 6, size_pct: 10 },
      ],
      confirm: true,
    });
    expect(sixTargets.isError).toBe(true);
    expect(sixTargets.content[0].text).toContain("at most 5");

    // Non-increasing profit_pct
    const nonIncreasing = await handler({
      bot_id: 42,
      enabled: true,
      targets: [
        { profit_pct: 2, size_pct: 50 },
        { profit_pct: 2, size_pct: 50 },
      ],
      confirm: true,
    });
    expect(nonIncreasing.isError).toBe(true);
    expect(nonIncreasing.content[0].text).toContain("strictly monotonically increasing");

    // Size sum != 100
    const badSum = await handler({
      bot_id: 42,
      enabled: true,
      targets: [
        { profit_pct: 1, size_pct: 40 },
        { profit_pct: 2, size_pct: 40 },
      ],
      confirm: true,
    });
    expect(badSum.isError).toBe(true);
    expect(badSum.content[0].text).toContain("sum to 100%");

    // Non-positive profit_pct or size_pct
    const badProfit = await handler({
      bot_id: 42,
      enabled: true,
      targets: [
        { profit_pct: 0, size_pct: 50 },
        { profit_pct: 2, size_pct: 50 },
      ],
      confirm: true,
    });
    expect(badProfit.isError).toBe(true);

    expect(putSpy).not.toHaveBeenCalled();
  });

  it("refuses unsupported exchanges such as grid", async () => {
    const { handlers, client } = createTestHarness();
    const putSpy = vi.spyOn(client, "put");
    vi.spyOn(client, "get").mockResolvedValue({
      bot: { id: 99, name: "Grid Bot", exchange: "grid", status: "stopped", config: {} },
    });

    const handler = getHandler(handlers, "segnals_set_multi_tp");
    const result = await handler({
      bot_id: 99,
      enabled: true,
      targets: [
        { profit_pct: 1, size_pct: 50 },
        { profit_pct: 2, size_pct: 50 },
      ],
      confirm: false,
    });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("unsupported exchange");
    expect(putSpy).not.toHaveBeenCalled();
  });

  it("previews targets with confirm=false and writes TRADING_PARAMS on confirm=true", async () => {
    const { handlers, client } = createTestHarness();
    vi.spyOn(client, "get").mockResolvedValue({
      bot: { id: 42, name: "Bybit Bot", exchange: "bybit", status: "running", config: {} },
    });
    const putSpy = vi.spyOn(client, "put").mockResolvedValue({ msg: "Bot updated" });

    const handler = getHandler(handlers, "segnals_set_multi_tp");
    const targets = [
      { profit_pct: 0.75, size_pct: 33.33 },
      { profit_pct: 1.5, size_pct: 33.33 },
      { profit_pct: 3.0, size_pct: 33.34 },
    ];

    const previewRes = await handler({ bot_id: 42, enabled: true, targets, confirm: false });
    expect(putSpy).not.toHaveBeenCalled();
    const previewData = JSON.parse(previewRes.content[0].text);
    expect(previewData.action).toBe("set_multi_tp");
    expect(previewData.preview).toContain("TP1: +0.75% (33.33%)");
    expect(previewData.preview).toContain("TP3: +3% (33.34%)");
    expect(previewData.warnings.some((w: string) => w.includes("running"))).toBe(true);

    const execRes = await handler({ bot_id: 42, enabled: true, targets, confirm: true });
    const execData = JSON.parse(execRes.content[0].text);
    expect(execData.executed).toBe(true);
    expect(client.put).toHaveBeenCalledWith("/bots/42", {
      config: {
        TRADING_PARAMS: {
          multiple_tp_enabled: true,
          TAKE_PROFIT_TARGETS: targets,
        },
      },
      client: "mcp",
    });
  });

  it("allows disabling multi-TP cleanly without requiring targets", async () => {
    const { handlers, client } = createTestHarness();
    vi.spyOn(client, "get").mockResolvedValue({
      bot: { id: 12, name: "MT5 Bot", exchange: "mt5", status: "stopped", config: {} },
    });
    vi.spyOn(client, "put").mockResolvedValue({ msg: "Bot updated" });

    const handler = getHandler(handlers, "segnals_set_multi_tp");
    const res = await handler({ bot_id: 12, enabled: false, confirm: true });
    const data = JSON.parse(res.content[0].text);

    expect(data.executed).toBe(true);
    expect(client.put).toHaveBeenCalledWith("/bots/12", {
      config: { TRADING_PARAMS: { multiple_tp_enabled: false } },
      client: "mcp",
    });
  });
});
