/**
 * What `tools/list` answers an agent (SPEC 453 §4.6 case 1): the tools of 0.1.1 unchanged in name
 * and schema, plus the fleet tools.
 *
 * The snapshot `__snapshots__/tools-0.1.1.json` was written by this test on the code before the
 * fleet read tools existed (SPEC 453 S3 merged, S9 not started). A change to the name or input
 * schema of any of those tools fails here.
 *
 * 0.1.1 had 33 tools. Two of them, segnals_get_copy_trading and segnals_control_copy_trading,
 * were removed with copy trading itself (segnals-test #2094: the `/api/copy-trading/*` routes are
 * gone), and their entries were taken out of the snapshot. The other 31 stay unchanged.
 */

import { describe, it, expect } from "vitest";
import { randomBytes } from "node:crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { Accounts } from "../src/accounts.js";
import { SegnalsClient } from "../src/client.js";
import { registerAllTools } from "../src/tools/index.js";
import { TOOL_CATALOG } from "../src/tools/meta.js";

/** The eight tools SPEC 453 §3.9 adds to the tools of 0.1.1. */
const SPEC_453_TOOLS = [
  "segnals_list_accounts",
  "segnals_get_settings_catalog",
  "segnals_get_fleet",
  "segnals_plan_fleet",
  "segnals_apply_fleet_plan",
  "segnals_get_fleet_plan",
  "segnals_fleet_report",
  "segnals_stop_all_fleet",
];

/** The eleven parity tools added after SPEC 453 (capital, patterns, news, risk limits, swap filter, multi-TP, TV webhook status). */
const PARITY_TOOLS = [
  "segnals_get_bot_capital",
  "segnals_set_bot_capital",
  "segnals_set_pattern_recognition",
  "segnals_set_news_trade",
  "segnals_set_news_filter",
  "segnals_get_news_calendar",
  "segnals_get_news_items",
  "segnals_get_account_risk_limits",
  "segnals_set_swap_filter",
  "segnals_set_multi_tp",
  "segnals_get_tv_webhook_status",
];

const POST_0_1_1_TOOLS = [...SPEC_453_TOOLS, ...PARITY_TOOLS];

async function listTools() {
  const client = new SegnalsClient({
    // A fake key made at run time, so no key-shaped literal sits in the repository.
    apiKey: `sk_test_${randomBytes(12).toString("hex")}`,
    apiBase: "https://api.test.segnals.com",
    timeoutMs: 5000,
    maxRetries: 0,
  });
  const server = new McpServer({ name: "segnals-mcp", version: "test" });
  registerAllTools(server, Accounts.single(client));
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.connect(serverSide);
  const mcp = new Client({ name: "test", version: "test" });
  await mcp.connect(clientSide);
  return (await mcp.listTools()).tools;
}

describe("tools/list", () => {
  it("leaves the tools of 0.1.1 unchanged in name and schema (snapshot)", async () => {
    const tools = await listTools();
    const before = tools
      .filter((tool) => !POST_0_1_1_TOOLS.includes(tool.name))
      .map((tool) => ({ name: tool.name, inputSchema: tool.inputSchema }))
      .sort((a, b) => a.name.localeCompare(b.name));

    expect(before).toHaveLength(31);
    await expect(`${JSON.stringify(before, null, 2)}\n`).toMatchFileSnapshot("./__snapshots__/tools-0.1.1.json");
  });

  it("answers the 31 remaining tools of 0.1.1 plus the 8 SPEC 453 tools and 11 parity tools (case 1)", async () => {
    const names = (await listTools()).map((tool) => tool.name);

    expect(SPEC_453_TOOLS).toHaveLength(8);
    expect(PARITY_TOOLS).toHaveLength(11);
    expect(names).toHaveLength(31 + 8 + 11);
    expect(names).not.toContain("segnals_get_copy_trading");
    expect(names).not.toContain("segnals_control_copy_trading");
    expect(names.filter((name) => SPEC_453_TOOLS.includes(name)).sort()).toEqual([...SPEC_453_TOOLS].sort());
    expect(names.filter((name) => PARITY_TOOLS.includes(name)).sort()).toEqual([...PARITY_TOOLS].sort());
  });

  it("exposes complete MCP tool annotations (title, readOnlyHint, destructiveHint, idempotentHint, openWorldHint) on all 50 tools", async () => {
    const tools = await listTools();
    const catalogByName = new Map(TOOL_CATALOG.map((entry) => [entry.name, entry]));

    expect(tools).toHaveLength(TOOL_CATALOG.length);

    for (const tool of tools) {
      const ann = tool.annotations;
      expect(ann, `${tool.name} missing annotations`).toBeDefined();
      expect(typeof ann?.title, `${tool.name} missing title`).toBe("string");
      expect(ann?.title?.trim().length, `${tool.name} empty title`).toBeGreaterThan(0);
      expect(typeof ann?.readOnlyHint, `${tool.name} missing readOnlyHint`).toBe("boolean");
      expect(typeof ann?.destructiveHint, `${tool.name} missing destructiveHint`).toBe("boolean");
      expect(typeof ann?.idempotentHint, `${tool.name} missing idempotentHint`).toBe("boolean");
      expect(typeof ann?.openWorldHint, `${tool.name} missing openWorldHint`).toBe("boolean");

      const entry = catalogByName.get(tool.name);
      expect(entry, `${tool.name} missing from TOOL_CATALOG`).toBeDefined();
      if (entry?.type === "read") {
        expect(ann?.readOnlyHint, `${tool.name} should be readOnlyHint=true`).toBe(true);
        expect(ann?.destructiveHint, `${tool.name} should be destructiveHint=false`).toBe(false);
      } else {
        expect(ann?.readOnlyHint, `${tool.name} should be readOnlyHint=false`).toBe(false);
      }
    }
  });
});
