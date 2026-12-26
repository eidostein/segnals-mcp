/**
 * Canonical Segnals & official partner deep-link directory.
 *
 * Single source of truth shared across SERVER_INSTRUCTIONS, segnals://onboarding/guide,
 * onboarding prompts, and tool guidance so AI assistants always hand users exact
 * 1-tap clickable Markdown links rather than vague menu directions.
 */

export const SEGNALS_LINKS = {
  signUp: "https://segnals.com/sign-up?redirect=/start?focus=ai",
  startAi: "https://segnals.com/start?focus=ai",
  connectMt5: "https://segnals.com/settings?tab=connections&section=mt5",
  connectCrypto: "https://segnals.com/settings?tab=connections&section=crypto",
  connectTelegram: "https://segnals.com/settings?tab=connections&section=telegram",
  apiKeys: "https://segnals.com/settings?tab=apikeys",
  riskLimits: "https://segnals.com/settings?tab=risk",
  security2fa: "https://segnals.com/settings?tab=security",
  billing: "https://segnals.com/settings?tab=billing",
  botsManager: "https://segnals.com/bots-manager",
  createBot: "https://segnals.com/bots-manager?create=true",
  createBotMt5: "https://segnals.com/bots-manager?create=true&exchange=mt5",
  createBotBybit: "https://segnals.com/bots-manager?create=true&exchange=bybit",
  marketplace: "https://segnals.com/marketplace",
  upgrade: "https://segnals.com/upgrade",
  fastTrackGuide: "https://algopath.academy/en/fast-track",
  goLiveGuide: "https://algopath.academy/en/go-live",
} as const;

export const PARTNER_LINKS = {
  bybit: {
    name: "Bybit",
    code: "141103",
    url: "https://partner.bybit.com/b/141103",
  },
  tegasfx: {
    name: "TegasFX",
    code: "16677",
    url: "https://dash.tegasfx.com/links/go/16677",
  },
  solantis: {
    name: "Solantis",
    code: "141763",
    url: "https://register.solantis.pro/register?ibid=141763",
  },
  phemex: {
    name: "Phemex",
    code: "EJSNS7",
    url: "https://phemex.com/register?group=8304&referralCode=EJSNS7",
  },
} as const;

/**
 * Formatted Markdown directory of every 1-tap Segnals deep link and partner link.
 * Used in both SERVER_INSTRUCTIONS and segnals://onboarding/guide.
 */
export const CANONICAL_DEEP_LINK_DIRECTORY = `### Canonical 1-Tap Deep-Link Directory
Always send the exact Markdown link for the user's next step:
- [Free Sign-Up](${SEGNALS_LINKS.signUp})
- [Guided Start & 2-Click AI Connect](${SEGNALS_LINKS.startAi})
- [Add MT5 (Forex / Gold) Credentials](${SEGNALS_LINKS.connectMt5})
- [Add Bybit / Phemex (Crypto) API Keys](${SEGNALS_LINKS.connectCrypto})
- [Connect Telegram Alerts](${SEGNALS_LINKS.connectTelegram})
- [Scoped MCP API Keys & Connected Apps](${SEGNALS_LINKS.apiKeys})
- [Global Risk & Daily Loss Limits](${SEGNALS_LINKS.riskLimits})
- [2FA Security](${SEGNALS_LINKS.security2fa})
- [Billing & Order Activation](${SEGNALS_LINKS.billing})
- [Bots Manager](${SEGNALS_LINKS.botsManager})
- [Create First Bot](${SEGNALS_LINKS.createBot}) | [Create MT5 Bot](${SEGNALS_LINKS.createBotMt5}) | [Create Bybit Bot](${SEGNALS_LINKS.createBotBybit})
- [Copy Verified Templates (Marketplace)](${SEGNALS_LINKS.marketplace})
- [Upgrade to Annual Pro / VIP](${SEGNALS_LINKS.upgrade})
- [Public 5-Minute Mobile Fast-Track Guide](${SEGNALS_LINKS.fastTrackGuide})
- [Stage-2 Go-Live Broker & Starter Walkthrough](${SEGNALS_LINKS.goLiveGuide})

### Official Partner Broker & Exchange Links
- [${PARTNER_LINKS.bybit.name} (Code ${PARTNER_LINKS.bybit.code} — Free $0 Demo + Live Crypto)](${PARTNER_LINKS.bybit.url})
- [${PARTNER_LINKS.tegasfx.name} (ID ${PARTNER_LINKS.tegasfx.code} — MT5 Forex, Gold & Funded Bundles)](${PARTNER_LINKS.tegasfx.url})
- [${PARTNER_LINKS.solantis.name} (ID ${PARTNER_LINKS.solantis.code} — $100 USC Cent MT5 Live Start)](${PARTNER_LINKS.solantis.url})
- [${PARTNER_LINKS.phemex.name} (Code ${PARTNER_LINKS.phemex.code} — Crypto Perpetuals)](${PARTNER_LINKS.phemex.url})`;
