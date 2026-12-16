# Getting Started with Segnals MCP

Choose the setup that fits your AI client — both connect to the same **50 tools** server:

| Client | Recommended Setup | Connection |
|---|---|---|
| **Claude (`claude.ai`, Desktop, Mobile, Claude Code)** | Hosted 2-Click Connector | `https://mcp.segnals.com/mcp` (no terminal, no manual API key) |
| **ChatGPT** | Hosted 2-Click Connector | `https://mcp.segnals.com/mcp` (no terminal, no manual API key) |
| **Antigravity, Cursor, and other local MCP clients** | Local `stdio` (Docker or local build) | `ghcr.io/eidostein/segnals-mcp:latest` or `node dist/index.js` + scoped API key from **Settings → API Keys** |

---

## Prerequisites

- A [Segnals](https://segnals.com) account (free tier works for read-only)
- **For Hosted 2-Click Connector (Path A):** **Claude (`claude.ai`, Desktop, Mobile, Claude Code)** or **ChatGPT** — nothing else to install
- **For Local `stdio` (Path B):** Docker, to run the published image; or Node.js 18 or later, to build from source; plus a local MCP client (**Antigravity, Cursor**, Windsurf, Copilot, or Claude Desktop/Code in local mode)

---

## Path A: Hosted 2-Click Connector (Claude & ChatGPT — Zero Install)

### 1. Add the official Hosted MCP URL in your AI client

Use the single official Segnals hosted connector URL:

```
https://mcp.segnals.com/mcp
```

| Client | Steps |
|---|---|
| **Claude (`claude.ai`, Desktop, Mobile, Claude Code)** | Open **Settings → Connectors → Add custom connector**, paste `https://mcp.segnals.com/mcp`, and click **Connect**. |
| **ChatGPT** | Open **Settings → Apps & Connectors → Create**, paste `https://mcp.segnals.com/mcp`, and start sign-in. |

### 2. Approve permissions on Segnals

Your AI client opens Segnals so you can review and approve access:

1. **Sign in** to your Segnals account (if not already signed in, Segnals brings you right back to the approval screen).
2. **Verify** the app name and your signed-in Segnals account. Approve only requests you started yourself a moment ago.
3. **Review what IS available right now (Strict Read-Only Mode):**
   - `read:account` — account profile, subscription plan, and bot limits (never passwords or secrets)
   - `read:stats` — performance metrics, PnL, win rate, drawdown, and trade history
   - `read:bots` — your bots, live status, strategy configs, and execution logs
   - `read:marketplace` — browse published strategies and performance metrics
   - `read:news` — live economic calendar events, release actuals, and market news
4. **Locked off & strictly impossible by design:**
   - **Locked off by default on the hosted connector:** `write:*` and `control:bots` (creating, editing, deleting, starting, stopping, or restarting bots).
   - **Strictly impossible by design:** never moves or withdraws funds, never reads or writes exchange API secrets or MT5 passwords, and never changes your password, email, billing, or admin settings.
5. **Choose bot access scope:** **Demo bots only** (recommended default) or **All my bots**, then click **Allow** (or **Cancel** to deny).

### 3. Verify & disconnect in 1 click anytime

Ask your assistant: *"Use the segnals_whoami tool to verify the connection."*

To revoke access instantly at any time, go to **Settings → API Keys → Connected Apps** on Segnals and click **Disconnect**. Access ends immediately on the very next request.

---

## Path B: Local `stdio` Server (Antigravity, Cursor & Other Local MCP Clients)

### Step 1: Create Your Account

Sign up at [segnals.com](https://segnals.com) if you haven't already. You can explore
with a free account — read-only MCP tools work on all tiers.

### Step 2: Generate an API Key

1. Sign in and navigate to **Settings → API Keys**
2. Click **Create New Key**
3. Give it a descriptive name (e.g., "Claude MCP", "Cursor Agent")
4. Select the scopes you need (see table below)
5. Click **Generate** — **copy the key immediately** (it's shown only once!)

#### Scope Reference

| Scope | What It Unlocks | Recommended For |
|-------|-----------------|-----------------|
| `read:account` | Account details, subscription, connections | Everyone |
| `read:stats` | Dashboard, PnL, performance, trades | Everyone |
| `read:bots` | Bot list, config, logs, strategy schema, declared capital | Everyone |
| `write:bots` | Create, update, delete bots; filters, patterns, news settings | Bot management |
| `control:bots` | Start, stop, restart bots | Active trading |
| `write:strategies` | Create strategies with full config | Strategy building |
| `read:marketplace` | Browse marketplace listings | Exploring |
| `write:marketplace` | Copy and publish strategies | Marketplace users |
| `read:news` | Market newsfeed, economic calendar, news intake items | Market awareness |
| `read:knowledge` | Nothing yet: no tool uses this scope | — |
| `manage:notifications` | Notification preferences | All users |

**Starting out?** Select `read:account`, `read:stats`, and `read:bots` for a safe,
read-only experience. You can always create a new key with more scopes later.

### Step 3: Set Your API Key

Set the key as an environment variable — **never commit it to git or paste it in chat:**

```bash
export SEGNALS_API_KEY=sk_live_your_key_here
```

Or add it to your shell profile for persistence:

```bash
echo 'export SEGNALS_API_KEY=sk_live_your_key_here' >> ~/.zshrc
source ~/.zshrc
```

> ⚠️ **Security:** Treat your API key like a password. If it leaks, revoke it
> immediately at Settings → API Keys and generate a new one.

### Step 4: Install and Configure

The server is not published to npm. There are two ways to run it locally.

#### Option A: Docker image (GHCR)

```bash
docker run --rm -i -e SEGNALS_API_KEY ghcr.io/eidostein/segnals-mcp:latest
```

`-i` keeps stdin open for the MCP stdio transport, and `-e SEGNALS_API_KEY` passes the
key you exported in Step 3 into the container. The image is rebuilt on each release tag,
so `latest` is the last release.

#### Option B: Build from source

```bash
git clone https://github.com/eidostein/segnals-mcp.git
cd segnals-mcp
npm ci
npm run build
node dist/index.js
```

Then configure your MCP client — see [CONFIGURATION.md](CONFIGURATION.md) for
Antigravity, Cursor, Claude Desktop, and Claude Code setup snippets.

---

## Verify the Connection

Ask your AI agent:

> "Use the segnals_whoami tool to verify the connection."

If it returns your username, tier, and subscription status — **you're connected!** 🎉

---

## Your First Session

Try these prompts to explore:

| Prompt | What happens |
|--------|-------------|
| "What can you do with Segnals?" | Agent calls `segnals_get_capabilities` |
| "Show me my dashboard" | Agent calls `segnals_get_dashboard` |
| "List my bots" | Agent calls `segnals_list_bots` |
| "How is bot 1 performing?" | Agent calls `segnals_get_bot_performance` |
| "Show my recent trades" | Agent calls `segnals_get_trades` |

---

## Next Steps

- [Configuration](CONFIGURATION.md) — client setup snippets for Antigravity, Cursor, and other local MCP clients
- [Authentication](AUTHENTICATION.md) — OAuth 2.1 security model, scopes, key rotation, and revocation
- [Tools Reference](TOOLS.md) — all 50 tools with examples
- [Safety](SAFETY.md) — strict read-only boundaries, hard exclusions, and confirmation gates
- [Troubleshooting](TROUBLESHOOTING.md) — common errors and fixes
