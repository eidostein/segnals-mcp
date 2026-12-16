/**
 * Account tools — user account, subscription, connection status, and portfolio circuit-breaker limits.
 *
 * Tools: segnals_get_account, segnals_get_subscription, segnals_list_connections,
 *        segnals_get_account_risk_limits
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { SegnalsClient } from "../client.js";
import type { UserProfile, ConnectionStatus, AccountRiskLimitsResponse } from "../types.js";
import { ok, err } from "./helpers.js";

export function registerAccountTools(server: McpServer, client: SegnalsClient): void {
  // ── segnals_get_account ──
  server.tool(
    "segnals_get_account",
    `Get your Segnals account details: tier, subscription status, bot limits, and usage. Use this to check account standing or before creating bots. Requires scope: read:account. Example: segnals_get_account()`,
    {},
    {
      title: "Get Account Details",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    async () => {
      try {
        const profile = await client.get<UserProfile>("/user/me");
        return ok({
          username: profile.username,
          tier: profile.tier,
          subscription_ends_at: profile.subscription_ends_at,
          trial_expires_at: profile.trial_expires_at,
          language: profile.language,
          has_completed_onboarding: profile.has_completed_onboarding,
        });
      } catch (error) {
        return err(error);
      }
    },
  );

  // ── segnals_get_subscription ──
  server.tool(
    "segnals_get_subscription",
    `Get your current subscription plan, billing status, and payment history. Use this to check if the user's subscription is active, when it renews, or what plan they're on. Requires scope: read:account. Example: segnals_get_subscription()`,
    {},
    {
      title: "Get Subscription Status",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    async () => {
      try {
        const billing = await client.get<Record<string, unknown>>("/user/billing");
        return ok(billing);
      } catch (error) {
        return err(error);
      }
    },
  );

  // ── segnals_list_connections ──
  server.tool(
    "segnals_list_connections",
    `Check which exchanges and services are connected to the user's account. Returns boolean flags only (true/false for each exchange) — never returns credentials or secrets. Use this to verify exchange connectivity before creating bots. Requires scope: read:account. Example: segnals_list_connections()`,
    {},
    {
      title: "List Exchange Connections",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    async () => {
      try {
        const data = await client.get<{ connections: ConnectionStatus }>(
          "/user/connections-status",
        );
        return ok({
          connections: data.connections,
          note: "true = connected, false = not connected. To add connections, go to Settings → Connections at https://segnals.com.",
        });
      } catch (error) {
        return err(error);
      }
    },
  );

  // ── segnals_get_account_risk_limits ──
  server.tool(
    "segnals_get_account_risk_limits",
    `Get your account portfolio circuit-breaker limits and live drawdown evaluation (GET /user/risk-limits). Returns evaluated_at and limits[] containing daily/weekly loss percentage and USD caps, live PnL windows, is_tripped, tripped_reason, headroom_pct, and auto_pause_bots. Strictly READ-ONLY: changing or resetting account circuit-breaker limits is human-only inside the Segnals web Settings UI (never via MCP). Requires scope: read:account. Example: segnals_get_account_risk_limits()`,
    {},
    {
      title: "Get Account Portfolio Risk Limits",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    async () => {
      try {
        const data = await client.get<AccountRiskLimitsResponse>("/user/risk-limits");
        return ok({
          evaluated_at: data.evaluated_at,
          limits: Array.isArray(data.limits) ? data.limits : [],
          note: "Read-only portfolio circuit-breaker status. Changing or resetting account risk limits is human-only in the Segnals web Settings UI (https://segnals.com → Settings).",
        });
      } catch (error) {
        return err(error);
      }
    },
  );
}
