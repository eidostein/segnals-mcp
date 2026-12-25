/**
 * Write/control tools for bots.
 *
 * Tools: segnals_create_bot ✋, segnals_update_bot ✋, segnals_start_bot ✋,
 *        segnals_stop_bot, segnals_restart_bot ✋, segnals_delete_bot ✋,
 *        segnals_set_bot_capital ✋, segnals_set_pattern_recognition ✋,
 *        segnals_set_news_trade ✋, segnals_set_news_filter,
 *        segnals_set_swap_filter, segnals_set_multi_tp ✋
 *
 * Every ✋ tool uses the two-step confirmation pattern:
 *   1. Default call returns a preview of what will happen (no mutation)
 *   2. Calling with confirm: true executes the action
 */

import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { SegnalsClient } from "../client.js";
import { SegnalsApiError } from "../errors.js";
import type { BotDetail, TakeProfitTarget } from "../types.js";
import { CAPITAL_CURRENCIES } from "./fleet-plans.js";
import { ok, err, isUseFleetPlans } from "./helpers.js";
import { SEGNALS_LINKS } from "../links.js";
import { SAFETY_DISCLAIMER } from "./meta.js";
import { NEWS_IMPACTS } from "./news.js";
import { mergeConfig, riskWarnings } from "./risk.js";

/** `bots.id` is a Postgres integer. */
const MOST_BOT_ID = 2 ** 31 - 1;
/** `bots.declared_capital` is Numeric(18, 2). */
const MOST_CAPITAL = 10 ** 15;

/**
 * The 14 hardened chart patterns read by PATTERN_RECOGNITION.SELECTED_PATTERNS
 * (segnals-test `settings_catalog_annotations.json`).
 * Bearish (7): rising_wedge .. sfp_high. Bullish (7): falling_wedge .. accumulation_range.
 */
export const CHART_PATTERNS = [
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
] as const;

/**
 * Every timeframe spelling the MT5 EA's ExecuteHistory serves
 * (segnals-test `app/services/bot_config_consistency.py`, `MT5_EA_TIMEFRAME_SPELLINGS`).
 */
export const MT5_EA_TIMEFRAMES = new Set([
  "1", "m1", "1m",
  "5", "m5", "5m",
  "15", "m15", "15m",
  "30", "m30", "30m",
  "60", "h1", "1h",
  "240", "h4", "4h",
  "1440", "d1", "d", "1d",
]);

/**
 * Every timeframe spelling Crypto `TradingStrategy.find_pattern_opportunities` resolves to a
 * valid venue OHLCV interval (`segnals-test/template_bots/crypto/core/strategy.py`,
 * `_CANONICAL_MINUTES` / `_normalize_pattern_timeframe`). Spellings outside this set either
 * fall back silently to 1h ("h1", "m15", "d1") or produce unsupported intervals ("90m").
 */
export const CRYPTO_PATTERN_TIMEFRAMES = new Set([
  "1", "1m",
  "3", "3m",
  "5", "5m",
  "15", "15m",
  "30", "30m",
  "60", "1h",
  "120", "2h",
  "240", "4h",
  "360", "6h",
  "720", "12h",
  "1440", "d", "1d",
  "10080", "w", "1w",
]);

/** Exchanges whose trading engines execute `PATTERN_RECOGNITION`. */
export const PATTERN_RECOGNITION_EXCHANGES = new Set(["mt5", "bybit", "phemex"]);

/**
 * The 27 FX currency codes accepted by MT5 NEWS_FILTER.CURRENCIES and NEWS_TRADE.CURRENCIES
 * (segnals-test `template_bots/mt5/mt5/news_filter.py`, `FX_CURRENCIES`).
 */
export const FX_CURRENCIES = [
  "AUD", "BRL", "CAD", "CHF", "CNH", "CNY", "CZK", "DKK", "EUR",
  "GBP", "HKD", "HUF", "ILS", "INR", "JPY", "KRW", "MXN", "NOK",
  "NZD", "PLN", "RUB", "SEK", "SGD", "THB", "TRY", "USD", "ZAR",
] as const;

/**
 * The 16 event types accepted by Crypto (Bybit & Phemex) NEWS_TRADE.EVENT_TYPES
 * (12 AI reader event types + 4 venue announcement classes; `template_bots/crypto/core/news_trade.py`).
 */
export const CRYPTO_NEWS_EVENT_TYPES = [
  "listing",
  "delisting",
  "hack_exploit",
  "regulatory",
  "macro",
  "partnership",
  "token_unlock",
  "etf",
  "maintenance",
  "promotion",
  "market_move",
  "other",
  "listing_spot",
  "listing_perp",
  "delisting_spot",
  "delisting_perp",
] as const;

/** Exchanges whose trading engines execute Multi-Take-Profit (`TRADING_PARAMS.TAKE_PROFIT_TARGETS`). */
export const MULTI_TP_EXCHANGES = new Set(["mt5", "bybit", "phemex"]);

/** Default MT5 swap-cost threshold when enabling `SWAP_FILTER` without specifying `max_swap`. */
export const DEFAULT_MAX_SWAP = -5.0;

/** Multi-TP target count & sum bounds matching backend `multi_tp.py`. */
export const MIN_TAKE_PROFIT_TARGETS = 2;
export const MAX_TAKE_PROFIT_TARGETS = 5;
export const MULTI_TP_SIZE_SUM_TOLERANCE = 0.01;

type DetectedAccountMode = "demo" | "testnet" | "live" | "unknown";

function detectNewsTradeAccountMode(
  bot: BotDetail | undefined,
  engine: "mt5" | "bybit" | "phemex",
): { mode: DetectedAccountMode; label: string; detail: string } {
  const cfg = bot?.config || {};
  const rawBot = bot as Record<string, unknown> | undefined;

  if (engine === "phemex") {
    return {
      mode: "live",
      label: "LIVE (real-money)",
      detail: "Phemex mainnet (Phemex has no demo environment — trades real funds)",
    };
  }

  if (engine === "bybit") {
    const rawNetwork = typeof cfg.NETWORK === "string" ? cfg.NETWORK : "";
    const lower = rawNetwork.toLowerCase();
    if (lower === "demo") {
      return {
        mode: "demo",
        label: "DEMO",
        detail: "Bybit Demo account (NETWORK='demo')",
      };
    }
    if (lower === "testnet") {
      return {
        mode: "testnet",
        label: "TESTNET",
        detail: "Bybit Testnet account (NETWORK='testnet')",
      };
    }
    return {
      mode: "live",
      label: "LIVE (real-money)",
      detail: `Bybit Mainnet account (NETWORK='${rawNetwork || "mainnet (default)"}')`,
    };
  }

  // MT5
  const explicitIsDemo =
    typeof rawBot?.is_demo === "boolean"
      ? rawBot.is_demo
      : typeof cfg.IS_DEMO === "boolean"
        ? cfg.IS_DEMO
        : typeof cfg.is_demo === "boolean"
          ? cfg.is_demo
          : undefined;
  if (explicitIsDemo === true) {
    return { mode: "demo", label: "DEMO", detail: "MT5 Demo account" };
  }
  if (explicitIsDemo === false) {
    return { mode: "live", label: "LIVE (real-money)", detail: "MT5 Live real-money account" };
  }

  const accountType =
    typeof rawBot?.account_type === "string"
      ? rawBot.account_type.trim().toLowerCase()
      : typeof cfg.ACCOUNT_TYPE === "string"
        ? cfg.ACCOUNT_TYPE.trim().toLowerCase()
        : "";
  if (accountType === "demo") {
    return { mode: "demo", label: "DEMO", detail: "MT5 Demo account" };
  }
  if (accountType === "live" || accountType === "real") {
    return { mode: "live", label: "LIVE (real-money)", detail: "MT5 Live real-money account" };
  }

  const mt5Server = typeof cfg.MT5_SERVER === "string" ? cfg.MT5_SERVER.trim() : "";
  if (mt5Server) {
    if (/demo/i.test(mt5Server)) {
      return { mode: "demo", label: "DEMO", detail: `MT5 Demo server (${mt5Server})` };
    }
    if (/live|real/i.test(mt5Server)) {
      return { mode: "live", label: "LIVE (real-money)", detail: `MT5 Live server (${mt5Server})` };
    }
  }

  return {
    mode: "unknown",
    label: "LIVE or DEMO (unverified — treat as LIVE real-money)",
    detail:
      "MT5 account mode could not be determined from bot config alone; verify whether the bound MT5 connection is Demo or Live before confirming",
  };
}

