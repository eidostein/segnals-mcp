/**
 * Bots tools — list, get, logs, strategy schema, config explanation, declared capital, and TradingView webhook status.
 *
 * Tools: segnals_list_bots, segnals_get_bot, segnals_get_bot_logs,
 *        segnals_get_strategy_schema, segnals_explain_config, segnals_get_bot_capital,
 *        segnals_get_tv_webhook_status
 */

import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { SegnalsClient } from "../client.js";
import type { BotSummary, BotDetail, TvWebhookStatusResponse } from "../types.js";
import { ok, err } from "./helpers.js";
import { riskWarnings } from "./risk.js";

export function registerBotsTools(server: McpServer, client: SegnalsClient): void {
  // ── segnals_list_bots ──
  server.tool(
    "segnals_list_bots",
    `List all trading bots on the user's account with their ID, name, exchange, status, and symbol. Use this to get an overview of all configured bots. Requires scope: read:bots. Example: segnals_list_bots()`,
    {},
    {
      title: "List Trading Bots",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    async () => {
      try {
        const data = await client.get<{ bots: BotSummary[] } | BotSummary[]>("/bots/");
        // The API may return { bots: [...] } or just [...]
        const bots = Array.isArray(data) ? data : data.bots;
        const summary = bots.map((b) => ({
          id: b.id,
          name: b.name,
          exchange: b.exchange,
          status: b.status,
          symbol: b.symbol,
          timeframe: b.timeframe,
          ...(b.declared_capital !== undefined ? { declared_capital: b.declared_capital } : {}),
          ...(b.declared_capital_currency !== undefined
            ? { declared_capital_currency: b.declared_capital_currency }
            : {}),
          ...(b.capital_confirmed !== undefined ? { capital_confirmed: b.capital_confirmed } : {}),
        }));
        return ok({
          total: summary.length,
          bots: summary,
        });
      } catch (error) {
        return err(error);
      }
    },
  );

  // ── segnals_get_bot ──
  server.tool(
    "segnals_get_bot",
    `Get the full configuration and status of a specific bot by its ID. Returns the bot's name, exchange, symbol, status, and complete config object. Use this to inspect a bot's settings in detail. Requires scope: read:bots. Example: segnals_get_bot({ bot_id: 42 })`,
    { bot_id: z.number().int().positive().describe("The ID of the bot to retrieve") },
    {
      title: "Get Bot Configuration",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    async ({ bot_id }) => {
      try {
        const data = await client.get<{ bot: BotDetail } | BotDetail>(`/bots/${bot_id}`);
        const bot = "bot" in data ? data.bot : data;
        return ok({
          id: bot.id,
          name: bot.name,
          exchange: bot.exchange,
          status: bot.status,
          symbol: bot.symbol,
          timeframe: bot.timeframe,
          ...(bot.declared_capital !== undefined ? { declared_capital: bot.declared_capital } : {}),
          ...(bot.declared_capital_currency !== undefined
            ? { declared_capital_currency: bot.declared_capital_currency }
            : {}),
          ...(bot.capital_confirmed !== undefined ? { capital_confirmed: bot.capital_confirmed } : {}),
          config: bot.config,
        });
      } catch (error) {
        return err(error);
      }
    },
  );

  // ── segnals_get_bot_logs ──
  server.tool(
    "segnals_get_bot_logs",
    `Get execution logs for a specific bot. Shows recent trading activity, errors, and system events including cold-start status. Use this to debug bot behavior or check recent activity. Requires scope: read:bots. Example: segnals_get_bot_logs({ bot_id: 42 })`,
    {
      bot_id: z.number().int().positive().describe("The ID of the bot to get logs for"),
      limit: z
        .number()
        .int()
        .min(1)
        .max(200)
        .optional()
        .describe("Maximum number of log entries (default 50)"),
    },
    {
      title: "Get Bot Execution Logs",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    async ({ bot_id, limit }) => {
      try {
        const params: Record<string, string | number | boolean | undefined> = {};
        if (limit !== undefined) params.limit = limit;

        const data = await client.get<Record<string, unknown>>(`/bots/${bot_id}/logs`, params);
        return ok(data);
      } catch (error) {
        return err(error);
      }
    },
  );

  // ── segnals_get_strategy_schema ──
  server.tool(
    "segnals_get_strategy_schema",
    `Get the configuration schema for a bot, showing all available settings, their types, defaults, and valid ranges. Use this to understand what parameters can be configured before creating or updating a bot. Requires scope: read:bots. Example: segnals_get_strategy_schema({ bot_id: 42 })`,
    { bot_id: z.number().int().positive().describe("The ID of the bot to get the schema for") },
    {
      title: "Get Strategy Schema",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    async ({ bot_id }) => {
      try {
        const data = await client.get<{ bot: BotDetail } | BotDetail>(`/bots/${bot_id}`);
        const bot = "bot" in data ? data.bot : data;
        return ok({
          bot_id: bot.id,
          name: bot.name,
          exchange: bot.exchange,
          config: bot.config,
          note: "This shows the current configuration. Each field can be modified via segnals_update_bot (requires write:bots scope).",
        });
      } catch (error) {
        return err(error);
      }
    },
  );

  // ── segnals_explain_config ──
  server.tool(
    "segnals_explain_config",
    `Review a bot's current configuration for risk. Returns the config together with warnings for: martingale enabled (MARTINGALE.ENABLED), hedge martingale enabled (HEDGE_MARTINGALE_ENABLED), leverage above 10x (TRADING_PARAMS.LEVERAGE), a stop-loss that is missing or 0 (STOP_LOSS.VALUE_PCT), grid strategy without a positive basket stop-loss (GRID_STRATEGY.ENABLED with BASKET_SL_USD <= 0 or unset), and news trading with tight hedge stop-loss (NEWS_TRADE.ENABLED with HEDGE_SL_PCT < 0.25%). Use this to review a bot's setup before starting it. Requires scope: read:bots. Example: segnals_explain_config({ bot_id: 42 })`,
    { bot_id: z.number().int().positive().describe("The ID of the bot to explain") },
    {
      title: "Analyze Bot Risk Configuration",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    async ({ bot_id }) => {
      try {
        const data = await client.get<{ bot: BotDetail } | BotDetail>(`/bots/${bot_id}`);
        const bot = "bot" in data ? data.bot : data;
        const config = bot.config || {};

        const warnings = riskWarnings(config);

        return ok({
          bot_id: bot.id,
          name: bot.name,
          exchange: bot.exchange,
          status: bot.status,
          config,
          warnings:
            warnings.length > 0
              ? warnings
              : [
                  "✅ No high-risk settings detected (checked: martingale, hedge martingale, leverage above 10x, stop-loss, grid basket stop-loss, news-trade hedge stop-loss).",
                ],
          note: "This is a software analysis of the configuration. It is not financial advice. Always review settings carefully before running a bot with real funds.",
        });
      } catch (error) {
        return err(error);
      }
    },
  );

  // ── segnals_get_bot_capital ──
  server.tool(
    "segnals_get_bot_capital",
    `Get a bot's declared trading capital, change history, drawdown floor, and currency options. Returns capital, currency, save_currency, currencies (MT5 cent accounts offer USD/USC), max_drawdown, max_drawdown_pct, required_minimum (2x max drawdown floor in USD; 1,000 USC = $10), segments, and works_with (account equity/sizing basis when capital is not yet declared). Use this before setting declared capital with segnals_set_bot_capital (or segnals_plan_fleet on a master key). Requires scope: read:bots. Example: segnals_get_bot_capital({ bot_id: 42 })`,
    { bot_id: z.number().int().positive().describe("The ID of the bot to inspect declared capital for") },
    {
      title: "Get Bot Declared Capital",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    async ({ bot_id }) => {
      try {
        const data = await client.get<Record<string, unknown>>(`/bots/${bot_id}/capital`);
        return ok(data);
      } catch (error) {
        return err(error);
      }
    },
  );

  // ── segnals_get_tv_webhook_status ──
  server.tool(
    "segnals_get_tv_webhook_status",
    `Get read-only operational diagnostics for a bot's TradingView webhook bridge (GET /bots/<id>/tv-webhook/status). Returns configured, bot_id, bot_status, enabled, enforce_tv_ip_allowlist, allowed_actions, max_signal_age_sec, queue_depth, queue_ttl_sec, executed_count, rejected_count, telemetry_available (when returned by the API), consumer_status, and sanitized recent_deliveries — explicitly zero secrets, URLs, tokens, or client IPs. Creating, rotating, or editing TradingView webhooks is human-only in the Segnals web dashboard. Requires scope: read:bots. Example: segnals_get_tv_webhook_status({ bot_id: 42, limit: 10 })`,
    {
      bot_id: z.number().int().positive().describe("The ID of the bot to inspect TradingView webhook status for"),
      limit: z
        .number()
        .int()
        .min(1)
        .max(50)
        .optional()
        .describe("Maximum number of recent sanitized delivery records to return (1–50, default 20)"),
    },
    {
      title: "Get TradingView Webhook Status",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    async ({ bot_id, limit }) => {
      try {
        const params: Record<string, string | number | boolean | undefined> = {};
        if (limit !== undefined) {
          params.limit = Math.max(1, Math.min(50, Math.trunc(limit)));
        }
        const data = await client.get<TvWebhookStatusResponse>(`/bots/${bot_id}/tv-webhook/status`, params);
        return ok(data);
      } catch (error) {
        return err(error);
      }
    },
  );
}
