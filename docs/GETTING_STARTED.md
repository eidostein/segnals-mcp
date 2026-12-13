# Getting Started with Segnals MCP

Choose the setup that fits your workflow — both expose the exact same **46 tools**:

- **Path A: Hosted OAuth 2.1 Connector (Recommended)** — nothing to install, no terminal commands, no manual API keys. Works in **Claude (`claude.ai`)**, **ChatGPT**, **Antigravity**, and **Cursor**.
- **Path B: Local stdio Server** — run locally via Docker or Node.js with a manual scoped API key (or multiple Segnals accounts).

---

## Prerequisites

- A [Segnals](https://segnals.com) account (free tier works for read-only)
- **For Hosted Connector (Path A):** an OAuth-capable MCP client (**Claude (`claude.ai`)**, **ChatGPT**, **Antigravity**, or **Cursor**) — nothing else to install
- **For Local stdio (Path B):** Docker, to run the published image; or Node.js 18 or later, to build from source; plus an MCP client (Claude Desktop, Claude Code, Cursor, Windsurf, etc.)

---

## Path A: Hosted OAuth 2.1 Connector (Recommended — 2 Clicks)

### 1. Add the Hosted MCP URL in your AI client

- **Production URL:** `https://mcp.segnals.com/mcp`
- **Staging URL:** `https://mcp-test.segnals.com/mcp`

*(You can also copy the exact URL, JSON snippet, or Cursor one-click link from `/start` in your Segnals dashboard.)*

| Client | Steps |
|---|---|
| **Claude (`claude.ai`)** | Open **Settings → Connectors → Add custom connector**, paste `https://mcp.segnals.com/mcp`, and click **Connect**. |
| **ChatGPT** | Open **Settings → Apps & Connectors → Create**, paste `https://mcp.segnals.com/mcp`, and start sign-in. |
| **Antigravity** | Open **MCP Servers → Manage MCP Servers → View raw config**, add `"segnals": { "serverUrl": "https://mcp.segnals.com/mcp" }` inside `mcpServers`, and save. |
| **Cursor** | Click **Open in Cursor** on `/start`, or open **Settings → Tools & MCP → New MCP Server** and add `"segnals": { "url": "https://mcp.segnals.com/mcp" }` inside `mcpServers`. |

### 2. Approve on the Segnals consent page (`/oauth/authorize`)

Your client initiates an **OAuth 2.1 + PKCE (`S256`) + CIMD** sign-in and opens `/oauth/authorize` on Segnals:

1. **Sign in** to your Segnals account (if not already signed in, Segnals returns you to the exact authorization request afterward).
2. **Verify** the client name, redirect destination host, and your signed-in account. Approve only requests you started yourself in your own AI app a moment ago.
3. **Review permissions (scopes):** The **5 read-only scopes** (`read:account`, `read:stats`, `read:bots`, `read:marketplace`, `read:news`) are ticked by default — production launches read-only; write and control scopes are opt-in only when enabled.
4. **Choose bot access scope:** **Demo bots only** (recommended default) or **All my bots**.
5. Click **Allow** (or **Cancel** to deny).

### 3. Verify & disconnect any time

Ask your assistant: *"Use the segnals_whoami tool to verify the connection."*

To revoke access instantly at any time, go to **Settings → API Keys → Connected Apps** on Segnals and click **Disconnect**. All access and refresh tokens for that connection are revoked immediately, and the Segnals API refuses the next call right away. Scopes are fixed at approval — disconnect and reconnect to change permissions.

---

## Path B: Local stdio Server (Docker or Source + API Key)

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
Claude Desktop, Claude Code, and Cursor setup snippets.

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

## Staging

For the **hosted connector**, use `https://mcp-test.segnals.com/mcp` (authorizes against `https://test.segnals.com`).

For **local stdio**, `SEGNALS_API_BASE` chooses the server; the key's prefix does not. To point the MCP
server at Segnals' staging environment instead of production:

```bash
export SEGNALS_API_KEY=sk_live_your_staging_key
export SEGNALS_API_BASE=https://test.segnals.com/api
```

Staging needs its own API key, created on test.segnals.com, and it is not all demo: some
accounts there trade real money. Treat a staging key like a production key.

---

## Next Steps

- [Hosted Connector](HOSTED.md) — hosted Streamable HTTP architecture and operator reference
- [Authentication](AUTHENTICATION.md) — OAuth 2.1 + PKCE + CIMD, scopes, rotation, security
- [Tools Reference](TOOLS.md) — all 46 tools with examples
- [Safety](SAFETY.md) — what the MCP can and cannot do
- [Troubleshooting](TROUBLESHOOTING.md) — common errors and fixes
