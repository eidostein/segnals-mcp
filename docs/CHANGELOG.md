# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.4.2] - 2026-12-26

### Fixed
- Hosted HTTP connector (`src/http.ts`): opening `/mcp`, `/MCP`, `/mcp/`, or `/MCP/` in a mobile or desktop browser (`GET`/`HEAD` with `Accept: text/html`) now serves the HTML setup & discovery page (`200 OK`) instead of `405 method_not_allowed`, while non-HTML `GET /mcp` (e.g., `Accept: application/json`, `text/event-stream`) still returns `405` (`Allow: POST`).
- Case-insensitive & optional single trailing slash normalization for both `/mcp` (`POST` & HTML `GET`/`HEAD`) and `/.well-known/oauth-protected-resource/mcp` (e.g., `/MCP`, `/mcp/`).
- Updated `fastTrackGuide` (`https://algopath.academy/en/fast-track`) and `PARTNER_LINKS.phemex.url` (`https://phemex.com/register?group=8304&referralCode=EJSNS7`, international English URL).

### Added
- Mobile-first 2-Tap Setup instructions (Claude iOS/Android/Web & ChatGPT Mobile/Web) and 1-tap action links (`Connect AI in 2 Clicks`, `5-Min Mobile Fast-Track · 7-Day Free Pass`, `Go-Live Broker & Starter Setup`) on the hosted HTML landing page (`src/landing.ts`).
- `goLiveGuide` (`https://algopath.academy/en/go-live`) in `src/links.ts`, updated partner & plan concierge guidance (7-Day Free Promo Pass vs Free Tier, TegasFX Funded Account Bundles, Solantis `$100` `USC` **Pro Cent Trader** + auto `.c` suffix coaching, Bybit `$0` Virtual Demo, Phemex Live Mainnet, Go-Live `$97`/`$47/mo` Starter vs Annual `/upgrade`), and the 3rd MCP prompt `go_live_and_broker_match`.

## [0.4.1] - 2026-12-25

