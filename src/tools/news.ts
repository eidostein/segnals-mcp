/**
 * News tools — market newsfeed, economic calendar, and free-source news intake items.
 *
 * Tools: segnals_get_news, segnals_get_news_calendar, segnals_get_news_items
 *
 * Sentiment, live prices and knowledge search are not here: the API has no route for
 * them yet, and a tool is only listed once it returns data.
 */

import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { SegnalsClient } from "../client.js";
import { ok, err } from "./helpers.js";

/** Economic-calendar impact levels accepted by GET /news/calendar, NEWS_FILTER, and MT5 NEWS_TRADE. */
export const NEWS_IMPACTS = ["high", "medium", "low", "holiday"] as const;

export function registerNewsTools(server: McpServer, client: SegnalsClient): void {
  // ── segnals_get_news ──
  server.tool(
    "segnals_get_news",
    `Get the latest market news and events from the Segnals newsfeed. Use this to stay informed about market-moving events that may affect trading strategies. Requires scope: read:news. Example: segnals_get_news()`,
    {},
    {
      title: "Get Market Newsfeed",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    async () => {
      try {
        // The blueprint is mounted at /api/newsfeed and its own route is /newsfeed.
        const data = await client.get<Record<string, unknown>>("/newsfeed/newsfeed");
        return ok(data);
      } catch (error) {
        return err(error);
      }
    },
  );

  // ── segnals_get_news_calendar ──
  server.tool(
    "segnals_get_news_calendar",
    `Get upcoming and recent economic-calendar events (ForexFactory weekly calendar enriched with BLS US actuals) that drive MT5 NEWS_FILTER (news pause) and MT5 NEWS_TRADE (news trading on Demo and Live MT5 accounts). Always returns fetched_at and stale (true if no copy is published or it is older than 6 h). Filter by currencies (e.g. ["USD", "EUR"]), impact ("high", "medium", "low", "holiday"), and hours (1–168, default 72). Requires scope: read:news. Example: segnals_get_news_calendar({ currencies: ["USD", "EUR"], impact: ["high", "medium"], hours: 48 })`,
    {
      currencies: z
        .array(z.string().trim().min(2).max(8))
        .min(1)
        .max(20)
        .optional()
        .describe('Currency codes to include (e.g. ["USD", "EUR"]). Omit for all currencies.'),
      impact: z
        .array(z.enum(NEWS_IMPACTS))
        .min(1)
        .optional()
        .describe('Impact levels to include: "high", "medium", "low", "holiday". Omit for all.'),
      hours: z
        .number()
        .int()
        .min(1)
        .max(168)
        .optional()
        .describe("Window in hours from now (1 to 168, default 72)."),
    },
    {
      title: "Get Economic Calendar",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    async ({ currencies, impact, hours }) => {
      try {
        const params: Record<string, string | number | boolean | undefined> = {};
        if (currencies && currencies.length > 0) {
          params.currencies = [...new Set(currencies.map((c) => c.toUpperCase()))].join(",");
        }
        if (impact && impact.length > 0) {
          params.impact = [...new Set(impact)].join(",");
        }
        if (hours !== undefined) {
          params.hours = hours;
        }
        const data = await client.get<Record<string, unknown>>("/news/calendar", params);
        return ok(data);
      } catch (error) {
        return err(error);
      }
    },
  );

  // ── segnals_get_news_items ──
  server.tool(
    "segnals_get_news_items",
    `Get ingested crypto and central-bank news items (Bybit/Binance announcements, CoinDesk/The Block/Cointelegraph RSS, Fed/ECB/BoE press RSS), newest first by ingested_at — the intake feed backing Bybit and Phemex NEWS_TRADE (Demo and Live). Filter by source names, since (ISO 8601 timestamp with timezone, e.g. "2026-12-12T00:00:00Z"), and limit (1–500, default 100). Requires scope: read:news. Example: segnals_get_news_items({ source: ["binance_announcements", "bybit_announcements"], limit: 25 })`,
    {
      source: z
        .array(z.string().trim().min(1).max(64))
        .min(1)
        .max(20)
        .optional()
        .describe('Intake source names to include (e.g. ["binance_announcements", "bybit_announcements"]). Omit for all.'),
      since: z
        .string()
        .trim()
        .min(1)
        .max(64)
        .optional()
        .describe('ISO 8601 timestamp with timezone (e.g. "2026-12-12T00:00:00Z"); returns items ingested after it.'),
      limit: z
        .number()
        .int()
        .min(1)
        .max(500)
        .optional()
        .describe("Maximum number of items to return (1 to 500, default 100)."),
    },
    {
      title: "Get News Intake Items",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    async ({ source, since, limit }) => {
      try {
        const params: Record<string, string | number | boolean | undefined> = {};
        if (source && source.length > 0) {
          params.source = [...new Set(source)].join(",");
        }
        if (since !== undefined) {
          params.since = since;
        }
        if (limit !== undefined) {
          params.limit = limit;
        }
        const data = await client.get<Record<string, unknown>>("/news/items", params);
        return ok(data);
      } catch (error) {
        return err(error);
      }
    },
  );
}
