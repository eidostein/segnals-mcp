# Safety & Limitations

Whether you connect through the **hosted OAuth 2.1 MCP connector** (`https://mcp.segnals.com/mcp`) or run the **local stdio server** with a manual API key, every tool call flows through the exact same Segnals API enforcement layer (`resolve_api_key`). All **46 tools** observe identical security boundaries.

## What the MCP Server CAN Do

### Read Operations
- ✅ Read your account details, subscription status, and connection status
- ✅ View your trading dashboard, PnL, performance metrics, and trade history
- ✅ List, inspect, and explain your bot configurations and declared capital
- ✅ Browse the strategy marketplace and view listings
- ✅ Read the market newsfeed, ForexFactory + BLS economic calendar, and news intake items
- ✅ View your notification preferences

### Write Operations (opt-in scopes, with confirmation)
- ✅ Create, update, and delete trading bots
- ✅ Start, stop, and restart bots
- ✅ Create full strategies (bot + config in one call)
- ✅ Configure indicator filters (ADX, RSI, EMA, ATR), chart pattern recognition, news pause, and demo-only news trading
- ✅ Copy strategies from the marketplace
- ✅ Publish your strategies to the marketplace
- ✅ Update notification preferences

---

## What the MCP Server CANNOT Do

- ❌ **Move or withdraw funds** — no withdrawal scopes exist or are accepted; the agent has no access to fund transfers
- ❌ **Access exchange API keys/secrets or MT5 passwords** — credentials are entered
  only in the Segnals dashboard, are stripped from API responses, and are rejected on writes
- ❌ **Perform admin actions** — admin endpoints are blocked for API keys and OAuth connections
- ❌ **Change your password or email** — these endpoints are blocked
- ❌ **Widen its own OAuth permissions** — `/api/oauth/*` endpoints reject API keys and connector tokens
- ❌ **Execute shell commands or access arbitrary URLs** — zero SSRF or RCE surface
- ❌ **Process affiliate payouts** — blocked by design
- ❌ **Bypass tier limits** — if your plan limits you to N bots, the API enforces it
- ❌ **Access other users' data** — strict tenant isolation

---

## Hosted OAuth Connector Security Boundaries

When using the hosted connector (`https://mcp.segnals.com/mcp`, staging `https://mcp-test.segnals.com/mcp`) from **Claude (`claude.ai`)**, **ChatGPT**, **Antigravity**, or **Cursor**:

- **Zero-credential hosted server:** The hosted server stores **no** user API keys, **no** exchange credentials, and **no** OAuth refresh tokens. For each MCP request, it introspects the bearer access token (`sgc_at_...`, 1-hour lifetime) with Segnals (`POST /api/oauth/introspect`) and receives a short-lived derived upstream credential (`sk_test_...` or `sk_live_...`) used only for that isolated per-request `McpServer` and `SegnalsClient`.
- **OAuth 2.1 + PKCE (`S256`) + CIMD:** Every sign-in requires PKCE `S256`, verifies the client's identity document from an allowlisted host (`OAUTH_CIMD_HOSTS`, default `claude.ai`), and verifies exact `redirect_uri` and `resource` bindings. No open dynamic client registration endpoint is exposed.
- **Consent page protections (`/oauth/authorize`):**
  - **Read-only launch default:** The 5 read scopes (`read:account`, `read:stats`, `read:bots`, `read:marketplace`, `read:news`) are ticked by default; production launches with read scopes only, and write/control scopes are opt-in only when enabled.
  - **Demo-only default:** **Demo bots only** (`test`) is selected by default; access to **All my bots** (`live`) requires an explicit choice.
  - **Frame-busting & CSRF warning:** The consent page refuses to render inside an embedded frame and displays the client name, redirect destination host, and signed-in account before you click **Allow**.
  - **Fixed scopes:** Scopes cannot be escalated after approval — disconnect and reconnect to change permissions.
- **Automatic reuse protection:** Authorization codes (60 s) and refresh tokens (60 days) are single-use. Reusing an authorization code or presenting a rotated refresh token past the 60-second grace window revokes the entire connection automatically.
- **Instant disconnect:** Clicking **Disconnect** in **Settings → API Keys → Connected Apps** revokes the connection, its connector key record, and all access & refresh tokens in one atomic database write. The Segnals API refuses the next call immediately and refresh attempts return `invalid_grant`.

---

## Blast-Radius Statement

> [!WARNING]
> **Blast-Radius Boundaries:**
> Worst-case compromise of a manual API key or an authorized OAuth connection allows an attacker to act **only within the approved scopes and bot mode (`Demo bots only` vs `All my bots`) for that single user** (on production's read-only launch default for hosted OAuth, read-only access only; if write/control scopes are granted, creating/updating/controlling/deleting only that user's own bots). It **cannot** be used to withdraw or move funds, read or write exchange API secrets or MT5 passwords, modify email/password, affect other tenants, or perform administrative operations. Access is immediately cut off by clicking **Disconnect** in **Settings → API Keys → Connected Apps** (or revoking the manual key in **Settings → API Keys**).