### Added
- Stage-aware **AI Onboarding & Broker Concierge** (`segnals://onboarding/guide`), canonical 16 phone-first 1-tap deep links (`src/links.ts`), and 4 official partner broker/exchange onboarding links (`Bybit`, `TegasFX`, `Solantis`, `Phemex`) with zero-credential, UWG-compliant Demo-first guidance (#26).
- Phone-first guided MCP prompts `setup_my_first_bot` (3-question beginner builder) and `morning_briefing` (30-second mobile portfolio & risk summary), advertised in `segnals_get_capabilities` (`prompts`).

## [0.4.0] - 2026-12-16

### Added
- Universal News Trading (`MT5`, `Bybit`, `Phemex` — Demo & Live), read-only account risk limits (`get_account_risk_limits`), TradingView webhook status (`get_tv_webhook_status`), MT5 Multi-TP & Swap Cost Filter support, and upgraded risk analyzer (`50` tools total).
- Interactive bilingual EN/DE YouTube walkthroughs on the hosted `https://mcp.segnals.com/` landing page.

## [0.3.3] — 2026-12-15

### Added
- Glama Connector Directory backlink (`https://glama.ai/mcp/connectors/io.github.eidostein/segnals-mcp`) on the hosted `GET /` HTML landing page and in the JSON descriptor (`links.glama`)
- Default `SEGNALS_MCP_ALLOWED_ORIGINS` now includes `https://chatgpt.com`, `https://chat.openai.com`, `https://antigravity.google`, and `https://antigravity.google.com` alongside `https://claude.ai`

## [0.3.2] — 2026-12-15

### Added
- Hosted HTTP root discovery route (`GET /`, `HEAD /`): serves a self-contained light-mode HTML landing & status page when `Accept` includes `text/html` and a JSON server descriptor otherwise, with strict security headers and zero external dependencies (#20)

## [0.3.1] — 2026-12-14

### Added
- Complete MCP tool annotations (`title`, `readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`) across all 46 tools, verified by `tests/tools-list.test.ts` (#17)
- Official MCP Registry manifest (`server.json`, schema `2025-12-11`), `Dockerfile` OCI label `io.modelcontextprotocol.server.name="io.github.eidostein/segnals-mcp"`, and `package.json` `mcpName` (#17)
- Google Antigravity plugin package under `antigravity-plugin/` (`plugin.json`, `mcp_config.json`, bundled `assets/logo.png`, `skills/fleet-health-audit/SKILL.md`, `skills/strategy-performance-review/SKILL.md`) (#17)
- Community directory manifests `glama.json` and `smithery.yaml` (#17)

### Changed
- Rewrote public documentation in plain product language and enforced production-only hosted connector docs (#15, #16)

## [0.3.0] — 2026-12-13

### Added
- The hosted connector (segnals-test SPEC 443, [docs/HOSTED.md](HOSTED.md)): `SEGNALS_MCP_TRANSPORT=http` serves Streamable HTTP at the path of `SEGNALS_MCP_PUBLIC_URL`, stateless, with a bearer token per request. Each request's token is checked with the platform (`POST /oauth/introspect`, 60 s cache keyed by the token's hash, never past `exp`), and the tools call the API with the upstream key the platform returns for that request only. Serves the RFC 9728 protected-resource document, answers 401 with `WWW-Authenticate` for a missing or ended token and 503 when the platform cannot be asked, refuses a foreign `Host` or `Origin` (403) and a body over 1 MiB (413), and starts only once the platform lists its URL. Refuses to start with `SEGNALS_API_KEY` or `SEGNALS_ACCOUNTS_FILE`. Unset or `stdio`, the server is the local one, unchanged
- In the hosted connector, error texts say to reconnect Segnals in your AI assistant (e.g., Settings → Connectors) instead of naming `SEGNALS_API_KEY` or a key page, and `segnals_get_capabilities` reports `transport: "http"`
- Expanded tool surface to 46 tools (declared capital, crypto pattern/news trading, and live fleet connection balance details)

### Changed
- `segnals_fleet_report` names what the report now carries (segnals-test #2379): `open_positions` and `unrealised_pnl` per bot, per fleet and in the totals, every symbol a bot trades, and that `trades` and `net_pnl` count closed trades only, so a bot can read trades 0 while it holds a position. The tool still passes the server's JSON through unchanged

### Removed
- `segnals_get_copy_trading` and `segnals_control_copy_trading`: copy trading is removed from Segnals (segnals-test #2094), and the `/api/copy-trading/*` routes they called answer 404. Copying a marketplace strategy (`segnals_copy_strategy`) is a different feature and stays. The server has 39 tools

## [0.2.0] — 2026-11-19

### Added
- Several accounts in one server. `SEGNALS_ACCOUNTS_FILE` names a local JSON file of labelled keys, one per account, used instead of `SEGNALS_API_KEY`. The server refuses to start when the group or others have any permission on the file (`chmod 600`), when a label repeats or looks like a key, when a key is malformed, when two labels hold one key, and when `SEGNALS_API_KEY` is set as well. `SEGNALS_API_KEY` alone works as before, as the account `default`
- Every tool takes `account`. It is optional with one account and required with several (`segnals_list_accounts` excepted, where it only narrows the list): a call without it, or with a label the server does not hold, is refused with the list of labels and sends nothing. Each account has its own API client, so a call sends only the key of the account it names. Every answer starts with the label it acted on
- `segnals_list_accounts`: the labels, each key's mode (`live` or `test`, from its prefix; never the key) and what `GET /fleet` answers per account, or why it cannot
- `segnals_get_settings_catalog`: every setting of one engine (`mt5`, `bybit`, `phemex`, `grid`) from `GET /settings/catalog`, with its `count` and `version`; `paths` narrows it to full paths or blocks, and `not_found` lists those that matched nothing
- The resource template `segnals://settings/{engine}`: lists the four engines and reads the same catalog, with the first account the server holds
- `segnals_get_fleet` (`GET /fleet`) and `segnals_fleet_report` (`GET /fleet/report`, `24h`, `7d` by default, or `30d`): the fleet a master key manages, and its KPIs and health. Their errors say what to do next: the bot manager is off, the key is not a master key, the fleet is disabled, the key is not accepted yet
- `readOnlyHint` on `segnals_list_accounts` and the three fleet reads, and server instructions: read the settings catalog first, plan per account, show the person the diff, apply only what the person approved, and never say a real-money bot started until the plan says applied
- `segnals_plan_fleet` (`POST /fleet/plans`): checks a plan of creates, updates, starts, stops and deletes for the master key's fleet and changes no bot. It answers the plan id, its status (`checked` or `refused`), the diff and risk of each item, the totals against the fleet's caps and every refusal. The items are typed per action. A field an action does not take (`risk_acknowledged` among them) is refused by name, and a credential field at any depth of an item (the API's `credential_fields_not_allowed` names) is refused, both before anything is sent
- `segnals_get_fleet_plan` (`GET /fleet/plans/<id>`): one plan, its items and their statuses, to show it again and to follow an apply
- `segnals_apply_fleet_plan` ✋ (`POST /fleet/plans/<id>/apply`): without `confirm` it reads the stored plan and sends nothing that writes; with `confirm: true` it sends one apply, with an `Idempotency-Key` made from the plan id, so a repeated apply of the same plan gets the first result. It is never resent by the client: after a 5xx or a timeout the answer says to read the plan first. Carries `destructiveHint`
- `segnals_stop_all_fleet` (`POST /fleet/stop-all`): stops every bot of the fleet at once, without a preview, because it only reduces risk. Sent once (a fleet may stop all 3 times an hour); after a 5xx or a timeout the answer says to read the fleet's status first. Carries `destructiveHint`
- Each plan tool's answer says what to do next for the plan's status, and its errors for `plan_stale`, the fleet's hourly limits, a stopped fleet, a plan of another account and a server without the route
- A master key that calls a tool whose route it may not use gets the API's 403 `use_fleet_plans` with the fleet tools named, from every tool, the preview of `segnals_copy_strategy` included (its listing read is refused for a master key, and it no longer answers a preview then; the `segnals_update_bot` and `segnals_delete_bot` previews do the same, though their read is allowed today). The client takes extra headers and a per-request retry count. `segnals_whoami` no longer tells a master key to make a new key. The server instructions name the plan tools. The server has 41 tools

### Security
- zod 4.6.7 (was 3.25), because the memory-exhaustion advisory GHSA-mrhx-c7xc-m3w5 has no fix in zod 3. The lockfile takes the body-parser, hono, @hono/node-server, fast-uri and qs releases that close the advisories published since 0.1.1. The production dependency audit passes again. The four record arguments now name their string keys, which zod 4 requires: `preferences` of `segnals_set_notifications`, `config` of `segnals_update_bot` and `segnals_create_strategy`, and `params` of `segnals_set_indicator_filter`

## [0.1.1] — 2026-10-13

### Fixed
- A 403 is reported as a missing scope only when the API names the scope. Any other 403 (a protected bot, a tier limit, a frozen account) shows the API's own message; every 403 used to be reported as a missing scope. When a route accepts one of several scopes, the message names each
- `segnals_get_news` calls `/newsfeed/newsfeed`, the route the API serves (it called `/newsfeed`, which the API does not serve)
- `segnals_set_indicator_filter` writes `INDICATOR_FILTER.<NAME>.ENABLED` and the gate's own settings, the keys the engine reads (it wrote flat keys nothing read). Enabling a gate also sets the master switch `INDICATOR_FILTER.ENABLED`. A param the gate does not have, or a value of the wrong type, is refused and nothing is written
- Risk warnings read `MARTINGALE.ENABLED`, `TRADING_PARAMS.LEVERAGE` and `STOP_LOSS.VALUE_PCT` (they read flat keys that do not exist, so no bot was ever flagged). `segnals_explain_config` and the previews of `segnals_update_bot` and `segnals_create_strategy` share one helper. The high-leverage warning starts above 10x
- The `segnals_update_bot` preview judges the config the bot would hold after the update, not the update on its own, and says which in `warnings_basis`

### Added
- `segnals_get_dashboard` and `segnals_get_pnl_summary` take `timeframe` ("24h", "7d", "30d", "all") or `start_date` with `end_date`, and return the `period` the answer covers. With no period they report the last 7 days, as before, and now say so

### Removed
- `segnals_get_sentiment`, `segnals_get_market_price` and `segnals_search_knowledge`: placeholders that returned no data. The server has 33 tools. The `read:knowledge` scope has no tool yet

### Security
- Lockfile updated so the production dependency audit passes: `@modelcontextprotocol/sdk` 1.32.1 and the hono, ip-address, proxy-addr and qs releases that close the advisories published since 0.1.0. `package.json` ranges are unchanged

### Changed
- A release tag publishes the Docker image only. The npm publish job also needs the repository variable `NPM_PUBLISH_ENABLED` set to `true`, and it is not set

### Docs
- Install instructions name the two ways that exist: the GHCR image `ghcr.io/eidostein/segnals-mcp` and a build from source. The package is not on npm
- The staging address is `https://test.segnals.com/api`. Staging needs its own API key and is not all demo

## [0.1.0] — 2026-06-07

### Added

**Phase 1 — API Keys & Backend Auth**
- API key model with SHA-256 hashing, scoped permissions, and rate limiting
- `@auth_required(scope=...)` decorator supporting both API key and JWT auth
- Key format: `sk_live_*` (production), `sk_test_*` (testing)
- 11 granular scopes covering all platform domains

**Phase 2 — MCP Server Core (24 read-only tools)**
- Meta: `segnals_whoami`, `segnals_get_capabilities`, `segnals_get_safety_disclaimer`
- Account: `segnals_get_account`, `segnals_get_subscription`, `segnals_list_connections`
- Stats: `segnals_get_dashboard`, `segnals_get_pnl_summary`, `segnals_get_bot_performance`, `segnals_get_trades`
- Bots: `segnals_list_bots`, `segnals_get_bot`, `segnals_get_bot_logs`, `segnals_get_strategy_schema`, `segnals_explain_config`
- Marketplace: `segnals_browse_marketplace`, `segnals_get_listing`, `segnals_my_listings`
- News: `segnals_get_news`, `segnals_get_sentiment`*, `segnals_get_market_price`*, `segnals_search_knowledge`*
- Copy Trading: `segnals_get_copy_trading`
- Notifications: `segnals_get_notifications`

**Phase 3 — Write/Control Tools (12 new tools, 36 total)**
- Bot management: `segnals_create_bot` ✋, `segnals_update_bot` ✋, `segnals_start_bot` ✋, `segnals_stop_bot`, `segnals_restart_bot` ✋, `segnals_delete_bot` ✋
- Strategies: `segnals_create_strategy` ✋, `segnals_set_indicator_filter`
- Marketplace: `segnals_copy_strategy` ✋, `segnals_publish_listing` ✋
- Copy Trading: `segnals_control_copy_trading` ✋
- Notifications: `segnals_set_notifications`
- Two-step confirmation pattern for all destructive operations
- Risk detection: Martingale + leverage, missing stop-loss
- Credential rejection: API keys/secrets blocked in config payloads
- Audit trail: `client: "mcp"` marker on all mutations

**Phase 4 — Docs, Distribution & CI**
- Complete agent-facing documentation suite
- `AGENTS.md` playbook with onboarding script and decision guide
- npm package metadata for `@segnals/mcp` (the package was not published to the registry)
- Docker image (`ghcr.io/eidostein/segnals-mcp`)
- CI/CD pipeline: lint → typecheck → test → build → audit → smoke test
- Boot smoke test verifying all 36 tools register
- `llms.txt` index for AI crawlers
- Compatibility matrix and supported clients table

\* = Placeholder that returned no data; removed in 0.1.1
