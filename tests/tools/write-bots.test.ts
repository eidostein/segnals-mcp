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

  it("refuses cross-engine parameters before calling the API", async () => {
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

    expect(badMt5.isError).toBe(true);
    expect(badMt5.content[0].text).toContain("event_types");
    expect(badBybit.isError).toBe(true);
    expect(badBybit.content[0].text).toContain("impact");
    expect(putSpy).not.toHaveBeenCalled();
  });

  it("surfaces demo-only notice and MT5 conflict warnings in preview", async () => {
    const { handlers, client } = createTestHarness();
    const putSpy = vi.spyOn(client, "put");
    vi.spyOn(client, "get").mockResolvedValue({
      bot: {
        id: 12,
        name: "FX Bot",
        exchange: "mt5",
        status: "stopped",
        config: {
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
    expect(data.warnings.some((w: string) => w.includes("DEMO ONLY"))).toBe(true);
    expect(data.warnings.some((w: string) => w.includes("HEDGE_MODE"))).toBe(true);
    expect(data.warnings.some((w: string) => w.includes("Martingale"))).toBe(true);
    expect(data.warnings.some((w: string) => w.includes("NEWS_FILTER"))).toBe(true);
    expect(data.warnings.some((w: string) => w.includes("HEDGE_SL_PCT"))).toBe(true);
  });

  it("warns in preview when Bybit bot is not on NETWORK='demo'", async () => {
    const { handlers, client } = createTestHarness();
    vi.spyOn(client, "get").mockResolvedValue({
      bot: {
        id: 25,
        name: "Bybit Mainnet",
        exchange: "bybit",
        status: "stopped",
        config: { HEDGE_MODE: true, NETWORK: "mainnet" },
      },
    });

    const handler = getHandler(handlers, "segnals_set_news_trade");
    const result = await handler({
      bot_id: 25,
      engine: "bybit",
      enabled: true,
      event_types: ["listing"],
      confirm: false,
    });

    const data = JSON.parse(result.content[0].text);
    expect(data.warnings.some((w: string) => w.includes("NETWORK='demo' only"))).toBe(true);
  });

  it("writes Bybit Demo NEWS_TRADE via PUT /bots/<id> when confirm=true", async () => {
    const { handlers, client } = createTestHarness();
    vi.spyOn(client, "put").mockResolvedValue({ msg: "Bot updated" });

    const handler = getHandler(handlers, "segnals_set_news_trade");
    const result = await handler({
      bot_id: 25,
      engine: "bybit",
      enabled: true,
      event_types: ["listing", "listing_perp", "hack_exploit"],
      max_age_seconds: 180,
      time_exit_minutes: 60,
      min_confidence: 0.75,
      confirm: true,
    });

    const data = JSON.parse(result.content[0].text);
    expect(data.executed).toBe(true);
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
