# Authentication

Segnals MCP supports two authentication methods that enforce the exact same permission, rate-limit, credential-isolation, and audit rules on the Segnals API:

1. **Hosted OAuth 2.1 Connector (Recommended)** — zero-terminal sign-in via `https://mcp.segnals.com/mcp` (staging: `https://mcp-test.segnals.com/mcp`) for Claude (`claude.ai`), ChatGPT, Antigravity, and Cursor.
2. **Scoped API Keys (Local stdio)** — manual keys (`sk_live_...` or `sk_test_...`) for local desktop/CLI or multi-account setups.

---

## Hosted OAuth 2.1 Connector (Recommended)

The hosted connector exposes all **46 tools** over Streamable HTTP (`POST /mcp`) using **OAuth 2.1 Authorization Code + PKCE (`S256`) + Client ID Metadata Documents (CIMD)** — with no open dynamic client registration endpoint.

### Endpoints & Discovery

| Environment | Hosted MCP URL | Authorization Server Issuer | Discovery Documents |
|---|---|---|---|
| **Production** | `https://mcp.segnals.com/mcp` | `https://segnals.com` | `https://mcp.segnals.com/.well-known/oauth-protected-resource/mcp` (RFC 9728) · `https://segnals.com/.well-known/oauth-authorization-server` (RFC 8414) |
| **Staging** | `https://mcp-test.segnals.com/mcp` | `https://test.segnals.com` | `https://mcp-test.segnals.com/.well-known/oauth-protected-resource/mcp` (RFC 9728) · `https://test.segnals.com/.well-known/oauth-authorization-server` (RFC 8414) |

Supported clients include **Claude (`claude.ai`)**, **ChatGPT**, **Antigravity**, and **Cursor** (plus any OAuth-capable MCP client whose metadata host is enabled in `OAUTH_CIMD_HOSTS`, default `claude.ai`).

### Consent Page (`/oauth/authorize`)

When you connect an AI assistant to `https://mcp.segnals.com/mcp`:

1. **Sign-in preservation:** If you are not signed in to Segnals, `/oauth/authorize` redirects to `/sign-in` and returns to the exact authorization request with all parameters intact.
2. **Client & destination verification:** The page displays the client's name, redirect destination host, and your signed-in Segnals account, plus a warning to approve only requests you started in your own AI app a moment ago. It refuses to render inside an embedded frame (clickjacking guard).
3. **Grouped permissions (read-only default):** Only scopes allowed by the deployment (`OAUTH_CONNECTOR_SCOPES`) are displayed, grouped into **Read**, **Change**, and **Control**:
   - **Read (5 scopes, ticked by default — production launch default):** `read:account`, `read:stats`, `read:bots`, `read:marketplace`, `read:news`.
   - **Change (opt-in only when enabled):** `write:bots`, `write:strategies`, `write:marketplace`, `manage:notifications`.
   - **Control (opt-in only when enabled):** `control:bots`.
   - `read:knowledge` and master-only `manage:fleet` are excluded from hosted connector scopes.
4. **Bot access scope:** Choose **Demo bots only** (`test`, default) or **All my bots** (`live`).
5. **Fixed at approval:** Click **Allow** or **Cancel**. Scopes cannot be widened in place — to change permissions, disconnect and reconnect.

### Token Model & Zero-Credential Boundary

- **256-bit random tokens, SHA-256 hashed at rest:** Authorization codes live **60 seconds** (single-use); access tokens (`sgc_at_...`) live **1 hour**; rotating single-use refresh tokens (`sgc_rt_...`) live **60 days**. Reusing a code or reusing a refresh token past the 60-second multi-surface grace window revokes the entire connection automatically.
- **Hosted server holds no user keys or refresh tokens:** On each MCP call, the hosted server introspects the bearer access token with Segnals (`POST /api/oauth/introspect`) and receives a derived short-lived upstream credential (`sk_test_...` or `sk_live_...`, cached up to 60 seconds and never past token expiry). That upstream credential runs through the exact same API-key guard (`resolve_api_key`) as manual keys.
- **Zero-credential & no-withdrawal guarantee:** A hosted connection never exposes, reads, or writes exchange API secrets or MT5 passwords, never accepts withdrawal scopes, and cannot reach `/api/oauth/*`, admin, or password/email routes.
- **Connection limit:** Up to **10 active OAuth connections** per user (counted separately from the 10 manual API keys).

### Instant Disconnect & Revocation

1. Open **Settings → API Keys → Connected Apps** on Segnals.
2. Click **Disconnect** next to the AI app (`POST /api/oauth/connections/<id>/revoke`).
3. Segnals revokes the connection, its underlying connector key record, and all associated access and refresh tokens in one atomic database write.
4. The Segnals API refuses the next call immediately, and any refresh attempt returns `invalid_grant`.

Removing the connector inside your AI client also ends the connection if the client calls RFC 7009 `POST /api/oauth/revoke`. See [docs/HOSTED.md](HOSTED.md) for deployment architecture and operator settings.

---

## Manual API Keys (Local stdio)

For local stdio deployments (Docker or build from source), Segnals MCP uses personal API keys. Keys are:

- **Format:** `sk_live_<random>` or `sk_test_<random>`. The prefix is the mode picked when the key was created; it does not choose the server (see [Staging](#staging))
- **Shown once:** Copy immediately when created — you can't retrieve it later
- **Stored securely:** Only the SHA-256 hash is stored server-side
- **Revocable:** Revoke any key instantly from the dashboard
- **Rotatable:** Rotate to a new key while preserving scope configuration

---

## Scopes

Each OAuth connection or API key is granted specific scopes that control which tools it can access. A tool
will return `403 Forbidden` if the connection or key lacks the required scope.

| Scope | Read/Write | Access |
|-------|-----------|--------|
| `read:account` | Read | Account details, subscription, connections |
| `read:stats` | Read | Dashboard, PnL, performance, trades |
| `read:bots` | Read | Bot list, config, logs, strategy schema, declared capital |
| `write:bots` | Write | Create, update, delete bots; set capital, indicator filters, pattern recognition, news pause, demo news trading |
| `control:bots` | Control | Start, stop, restart bots |
| `write:strategies` | Write | Create strategies with full config |
| `read:marketplace` | Read | Browse marketplace, view listings |
| `write:marketplace` | Write | Copy and publish strategies |
| `read:news` | Read | Market newsfeed, economic calendar, news intake items |
| `read:knowledge` | Read | Nothing yet: no tool uses this scope |
| `manage:notifications` | Read/Write | Notification preferences |

### Scope Recommendations

| Use Case | Recommended Scopes |
|----------|-------------------|
| Read-only monitoring (hosted OAuth default) | `read:account`, `read:stats`, `read:bots`, `read:marketplace`, `read:news` |
| Full bot management | All `read:*` + `write:bots` + `control:bots` |
| Strategy building | Add `write:strategies` |
| Marketplace access | Add `read:marketplace` + `write:marketplace` |
| Everything | All scopes |

---

## Environment Variable

Set your local API key **exclusively** via environment variable:

```bash
export SEGNALS_API_KEY=sk_live_your_key_here
```

**Never** pass the key via:
- ❌ Command-line arguments
- ❌ Committed files (`.env` in git, config files)
- ❌ Chat messages to an AI agent
- ❌ URL parameters

### Per-Client Configuration

Use the `${env:SEGNALS_API_KEY}` pattern in client configs to reference the env var
without embedding the actual key:

```json
{
  "env": {
    "SEGNALS_API_KEY": "${env:SEGNALS_API_KEY}"
  }
}
```

---

## Rate Limiting

- Default: **120 requests per minute** per key (applies identically to hosted OAuth connections and manual API keys)
- When exceeded: `429 Too Many Requests` with a `Retry-After` header
- The MCP server surfaces a clear message to the agent automatically

---

## Key Rotation

To rotate a manual API key without downtime:

1. Go to **Settings → API Keys**
2. Click **Rotate** on your active key
3. A new key is generated with the same name and scopes
4. Copy the new key immediately
5. Update your `SEGNALS_API_KEY` environment variable
6. Restart your MCP client

The old key is **immediately revoked** upon rotation. (Hosted OAuth connections rotate refresh tokens automatically on each refresh; to change scopes or re-issue a connection, disconnect and reconnect in **Settings → API Keys → Connected Apps**.)

---

## Key Expiry

API keys can optionally have an expiry date set during creation. After expiry:
- The key returns `401 Unauthorized` on all requests
- The agent will instruct the user to generate a new key
- Expired keys can be cleaned up from the dashboard

---

## IP Allowlist

For enhanced security, you can restrict manual API key usage to specific IP addresses:

1. Go to **Settings → API Keys**
2. Click the key you want to restrict
3. Add allowed IP addresses or CIDR ranges
4. Requests from other IPs will be rejected with `403 Forbidden`

---

## What To Do If a Key or Token Leaks

If a manual API key is accidentally exposed (committed to git, shared in chat, etc.):

1. **Immediately revoke** the key at **Settings → API Keys**
2. **Generate a new key** with the same scopes
3. **Update** your `SEGNALS_API_KEY` environment variable
4. **Check audit logs** in your dashboard to review any unauthorized activity
5. **Rotate exchange credentials** if you suspect broader compromise

If you suspect unauthorized use of a **hosted OAuth connection**:

1. **Immediately disconnect** the app at **Settings → API Keys → Connected Apps → Disconnect**
2. **Check audit logs** in your dashboard to review any activity under that connection
3. Reconnect only from your own AI client when ready

> ⚠️ API keys and authorized OAuth connections can read your account data and (when granted write/control scopes) manage your bots. Treat a leak as a security incident and act immediately.

---

## Staging

For the **hosted connector**, staging uses `https://mcp-test.segnals.com/mcp` (authorizing against `https://test.segnals.com`).

For **local stdio**, `SEGNALS_API_BASE` chooses the server; the key's prefix does not. To use Segnals' staging
environment instead of production:

```bash
export SEGNALS_API_KEY=sk_live_your_staging_key
export SEGNALS_API_BASE=https://test.segnals.com/api
```

Staging needs its own API key, created on test.segnals.com, and it is not all demo: some
accounts there trade real money. Treat a staging key like a production key.