export function validateMultiTpTargets(
  enabled: boolean,
  targets: TakeProfitTarget[] | undefined,
): string | null {
  if (!enabled && (targets === undefined || targets.length === 0)) {
    return null;
  }
  if (!Array.isArray(targets) || targets.length === 0) {
    return (
      `When enabling Multi-Take-Profit, provide at least ${MIN_TAKE_PROFIT_TARGETS} targets ` +
      `(and at most ${MAX_TAKE_PROFIT_TARGETS}) in targets.`
    );
  }
  if (enabled && targets.length < MIN_TAKE_PROFIT_TARGETS) {
    return (
      `Multi-Take-Profit requires at least ${MIN_TAKE_PROFIT_TARGETS} targets when enabled ` +
      `(got ${targets.length}). For a single take-profit, disable multiple_tp_enabled and use TRADING_PARAMS.TAKE_PROFIT_PCT.`
    );
  }
  if (targets.length > MAX_TAKE_PROFIT_TARGETS) {
    return `Multi-Take-Profit supports at most ${MAX_TAKE_PROFIT_TARGETS} targets (got ${targets.length}).`;
  }

  let totalSizePct = 0;
  let prevProfitPct = 0;
  for (let i = 0; i < targets.length; i += 1) {
    const t = targets[i];
    if (!Number.isFinite(t.profit_pct) || t.profit_pct <= 0) {
      return `Target #${i + 1} must have finite profit_pct > 0 (got ${String(t.profit_pct)}).`;
    }
    if (i > 0 && t.profit_pct <= prevProfitPct) {
      return (
        `Targets must have strictly monotonically increasing profit_pct ` +
        `(target #${i + 1} profit_pct=${t.profit_pct}% is not greater than target #${i} profit_pct=${prevProfitPct}%).`
      );
    }
    if (!Number.isFinite(t.size_pct) || t.size_pct <= 0) {
      return `Target #${i + 1} must have finite size_pct > 0 (got ${String(t.size_pct)}).`;
    }
    prevProfitPct = t.profit_pct;
    totalSizePct += t.size_pct;
  }

  if (Math.abs(totalSizePct - 100) > MULTI_TP_SIZE_SUM_TOLERANCE) {
    return `Target size_pct values must sum to 100% (got ${totalSizePct.toFixed(2)}%).`;
  }
  return null;
}

