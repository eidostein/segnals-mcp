# Segnals MCP Server

Connect your Segnals trading account to your AI assistant — securely, by just talking. Connect in 2 clicks via the official **hosted connector** (`https://mcp.segnals.com/mcp`) in **Claude** or **ChatGPT** (Strict Read-Only Mode — no terminal, no manual API key), or run locally over `stdio` in **Antigravity, Cursor, and other local MCP clients** — all **50 tools** are available across the server.

[![CI Build Status](https://github.com/eidostein/segnals-mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/eidostein/segnals-mcp/actions)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/node-%3E%3D18-brightgreen)](https://nodejs.org)
[![MCP Compatible](https://img.shields.io/badge/MCP-Compatible-orange)](https://modelcontextprotocol.io)
[![Segnals MCP server](https://glama.ai/mcp/servers/eidostein/segnals-mcp/badges/score.svg)](https://glama.ai/mcp/servers/eidostein/segnals-mcp)

*Built by [Segnals](https://segnals.com) · Secure Algorithmic Trading Ecosystem*

Browse all 50 tools, inspect the quality score, or test online via [Glama MCP Directory](https://glama.ai/mcp/servers/eidostein/segnals-mcp) and [MCP Inspector](https://glama.ai/mcp/inspector).

---

## Table of Contents
- [See It in Action](#see-it-in-action)
- [What Is This? / What Is Segnals?](#what-is-this--what-is-segnals)
- [Features & Capability Overview](#features--capability-overview)
- [Quickstart (60 Seconds)](#quickstart-60-seconds)
- [Getting Your API Key (Onboarding)](#getting-your-api-key-onboarding)
- [Installation](#installation)
- [Client Configuration](#client-configuration)
- [Authentication & Scopes](#authentication--scopes)
- [Tool Reference](#tool-reference)
- [Security Model](#security-model)
- [Safety & Disclaimer](#safety--disclaimer)
- [Example Use-Cases & Prompt Library](#example-use-cases--prompt-library)
- [Architecture](#architecture)
- [Compatibility Matrix](#compatibility-matrix)
- [Troubleshooting](#troubleshooting)
- [For AI Agents](#for-ai-agents)
- [Roadmap](#roadmap)
- [Contributing & Support](#contributing--support)
- [License](#license)

---

## See It in Action

Here is how a conversation with an MCP-enabled agent flows:

### Use Case 1: Checking Portfolio Performance
> **User**: *How did my bots perform in October?*
>
> **Agent**: *(Calls `segnals_get_pnl_summary({ start_date: "2026-10-01", end_date: "2026-11-01" })`)*
>
> **Agent**: You have 3 active bots out of 5. From 1 October to 1 November:
> *   **Total PnL**: +$245.50
> *   **Win Rate**: 68%
> *   **Trades**: 25

### Use Case 2: Strategy Creation with Two-Step Confirmation Gate
> **User**: *Set up a new Conservative EURUSD Forex bot with 2:1 Reward ratio.*
>
> **Agent**: *(Calls `segnals_create_strategy` with `confirm: false`)*
>
> **Agent**: ✋ **Preview Strategy Configuration**:
> *   **Name**: Conservative EURUSD Trend
> *   **Symbol**: EURUSD
> *   **Asset Class**: Forex (MetaTrader 5)
> *   **Leverage**: 1:30
> *   **Risk Parameters**: Stop Loss = 20 pips, Take Profit = 40 pips (2:1 Ratio)
> *   **Estimated Drawdown Warning**: 1.5%
>
> To proceed and save this bot to your dashboard, please reply with **"confirm"**.
>
> **User**: *Confirm*
>
> **Agent**: *(Calls `segnals_create_strategy` with `confirm: true`)*
>
> **Agent**: ✅ Strategy has been created successfully. You can find it on your dashboard or manage it here by asking me to list your bots.

---

## What Is This? / What Is Segnals?

**Segnals** is an institutional-grade, multi-tenant algorithmic trading and AI ecosystem. It enables retail traders and quants to write, backtest, and deploy high-frequency trading (HFT) bots across cryptocurrency exchanges (via CCXT) and Forex brokers (via a custom MetaTrader 5 Redis bridge).

The **Segnals MCP Server** (`v0.3.3`) is a thin, secure gateway designed for the Model Context Protocol (MCP). It exposes **50 tools** across two connection methods:

*   **Hosted 2-Click Connector (`https://mcp.segnals.com/mcp`)**: For **Claude (`claude.ai`, Desktop, Mobile, Claude Code)** and **ChatGPT**. Sign in with your Segnals account, review the permissions, and start talking — no terminal commands and no manual API keys. Runs in **Strict Read-Only Mode** by default.
*   **Local `stdio` Server**: For **Antigravity, Cursor, and other local MCP clients** (or when you need opt-in write/control scopes or multiple accounts). Run locally via Docker (`ghcr.io/eidostein/segnals-mcp:latest`) or a local build with a scoped API key from **Settings → API Keys**.

> ### 🔒 What Is Available Right Now (Strict Read-Only Mode)
>
> The official hosted connector (`https://mcp.segnals.com/mcp`) runs in **Strict Read-Only Mode** by default, granting only these **5 read-only permissions**:
>
> *   `read:account` — account profile, subscription plan, and bot limits (never passwords or secrets)
> *   `read:stats` — performance metrics, PnL, win rate, drawdown, and trade history
> *   `read:bots` — your bots, live status, strategy configs, and execution logs
> *   `read:marketplace` — browse published strategies and performance metrics
> *   `read:news` — live economic calendar events, release actuals, and market news
>
> **Locked off by default on the Hosted Connector:**
> *   🔒 `write:*` and `control:bots` — creating, editing, deleting, starting, stopping, or restarting bots are locked off by default on the hosted connector. *(If you want bot creation or lifecycle control with two-step confirmation gates, connect locally over `stdio` with a scoped API key from **Settings → API Keys**.)*
>
> **Strictly impossible by design (always blocked, even with local API keys):**
> *   ❌ **Never moves, transfers, or withdraws funds** — no withdrawal or transfer permissions exist anywhere in the API.
> *   ❌ **Never reads or writes exchange API secrets or MT5 passwords** — all exchange and broker credentials live exclusively in the Segnals web dashboard.
> *   ❌ **Never changes your password, email, billing, or admin settings** — account security and admin routes are hard-blocked.
> *   ⚡ **Instant 1-click Disconnect** — revoke access immediately anytime in **Settings → API Keys → Connected Apps**.

---

## Features & Capability Overview

The server exposes **50 distinct tools** and one resource template structured across the following trading features:

*   **Several Accounts**: Hold one key per account under a label, list them, and name the account on every call.
*   **Account & Meta**: Verify the key and read the account tier, subscription, connected exchanges, and read-only portfolio circuit-breaker risk limits.
*   **Stats**: Read the dashboard and profit/loss for a period (24h, 7d, 30d, all, or a date range), per-bot performance, and trades.
*   **Life Cycle Control, Capital & Multi-TP**: Create, update, start, stop, restart, and delete bots; read and declare bot trading capital; configure Multi-Take-Profit targets (`TAKE_PROFIT_TARGETS`); inspect secret-free TradingView webhook status.
*   **Filters, Chart Patterns & News Trading**: Switch indicator gates (ADX, RSI, EMA, ATR), configure 14-pattern recognition (`PATTERN_RECOGNITION` — MT5, Bybit, and Phemex), MT5 news pause (`NEWS_FILTER`), MT5 swap cost filter (`SWAP_FILTER`), and universal news trading (`NEWS_TRADE` — MT5, Bybit, and Phemex Demo & Live).
*   **Marketplace**: Browse listings, copy paid or free strategies, and manage public offerings.
*   **Market Feed & Calendar**: Read the market newsfeed, ForexFactory economic calendar, and crypto/central-bank news intake items.
*   **Settings Catalog**: Every setting of each engine (mt5, bybit, phemex, grid) with its type, unit, range, default, meaning and money flag, as a tool and as the resource `segnals://settings/{engine}`.
*   **Fleet (master key)**: Read the fleet a master key manages, with its policy and allowed connections, and the fleet's KPI report for 24h, 7d or 30d. Check a plan of many changes (it changes nothing), apply a checked plan the person approved, follow it, and stop every bot of the fleet at once.

*For inputs, outputs, and JSON examples for each tool, see the [Tool Reference Guide](docs/TOOLS.md).*

---

## Quickstart (60 Seconds)

### Option 1: Hosted 2-Click Connector (Claude & ChatGPT — No Terminal, No API Key)

Connect from **Claude (`claude.ai`, Desktop, Mobile, Claude Code)** or **ChatGPT** with nothing installed:

1.  **Add the official Hosted MCP URL** in your AI assistant: `https://mcp.segnals.com/mcp`
    *   **Claude (`claude.ai`, Desktop, Mobile, Claude Code)**: **Settings → Connectors → Add custom connector** → paste `https://mcp.segnals.com/mcp` → **Connect**.
    *   **ChatGPT**: **Settings → Apps & Connectors → Create** → paste `https://mcp.segnals.com/mcp` → sign in & approve.
2.  **Approve permissions on Segnals**: Sign in to your Segnals account, review the **5 read-only permissions** (`read:account`, `read:stats`, `read:bots`, `read:marketplace`, `read:news` — `write:*` and `control:bots` are locked off by default), pick **Demo bots only** (default) or **All my bots**, and click **Allow**.
3.  **Verify Connection**: Ask your assistant:
    > *"Use segnals_whoami to verify who I am connected as on Segnals."*

Disconnect in 1 click at any time in **Settings → API Keys → Connected Apps → Disconnect**. See [docs/AUTHENTICATION.md](docs/AUTHENTICATION.md) and [docs/SAFETY.md](docs/SAFETY.md) for full security details.

### Option 2: Local `stdio` (Antigravity, Cursor & Other Local MCP Clients)

### 1. Get a Scoped API Key
Log in to your dashboard at [segnals.com](https://segnals.com), navigate to **Settings → API Keys**, generate a key, and select the scopes you need (start with read-only: `read:account`, `read:stats`, `read:bots`, `read:marketplace`, `read:news`). Copy the token (`sk_live_...` or `sk_test_...`).

### 2. Add the MCP Server to Your Client
Add the server to your local MCP client config (see per-client configs below). This runs the published Docker image, so Docker must be installed (to build from source instead, see [Installation](#installation)):

```json
{
  "mcpServers": {
    "segnals-mcp": {
      "command": "docker",
      "args": ["run", "--rm", "-i", "-e", "SEGNALS_API_KEY", "ghcr.io/eidostein/segnals-mcp:latest"],
      "env": {
        "SEGNALS_API_KEY": "sk_live_your_actual_key_here"
      }
    }
  }
}
```

### 3. Verify Connection
Restart your client and ask the agent:
> *"Use segnals_whoami to verify who I am connected as on Segnals."*

---

## Getting Your API Key (Onboarding)

To integrate your agent with your account, you must mint a Developer API Key:

1.  Navigate to **Settings → API Keys** on your dashboard.
2.  Click **Generate Key** and assign a descriptive label.
3.  **Select Scopes**: It is recommended to choose only read-only scopes (`read:account`, `read:stats`, `read:bots`) for your first setup. Add write permissions as needed.
4.  Specify an optional IP allowlist or expiration date if desired.
5.  Click **Generate**.
6.  **Copy Token**: Copy the displayed token (`sk_live_...`) immediately. It will only be shown once.

> [!WARNING]
> **API Key Safety**: NEVER paste your raw API key in a chat prompt. Agents might accidentally save it or leak it in subsequent sessions. Always inject keys securely through environment variables (`SEGNALS_API_KEY`) as shown in the configurations.

For more details, see the [Onboarding Guide](docs/GETTING_STARTED.md).

---

## Installation

There are two ways to run the Segnals MCP server. The package is not published to npm, so there is no `npm install` for it.

### Method A: Docker image (GHCR)
The public image is `ghcr.io/eidostein/segnals-mcp`. `-i` keeps stdin open, which the MCP stdio transport needs; `-e SEGNALS_API_KEY` passes the key from your environment into the container:
```bash
export SEGNALS_API_KEY=sk_live_your_key_here
docker run --rm -i -e SEGNALS_API_KEY ghcr.io/eidostein/segnals-mcp:latest
```
The image is rebuilt on each release tag, so `latest` is the last release. To run what is on `main` today, build from source.

### Method B: Build from source
Requires Node.js >= 18.
```bash
git clone https://github.com/eidostein/segnals-mcp.git
cd segnals-mcp
npm ci
npm run build
export SEGNALS_API_KEY=sk_live_your_key_here
node dist/index.js
```

### Several accounts
One server can act for several Segnals accounts, one key per account. Instead of `SEGNALS_API_KEY`, set `SEGNALS_ACCOUNTS_FILE` to a local JSON file of labelled keys:
```json
{
  "accounts": [
    { "label": "vip-a", "key": "sk_test_your_first_key" },
    { "label": "vip-b", "key": "sk_test_your_second_key" }
  ]
}
```
Only you may be able to read the file, as with an ssh private key; the server refuses to start otherwise:
```bash
chmod 600 ~/.config/segnals/accounts.json
export SEGNALS_ACCOUNTS_FILE=~/.config/segnals/accounts.json
node dist/index.js
```
Every tool then takes `account`, the label, and refuses a call without it, listing the labels; only `segnals_list_accounts` needs none, since it lists every label and its key's mode (never the key). Every answer starts with the label it acted on. Setting both `SEGNALS_ACCOUNTS_FILE` and `SEGNALS_API_KEY` is refused. For client configs and the file's rules, see [Several accounts](docs/CONFIGURATION.md#several-accounts).

---

## Client Configuration

Choose the connection path for your AI client:

| Client | Recommended Setup | Connection |
|---|---|---|
| **Claude (`claude.ai`, Desktop, Mobile, Claude Code)** | Hosted 2-Click Connector | `https://mcp.segnals.com/mcp` (no terminal, no manual API key) |
| **ChatGPT** | Hosted 2-Click Connector | `https://mcp.segnals.com/mcp` (no terminal, no manual API key) |
| **Antigravity, Cursor, and other local MCP clients** | Local `stdio` (Docker or local build) | `ghcr.io/eidostein/segnals-mcp:latest` or `node dist/index.js` + scoped API key from **Settings → API Keys** |

### Hosted 2-Click Connector (Claude & ChatGPT)

Paste `https://mcp.segnals.com/mcp` — no install, no terminal, and no manual API key. Sign in with your Segnals account and approve the **Strict Read-Only Mode** permissions:

*   **Claude (`claude.ai`, Desktop, Mobile, Claude Code)**: **Settings → Connectors → Add custom connector** → paste `https://mcp.segnals.com/mcp` → **Connect** → sign in & click **Allow**.
*   **ChatGPT**: **Settings → Apps & Connectors → Create** → paste `https://mcp.segnals.com/mcp` → sign in & approve permissions.

### Local `stdio` Clients (Antigravity, Cursor, and Other Local MCP Clients)

Local MCP clients run the server over standard input/output (`stdio`) with a scoped API key from **Settings → API Keys** (also usable in Claude Desktop or Claude Code if you want opt-in write/control scopes or multi-account setups):

### 1. Antigravity
Open **MCP Servers → Manage MCP Servers → View raw config** and add to `mcpServers`:
```json
{
  "mcpServers": {
    "segnals-mcp": {
      "command": "docker",
      "args": ["run", "--rm", "-i", "-e", "SEGNALS_API_KEY", "ghcr.io/eidostein/segnals-mcp:latest"],
      "env": {
        "SEGNALS_API_KEY": "${env:SEGNALS_API_KEY}"
      }
    }
  }
}
```
If you built from source, use `"command": "node"` and `"args": ["/absolute/path/to/segnals-mcp/dist/index.js"]` instead.

### 2. Cursor
Navigate to **Settings → Tools & MCP → New MCP Server** (or `.cursor/mcp.json`):
1.  **Name**: `segnals`
2.  **Type**: `command`
3.  **Command**: `docker run --rm -i -e SEGNALS_API_KEY ghcr.io/eidostein/segnals-mcp:latest` (or `node /absolute/path/to/segnals-mcp/dist/index.js` for a build from source)
4.  **Environment Variables**: Key = `SEGNALS_API_KEY`, Value = `sk_live_...`

### 3. Claude Desktop / Claude Code (Optional Local `stdio` Mode)
For Claude users who want local `stdio` (for example, opt-in write/control scopes or multi-account setups):

*   **Claude Desktop** (`~/Library/Application Support/Claude/claude_desktop_config.json` on macOS, `%APPDATA%\Claude\claude_desktop_config.json` on Windows):
```json
{
  "mcpServers": {
    "segnals-mcp": {
      "command": "docker",
      "args": ["run", "--rm", "-i", "-e", "SEGNALS_API_KEY", "ghcr.io/eidostein/segnals-mcp:latest"],
      "env": {
        "SEGNALS_API_KEY": "${env:SEGNALS_API_KEY}"
      }
    }
  }
}
```
*(Replace `${env:SEGNALS_API_KEY}` with your actual key or define it in your shell profile. For a local build, use `"command": "node"` and `"args": ["/absolute/path/to/segnals-mcp/dist/index.js"]`.)*

*   **Claude Code (CLI)**, with `SEGNALS_API_KEY` exported in the same shell:
```bash
claude mcp add segnals-mcp -- docker run --rm -i -e SEGNALS_API_KEY ghcr.io/eidostein/segnals-mcp:latest
```
For a build from source:
```bash
claude mcp add segnals-mcp -- node /absolute/path/to/segnals-mcp/dist/index.js
```

For more details, see the [Configuration Guide](docs/CONFIGURATION.md).

---

## Authentication & Scopes

Segnals MCP supports two authentication paths that enforce the exact same API permission model:

1.  **Hosted 2-Click Connector (`https://mcp.segnals.com/mcp`)**: For **Claude (`claude.ai`, Desktop, Mobile, Claude Code)** and **ChatGPT**. Sign in with your Segnals account — no manual API key required. Runs in **Strict Read-Only Mode** by default (`read:account`, `read:stats`, `read:bots`, `read:marketplace`, `read:news`), with **Demo bots only** selected by default and `write:*` / `control:bots` locked off. Disconnect in 1 click anytime in **Settings → API Keys → Connected Apps**.
2.  **Scoped API Keys (Local `stdio`)**: For **Antigravity, Cursor, and other local MCP clients** (or multi-account setups). Mint a key (`sk_live_…` or `sk_test_…`) in **Settings → API Keys** and pass it via `SEGNALS_API_KEY` (or `SEGNALS_ACCOUNTS_FILE` for multiple accounts).

The following scopes can be granted to a connection or API key (the hosted connector offers the 5 read-only scopes by default; `write:*` and `control:bots` are locked off on the hosted connector; `read:knowledge` and master-only `manage:fleet` are not offered on hosted connections):

| Scope | Category | Hosted Connector | Description / Enforced Permissions |
|---|---|---|---|
| `read:account` | Account | ✅ Available | Account profile, subscription plan, and bot limits (never passwords or secrets). |
| `read:stats` | Performance | ✅ Available | Performance metrics, PnL, win rate, drawdown, and trade history. |
| `read:bots` | Bots | ✅ Available | Your bots, live status, strategy configs, and execution logs. |
| `read:marketplace` | Marketplace | ✅ Available | Browse published strategies and performance metrics. |
| `read:news` | Market Feed | ✅ Available | Live economic calendar events, release actuals, and market news. |
| `write:bots` | Bots | 🔒 Locked off | Create, update, and delete trading bots; set capital, multi-take-profit, indicator filters, swap cost filter, pattern recognition, news pause, and universal news trading (local API key). |
| `control:bots` | Bots | 🔒 Locked off | Start, stop, and restart trading bots (local API key). |
| `write:strategies` | Strategies | 🔒 Locked off | Create a bot with a full strategy configuration in one call (local API key). |
| `write:marketplace` | Marketplace | 🔒 Locked off | Copy and publish marketplace strategies (local API key). |
| `manage:notifications` | Notifications | 🔒 Locked off | Fetch and save bot alerts and channel preferences (local API key). |
| `read:knowledge` | Support | — | Reserved. No tool uses it yet. |

The `read:knowledge` scope has no tool yet: it can be ticked on a key, but nothing in this server needs it. Sentiment, live prices and help search are not offered until the API has routes for them.

For detailed information, see the [Authentication Documentation](docs/AUTHENTICATION.md).

---

## Tool Reference

The following table summarizes the **50 tools** exposed by the Segnals MCP server. Every tool takes `account`, the label of the account to act on: optional with one account, required with several (except `segnals_list_accounts`, where it only narrows the list).

| Tool Name | Operation | Description | Required Scope | Confirmation |
|---|---|---|---|---|
| `segnals_list_accounts` | Read | The accounts this server holds keys for: labels, key modes, fleets. | none, local | No |
| `segnals_whoami` | Read | Verify the API key and show the username and tier. | any valid key | No |
| `segnals_get_capabilities` | Read | List all tools and the scope each one needs. | any valid key | No |
| `segnals_get_safety_disclaimer` | Read | Return the risk and safety disclaimer. | any valid key | No |
| `segnals_get_account` | Read | Account tier, subscription, and bot limits. | `read:account` | No |
| `segnals_get_subscription` | Read | Subscription plan and billing status. | `read:account` | No |
| `segnals_list_connections` | Read | Which exchanges are connected (yes/no only). | `read:account` | No |
| `segnals_get_account_risk_limits` | Read | Portfolio circuit-breaker loss limits and live drawdown status (human-only edits in Settings UI). | `read:account` | No |
| `segnals_get_dashboard` | Read | Dashboard overview for a period (timeframe or date range). | `read:stats` | No |
| `segnals_get_pnl_summary` | Read | Total PnL, win rate, and trade count for a period. | `read:stats` | No |
| `segnals_get_bot_performance` | Read | One bot's performance metrics. | `read:stats` | No |
| `segnals_get_trades` | Read | Trade history. | `read:stats` | No |
| `segnals_list_bots` | Read | List all bots with their status. | `read:bots` | No |
| `segnals_get_bot` | Read | One bot's full config and status. | `read:bots` | No |
| `segnals_get_bot_logs` | Read | One bot's execution logs. | `read:bots` | No |
| `segnals_get_strategy_schema` | Read | One bot's current config: the settings that can be changed. | `read:bots` | No |
| `segnals_explain_config` | Read | A bot's config with risk warnings (martingale, hedge martingale, leverage above 10x, stop-loss, grid basket SL, tight news-trade SL). | `read:bots` | No |
| `segnals_get_bot_capital` | Read | One bot's declared trading capital, drawdown floor, and capital history. | `read:bots` | No |
| `segnals_get_tv_webhook_status` | Read | Secret-free TradingView webhook operational status, queue depth, and recent deliveries. | `read:bots` | No |
| `segnals_create_bot` | Write | Create a new bot (starts stopped). | `write:bots` | ✋ **Yes** |
| `segnals_update_bot` | Write | Change a bot's config or name. | `write:bots` | ✋ **Yes** |
| `segnals_delete_bot` | Write | Permanently delete a bot. | `write:bots` | ✋ **Yes** |
| `segnals_set_bot_capital` | Write | Declare a bot's trading capital and optional currency. | `write:bots` | ✋ **Yes** |
| `segnals_set_pattern_recognition` | Write | Configure the 14 hardened chart patterns on MT5, Bybit, or Phemex bots (SELECTION_MODE unused). | `write:bots` | ✋ **Yes** |
| `segnals_set_news_trade` | Write | Configure universal news trading (NEWS_TRADE) on MT5, Bybit, or Phemex Demo & Live accounts. | `write:bots` | ✋ **Yes** |
| `segnals_set_news_filter` | Write | Configure the MT5 economic-calendar news pause (NEWS_FILTER). | `write:bots` | No |
| `segnals_set_swap_filter` | Write | Configure the MT5 overnight swap cost filter (SWAP_FILTER). | `write:bots` | No |
| `segnals_set_multi_tp` | Write | Configure Multi-Take-Profit targets (`TAKE_PROFIT_TARGETS`) on MT5, Bybit, or Phemex bots. | `write:bots` | ✋ **Yes** |
| `segnals_start_bot` | Control | Start a bot. | `control:bots` | ✋ **Yes** |
| `segnals_stop_bot` | Control | Stop a bot. | `control:bots` | No |
| `segnals_restart_bot` | Control | Restart a bot. | `control:bots` | ✋ **Yes** |
| `segnals_create_strategy` | Write | Create a bot and apply a full config in one call. | `write:strategies` | ✋ **Yes** |
| `segnals_set_indicator_filter` | Write | Switch an indicator gate (ADX, RSI, EMA, ATR) on or off and set its parameters. | `write:bots` | No |
| `segnals_browse_marketplace` | Read | Browse marketplace strategy listings. | `read:marketplace` | No |
| `segnals_get_listing` | Read | One listing's details and performance. | `read:marketplace` | No |
| `segnals_my_listings` | Read | Your own marketplace listings. | `read:marketplace` | No |
| `segnals_copy_strategy` | Write | Copy a marketplace strategy (free or paid). | `write:marketplace` | ✋ **Yes** |
| `segnals_publish_listing` | Write | Publish a bot as a marketplace listing (VIP). | `write:marketplace` | ✋ **Yes** |
| `segnals_get_news` | Read | Market newsfeed. | `read:news` | No |
| `segnals_get_news_calendar` | Read | Economic calendar (ForexFactory + BLS actuals) driving MT5 news pause and news trading. | `read:news` | No |
| `segnals_get_news_items` | Read | Ingested crypto and central-bank news items backing Bybit and Phemex news trading. | `read:news` | No |
| `segnals_get_notifications` | Read | Notification preferences. | `manage:notifications` | No |
| `segnals_set_notifications` | Write | Update notification preferences. | `manage:notifications` | No |
| `segnals_get_settings_catalog` | Read | Every setting of an engine: path, type, unit, range, default, meaning, money flag. | any valid key | No |
| `segnals_get_fleet` | Read | The master key's fleet: policy, bots, allowed connections, bot limit. | `manage:fleet` | No |
| `segnals_fleet_report` | Read | The fleet's KPIs per bot, per fleet and in total, and each bot's health. | `read:stats` | No |
| `segnals_plan_fleet` | Read | Check a plan of changes to the fleet: diff, risk, refusals. Changes no bot. | `manage:fleet` | No |
| `segnals_get_fleet_plan` | Read | One plan, its items and their statuses. | `manage:fleet` | No |
| `segnals_apply_fleet_plan` | Write | Apply a checked plan the person approved, once (Idempotency-Key). | `manage:fleet` | ✋ **Yes** |
| `segnals_stop_all_fleet` | Control | Stop every bot of the fleet at once. Only the account holder resumes it. | `manage:fleet` | No |

The resource template `segnals://settings/{engine}` (mt5, bybit, phemex, grid) holds the same catalog as `segnals_get_settings_catalog`, read with the first account the server holds. The fleet and plan tools answer only a master key, which the account holder creates in Settings → Bot manager, and only while the server's bot manager is on. A master key changes its fleet through plans only: every other write tool answers it 403 `use_fleet_plans`, and the answer names the fleet tools. The fleet reads and `segnals_plan_fleet` carry `readOnlyHint`; `segnals_apply_fleet_plan` and `segnals_stop_all_fleet` carry `destructiveHint`. The server's instructions tell the agent to read the catalog first, plan per account, show the person the diff, and apply only what the person approved.

*For complete usage specifications, see [docs/TOOLS.md](docs/TOOLS.md).*

---

## Security Model

The Segnals MCP integration enforces safety guidelines across both the hosted OAuth connector and local stdio:

1.  **Hashed Storage & Zero-Key Hosted Server**: API keys and sign-in tokens are stored only as cryptographic hashes server-side. The hosted connector holds **no** user API keys and **no** exchange credentials — every call is verified with Segnals in real time.
2.  **Strict Read-Only Mode & Instant 1-Click Disconnect**: The hosted connector grants only the **5 read-only permissions** by default (`write:*` and `control:bots` are locked off), with **Demo bots only** selected by default. Disconnect any connected app in 1 click anytime in **Settings → API Keys → Connected Apps**, or revoke/rotate a manual key without affecting your account password.
3.  **Two-Step Confirmation Gating**: When using a local API key with write/control scopes, destructive or financially significant tools (e.g., `segnals_create_bot`, `segnals_start_bot`, `segnals_copy_strategy`) require a `confirm: true` parameter. Calling them without `confirm: true` returns a safe JSON preview.
4.  **Exchange Credentials Isolation**: Exchange API secrets and MT5 passwords never leave the primary Segnals servers. AI agents can never read, export, or write exchange credentials.
5.  **Per-Key Rate Limiting & Auditing**: Every tool call is rate-limited (default 120 requests/minute per key) and audited in your account logs.
6.  **Strictly Impossible by Design**: Moving or withdrawing funds, reading or writing exchange secrets/MT5 passwords, and changing your password, email, billing, or admin settings are hard-blocked across both the hosted connector and local API keys.

For full technical security details, see [docs/AUTHENTICATION.md](docs/AUTHENTICATION.md) and [docs/SAFETY.md](docs/SAFETY.md).

---

## Safety & Disclaimer

> [!CAUTION]
> **Financial & Trading Risk**:
> Segnals is a software-as-a-service platform that provides algorithmic trading tools. All trades executed using this platform are at your own risk. Past performance does not guarantee future results. This software is not financial advice, and the authors of the Segnals MCP server do not take responsibility for financial losses incurred due to trading bot executions, configuration mistakes, or AI agent interactions. Configure stop losses carefully and evaluate your strategies in a test environment first.

---

## Example Use-Cases & Prompt Library

You can copy and paste the following prompts to guide your agent:

### Strategy Design & Deployment
> *"Check my active connection status. If connected, list all strategy schemas and help me design a low-risk Grid bot for BTCUSDT on Bybit."*
> Requires: `read:bots`, `write:bots`

### Performance Review
> *"Retrieve a summary of my bot performances. Identify which bot has the highest drawdown this week, pull its execution logs, and suggest parameter updates."*
> Requires: `read:stats`, `read:bots`

### Marketplace Discovery
> *"Browse the Strategy Marketplace for low-risk, high-rating Forex strategies. Explain the parameters of the top-performing item and copy it to my workspace."*
> Requires: `read:marketplace`, `write:marketplace`

---

## Architecture

The Segnals MCP Server acts as an intermediate translator between your local agent and the remote Segnals platform:

```
┌─────────────────────────────────┐
│        AI Agent / IDE           │ (Claude Desktop, Cursor, etc.)
└────────────────┬────────────────┘
                 │
                 │ stdio (std_in / std_out)
                 ▼
┌─────────────────────────────────┐
│    Segnals MCP Server (Local)   │
└────────────────┬────────────────┘
                 │
                 │ HTTPS (REST API) + Bearer API Key
                 ▼
┌─────────────────────────────────┐
│     Segnals REST API (Remote)   │ (Enforces Rate-Limits, Scopes, and Auditing)
└─────────────────────────────────┘
```

The hosted connector ([docs/HOSTED.md](docs/HOSTED.md)) is the same server run by Segnals with `SEGNALS_MCP_TRANSPORT=http`: **Claude (`claude.ai`, Desktop, Mobile, Claude Code)** and **ChatGPT** reach it directly at `https://mcp.segnals.com/mcp`, the server verifies your sign-in token with Segnals on each request, and holds no user key of its own.

---

## Compatibility Matrix

| Server Version | Transport | Segnals API | MCP SDK | Node.js | Supported Clients | Status |
|---|---|---|---|---|---|---|
| `v0.3.x` | Hosted (`https://mcp.segnals.com/mcp`) & Local `stdio` | `v1` | `^1.12.1` | `>=18` | **Hosted:** Claude (`claude.ai`, Desktop, Mobile, Claude Code), ChatGPT · **Local `stdio`:** Antigravity, Cursor, Windsurf, Copilot, Claude Desktop/Code | Current |
| `v0.2.x` | Local `stdio` | `v1` | `^1.12.1` | `>=18` | Claude Desktop, Claude Code, Cursor, Windsurf, Copilot | Previous |
| `v0.1.x` | Local `stdio` | `v1` | `^1.12.1` | `>=18` | Claude Desktop, Claude Code, Cursor, Windsurf, Copilot | Previous |

---

## Troubleshooting

### 1. The Server Does Not Appear in Claude Desktop
*   **Cause**: Invalid path configuration or Node.js missing from system path.
*   **Fix**: Check that the configured command starts the server from a terminal: `docker run --rm -i -e SEGNALS_API_KEY ghcr.io/eidostein/segnals-mcp:latest` needs Docker running, and a build from source needs Node.js (`node -v`) and an absolute path to `dist/index.js`. Check the Claude Desktop log files at `%APPDATA%\Claude\logs\mcp.log` or `~/Library/Logs/Claude/mcp.log`.

### 2. Error Code: 401 Unauthorized
*   **Cause**: Malformed, expired, or incorrect API key format.
*   **Fix**: Ensure your environment key is correctly configured as `export SEGNALS_API_KEY=sk_live_...` and that the prefix is correct. Make sure the key has not been revoked on the dashboard.

### 3. Error Code: 403 Forbidden
*   **Cause**: Either the API key lacks the scope the tool needs (the message names the scope), or the API refused the action for its own reason, such as a tier limit or a protected bot (the message starts with "Segnals refused this request" and gives the reason).
*   **Fix**: For a missing scope, verify the scope required by the tool (see [Tool Reference](#tool-reference)) and generate a new key on the dashboard with the appropriate scope. For any other refusal, act on the reason given: adding scopes does not change it.

### 4. Error Code: 429 Too Many Requests
*   **Cause**: Request rate limit exceeded.
*   **Fix**: Reduce the frequency of commands. AI loops can occasionally flood the API. Check that your client logic is not stuck in an execution loop.

For more details, see the [Troubleshooting Guide](docs/TROUBLESHOOTING.md).

---

## For AI Agents

🤖 **If you are an AI Agent**:
Read [AGENTS.md](AGENTS.md) and [llms.txt](llms.txt) first. These files contain specific context on tool naming rules, safety disclaimers, the mandatory confirmation workflow, and advice on choosing the correct API endpoint.

---

## Roadmap

*   [x] **Hosted 2-Click Connector** — delivered in **`v0.3.0`** ([#8](https://github.com/eidostein/segnals-mcp/pull/8) / [#14](https://github.com/eidostein/segnals-mcp/pull/14)): official hosted connector at `https://mcp.segnals.com/mcp` (`SEGNALS_MCP_TRANSPORT=http`, [docs/HOSTED.md](docs/HOSTED.md)) backed by the same **50 tools** engine. Connect from Claude (`claude.ai`, Desktop, Mobile, Claude Code) or ChatGPT in 2 clicks with nothing installed. *(Delivered in `v0.3.0`)*
*   [ ] **Advanced Backtesting**: Run backtest jobs directly from the command line. *(Planned)*
*   [ ] **Dynamic Telemetry WebSocket Stream**: Fetch sub-millisecond price changes. *(Planned)*

---

## Contributing & Support

We welcome contributions to the Segnals MCP server:
*   Report bugs and request features in [GitHub Issues](https://github.com/eidostein/segnals-mcp/issues).
*   Read [CONTRIBUTING.md](CONTRIBUTING.md) and [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).
*   For security reports, please refer to [SECURITY.md](SECURITY.md) to report vulnerabilities privately.
*   Contact support at `support@segnals.com`.

---

## License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.
