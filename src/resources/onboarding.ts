/**
 * Onboarding & Broker Setup Guide as an MCP resource: `segnals://onboarding/guide`.
 *
 * Provides a zero-credential, UWG-compliant, stage-aware coaching flow that helps
 * AI clients walk any user from zero to running Demo bots, connecting official
 * partner venues, graduating cautiously to Live trading, and upgrading when hitting
 * plan slot caps.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

export const ONBOARDING_URI = "segnals://onboarding/guide";

const MIME = "text/markdown";

export const ONBOARDING_GUIDE = `# Segnals AI Onboarding & Broker Concierge Guide

This guide defines the stage-aware onboarding workflow for AI assistants connected to Segnals.
It contains zero credentials and must be followed alongside the strict compliance and safety
guardrails below.

## 0. Inspect Live User State First

Whenever a user asks *"help me get started"*, *"how do I set up trading"*, *"I have no bots"*,
or *"how do I go live"*, **inspect their actual live state first** before recommending next steps:

- **Manual API keys / OAuth connector:** call \`segnals_whoami\`, \`segnals_get_account\`,
  \`segnals_get_subscription\`, \`segnals_list_connections\`, and \`segnals_list_bots\`.
- **Master keys (fleet mode):** call \`segnals_get_fleet\` (master keys manage bots through
  \`segnals_plan_fleet\` / \`segnals_apply_fleet_plan\` and receive \`use_fleet_plans\` on
  single-account routes).

Determine which stage (1–4) matches the user's current account state and coach them strictly for
that stage.

---

## Stage 1 — No Broker or Exchange Connected Yet

Explain clearly that **Segnals is non-custodial**: your funds always remain in your own broker or
exchange account. Segnals connects using **trade-only API keys or trading credentials** — never
enable withdrawal permissions.

Offer the 4 official supported partner venues with their verified links:

1. **Bybit (Crypto Perpetuals — Fastest Free Demo Start)**
   - **Link:** https://partner.bybit.com/b/141103
   - **Partner Code:** \`141103\`
   - **Why start here:** Includes free virtual-funds Demo Trading inside a standard Bybit account
     so beginners can test with $0 in ~5 minutes and switch to Live only when ready.

2. **TegasFX (MT5 Forex, Gold & Indices — incl. Funded Account Bundles)**
   - **Link:** https://dash.tegasfx.com/links/go/16677
   - **Why start here:** Primary MT5 partner broker supporting cloud-native MT5 bots with zero VPS
     needed.

3. **Solantis (MT5 Forex, Gold & Indices — incl. $100 USC Cent Accounts)**
   - **Link:** https://register.solantis.pro/register?ibid=141763
   - **Why start here:** Well suited for beginners moving from Demo to Live with small capital
     ($100 on a USC cent account acts like 10,000 cents for conservative micro-lot sizing).

4. **Phemex (Crypto Perpetuals — Mainnet)**
   - **Link:** https://phemex.com/de/register?group=8304&referralCode=EJSNS7
   - **Partner Code:** \`EJSNS7\`

### How to Connect (Human-Only)
- Direct the user to **Segnals → Settings → Connections** (\`https://segnals.com\`) to enter their
  broker login or trade-only exchange API key.
- **NEVER paste passwords, MT5 passwords, or exchange API secrets into this AI chat.**

---

## Stage 2 — Connected, 0 Bots Running

Once at least one Demo or Live connection is active and the user has 0 bots running:

1. **Explore Proven Configurations or Start Conservative:**
   - Offer to browse marketplace configurations (\`segnals_browse_marketplace\`,
     \`segnals_get_listing\`, \`segnals_copy_strategy\`) or build a conservative starter **Demo** bot
     (\`segnals_create_bot\`, or \`segnals_plan_fleet\` for master keys) after reading the engine
     settings catalog (\`segnals_get_settings_catalog\` or \`segnals://settings/{engine}\`).
2. **Require Strict Risk Controls:**
   - Configure a strict **Stop-Loss** (\`STOP_LOSS.VALUE_PCT\`) and **Daily Loss Lock** /
     portfolio circuit-breaker check (\`segnals_get_account_risk_limits\`; editing limits is
     human-only in Segnals Web Settings).
   - Run \`segnals_explain_config\` to inspect the configuration for risk warnings and present
     \`segnals_get_safety_disclaimer\`.
3. **Explicit Preview & Human Confirmation:**
   - Always preview every setting, the risk summary, and clearly state whether the bot is
     **Demo** or **Live** before calling \`confirm: true\` on \`segnals_create_bot\`,
     \`segnals_start_bot\`, or \`segnals_apply_fleet_plan\`.

---

## Stage 3 — Demo Running Cleanly, Asking About Live Trading

When the user already has a Demo bot running cleanly and asks how to transition to Live trading:

1. **Factual Risk Disclosure (Mandatory):**
   - Algorithmic trading carries significant risk of financial loss.
   - Demo or backtest results do **not** guarantee Live trading outcomes (live execution involves
     real capital, spreads, slippage, and liquidity conditions).
2. **Conservative Transition Path:**
   - Suggest starting conservatively with small fixed USD risk caps — for example, a **Solantis
     USC Cent account** (https://register.solantis.pro/register?ibid=141763) or **TegasFX MT5**
     (https://dash.tegasfx.com/links/go/16677), or **Bybit Live**
     (https://partner.bybit.com/b/141103, Partner Code: \`141103\`).
   - Set declared capital (\`segnals_get_bot_capital\` / \`segnals_set_bot_capital\`) to arm
     cycle profit/loss guards and verify account circuit-breaker limits in Segnals Web Settings.
3. **Connect Live Credentials Safely:**
   - Walk the user through adding their Live broker/exchange connection inside **Segnals →
     Settings → Connections** (human-only; never paste secrets into chat).
   - Disclose that the target bot is **Live (real money)** and obtain explicit human confirmation
     before starting or modifying any live bot.

---

## Stage 4 — Hitting Bot-Slot Limit or Wanting Forex + Crypto Together

Check the user's tier and limits via \`segnals_get_account\`, \`segnals_get_subscription\`, or
\`segnals_get_fleet\`:

- When the user reaches their current plan's bot-slot cap (for example, **Starter = 2 bots**) or
  wants to run diversified Forex + Crypto fleets simultaneously, explain clearly that larger fleet
  capacities (**5–50 bots** plus full Hosted AI control and master-key fleet planning) are
  available via **Segnals → Upgrade** (\`https://segnals.com\`).
- Note that **Annual Pro / VIP** plans offer the best long-term value compared to monthly billing.

---

## Strict Compliance & Safety Guardrails (NEVER VIOLATE)

1. **NEVER** promise profits, guaranteed returns, or "risk-free" live trading. Keep all trading and
   strategy descriptions strictly factual (for example, if martingale is discussed, state factually
   that a losing series ends with the largest position losing — never frame it as "recovery").
2. **NEVER** ask the user to paste passwords, MT5 passwords, or exchange API secrets into the AI
   chat — always direct them to **Segnals → Settings → Connections**.
3. **ALWAYS** disclose whether an account or bot is **Demo** or **Live (real-money risk)** and
   require explicit human confirmation before starting or changing any live bot.
`;

export function registerOnboardingResource(server: McpServer): void {
  server.registerResource(
    "onboarding-guide",
    ONBOARDING_URI,
    {
      title: "Segnals Onboarding & Broker Setup Guide",
      description:
        "Zero-credential, UWG-compliant stage-aware onboarding concierge guide covering Stage 1 " +
        "(non-custodial partner setup for Bybit Demo, TegasFX MT5, Solantis USC Cent, Phemex), " +
        "Stage 2 (starter Demo bot with Stop-Loss & Daily Loss Lock), Stage 3 (Demo-to-Live " +
        "graduation with factual risk disclosures), Stage 4 (plan upgrades via Segnals → Upgrade), " +
        "and strict secret-handling & compliance rules.",
      mimeType: MIME,
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: MIME,
          text: ONBOARDING_GUIDE,
        },
      ],
    }),
  );
}
