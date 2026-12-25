#!/usr/bin/env node

/**
 * Segnals MCP Server — Entry Point
 *
 * Starts a stdio-based MCP server that exposes 50 tools and the resource template
 * segnals://settings/{engine} for managing Segnals trading bots, strategies, fleets and
 * portfolio via AI agents.
 *
 * Configuration is read exclusively from environment variables:
 *   - SEGNALS_API_KEY — your Segnals API key: one account, labelled "default"
 *   - SEGNALS_ACCOUNTS_FILE — instead of SEGNALS_API_KEY: a local JSON file of labelled keys,
 *     one per account, that only its owner can read (chmod 600)
 *   - SEGNALS_API_BASE (optional) — API base URL (default: https://segnals.com/api)
 *
 * Usage (the package is not on npm; these are the two ways to run it):
 *   docker run --rm -i -e SEGNALS_API_KEY ghcr.io/eidostein/segnals-mcp:latest   # GHCR image
 *   node dist/index.js                                                           # built from a clone
 *
 * SEGNALS_MCP_TRANSPORT=http serves the hosted connector instead (src/http.ts, docs/HOSTED.md): Streamable HTTP, a
 * bearer token per request, no key of its own. Unset or `stdio`, it is the local server above, unchanged.
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { loadAccounts } from "./config.js";
import { Accounts } from "./accounts.js";
import { registerAllTools } from "./tools/index.js";
import { registerSettingsResource } from "./resources/settings.js";
import { registerOnboardingResource } from "./resources/onboarding.js";
import { registerOnboardingPrompts } from "./prompts/onboarding.js";
import { SERVER_INSTRUCTIONS } from "./instructions.js";
import { transportMode, type Transport } from "./mode.js";

async function serveStdio(): Promise<void> {
  // 1. Load and validate config (exits with a friendly message if there is no key, or the accounts file is refused)
  const config = loadAccounts();

  // 2. Create MCP server; the instructions tell the agent to read the catalog first and apply only what the person approved
  const server = new McpServer(
    {
      name: "segnals-mcp",
      version: "0.4.0",
    },
    { instructions: SERVER_INSTRUCTIONS },
  );

  // 3. Create one API client per account, each with its own key
  const accounts = Accounts.fromConfig(config);

  // 4. Register all tools; each takes `account`, which picks whose client acts
  registerAllTools(server, accounts);

  // 5. Resources & Prompts: settings catalog, onboarding guide, and beginner/briefing prompts
  registerSettingsResource(server, accounts);
  registerOnboardingResource(server);
  registerOnboardingPrompts(server);

  // 6. Start stdio transport
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

async function serveHttp(): Promise<void> {
  // Loaded only here, so the local server's start is what it always was.
  const { HttpConfigError, loadHttpSettings, startHostedServer } = await import("./http.js");
  try {
    const hosted = await startHostedServer(loadHttpSettings());
    // In a container node is PID 1, which has no default handler: without this `docker stop` waits 10 s and kills.
    for (const signal of ["SIGTERM", "SIGINT"] as const) {
      process.once(signal, () => {
        void hosted.close().then(() => process.exit(0));
      });
    }
  } catch (error) {
    const message =
      error instanceof HttpConfigError ? error.message : "The hosted server could not start.";
    console.error(`\n  Error: ${message}\n`);
    process.exit(1);
  }
}

let mode: Transport;
try {
  mode = transportMode();
} catch (error) {
  console.error(`\n  Error: ${(error as Error).message}\n`);
  process.exit(1);
}

await (mode === "http" ? serveHttp() : serveStdio());
