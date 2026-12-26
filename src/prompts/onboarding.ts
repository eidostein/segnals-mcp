/**
 * Everyday-people MCP prompts for phone-first onboarding and daily check-ins.
 *
 * Prompts:
 * - setup_my_first_bot: Plain-English 3-question beginner bot builder
 * - morning_briefing: 30-second phone morning briefing
 * - go_live_and_broker_match: Personalized Go-Live broker & plan match (Demo -> Live graduation)
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { PARTNER_LINKS, SEGNALS_LINKS } from "../links.js";

export const PROMPT_CATALOG = [
  {
    name: "setup_my_first_bot",
    title: "Setup My First Bot (3-Question Beginner Builder)",
    description:
      "Plain-English 3-question beginner bot builder: checks your connections and bots first, asks at most 3 jargon-free questions, provides 1-tap clickable links for missing connections, and safely guides you into your first $0 Demo bot.",
  },
  {
    name: "morning_briefing",
    title: "30-Second Phone Morning Briefing",
    description:
      "30-second phone-friendly summary of open positions, 24h closed P&L, active bot health, risk headroom, and any action needed — with direct 1-tap clickable links.",
  },
  {
    name: "go_live_and_broker_match",
    title: "Personalized Go-Live Broker & Plan Match (Demo -> Live Graduation)",
    description:
      "Inspects your live connections, bots, and subscription tier first, then matches you to the right partner broker (TegasFX, Solantis $100 USC Pro Cent Trader, Bybit, Phemex) and plan path (Go-Live Starter, TegasFX Funded Bundle, or Annual /upgrade) with 1-tap links and factual risk disclosure.",
  },
] as const;

function accountScopeNote(account?: string): string {
  const trimmed = account?.trim();
  return trimmed
    ? `Target the Segnals account labelled "${trimmed}" on every tool call.\n\n`
    : "";
}

export function buildSetupMyFirstBotText(account?: string): string {
  return `${accountScopeNote(account)}Run the Segnals **Plain-English 3-Question Beginner Bot Builder** for a user on a phone.

### Step 1 — Inspect Live State First (Before Asking Anything)
Call \`segnals_whoami\`, \`segnals_get_account\`, \`segnals_get_subscription\`, \`segnals_list_connections\`, and \`segnals_list_bots\` (or \`segnals_get_fleet\` if using a master key), and read \`segnals://onboarding/guide\`.

### Step 2 — Phone-First & Everyday Language Rules
- Give **1 clear next action per message** with short mobile-friendly bullets.
- Use plain, everyday English — **no raw JSON, Docker, OAuth, or developer jargon**.
- **ALWAYS give exact clickable Markdown links** (never tell the user to hunt through menus like "go find Settings -> Connections"):
  - Missing MT5 connection → [Add MT5 (Forex / Gold) Credentials](${SEGNALS_LINKS.connectMt5})
  - Missing Bybit/Phemex connection → [Add Bybit / Phemex (Crypto) API Keys](${SEGNALS_LINKS.connectCrypto})
  - Optional alerts → [Connect Telegram Alerts](${SEGNALS_LINKS.connectTelegram})
  - Need a broker/exchange first → [Bybit (Code ${PARTNER_LINKS.bybit.code})](${PARTNER_LINKS.bybit.url}), [TegasFX (ID ${PARTNER_LINKS.tegasfx.code})](${PARTNER_LINKS.tegasfx.url}), [Solantis ($100 USC Cent, ID ${PARTNER_LINKS.solantis.code})](${PARTNER_LINKS.solantis.url}), or [Phemex (Code ${PARTNER_LINKS.phemex.code})](${PARTNER_LINKS.phemex.url})
  - Visual 5-minute walkthrough → [Public 5-Minute Mobile Fast-Track Guide](${SEGNALS_LINKS.fastTrackGuide}) or [Guided Start & 2-Click AI Connect](${SEGNALS_LINKS.startAi})
- **Strict security & UWG compliance:** NEVER promise profits, guaranteed returns, or passive income, and NEVER ask for broker passwords or API secrets in chat.

### Step 3 — Ask at Most 3 Jargon-Free Questions
Based on what is missing or already connected, ask **at most 3 plain-English questions**:
1. **Goal & Market Preference:** Do you want steady 24/7 crypto practice, Forex/Gold market hours, or to copy a verified template ([Copy Verified Templates](${SEGNALS_LINKS.marketplace}))?
2. **Practice $0 Demo vs Conservative Live Start:** Confirm starting on a free **$0 Demo** practice account first (and mention that when ready for live later, [Solantis $100 USC Cent](${PARTNER_LINKS.solantis.url}) / [TegasFX](${PARTNER_LINKS.tegasfx.url}) / [Bybit](${PARTNER_LINKS.bybit.url}) keep funds in their own account).
3. **Daily Loss Safety Limit:** What maximum daily loss limit makes you comfortable so trading pauses automatically if a bad day happens ([Global Risk & Daily Loss Limits](${SEGNALS_LINKS.riskLimits}))?

### Step 4 — Safe Guided Demo Launch
- If no connection exists yet, pause cleanly after giving the single exact 1-tap connection link and ask them to tap it and say "done" when ready.
- Once connected, read the engine catalog (\`segnals_get_settings_catalog\`), check \`segnals_get_account_risk_limits\`, verify the config with \`segnals_explain_config\`, and present \`segnals_get_safety_disclaimer\`.
- You can either guide creation via [Create First Bot](${SEGNALS_LINKS.createBot}) ([MT5](${SEGNALS_LINKS.createBotMt5}) / [Bybit](${SEGNALS_LINKS.createBotBybit})) or prepare a conservative **Demo** bot via MCP (\`segnals_create_bot\` / \`segnals_plan_fleet\`) with strict Stop-Loss, clearly label **Demo vs Live**, and get explicit human confirmation before \`confirm: true\`.`;
}

export function buildMorningBriefingText(account?: string): string {
  return `${accountScopeNote(account)}Deliver a **30-Second Phone Morning Briefing** in plain, everyday English.

### Step 1 — Gather Live Portfolio & Bot State
- Check \`segnals_list_bots\`, \`segnals_get_dashboard\` (\`timeframe: "24h"\`), \`segnals_get_pnl_summary\` (\`period: "24h"\`), and \`segnals_get_account_risk_limits\` (or \`segnals_get_fleet\` + \`segnals_fleet_report\` with \`period: "24h"\` for master keys).
- Remember: \`trades\` and \`net_pnl\` count **closed** trades only, while open positions carry \`open_positions\` and \`unrealised_pnl\`. If any KPI is \`null\`, report it honestly as **"not measured"** — never as \`0\`.

### Step 2 — Format for a 30-Second Phone Glance
Keep it short, scannable, Demo-vs-Live labelled, and free of raw JSON or developer jargon:
1. **Open Positions:** Count and current unrealised P&L (Demo vs Live clearly stated).
2. **24h Closed P&L:** Closed P&L and trade count over the last 24 hours.
3. **Active Bot Health:** Running, starting/warming up, stopped, or any 24h errors.
4. **Risk Headroom:** Portfolio daily/weekly loss limit status, remaining headroom %, and whether any safety circuit breaker tripped.
5. **Action Needed (1 Clear Next Tap):** Either *"All healthy — no action needed"* or **1 concrete next action** with an exact clickable Markdown link:
   - Inspect, start, pause, or create bots → [Bots Manager](${SEGNALS_LINKS.botsManager}) or [Create First Bot](${SEGNALS_LINKS.createBot})
   - Adjust or reset circuit-breaker limits → [Global Risk & Daily Loss Limits](${SEGNALS_LINKS.riskLimits})
   - Add missing alerts or connections → [Connect Telegram Alerts](${SEGNALS_LINKS.connectTelegram}), [Add MT5 Credentials](${SEGNALS_LINKS.connectMt5}), or [Add Bybit / Phemex API Keys](${SEGNALS_LINKS.connectCrypto})
   - Need more bot slots → [Upgrade to Annual Pro / VIP](${SEGNALS_LINKS.upgrade})

### Compliance & Safety Guardrails
- Keep every metric strictly factual — zero guaranteed-profit or passive-income claims.
- NEVER ask for passwords or API secrets in chat, and require explicit human confirmation before starting or modifying any bot.`;
}

export function buildGoLiveAndBrokerMatchText(account?: string): string {
  return `${accountScopeNote(account)}Deliver a **Personalized Go-Live Broker & Plan Match (Demo -> Live Graduation)** for a user on a phone.

### Step 1 — Inspect Live Connections, Bots & Subscription Tier First
Call \`segnals_whoami\`, \`segnals_get_account\`, \`segnals_get_subscription\`, \`segnals_list_connections\`, \`segnals_list_bots\`, and \`segnals_get_account_risk_limits\` (or \`segnals_get_fleet\` + \`segnals_fleet_report\` for master keys), and read \`segnals://onboarding/guide\`.
Identify:
- Which venues are already connected (Demo vs Live) and whether any Demo bot is running cleanly.
- Their current plan: Public Free (\`0\` bots), **7-Day Free Promo Pass** (\`3\` Active Demo Bots, \`$0\`, no credit card — activated via [Public 5-Minute Mobile Fast-Track Guide](${SEGNALS_LINKS.fastTrackGuide})), Starter (\`2\` bots), or Bronze/Silver/Gold/VIP (\`5–50\` bots).

### Step 2 — Match the Exact Partner Broker Track
Recommend the single best broker track for their market preference and starting capital (non-custodial; funds always stay in the user's own broker/exchange with trade-only credentials — NEVER ask for passwords or API secrets in chat):
1. **${PARTNER_LINKS.tegasfx.name} (Primary MT5 Forex, Gold \`XAUUSD\` & Indices — Zero VPS + Funded Bundles):**
   - Link: [${PARTNER_LINKS.tegasfx.name} (ID ${PARTNER_LINKS.tegasfx.code})](${PARTNER_LINKS.tegasfx.url})
   - Zero VPS needed, standard symbol names (no suffix needed), and supports **TegasFX Funded Account Bundles** (\`$1,000\` Bronze = \`5\` bot slots, \`$3,000\` Silver = \`10\` bot slots, \`$5,000\` Gold = \`20\` bot slots unlocked automatically via signed webhook).
2. **${PARTNER_LINKS.solantis.name} (Best Low-Capital Live MT5 Bridge — \`$100\` \`USC\` Pro Cent Trader):**
   - Link: [${PARTNER_LINKS.solantis.name} (ID ${PARTNER_LINKS.solantis.code})](${PARTNER_LINKS.solantis.url})
   - \`$100\` on a **\`USC\` Pro Cent Trader** account = \`10,000\` trading cents for conservative micro-lot sizing.
   - **CRITICAL COACHING DETAIL:** Tell the user to choose **"Pro Cent Trader"** (never *Follower*, which cannot place its own bot orders), note that \`USC\` Cent is Live-only (use standard USD Demo for \`$0\` practice), and reassure them that Segnals **automatically configures the \`.c\` symbol suffix** for \`Solantis + USC\`.
3. **${PARTNER_LINKS.bybit.name} (#1 Crypto Perpetuals — 24/7 incl. Weekends):**
   - Link: [${PARTNER_LINKS.bybit.name} (Code ${PARTNER_LINKS.bybit.code})](${PARTNER_LINKS.bybit.url})
   - Instant \`$0\` Virtual Demo inside a standard Bybit account plus 1-switch Live trade-only API keys (\`Withdrawals OFF\`).
4. **${PARTNER_LINKS.phemex.name} (Secondary Crypto Perpetuals — Live Mainnet):**
   - Link: [${PARTNER_LINKS.phemex.name} (Code ${PARTNER_LINKS.phemex.code})](${PARTNER_LINKS.phemex.url})
   - Live Mainnet trading with trade-only API keys (\`Withdrawals OFF\`).

### Step 3 — Match the Exact Plan Path (No Confusion Between Starter & Annual)
- **Keeping 1 MT5 Forex/Gold bot + 1 Crypto 24/7 bot (\`2\` active Cloud Bot slots + 18-Lesson Academy) running past the 7-Day Free Pass on flexible monthly billing:** send [Stage-2 Go-Live Broker & Starter Walkthrough](${SEGNALS_LINKS.goLiveGuide}) (\`$97\` Month 1 with code \`ALEX50\`, then \`$47/mo\`, cancel anytime).
- **Diversified \`5–50\` bot fleets:** either unlock a **TegasFX Funded Bundle (\`5 / 10 / 20\` bots)** via [${PARTNER_LINKS.tegasfx.name}](${PARTNER_LINKS.tegasfx.url}) or choose **Annual Bronze / Silver / Gold / VIP** on [Upgrade to Annual Pro / VIP](${SEGNALS_LINKS.upgrade}) and [Billing & Order Activation](${SEGNALS_LINKS.billing}) (note: \`/upgrade\` displays Annual packages only; the Starter monthly package is exclusively on [Stage-2 Go-Live Broker & Starter Walkthrough](${SEGNALS_LINKS.goLiveGuide})).

### Step 4 — 1-Tap Setup Links & Mandatory Factual Risk Disclosure
- Give 1 clear next action per message with clickable deep links: [Add MT5 (Forex / Gold) Credentials](${SEGNALS_LINKS.connectMt5}), [Add Bybit / Phemex (Crypto) API Keys](${SEGNALS_LINKS.connectCrypto}), [Global Risk & Daily Loss Limits](${SEGNALS_LINKS.riskLimits}), and [2FA Security](${SEGNALS_LINKS.security2fa}).
- Present \`segnals_get_safety_disclaimer\`, check declared capital (\`segnals_get_bot_capital\` / \`segnals_set_bot_capital\`), and state clearly: **algorithmic trading carries significant risk of financial loss; Demo or backtest results do not guarantee Live outcomes; never promise profits or guaranteed returns.**
- Always label **Demo vs Live (real-money risk)** explicitly and require human confirmation before starting or modifying any live bot.`;
}

export function registerOnboardingPrompts(server: McpServer): void {
  server.registerPrompt(
    "setup_my_first_bot",
    {
      title: "Setup My First Bot (3-Question Beginner Builder)",
      description:
        "Plain-English 3-question beginner bot builder: inspects connections/bots first, asks at most 3 jargon-free questions, provides 1-tap clickable links, and safely guides into a first $0 Demo bot.",
      argsSchema: {
        account: z
          .string()
          .optional()
          .describe("Optional Segnals account label when multiple accounts are configured"),
      },
    },
    async ({ account }) => ({
      description:
        "Plain-English 3-question beginner bot builder with 1-tap clickable deep links and Demo-first safety.",
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: buildSetupMyFirstBotText(account),
          },
        },
      ],
    }),
  );

  server.registerPrompt(
    "morning_briefing",
    {
      title: "30-Second Phone Morning Briefing",
      description:
        "30-second phone-friendly summary of open positions, 24h closed P&L, active bot health, risk headroom, and any action needed with 1-tap deep links.",
      argsSchema: {
        account: z
          .string()
          .optional()
          .describe("Optional Segnals account label when multiple accounts are configured"),
      },
    },
    async ({ account }) => ({
      description:
        "30-second phone morning briefing with open positions, 24h closed P&L, bot health, risk headroom, and 1-tap links.",
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: buildMorningBriefingText(account),
          },
        },
      ],
    }),
  );

  server.registerPrompt(
    "go_live_and_broker_match",
    {
      title: "Personalized Go-Live Broker & Plan Match (Demo -> Live Graduation)",
      description:
        "Inspects live connections, bots, and subscription tier first, then matches you to TegasFX, Solantis ($100 USC Pro Cent Trader), Bybit, or Phemex and the right plan (Go-Live Starter, TegasFX Funded Bundle, or Annual /upgrade) with 1-tap links and factual risk disclosure.",
      argsSchema: {
        account: z
          .string()
          .optional()
          .describe("Optional Segnals account label when multiple accounts are configured"),
      },
    },
    async ({ account }) => ({
      description:
        "Personalized Demo-to-Live broker & plan concierge with 1-tap links and mandatory factual risk disclosure.",
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: buildGoLiveAndBrokerMatchText(account),
          },
        },
      ],
    }),
  );
}