function isSection(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isTruthyFlag(value: unknown): boolean {
  if (typeof value === "boolean") return value;
  if (typeof value === "string") return ["true", "1", "t", "y", "yes"].includes(value.trim().toLowerCase());
  if (typeof value === "number") return value !== 0;
  return false;
}

function toFiniteNumber(value: unknown): number | undefined {
  if (typeof value === "number") return Number.isFinite(value) ? value : undefined;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

export function registerWriteBotTools(server: McpServer, client: SegnalsClient): void {
  // ── segnals_create_bot ✋ ──
  server.tool(
    "segnals_create_bot",
    `Create a new trading bot on Segnals. Requires scope: write:bots.

TWO-STEP CONFIRMATION: Call without confirm (or confirm: false) to preview. Call with confirm: true to execute.
The new bot starts in 'stopped' state — it will NOT start trading automatically.
IMPORTANT: Never ask for or accept exchange API keys/secrets — direct users to ${SEGNALS_LINKS.connectMt5} (MT5) or ${SEGNALS_LINKS.connectCrypto} (Bybit/Phemex).`,
    {
      exchange: z.enum(["bybit", "phemex", "mt5"]).describe("Exchange to create the bot for"),
      confirm: z.boolean().optional().default(false).describe("Set to true to execute after previewing"),
    },
    {
      title: "Create Trading Bot",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    async ({ exchange, confirm }) => {
      try {
        if (!confirm) {
          return ok({
            action: "create_bot",
            preview: `Will create a new trading bot on ${exchange.toUpperCase()}. ` +
              `The bot will start in 'stopped' state and will NOT begin trading automatically. ` +
              `You can configure it with segnals_update_bot after creation.`,
            disclaimer: SAFETY_DISCLAIMER,
            warnings: [],
            instruction: "To proceed, call segnals_create_bot again with confirm: true",
          });
        }

        const result = await client.post<{ msg: string; bot_id: number }>(
          "/bots/create",
          { exchange, client: "mcp" },
        );

        return ok({
          action: "create_bot",
          executed: true,
          bot_id: result.bot_id,
          message: result.msg,
          exchange,
          status: "stopped",
          disclaimer: SAFETY_DISCLAIMER,
          next_steps: [
            `Configure the bot: segnals_update_bot({ bot_id: ${result.bot_id}, config: { ... } })`,
            `Start the bot: segnals_start_bot({ bot_id: ${result.bot_id} })`,
          ],
        });
      } catch (error) {
        return err(error);
      }
    },
  );

  // ── segnals_update_bot ✋ ──
  server.tool(
    "segnals_update_bot",
    `Update a bot's configuration. Requires scope: write:bots.

TWO-STEP CONFIRMATION: Call without confirm to preview changes and see risk warnings. Call with confirm: true to apply.
The config is merged into the stored one, so send only the keys you change, nested as segnals_get_bot shows them, e.g. { TRADING_PARAMS: { LEVERAGE: 5 } }.
The preview reads the bot (scope read:bots) to warn about the config it would hold after the update: martingale/hedge martingale enabled, leverage above 10x, stop-loss missing or 0, grid without basket stop-loss, and news trading with tight HEDGE_SL_PCT (< 0.25%).
For validated configuration of declared capital, chart-pattern trading (PATTERN_RECOGNITION on MT5, Bybit, or Phemex), universal news trading (NEWS_TRADE on MT5, Bybit, or Phemex Demo/Live), MT5 news pause (NEWS_FILTER), MT5 swap cost filter (SWAP_FILTER), or multi-take-profit (TAKE_PROFIT_TARGETS), prefer segnals_set_bot_capital, segnals_set_pattern_recognition, segnals_set_news_trade, segnals_set_news_filter, segnals_set_swap_filter, and segnals_set_multi_tp.
IMPORTANT: Never include exchange API keys/secrets in the config — users enter those in the dashboard.`,
    {
      bot_id: z.number().int().positive().describe("Bot ID to update"),
      name: z.string().optional().describe("New bot name"),
      config: z
        .record(z.string(), z.unknown())
        .optional()
        .describe("Configuration key-value pairs to update"),
      confirm: z.boolean().optional().default(false).describe("Set to true to execute after previewing"),
    },
    {
      title: "Update Bot Configuration",
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: true,
      openWorldHint: false,
    },
    async ({ bot_id, name, config, confirm }) => {
      try {
        if (!confirm) {
          // Check for forbidden keys in config
          const forbiddenKeys = ["API_KEY", "API_SECRET", "api_key", "api_secret", "MT5_PASSWORD"];
          const rejected = Object.keys(config || {}).filter(k => forbiddenKeys.includes(k));
          if (rejected.length > 0) {
            return ok({
              action: "update_bot",
              preview: "REJECTED: Config contains exchange credentials.",
              rejected_keys: rejected,
              instruction: "Never pass exchange API keys or MT5 passwords via MCP. " +
                `Direct the user to ${SEGNALS_LINKS.connectMt5} (MT5) or ${SEGNALS_LINKS.connectCrypto} (Bybit/Phemex).`,
            });
          }

          // Preview: judge the config the bot would hold after this update, not the update
          // alone — an update that leaves STOP_LOSS out has not removed the stop-loss.
          let warnings: string[] = [];
          let warningsBasis = "the bot's stored config with this update applied";
          if (config) {
            try {
              const data = await client.get<{ bot: BotDetail } | BotDetail>(`/bots/${bot_id}`);
              const bot = "bot" in data ? data.bot : data;
              warnings = riskWarnings(mergeConfig(bot.config || {}, config));
            } catch (error) {
              if (isUseFleetPlans(error)) return err(error);
              // Without read:bots the stored config is out of reach: judge what the update names.
              warnings = riskWarnings(config, { missingStopLoss: null });
              warningsBasis = "only the keys in this update (the bot's stored config could not be read)";
            }
          }

          return ok({
            action: "update_bot",
            preview: `Will update bot #${bot_id}` +
              (name ? ` (rename to '${name}')` : "") +
              (config ? ` with ${Object.keys(config).length} config changes` : "") +
              ".",
            changes: {
              ...(name ? { name } : {}),
              ...(config ? { config_keys: Object.keys(config) } : {}),
            },
            warnings,
            ...(config ? { warnings_basis: warningsBasis } : {}),
            instruction: "To proceed, call segnals_update_bot again with confirm: true",
          });
        }

        const body: Record<string, unknown> = { client: "mcp" };
        if (name) body.name = name;
        if (config) body.config = config;

        const result = await client.put<{ msg: string }>(
          `/bots/${bot_id}`,
          body,
        );

        return ok({
          action: "update_bot",
          executed: true,
          bot_id,
          message: result.msg,
        });
      } catch (error) {
        return err(error);
      }
    },
  );

  // ── segnals_start_bot ✋ ──
  server.tool(
    "segnals_start_bot",
    `Start a trading bot. Requires scope: control:bots.

TWO-STEP CONFIRMATION: Call without confirm to preview. Call with confirm: true to start.
COLD-START NOTE: Starting a bot takes a few minutes. The status will show 'starting' → 'warming_up' → 'running'. This is normal behavior.
IMPORTANT: The bot must have exchange credentials configured in the dashboard before starting.`,
    {
      bot_id: z.number().int().positive().describe("Bot ID to start"),
      confirm: z.boolean().optional().default(false).describe("Set to true to execute after previewing"),
    },
    {
      title: "Start Trading Bot",
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: true,
      openWorldHint: false,
    },
    async ({ bot_id, confirm }) => {
      try {
        if (!confirm) {
          return ok({
            action: "start_bot",
            preview: `Will start bot #${bot_id}. ` +
              "IMPORTANT: Starting can take a few minutes. The bot status will progress through " +
              "'starting' → 'warming_up' → 'running'. This cold-start behavior is normal. " +
              "Make sure the bot has exchange credentials configured via " +
              `${SEGNALS_LINKS.connectMt5} (MT5) or ${SEGNALS_LINKS.connectCrypto} (Bybit/Phemex) before starting.`,
            disclaimer: SAFETY_DISCLAIMER,
            warnings: [],
            instruction: "To proceed, call segnals_start_bot again with confirm: true",
          });
        }

        const result = await client.post<{ status: string; msg?: string }>(
          `/bots/${bot_id}/control`,
          { action: "start", client: "mcp" },
        );

        return ok({
          action: "start_bot",
          executed: true,
          bot_id,
          status: result.status,
          message: result.msg || `Bot #${bot_id} is now starting.`,
          disclaimer: SAFETY_DISCLAIMER,
          note: "The bot will progress: 'starting' → 'warming_up' → 'running'. " +
            "Use segnals_get_bot to check status.",
        });
      } catch (error) {
        return err(error);
      }
    },
  );

  // ── segnals_stop_bot (no confirmation needed — safe action) ──
  server.tool(
    "segnals_stop_bot",
    `Stop a running trading bot. Requires scope: control:bots.

This is a safe action — no confirmation required. The bot will stop trading but its configuration is preserved.`,
    {
      bot_id: z.number().int().positive().describe("Bot ID to stop"),
    },
    {
      title: "Stop Trading Bot",
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: true,
      openWorldHint: false,
    },
    async ({ bot_id }) => {
      try {
        const result = await client.post<{ status: string; msg?: string }>(
          `/bots/${bot_id}/control`,
          { action: "stop", client: "mcp" },
        );

        return ok({
          action: "stop_bot",
          executed: true,
          bot_id,
          status: result.status,
          message: result.msg || `Bot #${bot_id} has been stopped.`,
        });
      } catch (error) {
        return err(error);
      }
    },
  );

  // ── segnals_restart_bot ✋ ──
  server.tool(
    "segnals_restart_bot",
    `Restart a trading bot. Requires scope: control:bots.

TWO-STEP CONFIRMATION: Call without confirm to preview. Call with confirm: true to restart.
NOTE: Restarting resets the bot's loss streaks and goes through the cold-start cycle.`,
    {
      bot_id: z.number().int().positive().describe("Bot ID to restart"),
      confirm: z.boolean().optional().default(false).describe("Set to true to execute after previewing"),
    },
    {
      title: "Restart Trading Bot",
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: false,
    },
    async ({ bot_id, confirm }) => {
      try {
        if (!confirm) {
          return ok({
            action: "restart_bot",
            preview: `Will restart bot #${bot_id}. ` +
              "This stops the bot, resets loss streaks, and starts it again. " +
              "The bot will go through the cold-start cycle " +
              "('stopping' → 'stopped' → 'starting' → 'warming_up' → 'running').",
            warnings: ["Loss streaks will be reset to 0."],
            instruction: "To proceed, call segnals_restart_bot again with confirm: true",
          });
        }

        const result = await client.post<{ status: string; msg?: string }>(
          `/bots/${bot_id}/control`,
          { action: "restart", client: "mcp" },
        );

        return ok({
          action: "restart_bot",
          executed: true,
          bot_id,
          status: result.status,
          message: result.msg || `Bot #${bot_id} is restarting.`,
          note: "The bot will go through the cold-start cycle. Check status with segnals_get_bot.",
        });
      } catch (error) {
        return err(error);
      }
    },
  );

  // ── segnals_delete_bot ✋ ──
  server.tool(
    "segnals_delete_bot",
    `Permanently delete a trading bot. Requires scope: write:bots.

TWO-STEP CONFIRMATION: Call without confirm to preview. Call with confirm: true to delete.
WARNING: This action is PERMANENT and cannot be undone. The bot must be stopped first.`,
    {
      bot_id: z.number().int().positive().describe("Bot ID to delete"),
      confirm: z.boolean().optional().default(false).describe("Set to true to execute after previewing"),
    },
    {
      title: "Delete Trading Bot",
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: false,
    },
    async ({ bot_id, confirm }) => {
      try {
        if (!confirm) {
          // Fetch bot info to show in preview
          let botName = `Bot #${bot_id}`;
          try {
            const botInfo = await client.get<{ bot: { name: string; exchange: string; status: string } }>(
              `/bots/${bot_id}`,
            );
            botName = `'${botInfo.bot.name}' (${botInfo.bot.exchange}, ${botInfo.bot.status})`;
          } catch (error) {
            if (isUseFleetPlans(error)) return err(error);
            // If we can't fetch info, still show the preview with just the ID
          }

          return ok({
            action: "delete_bot",
            preview: `Will PERMANENTLY delete ${botName}. ` +
              "This cannot be undone. All configuration, logs, and trade history " +
              "associated with this bot will be removed. " +
              "The bot must be stopped before deletion.",
            warnings: ["⚠️ THIS ACTION IS PERMANENT AND CANNOT BE UNDONE."],
            instruction: "To proceed, call segnals_delete_bot again with confirm: true",
          });
        }

        const result = await client.del<{ msg: string }>(`/bots/${bot_id}`);

        return ok({
          action: "delete_bot",
          executed: true,
          bot_id,
          message: result.msg,
        });
      } catch (error) {
        return err(error);
      }
    },
  );

  // ── segnals_set_bot_capital ✋ ──
  server.tool(
    "segnals_set_bot_capital",
    `Declare the trading capital for a bot (PATCH /bots/<id>/capital). Requires scope: write:bots.

TWO-STEP CONFIRMATION: Call without confirm (or confirm: false) to preview. Call with confirm: true to apply.
Appends to the bot's capital history (preserving earlier ROI denominators), confirms capital for setup, and arms cycle profit/loss guards.
The capital must be > 0 and at least the bot's 2x max-drawdown floor (required_minimum in USD; 1,000 USC = $10).
Currency: USD or USC (for MT5 cent accounts) on MT5; USD, USDT, or USDC on Bybit/Phemex. Omit currency to inherit the bot's/account's currency (e.g. USC on a cent account).
Master keys declare capital through segnals_plan_fleet (capital / capital_currency on create/update items); calling this tool with a master key returns use_fleet_plans.`,
    {
      bot_id: z.number().int().positive().max(MOST_BOT_ID).describe("Bot ID to declare capital for"),
      capital: z
        .number()
        .finite()
        .positive()
        .max(MOST_CAPITAL)
        .describe("Declared trading capital (> 0 and >= the bot's drawdown floor)"),
      currency: z
        .enum(CAPITAL_CURRENCIES)
        .optional()
        .describe(
          "Currency code: USD or USC (MT5 cent accounts) on MT5; USD, USDT, or USDC on Bybit/Phemex. " +
            "Omit to inherit the bot's/account's currency.",
        ),
      note: z
        .string()
        .trim()
        .min(1)
        .max(200)
        .optional()
        .describe("Optional note recorded in the bot's capital history (max 200 chars)"),
      confirm: z.boolean().optional().default(false).describe("Set to true to execute after previewing"),
    },
    {
      title: "Set Bot Declared Capital",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    async ({ bot_id, capital, currency, note, confirm }) => {
      try {
        if (!confirm) {
          let currentCapital: number | null | undefined;
          let currentCurrency: string | null | undefined;
          let saveCurrency: string | undefined;
          let requiredMinimum: number | undefined;
          const warnings: string[] = [];

          try {
            const info = await client.get<Record<string, unknown>>(`/bots/${bot_id}/capital`);
            currentCapital = typeof info.capital === "number" ? info.capital : null;
            currentCurrency = typeof info.currency === "string" ? info.currency : null;
            saveCurrency = typeof info.save_currency === "string" ? info.save_currency : undefined;
            requiredMinimum = typeof info.required_minimum === "number" ? info.required_minimum : undefined;
            const effectiveCurrency = currency ?? saveCurrency ?? "USD";
            const capitalUsd = effectiveCurrency === "USC" ? capital / 100 : capital;
            if (requiredMinimum !== undefined && capitalUsd < requiredMinimum) {
              warnings.push(
                `⚠️ Proposed capital (${capital} ${effectiveCurrency} = $${capitalUsd.toFixed(2)} USD) is below the ` +
                  `2x drawdown floor ($${requiredMinimum.toFixed(2)} USD). The API will refuse it.`,
              );
            }
          } catch (error) {
            if (isUseFleetPlans(error)) return err(error);
          }

          const effectiveCurrency = currency ?? saveCurrency;
          return ok({
            action: "set_bot_capital",
            preview:
              `Will declare trading capital of ${capital}` +
              (effectiveCurrency ? ` ${effectiveCurrency}` : " (using bot/account default currency)") +
              ` for bot #${bot_id}` +
              (currentCapital !== undefined
                ? ` (currently ${currentCapital === null ? "unset" : `${currentCapital}${currentCurrency ? ` ${currentCurrency}` : ""}`})`
                : "") +
              ". This appends to capital history and arms cycle profit/loss guards.",
            bot_id,
            capital,
            ...(effectiveCurrency ? { currency: effectiveCurrency } : {}),
            ...(note ? { note } : {}),
            ...(requiredMinimum !== undefined ? { required_minimum_usd: requiredMinimum } : {}),
            warnings,
            instruction: "To proceed, call segnals_set_bot_capital again with confirm: true",
          });
        }

        const body: Record<string, unknown> = { capital };
        if (currency !== undefined) body.currency = currency;
        if (note !== undefined) body.note = note;

        const result = await client.patch<{
          msg: string;
          capital: number;
          currency: string;
          required_minimum: number;
        }>(`/bots/${bot_id}/capital`, body);

        return ok({
          action: "set_bot_capital",
          executed: true,
          bot_id,
          capital: result.capital,
          currency: result.currency,
          required_minimum: result.required_minimum,
          message: result.msg,
        });
      } catch (error) {
        return err(error);
      }
    },
  );

  // ── segnals_set_pattern_recognition ✋ ──
  server.tool(
    "segnals_set_pattern_recognition",
    `Configure chart-pattern entry selection (PATTERN_RECOGNITION) on an MT5, Bybit, or Phemex bot. Requires scope: write:bots (and read:bots to verify the bot's exchange and stored config).

TWO-STEP CONFIRMATION: Call without confirm (or confirm: false) to preview. Call with confirm: true to apply.
SUPPORTED EXCHANGES: Executes live on MT5, Bybit, and Phemex bots (unsupported or unreadable exchanges fail closed and nothing is written).
Hardened 14 patterns (selected_patterns):
- Bearish (7): rising_wedge, parabolic_blowoff, distribution_range, bear_flag, head_and_shoulders, ascending_channel, sfp_high
- Bullish (7): falling_wedge, inverse_head_and_shoulders, double_bottom, cup_and_handle, bull_flag, ascending_triangle, accumulation_range
Shared engine-read keys: ENABLED, SELECTED_PATTERNS, MINIMUM_CONFIDENCE, TIMEFRAME, LOOKBACK_PERIODS, PATTERN_RECENCY_CANDLES, LOOKBACK_HOURS.
Crypto-only optional key: PATTERN_SCAN_MIN_INTERVAL_S (websocket ticker loop scan throttle in seconds; 0 disables throttling; default 60).
NOTE: PATTERN_RECOGNITION.SELECTION_MODE is NOT read by either the MT5 or Crypto engine and is never written by this tool.`,
    {
      bot_id: z.number().int().positive().max(MOST_BOT_ID).describe("Bot ID to configure"),
      enabled: z
        .boolean()
        .describe("Enable or disable PATTERN_RECOGNITION (when on with selected_patterns, replaces the price-change scan)"),
      selected_patterns: z
        .array(z.enum(CHART_PATTERNS))
        .min(1)
        .optional()
        .describe("One or more of the 14 hardened chart patterns to scan for (PATTERN_RECOGNITION.SELECTED_PATTERNS)"),
      minimum_confidence: z
        .number()
        .finite()
        .min(0)
        .max(100)
        .optional()
        .describe("Minimum detector confidence in percent, 0–100 (default 70; PATTERN_RECOGNITION.MINIMUM_CONFIDENCE)"),
      timeframe: z
        .string()
        .trim()
        .min(1)
        .max(16)
        .optional()
        .describe(
          "Candle timeframe (PATTERN_RECOGNITION.TIMEFRAME). MT5 EA spellings: 1/m1/1m, 5/m5/5m, 15/m15/15m, 30/m30/30m, 60/h1/1h, 240/h4/4h, 1440/d1/d/1d. Crypto (Bybit/Phemex) spellings: 1/1m, 3/3m, 5/5m, 15/15m, 30/30m, 60/1h, 120/2h, 240/4h, 360/6h, 720/12h, 1440/d/1d, 10080/w/1w.",
        ),
      lookback_periods: z
        .number()
        .int()
        .min(1)
        .max(500)
        .optional()
        .describe("Candles the pattern detector looks back over (default 50; PATTERN_RECOGNITION.LOOKBACK_PERIODS)"),
      pattern_recency_candles: z
        .number()
        .int()
        .min(0)
        .max(100)
        .optional()
        .describe("Pattern counts only if completed within this many latest candles (default 2; PATTERN_RECOGNITION.PATTERN_RECENCY_CANDLES)"),
      lookback_hours: z
        .number()
        .finite()
        .positive()
        .max(720)
        .optional()
        .describe("Hours of history the pattern scan reads (default 8; PATTERN_RECOGNITION.LOOKBACK_HOURS)"),
      pattern_scan_min_interval_s: z
        .number()
        .finite()
        .min(0)
        .max(3600)
        .optional()
        .describe(
          "Crypto only (Bybit/Phemex): minimum seconds between OHLCV pattern scans in the websocket ticker loop (0 disables throttling, default 60; PATTERN_RECOGNITION.PATTERN_SCAN_MIN_INTERVAL_S)",
        ),
      confirm: z.boolean().optional().default(false).describe("Set to true to execute after previewing"),
    },
    {
      title: "Configure Pattern Recognition",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    async ({
      bot_id,
      enabled,
      selected_patterns,
      minimum_confidence,
      timeframe,
      lookback_periods,
      pattern_recency_candles,
      lookback_hours,
      pattern_scan_min_interval_s,
      confirm,
    }) => {
      try {
        const block: Record<string, unknown> = { ENABLED: enabled };
        if (selected_patterns !== undefined) {
          block.SELECTED_PATTERNS = [...new Set(selected_patterns)];
        }
        if (minimum_confidence !== undefined) block.MINIMUM_CONFIDENCE = minimum_confidence;
        if (timeframe !== undefined) block.TIMEFRAME = timeframe;
        if (lookback_periods !== undefined) block.LOOKBACK_PERIODS = lookback_periods;
        if (pattern_recency_candles !== undefined) block.PATTERN_RECENCY_CANDLES = pattern_recency_candles;
        if (lookback_hours !== undefined) block.LOOKBACK_HOURS = lookback_hours;
        if (pattern_scan_min_interval_s !== undefined) {
          block.PATTERN_SCAN_MIN_INTERVAL_S = pattern_scan_min_interval_s;
        }

        const config = { PATTERN_RECOGNITION: block };

        // Inspect stored bot first (fail-closed if unreadable or on an unsupported exchange).
        let bot: BotDetail;
        try {
          const data = await client.get<{ bot: BotDetail } | BotDetail>(`/bots/${bot_id}`);
          bot = "bot" in data ? data.bot : data;
        } catch (error) {
          if (isUseFleetPlans(error) || error instanceof SegnalsApiError) return err(error);
          return err(
            new Error(
              `Nothing was written. Could not verify bot #${bot_id}'s exchange before configuring PATTERN_RECOGNITION ` +
                `(${error instanceof Error ? error.message : String(error)}).`,
            ),
          );
        }

        const exchange = typeof bot?.exchange === "string" ? bot.exchange.trim().toLowerCase() : "";
        if (!PATTERN_RECOGNITION_EXCHANGES.has(exchange)) {
          return err(
            new Error(
              `Nothing was written. Bot #${bot_id} is on unsupported exchange '${bot?.exchange || "unknown"}'. ` +
                "PATTERN_RECOGNITION is supported only on mt5, bybit, and phemex bots.",
            ),
          );
        }

        if (exchange === "mt5" && pattern_scan_min_interval_s !== undefined) {
          return err(
            new Error(
              "Nothing was written. pattern_scan_min_interval_s (PATTERN_RECOGNITION.PATTERN_SCAN_MIN_INTERVAL_S) " +
                "is a Crypto-only setting and is not valid on MT5 bots.",
            ),
          );
        }

        if (timeframe !== undefined) {
          const normalizedTf = timeframe.trim().toLowerCase();
          if (exchange === "mt5" && !MT5_EA_TIMEFRAMES.has(normalizedTf)) {
            return err(
              new Error(
                `Nothing was written. '${timeframe}' is not a valid MT5 EA timeframe for PATTERN_RECOGNITION.TIMEFRAME. ` +
                  "Use one of: 1m/m1/1, 5m/m5/5, 15m/m15/15, 30m/m30/30, 1h/h1/60, 4h/h4/240, 1d/d1/d/1440.",
              ),
            );
          }
          if ((exchange === "bybit" || exchange === "phemex") && !CRYPTO_PATTERN_TIMEFRAMES.has(normalizedTf)) {
            return err(
              new Error(
                `Nothing was written. '${timeframe}' is not a valid Crypto timeframe for PATTERN_RECOGNITION.TIMEFRAME on ${exchange.toUpperCase()}. ` +
                  "Use one of: 1/1m, 3/3m, 5/5m, 15/15m, 30/30m, 60/1h, 120/2h, 240/4h, 360/6h, 720/12h, 1440/d/1d, 10080/w/1w.",
              ),
            );
          }
        }

        const warnings: string[] = [];
        if (enabled) {
          const storedPatterns = isSection(bot?.config?.PATTERN_RECOGNITION)
            ? bot.config.PATTERN_RECOGNITION.SELECTED_PATTERNS
            : undefined;
          const hasStored = Array.isArray(storedPatterns) && storedPatterns.length > 0;
          if (selected_patterns === undefined && !hasStored) {
            warnings.push(
              "⚠️ No selected_patterns supplied (and none detected in stored config): the engine scans no patterns " +
                "until at least one pattern is selected in PATTERN_RECOGNITION.SELECTED_PATTERNS.",
            );
          }
        }

        if (!confirm) {
          return ok({
            action: "set_pattern_recognition",
            preview:
              `Will ${enabled ? "enable" : "disable"} PATTERN_RECOGNITION on bot #${bot_id} (${exchange.toUpperCase()})` +
              (selected_patterns ? ` with ${block.SELECTED_PATTERNS instanceof Array ? block.SELECTED_PATTERNS.length : 0} pattern(s)` : "") +
              ". Note: SELECTION_MODE is unused by the engine and is not written.",
            written: config,
            warnings,
            instruction: "To proceed, call segnals_set_pattern_recognition again with confirm: true",
          });
        }

        const result = await client.put<{ msg: string; warning?: string }>(`/bots/${bot_id}`, {
          config,
          client: "mcp",
        });

        return ok({
          action: "set_pattern_recognition",
          executed: true,
          bot_id,
          written: config,
          warnings,
          message: result.msg,
          ...(result.warning ? { warning: result.warning } : {}),
          note: "If the bot is running, restart it to be sure the pattern configuration is applied.",
        });
      } catch (error) {
        return err(error);
      }
    },
  );

  // ── segnals_set_news_trade ✋ ──
  server.tool(
    "segnals_set_news_trade",
    `Configure universal news trading (NEWS_TRADE) on an MT5, Bybit, or Phemex bot (Demo and Live accounts). Requires scope: write:bots.

TWO-STEP CONFIRMATION: Call without confirm (or confirm: false) to preview — the preview explicitly states whether the target bot is Demo or Live (real-money risk disclosure). Call with confirm: true to apply.
SUPPORTED VENUES: MT5 (Demo & Live), Bybit (demo, testnet, mainnet), and Phemex (mainnet). Protected real-money accounts remain refused on staging/unidentified deployments.
PREREQUISITES (enforced by backend): HEDGE_MODE must be on, martingale (MARTINGALE.ENABLED and HEDGE_MARTINGALE_ENABLED) must be off, and on MT5 the news pause (NEWS_FILTER) must be off. While NEWS_TRADE is enabled, the bot opens news hedge-pair entries ONLY.
- engine="mt5" (ForexFactory economic calendar): accepts impact (high/medium/low/holiday), currencies (up to 20 FX codes; [] = from symbol), entry_delay_seconds (0–300, default 0), entry_window_seconds (15–600, default 120), max_spread_pct (0.001–2.0, default 0.10), time_exit_minutes (1–240, default 30).
- engine="bybit" | "phemex" (crypto news intake): accepts event_types (12 AI types + 4 venue listing/delisting classes), max_age_seconds (30–900, default 180), time_exit_minutes (1–240, default 60), min_confidence (0–1, default 0.7).`,
    {
      bot_id: z.number().int().positive().max(MOST_BOT_ID).describe("Bot ID to configure"),
      engine: z
        .enum(["mt5", "bybit", "phemex"])
        .describe('Engine for NEWS_TRADE: "mt5", "bybit", or "phemex" (Demo and Live accounts supported)'),
      enabled: z
        .boolean()
        .describe("Enable or disable NEWS_TRADE.ENABLED (Demo and Live accounts supported)"),
      // MT5-only fields
      impact: z
        .array(z.enum(NEWS_IMPACTS))
        .min(1)
        .optional()
        .describe('MT5 only: event impacts that trigger entry ("high", "medium", "low", "holiday"; default ["high"])'),
      currencies: z
        .array(z.enum(FX_CURRENCIES))
        .max(20)
        .optional()
        .describe("MT5 only: up to 20 FX currency codes whose events trigger; pass [] to derive from each traded symbol"),
      entry_delay_seconds: z
        .number()
        .int()
        .min(0)
        .max(300)
        .optional()
        .describe("MT5 only: seconds after release before entry window opens (0–300, default 0)"),
      entry_window_seconds: z
        .number()
        .int()
        .min(15)
        .max(600)
        .optional()
        .describe("MT5 only: seconds the entry window stays open (15–600, default 120)"),
      max_spread_pct: z
        .number()
        .finite()
        .min(0.001)
        .max(2.0)
        .optional()
        .describe("MT5 only: widest spread in percent of price at which a news entry is sent (0.001–2.0, default 0.10)"),
      // Crypto-only fields (Bybit & Phemex)
      event_types: z
        .array(z.enum(CRYPTO_NEWS_EVENT_TYPES))
        .min(1)
        .optional()
        .describe("Bybit/Phemex only: labelled event types that trigger an entry (12 AI types + 4 venue listing/delisting classes)"),
      max_age_seconds: z
        .number()
        .int()
        .min(30)
        .max(900)
        .optional()
        .describe("Bybit/Phemex only: oldest an event may be in seconds since publication (30–900, default 180)"),
      min_confidence: z
        .number()
        .finite()
        .min(0)
        .max(1)
        .optional()
        .describe("Bybit/Phemex only: minimum AI label confidence 0–1 (default 0.7)"),
      // Shared
      time_exit_minutes: z
        .number()
        .int()
        .min(1)
        .max(240)
        .optional()
        .describe("Minutes after entry to close open news positions (1–240; default 30 on MT5, 60 on Bybit/Phemex)"),
      confirm: z.boolean().optional().default(false).describe("Set to true to execute after previewing"),
    },
    {
      title: "Configure News Trading",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    async ({
      bot_id,
      engine,
      enabled,
      impact,
      currencies,
      entry_delay_seconds,
      entry_window_seconds,
      max_spread_pct,
      event_types,
      max_age_seconds,
      min_confidence,
      time_exit_minutes,
      confirm,
    }) => {
      try {
        // Refuse cross-engine fields before calling the API.
        const mt5OnlyProvided = [
          impact !== undefined ? "impact" : null,
          currencies !== undefined ? "currencies" : null,
          entry_delay_seconds !== undefined ? "entry_delay_seconds" : null,
          entry_window_seconds !== undefined ? "entry_window_seconds" : null,
          max_spread_pct !== undefined ? "max_spread_pct" : null,
        ].filter((k): k is string => k !== null);
        const cryptoOnlyProvided = [
          event_types !== undefined ? "event_types" : null,
          max_age_seconds !== undefined ? "max_age_seconds" : null,
          min_confidence !== undefined ? "min_confidence" : null,
        ].filter((k): k is string => k !== null);

        if (engine === "mt5" && cryptoOnlyProvided.length > 0) {
          return err(
            new Error(
              `Nothing was written. ${cryptoOnlyProvided.join(", ")} are Crypto (Bybit/Phemex) NEWS_TRADE settings and are not valid for engine="mt5".`,
            ),
          );
        }
        if ((engine === "bybit" || engine === "phemex") && mt5OnlyProvided.length > 0) {
          return err(
            new Error(
              `Nothing was written. ${mt5OnlyProvided.join(", ")} are MT5 NEWS_TRADE settings and are not valid for engine="${engine}".`,
            ),
          );
        }

        const block: Record<string, unknown> = { ENABLED: enabled };
        if (engine === "mt5") {
          if (impact !== undefined) block.IMPACT = [...new Set(impact)];
          if (currencies !== undefined) block.CURRENCIES = [...new Set(currencies)];
          if (entry_delay_seconds !== undefined) block.ENTRY_DELAY_SECONDS = entry_delay_seconds;
          if (entry_window_seconds !== undefined) block.ENTRY_WINDOW_SECONDS = entry_window_seconds;
          if (max_spread_pct !== undefined) block.MAX_SPREAD_PCT = max_spread_pct;
          if (time_exit_minutes !== undefined) block.TIME_EXIT_MINUTES = time_exit_minutes;
        } else {
          if (event_types !== undefined) block.EVENT_TYPES = [...new Set(event_types)];
          if (max_age_seconds !== undefined) block.MAX_AGE_SECONDS = max_age_seconds;
          if (min_confidence !== undefined) block.MIN_CONFIDENCE = min_confidence;
          if (time_exit_minutes !== undefined) block.TIME_EXIT_MINUTES = time_exit_minutes;
        }

        const config = { NEWS_TRADE: block };

        if (!confirm) {
          const warnings: string[] = [];

          let bot: BotDetail | undefined;
          try {
            const data = await client.get<{ bot: BotDetail } | BotDetail>(`/bots/${bot_id}`);
            bot = "bot" in data ? data.bot : data;
          } catch (error) {
            if (isUseFleetPlans(error)) return err(error);
          }

          const accountInfo = detectNewsTradeAccountMode(bot, engine);

          if (enabled && accountInfo.mode !== "demo" && accountInfo.mode !== "testnet") {
            warnings.push(
              `⚠️ REAL-MONEY RISK DISCLOSURE (${accountInfo.label}): ${accountInfo.detail}. ` +
                "Enabling NEWS_TRADE will open automated news hedge-pair positions on this bot; " +
                "news releases can cause sharp volatility, spread widening, and slippage beyond planned stop distances.",
            );
          }

          if (bot && enabled) {
            const storedExchange = bot.exchange.toLowerCase();
            if (storedExchange !== engine) {
              warnings.push(
                `⚠️ Bot #${bot_id} is on ${storedExchange.toUpperCase()}, not ${engine.toUpperCase()}. ` +
                  "Pass the matching engine (mt5, bybit, or phemex).",
              );
            }
            const storedCfg = bot.config || {};
            if (!isTruthyFlag(storedCfg.HEDGE_MODE)) {
              warnings.push(
                "⚠️ HEDGE_MODE is off on this bot. The backend will refuse enabling NEWS_TRADE until HEDGE_MODE is enabled.",
              );
            }
            const martingaleOn =
              (isSection(storedCfg.MARTINGALE) && isTruthyFlag(storedCfg.MARTINGALE.ENABLED)) ||
              isTruthyFlag(storedCfg.HEDGE_MARTINGALE_ENABLED);
            if (martingaleOn) {
              warnings.push(
                "⚠️ Martingale is enabled on this bot. The backend refuses enabling NEWS_TRADE while MARTINGALE.ENABLED or HEDGE_MARTINGALE_ENABLED is on.",
              );
            }
            if (engine === "mt5" && isSection(storedCfg.NEWS_FILTER) && isTruthyFlag(storedCfg.NEWS_FILTER.ENABLED)) {
              warnings.push(
                "⚠️ NEWS_FILTER (news pause) is enabled on this bot. The backend refuses enabling MT5 NEWS_TRADE while NEWS_FILTER is on.",
              );
            }
            const hedgeSl = toFiniteNumber(storedCfg.HEDGE_SL_PCT);
            if (hedgeSl !== undefined && hedgeSl < 0.25) {
              warnings.push(
                `⚠️ HEDGE_SL_PCT is ${hedgeSl}% (< 0.25%): tight stops around news releases can experience slippage beyond planned risk.`,
              );
            }
          }

          return ok({
            action: "set_news_trade",
            account_mode: accountInfo.mode,
            account_mode_label: accountInfo.label,
            preview:
              `Will ${enabled ? "enable" : "disable"} ${engine.toUpperCase()} NEWS_TRADE on bot #${bot_id} ` +
              `[${accountInfo.label} — ${accountInfo.detail}]. ` +
              (enabled ? "While enabled, the bot opens news hedge-pair entries only." : ""),
            written: config,
            warnings,
            disclaimer: SAFETY_DISCLAIMER,
            instruction: "To proceed, call segnals_set_news_trade again with confirm: true",
          });
        }

        const result = await client.put<{ msg: string; warning?: string }>(`/bots/${bot_id}`, {
          config,
          client: "mcp",
        });

        return ok({
          action: "set_news_trade",
          executed: true,
          bot_id,
          engine,
          written: config,
          message: result.msg,
          ...(result.warning ? { warning: result.warning } : {}),
          disclaimer: SAFETY_DISCLAIMER,
          note: "If the bot is running, restart it to be sure the news-trade configuration is applied.",
        });
      } catch (error) {
        return err(error);
      }
    },
  );

  // ── segnals_set_news_filter (no confirmation — risk-reducing MT5 news pause) ──
  server.tool(
    "segnals_set_news_filter",
    `Configure the MT5 economic-calendar news pause (NEWS_FILTER) on a bot. Requires scope: write:bots.

No confirmation required: pausing fresh entries around scheduled economic-calendar releases only reduces entry exposure; open positions, stops, trailing, break-even, and protections continue normally.
MT5 ONLY: Crypto engines (Bybit/Phemex) do not read NEWS_FILTER and trade through news (the backend emits a warning if enabled on a non-MT5 bot).
Cannot be enabled on the same MT5 bot as NEWS_TRADE.ENABLED (contradictory).
Writes NEWS_FILTER.{ENABLED, IMPACT, MINUTES_BEFORE, MINUTES_AFTER, CURRENCIES}.`,
    {
      bot_id: z.number().int().positive().max(MOST_BOT_ID).describe("MT5 Bot ID to configure"),
      enabled: z.boolean().describe("Switch the MT5 news pause on or off (NEWS_FILTER.ENABLED)"),
      impact: z
        .array(z.enum(NEWS_IMPACTS))
        .min(1)
        .optional()
        .describe('Event impacts that pause entries: "high", "medium", "low", "holiday" (default ["high"])'),
      minutes_before: z
        .number()
        .int()
        .min(0)
        .max(120)
        .optional()
        .describe("Minutes before an event the pause starts (0–120, default 15)"),
      minutes_after: z
        .number()
        .int()
        .min(0)
        .max(120)
        .optional()
        .describe("Minutes after an event the pause lasts (0–120, default 15)"),
      currencies: z
        .array(z.enum(FX_CURRENCIES))
        .max(20)
        .optional()
        .describe("Up to 20 FX currency codes whose events pause entries; pass [] to derive from each traded symbol"),
    },
    {
      title: "Configure MT5 News Pause",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    async ({ bot_id, enabled, impact, minutes_before, minutes_after, currencies }) => {
      try {
        const block: Record<string, unknown> = { ENABLED: enabled };
        if (impact !== undefined) block.IMPACT = [...new Set(impact)];
        if (minutes_before !== undefined) block.MINUTES_BEFORE = minutes_before;
        if (minutes_after !== undefined) block.MINUTES_AFTER = minutes_after;
        if (currencies !== undefined) block.CURRENCIES = [...new Set(currencies)];

        const config = { NEWS_FILTER: block };

        const result = await client.put<{ msg: string; warning?: string }>(`/bots/${bot_id}`, {
          config,
          client: "mcp",
        });

        return ok({
          action: "set_news_filter",
          executed: true,
          bot_id,
          written: config,
          message: result.msg,
          ...(result.warning ? { warning: result.warning } : {}),
          note: "If the bot is running, restart it to be sure the news-pause settings are applied.",
        });
      } catch (error) {
        return err(error);
      }
    },
  );

  // ── segnals_set_swap_filter (no confirmation — risk-reducing MT5 overnight swap cost filter) ──
  server.tool(
    "segnals_set_swap_filter",
    `Configure the MT5 overnight swap cost filter (SWAP_FILTER) on an MT5 bot. Requires scope: write:bots.

No confirmation required: filtering out entries whose broker overnight swap rate is worse (lower) than MAX_SWAP only reduces cost/carry exposure; open positions, stops, trailing, break-even, and protections continue normally.
MT5 ONLY: Refuses non-MT5 bots when exchange is readable; Crypto engines (Bybit/Phemex) do not read SWAP_FILTER.
Writes SWAP_FILTER: { ENABLED: boolean, MAX_SWAP: number } (max_swap must be finite and <= 0; default -5.0 in the broker's swap unit).`,
    {
      bot_id: z.number().int().positive().max(MOST_BOT_ID).describe("MT5 Bot ID to configure"),
      enabled: z.boolean().describe("Enable or disable the MT5 overnight swap cost filter (SWAP_FILTER.ENABLED)"),
      max_swap: z
        .number()
        .finite()
        .max(0)
        .optional()
        .describe(
          "Lowest overnight swap rate allowed in the broker's swap unit (must be finite and <= 0; default -5.0). " +
            "Entries whose side has a swap lower (more negative) than max_swap are rejected.",
        ),
    },
    {
      title: "Configure MT5 Swap Cost Filter",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    async ({ bot_id, enabled, max_swap }) => {
      try {
        if (max_swap !== undefined && (!Number.isFinite(max_swap) || max_swap > 0)) {
          return err(
            new Error(
              `Nothing was written. max_swap must be a finite number <= 0 (got ${String(max_swap)}).`,
            ),
          );
        }

        // Best-effort exchange verification when read:bots is available; refuse non-MT5 bots cleanly.
        try {
          const data = await client.get<{ bot: BotDetail } | BotDetail>(`/bots/${bot_id}`);
          const bot = "bot" in data ? data.bot : data;
          const exchange = typeof bot?.exchange === "string" ? bot.exchange.trim().toLowerCase() : "";
          if (exchange && exchange !== "mt5") {
            return err(
              new Error(
                `Nothing was written. Bot #${bot_id} is on ${exchange.toUpperCase()}; SWAP_FILTER is MT5-only.`,
              ),
            );
          }
        } catch (error) {
          if (isUseFleetPlans(error)) return err(error);
          // Proceed if read:bots is not granted or bot lookup is unavailable; PUT /bots/<id> handles auth.
        }

        const block: Record<string, unknown> = { ENABLED: enabled };
        if (max_swap !== undefined) {
          block.MAX_SWAP = max_swap;
        } else if (enabled) {
          block.MAX_SWAP = DEFAULT_MAX_SWAP;
        }

        const config = { SWAP_FILTER: block };

        const result = await client.put<{ msg: string; warning?: string }>(`/bots/${bot_id}`, {
          config,
          client: "mcp",
        });

        return ok({
          action: "set_swap_filter",
          executed: true,
          bot_id,
          written: config,
          message: result.msg,
          ...(result.warning ? { warning: result.warning } : {}),
          note: "If the bot is running, restart it to be sure the swap filter settings are applied.",
        });
      } catch (error) {
        return err(error);
      }
    },
  );

  // ── segnals_set_multi_tp ✋ ──
  server.tool(
    "segnals_set_multi_tp",
    `Configure Multi-Take-Profit partial profit targets (TRADING_PARAMS.multiple_tp_enabled and TRADING_PARAMS.TAKE_PROFIT_TARGETS) on an MT5, Bybit, or Phemex bot. Requires scope: write:bots.

TWO-STEP CONFIRMATION: Call without confirm (or confirm: false) to preview targets and risk notes. Call with confirm: true to apply.
SUPPORTED EXCHANGES: MT5, Bybit, and Phemex.
STRICT VALIDATION (when enabled=true):
- Provide between 2 and 5 targets: Array<{ profit_pct: number, size_pct: number }>.
- Every profit_pct must be finite and > 0, and strictly monotonically increasing (TP1 < TP2 < ...).
- Every size_pct must be finite and > 0, and all size_pct values must sum to 100% (within ±0.01% tolerance).
When enabled=false, targets is optional and the bot falls back to single TRADING_PARAMS.TAKE_PROFIT_PCT.`,
    {
      bot_id: z.number().int().positive().max(MOST_BOT_ID).describe("Bot ID to configure (MT5, Bybit, or Phemex)"),
      enabled: z
        .boolean()
        .describe("Enable or disable Multi-Take-Profit (TRADING_PARAMS.multiple_tp_enabled)"),
      targets: z
        .array(
          z.object({
            profit_pct: z
              .number()
              .finite()
              .positive()
              .describe("Take-profit distance from entry in percent (> 0; strictly increasing across targets)"),
            size_pct: z
              .number()
              .finite()
              .positive()
              .max(100)
              .describe("Percentage of initial position size to close at this target (> 0; all targets must sum to 100)"),
          }),
        )
        .max(MAX_TAKE_PROFIT_TARGETS)
        .optional()
        .describe(
          "Ordered list of 2–5 take-profit targets ({ profit_pct, size_pct }) written to TRADING_PARAMS.TAKE_PROFIT_TARGETS. Required when enabled=true.",
        ),
      confirm: z.boolean().optional().default(false).describe("Set to true to execute after previewing"),
    },
    {
      title: "Configure Multi-Take-Profit",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    async ({ bot_id, enabled, targets, confirm }) => {
      try {
        const validationError = validateMultiTpTargets(enabled, targets);
        if (validationError !== null) {
          return err(new Error(`Nothing was written. ${validationError}`));
        }

        let bot: BotDetail | undefined;
        try {
          const data = await client.get<{ bot: BotDetail } | BotDetail>(`/bots/${bot_id}`);
          bot = "bot" in data ? data.bot : data;
        } catch (error) {
          if (isUseFleetPlans(error)) return err(error);
        }

        if (bot) {
          const exchange = typeof bot.exchange === "string" ? bot.exchange.trim().toLowerCase() : "";
          if (exchange && !MULTI_TP_EXCHANGES.has(exchange)) {
            return err(
              new Error(
                `Nothing was written. Bot #${bot_id} is on unsupported exchange '${bot.exchange}'. ` +
                  "Multi-Take-Profit is supported only on mt5, bybit, and phemex bots.",
              ),
            );
          }
        }

        const tradingParams: Record<string, unknown> = {
          multiple_tp_enabled: enabled,
        };
        if (targets !== undefined) {
          tradingParams.TAKE_PROFIT_TARGETS = targets.map((t) => ({
            profit_pct: t.profit_pct,
            size_pct: t.size_pct,
          }));
        }

        const config = { TRADING_PARAMS: tradingParams };

        if (!confirm) {
          const warnings: string[] = [];
          const targetSummary =
            targets && targets.length > 0
              ? targets.map((t, idx) => `TP${idx + 1}: +${t.profit_pct}% (${t.size_pct}%)`).join(", ")
              : undefined;

          if (bot?.status === "running") {
            warnings.push(
              "⚠️ Bot is currently running: open positions keep their existing orders; restart the bot after applying if needed for the engine to reload the updated targets.",
            );
          }

          return ok({
            action: "set_multi_tp",
            preview:
              `Will ${enabled ? "enable" : "disable"} Multi-Take-Profit on bot #${bot_id}` +
              (bot?.exchange ? ` (${bot.exchange.toUpperCase()})` : "") +
              (targetSummary ? ` with targets: ${targetSummary}` : "") +
              (enabled
                ? "."
                : ". The bot will use single TRADING_PARAMS.TAKE_PROFIT_PCT."),
            written: config,
            warnings,
            disclaimer: SAFETY_DISCLAIMER,
            instruction: "To proceed, call segnals_set_multi_tp again with confirm: true",
          });
        }

        const result = await client.put<{ msg: string; warning?: string }>(`/bots/${bot_id}`, {
          config,
          client: "mcp",
        });

        return ok({
          action: "set_multi_tp",
          executed: true,
          bot_id,
          written: config,
          message: result.msg,
          ...(result.warning ? { warning: result.warning } : {}),
          disclaimer: SAFETY_DISCLAIMER,
          note: "If the bot is running, restart it to be sure the multi-take-profit configuration is applied.",
        });
      } catch (error) {
        return err(error);
      }
    },
  );
}