---

## Confirmation Gates ✋

All destructive or high-impact operations use a **two-step confirmation pattern**:

1. **Preview** (default): Call the tool without `confirm` → get a human-readable
   preview of what will happen. **No mutation occurs.**
2. **Execute**: Call the tool with `confirm: true` → the action is performed.

### Tools Requiring Confirmation

| Tool | Risk | Why |
|------|------|-----|
| `segnals_create_bot` ✋ | Medium | Creates infrastructure on exchange |
| `segnals_update_bot` ✋ | Medium | Changes trading parameters |
| `segnals_start_bot` ✋ | High | Begins live trading with real money |
| `segnals_restart_bot` ✋ | Medium | Resets loss streaks, cold-start cycle |
| `segnals_delete_bot` ✋ | High | Permanent, irreversible deletion |
| `segnals_create_strategy` ✋ | Medium | Creates bot + applies full config |
| `segnals_copy_strategy` ✋ | Medium | Creates bot from marketplace listing |
| `segnals_publish_listing` ✋ | Low | Submits for admin review |
| `segnals_apply_fleet_plan` ✋ | High | Creates, changes, starts, stops and deletes the fleet's bots as the checked plan says |

### Tools WITHOUT Confirmation (safe by nature)

| Tool | Why safe |
|------|---------|
| `segnals_stop_bot` | Stopping is always safe — no open positions affected |
| `segnals_set_indicator_filter` | Non-destructive config tweak |
| `segnals_set_notifications` | Preferences only |
| `segnals_plan_fleet` | Checks a plan and changes no bot; only an apply acts on it |
| `segnals_stop_all_fleet` | Only stops: every bot of the fleet, at once. The account holder resumes the fleet |

---

## Risk Detection

The MCP server flags three risky settings, in the previews of `segnals_update_bot` and
`segnals_create_strategy` and in `segnals_explain_config`. It reads them from the nested
keys the trading engine uses:

| Risk | Key read | Warning |
|------|----------|---------|
| Martingale + leverage > 10x | `MARTINGALE.ENABLED`, `TRADING_PARAMS.LEVERAGE` | ⚠️ HIGH RISK: amplified losses |
| Martingale enabled | `MARTINGALE.ENABLED` | ⚠️ Position sizes increase after losses |
| Leverage > 10x | `TRADING_PARAMS.LEVERAGE` | ⚠️ High leverage |
| Stop-loss missing or 0 | `STOP_LOSS.VALUE_PCT` | ⚠️ No downside protection |

A candle-based stop (`STOP_LOSS.TYPE` of `last_candle_high`, `last_candle_low`,
`last_candle_auto` or `hhll`) counts as a stop-loss. The update preview judges the config
the bot would hold after the update; the strategy preview judges only the keys it is
given, because every other setting keeps the platform default. Nothing else in a config is
analysed: no warning does not mean no risk.

Agents are required to present these warnings to the user before proceeding.

---

## Credential Safety

The MCP server **actively rejects** exchange credentials in config updates:

```
// This will be REJECTED:
segnals_update_bot({ bot_id: 1, config: { API_KEY: "secret123" } })
→ "REJECTED: Config contains exchange credentials."
```

Blocked fields: `API_KEY`, `API_SECRET`, `api_key`, `api_secret`, `MT5_PASSWORD`

Users must enter exchange credentials at **segnals.com → Settings → Connections**.

---

## Risk Disclaimer

> Segnals is a **software tool** for managing algorithmic trading configurations.
> It is **NOT financial advice**, an investment advisor, or a portfolio manager.
>
> - Trading cryptocurrencies and forex carries **significant risk of loss**
> - Past performance (including backtest results) **does not guarantee future results**
> - You are **solely responsible** for your trading decisions and capital
> - Segnals does not have custody of your funds — your exchange holds your capital
> - The MCP server is an **automation interface**, not a trading recommendation engine

---

## Data Privacy

- **Data in transit:** All MCP and API communication uses HTTPS/TLS
- **Data at rest:** API keys, OAuth codes, and access/refresh tokens are stored only as SHA-256 hashes server-side; no plaintext tokens or keys are stored
- **Data exposure:** The connected AI client receives only responses permitted by the approved scopes and bot mode
- **No logging of secrets:** API keys, OAuth tokens, resource secrets, and tool arguments are never written to logs or error output
- **Tenant isolation:** Each OAuth connection and API key is bound to one user; cross-tenant access is impossible
- **Full audit trail:** Every tool call is logged against its connection or key ID

---

## Responsible Use

- Use the MCP server to **manage and monitor** your trading, not to blindly automate it
- **Review bot configurations** before starting — understand what each parameter does
- **Start with small position sizes** and low leverage until you're confident
- **Monitor your bots regularly** — automated trading still requires oversight
- **Start read-only & demo-only** — keep the default read-only scopes and **Demo bots only** mode until you specifically need write/control access
