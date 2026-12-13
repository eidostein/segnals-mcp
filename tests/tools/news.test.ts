/**
 * Tests for news tools: get_news, get_news_calendar, get_news_items
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { SegnalsClient } from "../../src/client.js";
import { registerNewsTools } from "../../src/tools/news.js";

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
  registerNewsTools(mockServer, client);
  return handlers;
}

describe("News tools", () => {
  let client: SegnalsClient;
  let handlers: Record<string, (...args: any[]) => any>;

  beforeEach(() => {
    vi.restoreAllMocks();
    client = createMockClient();
    handlers = extractToolHandlers(client);
  });

  describe("segnals_get_news", () => {
    // The blueprint is mounted at /api/newsfeed and its route is /newsfeed: one segment alone is a 404.
    it("calls GET /newsfeed/newsfeed", async () => {
      const mockFetch = vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ articles: [{ title: "BTC Rally" }] }), { status: 200 }),
      );
      vi.stubGlobal("fetch", mockFetch);

      const result = await handlers.segnals_get_news({});
      const data = JSON.parse(result.content[0].text);

      expect(data.articles[0].title).toBe("BTC Rally");
      expect(mockFetch.mock.calls[0][0]).toBe("https://api.test.segnals.com/newsfeed/newsfeed");
    });
  });

  describe("segnals_get_news_calendar", () => {
    it("calls GET /news/calendar with formatted query params", async () => {
      const payload = {
        schema: 1,
        fetched_at: "2026-12-12T08:00:00Z",
        stale: false,
        events: [{ id: "abc", currency: "USD", impact: "high", title: "CPI m/m" }],
      };
      const mockFetch = vi.fn().mockResolvedValue(new Response(JSON.stringify(payload), { status: 200 }));
      vi.stubGlobal("fetch", mockFetch);

      const result = await handlers.segnals_get_news_calendar({
        currencies: ["usd", "EUR", "USD"],
        impact: ["high", "medium", "high"],
        hours: 48,
      });
      const data = JSON.parse(result.content[0].text);

      expect(data).toEqual(payload);
      const url = new URL(mockFetch.mock.calls[0][0] as string);
      expect(url.pathname).toBe("/news/calendar");
      expect(url.searchParams.get("currencies")).toBe("USD,EUR");
      expect(url.searchParams.get("impact")).toBe("high,medium");
      expect(url.searchParams.get("hours")).toBe("48");
    });
  });

  describe("segnals_get_news_items", () => {
    it("calls GET /news/items with source, since, and limit params", async () => {
      const payload = {
        items: [{ id: "item1", source: "binance_announcements", title: "Binance Will List FOO" }],
        truncated: false,
      };
      const mockFetch = vi.fn().mockResolvedValue(new Response(JSON.stringify(payload), { status: 200 }));
      vi.stubGlobal("fetch", mockFetch);

      const result = await handlers.segnals_get_news_items({
        source: ["binance_announcements", "bybit_announcements", "binance_announcements"],
        since: "2026-12-12T00:00:00Z",
        limit: 25,
      });
      const data = JSON.parse(result.content[0].text);

      expect(data).toEqual(payload);
      const url = new URL(mockFetch.mock.calls[0][0] as string);
      expect(url.pathname).toBe("/news/items");
      expect(url.searchParams.get("source")).toBe("binance_announcements,bybit_announcements");
      expect(url.searchParams.get("since")).toBe("2026-12-12T00:00:00Z");
      expect(url.searchParams.get("limit")).toBe("25");
    });
  });
});
