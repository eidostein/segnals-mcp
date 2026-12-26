# The hosted connector

The same server, run once by Segnals, so that a customer can connect from **Claude (`claude.ai`, Desktop, Mobile, Claude Code)** or **ChatGPT** with nothing installed.

## For a customer

1. In your AI assistant, add a custom MCP connector (for example, in Claude: **Settings → Connectors → Add custom
   connector**, or in ChatGPT: **Settings → Apps & Connectors → Create**).
2. Paste `https://mcp.segnals.com/mcp` and add it.
3. Your assistant opens the Segnals sign-in. Sign in, review the permissions, and press **Allow**.

That is all: no API key, no install. To end it, disconnect it in your AI assistant, or press **Disconnect** under
**Settings → API Keys → Connected Apps** on Segnals. Each connection holds its own key on Segnals, so ending one ends
nothing else.

On the Segnals consent page the customer reviews:

| Choice | Options |
|---|---|
| Permissions (scopes) | **Strict Read-Only Mode** by default (`read:account`, `read:stats`, `read:bots`, `read:marketplace`, `read:news`). `write:*` and `control:bots` are locked off by default on the hosted connector. |
| Bot access mode | **Demo bots only** (`test`, default) or **All my bots** (`live`). |

A connection never moves or withdraws funds, never reads or writes a broker or exchange credential, never touches a protected bot, and cannot reach
the account's password, email, billing, profile, or admin routes. The platform holds these rules, not this server.

## For whoever runs it

`SEGNALS_MCP_TRANSPORT=http` starts the hosted connector instead of the local stdio server. Unset or `stdio`, the
server is the local one, unchanged.

```
docker run -d --name segnals-mcp --restart unless-stopped -p 127.0.0.1:8080:8080 -e SEGNALS_MCP_TRANSPORT=http -e SEGNALS_MCP_PUBLIC_URL=https://mcp.segnals.com/mcp -e SEGNALS_RESOURCE_SECRET ghcr.io/eidostein/segnals-mcp@sha256:<digest>
```

| Variable | Required | Meaning |
|---|---|---|
| `SEGNALS_MCP_TRANSPORT` | yes | `http` |
| `SEGNALS_MCP_PUBLIC_URL` | yes | The connector URL customers paste, with its path: `https://mcp.segnals.com/mcp`. `http` only on a loopback host |
| `SEGNALS_RESOURCE_SECRET` | yes | The platform's `OAUTH_RESOURCE_SECRET`, 32 bytes or more. The only secret the server holds |
| `SEGNALS_API_BASE` | no | `https://segnals.com/api` by default (override only for custom/self-hosted deployments) |
| `PORT`, `HOST` | no | `8080` and `0.0.0.0` by default |
| `SEGNALS_MCP_ALLOWED_ORIGINS` | no | Browser origins allowed to call it; `https://claude.ai`, `https://chatgpt.com`, `https://chat.openai.com`, `https://antigravity.google`, `https://antigravity.google.com`, and the public origin by default. A request without `Origin` is served |
| `SEGNALS_TIMEOUT_MS` | no | API timeout per attempt, `20000` by default; one retry, so a tool call stays under Cloudflare's 100 s |
| `SEGNALS_MCP_COMMIT` | no | Shown by `/healthz` |

`SEGNALS_API_KEY` and `SEGNALS_ACCOUNTS_FILE` must not be set: the server refuses to start with either, because a
hosted server acts only with the token each request carries.

### Routes

| Route | Answer |
|---|---|
| `GET /`, `HEAD /` | Human-readable HTML status and discovery page when `Accept` includes `text/html`; JSON server descriptor otherwise |
| `POST /mcp` (case-insensitive, optional trailing `/`) | The MCP endpoint. Stateless: no session, JSON answers. A missing or ended token gets 401 with `WWW-Authenticate: Bearer resource_metadata="…"` |
| `GET /mcp`, `HEAD /mcp` (`Accept: text/html`) | Human-readable HTML setup and discovery page for mobile and desktop browsers |
| `GET /mcp` (non-HTML), `DELETE /mcp` | 405 |
| `GET /.well-known/oauth-protected-resource/mcp` (case-insensitive, optional trailing `/`, and without `/mcp`) | RFC 9728: this resource and the platform as its one authorization server |
| `GET /.well-known/oauth-authorization-server` | 404. That document is the platform's |
| `GET /healthz` | `version`, `commit`, `transport`, `ready`. Answers on any host |

Every other route needs the public `Host`, or 403. A request body over 1 MiB gets 413.

### How a request is served

1. At start the server reads `GET <SEGNALS_API_BASE>/oauth/metadata`. The platform must list this server's public URL in
   `protected_resources`; until it does, `POST /mcp` answers 503, `/healthz` says `ready: false`, the log line
   `platform_document_refused` names both values, and the read is tried again every 30 s.
2. For each request the server asks the platform whether the bearer token is live (`POST <api>/oauth/introspect`, sent
   with the resource secret) and gets back the upstream key the tools use. A live answer is kept for 60 s, never past the
   token's expiry, keyed by the token's hash.
3. A new MCP server with one client holding that upstream key answers the request, then is dropped. Requests of two
   customers share nothing.
4. When the API refuses an upstream key that came from the cache, the server asks the platform once more. An ended
   connection gets a tool error on that call and 401 on the next request, so the client signs in again.
5. When the platform cannot be asked (network, 5xx, or the secret refused), the answer is 503, never 401.

Log lines are JSON on stderr: method, tool name, the first 8 characters of the connection id, status and duration. Never
a token, a secret or a tool argument.

### Running it

Behind a Cloudflare Tunnel, with no inbound port. Cloudflare must let non-browser clients through to the connector's
hostname and to the platform's `/.well-known/oauth-authorization-server`, `/.well-known/openid-configuration`,
`/api/oauth/token`, and `/api/oauth/revoke`: hosted AI clients call them from their servers (e.g., Anthropic
`160.79.104.0/21`) and local clients (such as Claude Code or Cursor) from customers' machines.
The bearer token is the gate, not the bot filter. Allowed OAuth client metadata hosts are configured on the platform via
`OAUTH_CIMD_HOSTS` (default `claude.ai`).
