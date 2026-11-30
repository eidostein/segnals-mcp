# The hosted connector

The same server, run once by Segnals, so that a customer can use it from Claude in the browser or the phone app with
nothing installed. Design and acceptance criteria: segnals-test SPEC 443.

## For a customer

1. In Claude, open **Settings → Connectors → Add custom connector**.
2. Paste `https://mcp.segnals.com/mcp` and add it.
3. Claude opens the Segnals sign-in. Sign in, choose what the connection may do, and press **Allow**.

That is all: no API key, no install. To end it, disconnect it in Claude, or press **Disconnect** under
**Settings → API Keys → Connected apps** on Segnals. Each connection holds its own key on Segnals, so ending one ends
nothing else.

On the Segnals page the customer picks one of two kinds:

| Kind | What it can do |
|---|---|
| Bot manager | Makes its own fleet and plans, applies and stops demo bots in it. VIP accounts, while the bot manager is on. |
| Single bots | The scopes ticked on the page, demo bots only. Reads only, unless the deployment offers more. |

A connection never reads or writes a broker or exchange credential, never touches a protected bot, and cannot reach
the account's password, profile or admin routes. The platform holds these rules, not this server.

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
| `SEGNALS_API_BASE` | no | `https://segnals.com/api` by default; `https://test.segnals.com/api` for staging, whose connector is `https://mcp-test.segnals.com/mcp` and whose sign-in is staging's own |
| `PORT`, `HOST` | no | `8080` and `0.0.0.0` by default |
| `SEGNALS_MCP_ALLOWED_ORIGINS` | no | Browser origins allowed to call it; `https://claude.ai` and the public origin by default. A request without `Origin` is served |
| `SEGNALS_TIMEOUT_MS` | no | API timeout per attempt, `20000` by default; one retry, so a tool call stays under Cloudflare's 100 s |
| `SEGNALS_MCP_COMMIT` | no | Shown by `/healthz` |

`SEGNALS_API_KEY` and `SEGNALS_ACCOUNTS_FILE` must not be set: the server refuses to start with either, because a
hosted server acts only with the token each request carries.

### Routes

| Route | Answer |
|---|---|
| `POST /mcp` | The MCP endpoint. Stateless: no session, JSON answers. A missing or ended token gets 401 with `WWW-Authenticate: Bearer resource_metadata="…"` |
| `GET /mcp`, `DELETE /mcp` | 405 |
| `GET /.well-known/oauth-protected-resource/mcp` (and without `/mcp`) | RFC 9728: this resource and the platform as its one authorization server |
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
   connection gets a tool error on that call and 401 on the next request, so Claude signs in again.
5. When the platform cannot be asked (network, 5xx, or the secret refused), the answer is 503, never 401.

Log lines are JSON on stderr: method, tool name, the first 8 characters of the connection id, status and duration. Never
a token, a secret or a tool argument.

### Running it

Behind a Cloudflare Tunnel, with no inbound port. Cloudflare must let non-browser clients through to the connector's
hostname and to the platform's `/.well-known/oauth-authorization-server`, `/api/oauth/token`, `/api/oauth/register` and
`/api/oauth/revoke`: Claude calls them from its servers (`160.79.104.0/21`) and Claude Code from customers' machines.
The bearer token is the gate, not the bot filter. The staging rollout, step by step, is SPEC 443 §9.5.
