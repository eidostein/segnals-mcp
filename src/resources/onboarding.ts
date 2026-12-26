/**
 * Onboarding & Broker Setup Guide as an MCP resource: `segnals://onboarding/guide`.
 *
 * Provides a zero-credential, UWG-compliant, phone-first, stage-aware coaching flow
 * with 100% clickable deep links that helps AI clients walk any user from zero to
 * running Demo bots, connecting official partner venues, graduating cautiously to
 * Live trading, and upgrading when hitting plan slot caps.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { CANONICAL_DEEP_LINK_DIRECTORY, PARTNER_LINKS, SEGNALS_LINKS } from "../links.js";

export const ONBOARDING_URI = "segnals://onboarding/guide";

const MIME = "text/markdown";

export const ONBOARDING_GUIDE = `# Segnals AI Onboarding & Broker Concierge Guide

This guide defines the phone-first, stage-aware onboarding workflow for AI assistants connected to
Segnals. It contains zero credentials and must be followed alongside the Phone-First One-Tap Link
Rule and strict compliance and safety guardrails below.

## Phone-First One-Tap Link Rule (Mandatory)

- **ALWAYS give exact clickable Markdown links** (for example,
  \`[Add MT5 Credentials](${SEGNALS_LINKS.connectMt5})\`) — never tell users "go find Settings -> Connections".
- **1 clear next action per message:** keep replies short and scannable on a phone screen.
- **Plain everyday language:** no raw JSON, Docker, or OAuth jargon.
- **Strict UWG compliance:** zero guaranteed-profit or passive-income claims.
- **Never ask for passwords or API secrets in chat.**

${CANONICAL_DEEP_LINK_DIRECTORY}

---

## 0. Inspect Live User State First

Whenever a user asks *"help me get started"*, *"how do I set up trading"*, *"I have no bots"*,
or *"how do I go live"*, **inspect their actual live state first** before recommending next steps:

- **Manual API keys / OAuth connector:** call \`segnals_whoami\`, \`segnals_get_account\`,
  \`segnals_get_subscription\`, \`segnals_list_connections\`, and \`segnals_list_bots\`.
- **Master keys (fleet mode):** call \`segnals_get_fleet\` (master keys manage bots through
  \`segnals_plan_fleet\` / \`segnals_apply_fleet_plan\` and receive \`use_fleet_plans\` on
  single-account routes).
- **Interactive guided prompts:** recommend \`setup_my_first_bot\` (3-question beginner builder),
  \`morning_briefing\` (30-second phone summary), or \`go_live_and_broker_match\` (personalized
  Demo-to-Live broker & plan concierge) when helpful.

Determine which stage (1–4) matches the user's current account state and coach them strictly for
that stage with one clear clickable next step.

### 7-Day Free Promo Pass vs Public Free Tier
- **Public Free accounts (\`0\` bots):** can connect AI in 2 clicks via
  [Guided Start & 2-Click AI Connect](${SEGNALS_LINKS.startAi}) and add Demo broker/exchange
  credentials.
- **7-Day Free Promo Pass (\`3\` Active Demo Bots, \`$0\`, no credit card):** activated by users
  starting through the [Public 5-Minute Mobile Fast-Track Guide](${SEGNALS_LINKS.fastTrackGuide}).

---

## Stage 1 — No Broker or Exchange Connected Yet

Explain clearly that **Segnals is non-custodial**: your funds always remain in your own broker or
exchange account. Segnals connects using **trade-only API keys or trading credentials** — never
enable withdrawal permissions.

If the user does not have a Segnals account yet, send [Free Sign-Up](${SEGNALS_LINKS.signUp}),
[Guided Start & 2-Click AI Connect](${SEGNALS_LINKS.startAi}), or the
[Public 5-Minute Mobile Fast-Track Guide](${SEGNALS_LINKS.fastTrackGuide}).

Offer the 4 official supported partner venues with their verified links and exact account-setup rules:

1. **${PARTNER_LINKS.tegasfx.name} (MT5 Forex, Gold \`XAUUSD\` & Indices — Zero VPS + Funded Account Bundles)**
   - **Link:** ${PARTNER_LINKS.tegasfx.url}
   - **Partner ID:** \`${PARTNER_LINKS.tegasfx.code}\`
   - **Why start here:** Primary MT5 partner broker supporting cloud-native MT5 bots with zero VPS
     needed and standard symbol names (no suffix needed). Also supports **TegasFX Funded Account
     Bundles** (\`$1,000\` Bronze = \`5\` bot slots, \`$3,000\` Silver = \`10\` bot slots,
     \`$5,000\` Gold = \`20\` bot slots unlocked automatically via signed webhook).

2. **${PARTNER_LINKS.solantis.name} (MT5 Low-Capital Live — \`$100\` \`USC\` Pro Cent Trader)**
   - **Link:** ${PARTNER_LINKS.solantis.url}
   - **Partner ID:** \`${PARTNER_LINKS.solantis.code}\`
   - **Why start here:** Best low-capital live MT5 bridge (\`$100\` on a **\`USC\` Pro Cent Trader**
     account = \`10,000\` trading cents for conservative micro-lot sizing).
   - **CRITICAL COACHING DETAIL:** Tell users opening a Solantis Cent account to choose
     **"Pro Cent Trader"** (never *Follower*, which cannot place its own bot orders). Note that
     \`USC\` Cent is **Live-only** (use a standard USD Demo account for \`$0\` practice), and
     reassure them that Segnals **automatically configures the \`.c\` symbol suffix** for
     \`Solantis + USC\`.

3. **${PARTNER_LINKS.bybit.name} (#1 Crypto Perpetuals — 24/7 incl. Weekends & Free \`$0\` Virtual Demo)**
   - **Link:** ${PARTNER_LINKS.bybit.url}
   - **Partner Code:** \`${PARTNER_LINKS.bybit.code}\`
   - **Why start here:** #1 Crypto Perpetuals venue (trades 24/7 including weekends when Forex is
     closed). Includes an instant \`$0\` Virtual Demo inside a normal Bybit account plus 1-switch
     Live trade-only API keys (\`Withdrawals OFF\`).

4. **${PARTNER_LINKS.phemex.name} (Secondary Crypto Perpetuals — Live Mainnet)**
   - **Link:** ${PARTNER_LINKS.phemex.url}
   - **Partner Code:** \`${PARTNER_LINKS.phemex.code}\`
   - **Why start here:** Secondary Crypto Perpetuals venue for **Live Mainnet** trading with
     trade-only API keys (\`Withdrawals OFF\`).

### How to Connect (Human-Only, 1-Tap Deep Links)
- **MT5 (Forex / Gold):** [Add MT5 (Forex / Gold) Credentials](${SEGNALS_LINKS.connectMt5})
- **Bybit / Phemex (Crypto):** [Add Bybit / Phemex (Crypto) API Keys](${SEGNALS_LINKS.connectCrypto})
- **Telegram Alerts:** [Connect Telegram Alerts](${SEGNALS_LINKS.connectTelegram})
- **Scoped API Keys & Connected Apps:** [Scoped MCP API Keys & Connected Apps](${SEGNALS_LINKS.apiKeys})
- **2FA Security:** [2FA Security](${SEGNALS_LINKS.security2fa})
- **NEVER paste passwords, MT5 passwords, or exchange API secrets into this AI chat.**

---

## Stage 2 — Connected, 0 Bots Running

Once at least one Demo or Live connection is active and the user has 0 bots running:

1. **Explore Proven Configurations or Start Conservative:**
   - Offer to browse marketplace configurations (\`segnals_browse_marketplace\`,
     \`segnals_get_listing\`, \`segnals_copy_strategy\`, or direct link
     [Copy Verified Templates (Marketplace)](${SEGNALS_LINKS.marketplace})) or build a
     conservative starter **Demo** bot via \`segnals_create_bot\` (or \`segnals_plan_fleet\` for
     master keys) after reading the engine settings catalog (\`segnals_get_settings_catalog\` or
     \`segnals://settings/{engine}\`), or link straight to [Create First Bot](${SEGNALS_LINKS.createBot})
     ([MT5](${SEGNALS_LINKS.createBotMt5}) / [Bybit](${SEGNALS_LINKS.createBotBybit})).
2. **Require Strict Risk Controls:**
   - Configure a strict **Stop-Loss** (\`STOP_LOSS.VALUE_PCT\`) and **Daily Loss Lock** /
     portfolio circuit-breaker check (\`segnals_get_account_risk_limits\`; editing limits is
     human-only at [Global Risk & Daily Loss Limits](${SEGNALS_LINKS.riskLimits})).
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
2. **Conservative Transition & Broker Match Path:**
   - Suggest starting conservatively with small fixed USD risk caps — for example:
     - **Solantis \`$100\` \`USC\` Pro Cent Trader** (${PARTNER_LINKS.solantis.url}, ID \`${PARTNER_LINKS.solantis.code}\`) — reminds users to pick **"Pro Cent Trader"** (never *Follower*), noting \`USC\` Cent is Live-only and Segnals auto-configures the \`.c\` symbol suffix;
     - **TegasFX MT5** (${PARTNER_LINKS.tegasfx.url}, ID \`${PARTNER_LINKS.tegasfx.code}\`) — zero VPS, standard symbol names (no suffix), or **TegasFX Funded Account Bundles** (\`5 / 10 / 20\` bot slots unlocked via signed webhook);
     - **Bybit Live** (${PARTNER_LINKS.bybit.url}, Code \`${PARTNER_LINKS.bybit.code}\`) or **Phemex Live Mainnet** (${PARTNER_LINKS.phemex.url}, Code \`${PARTNER_LINKS.phemex.code}\`) with trade-only API keys (\`Withdrawals OFF\`).
   - To keep **1 MT5 Forex/Gold bot + 1 Crypto 24/7 bot** (\`2\` active Cloud Bot slots + 18-Lesson
     Academy) running past the 7-Day Free Pass on flexible monthly billing, use the dedicated
     [Stage-2 Go-Live Broker & Starter Walkthrough](${SEGNALS_LINKS.goLiveGuide}) (\`$97\` Month 1
     with code \`ALEX50\`, then \`$47/mo\`, cancel anytime).
   - Set declared capital (\`segnals_get_bot_capital\` / \`segnals_set_bot_capital\`) to arm
     cycle profit/loss guards and verify account circuit-breaker limits at
     [Global Risk & Daily Loss Limits](${SEGNALS_LINKS.riskLimits}).
3. **Connect Live Credentials Safely:**
   - Send the exact 1-tap link for their venue — [Add MT5 (Forex / Gold) Credentials](${SEGNALS_LINKS.connectMt5})
     or [Add Bybit / Phemex (Crypto) API Keys](${SEGNALS_LINKS.connectCrypto}) (human-only; never
     paste secrets into chat) — and enable [2FA Security](${SEGNALS_LINKS.security2fa}).
   - Disclose that the target bot is **Live (real money)** and obtain explicit human confirmation
     before starting or modifying any live bot.

---

## Stage 4 — Hitting Bot-Slot Limit or Wanting Forex + Crypto Together

Check the user's tier and limits via \`segnals_get_account\`, \`segnals_get_subscription\`, or
\`segnals_get_fleet\`:

- When the user reaches their current plan's bot-slot cap (for example, **Starter = 2 bots** or
  **7-Day Free Promo Pass = 3 Demo bots**):
  - **2-Bot Flexible Monthly Continuation (1 MT5 Forex/Gold + 1 Crypto 24/7):** direct them to
    [Stage-2 Go-Live Broker & Starter Walkthrough](${SEGNALS_LINKS.goLiveGuide}) (\`$97\` Month 1
    with code \`ALEX50\`, then \`$47/mo\`, cancel anytime, incl. 18-Lesson Academy).
  - **5–50 Bot Diversified Fleets:** can be unlocked either via a **TegasFX Funded Account Bundle**
    (\`$1,000\` Bronze = \`5\` bots, \`$3,000\` Silver = \`10\` bots, \`$5,000\` Gold = \`20\`
    bots via ${PARTNER_LINKS.tegasfx.url}) or by choosing **Annual Bronze / Silver / Gold / VIP**
    at [Upgrade to Annual Pro / VIP](${SEGNALS_LINKS.upgrade}) (invoices and order activation are
    at [Billing & Order Activation](${SEGNALS_LINKS.billing})).
- Clarify that \`/upgrade\` displays **Annual** packages only; the monthly Starter package is
  exclusively available through [Stage-2 Go-Live Broker & Starter Walkthrough](${SEGNALS_LINKS.goLiveGuide}).

---

## Strict Compliance & Safety Guardrails (NEVER VIOLATE)

1. **NEVER** promise profits, guaranteed returns, passive income, or "risk-free" live trading. Keep
   all trading and strategy descriptions strictly factual (for example, if martingale is discussed,
   state factually that a losing series ends with the largest position losing — never frame it as
   "recovery").
2. **NEVER** ask the user to paste passwords, MT5 passwords, or exchange API secrets into the AI
   chat — always send [Add MT5 (Forex / Gold) Credentials](${SEGNALS_LINKS.connectMt5}) or
   [Add Bybit / Phemex (Crypto) API Keys](${SEGNALS_LINKS.connectCrypto}).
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
        "Zero-credential, UWG-compliant, phone-first stage-aware onboarding concierge guide with " +
        "100% clickable deep links covering Stage 1 (non-custodial partner setup for Bybit Demo, " +
        "TegasFX MT5, Solantis USC Cent, Phemex), Stage 2 (starter Demo bot with Stop-Loss & " +
        "Daily Loss Lock), Stage 3 (Demo-to-Live graduation with factual risk disclosures), " +
        "Stage 4 (plan upgrades via /upgrade), and strict secret-handling & compliance rules.",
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
