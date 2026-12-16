# Tools Reference

The server has 50 tools and one resource template, `segnals://settings/{engine}`. All tools are prefixed `segnals_` to avoid name collisions in multi-MCP setups.

## The `account` argument

Every tool takes `account`, the label of the account to act on (see
[Several accounts](CONFIGURATION.md#several-accounts)). With one account it is optional.
With several it is required, and a call without it, or with a label the program does not
hold, is refused with the list of labels. The exception is `segnals_list_accounts`, which
lists every account and where `account` only narrows the list. Every answer starts with a
line naming the account it acted on, for example `account: vip-a`. No call acts on two
accounts.

## Confirmation Pattern

Tools marked with ✋ use **two-step confirmation**:
1. Call without `confirm` (or `confirm: false`) → returns a **preview** of what will happen (no mutation)
2. Call with `confirm: true` → **executes** the action

This prevents accidental mutations and ensures the AI agent presents consequences before acting.

## Accounts

### `segnals_list_accounts`
- **Scope:** none, local
- **Purpose:** List the accounts this program holds keys for. Use it first when you do not know the labels
- **Returns:** per account its `label`, its key's `mode` (`live` or `test`, read from the key's prefix; the key itself is never shown), and what `GET /fleet` answers for it, or `fleet: null` with `fleet_unavailable` saying why (a key without a fleet, or a server whose fleet manager is off)
- **Takes:** `account` (optional): list only that account
- **Example:** `segnals_list_accounts()`

## Meta / Connection

### `segnals_whoami`
- **Scope:** any valid key
- **Purpose:** Verify your API key works and check your identity
- **Returns:** username, tier, language, subscription status
- **Example:** `segnals_whoami()`

### `segnals_get_capabilities`
- **Scope:** any valid key
- **Purpose:** List all available tools and their required scopes
- **Returns:** tool catalog with scope requirements and confirmation flags
- **Example:** `segnals_get_capabilities()`

### `segnals_get_safety_disclaimer`
- **Scope:** any valid key
- **Purpose:** Get the risk/safety disclaimer text
- **Returns:** disclaimer text
- **Example:** `segnals_get_safety_disclaimer()`

## Account & Subscription

### `segnals_get_account`
- **Scope:** `read:account`
- **Purpose:** Get account details (tier, subscription, bot limits)
- **Example:** `segnals_get_account()`

### `segnals_get_subscription`
- **Scope:** `read:account`
- **Purpose:** Get subscription plan and billing status
- **Example:** `segnals_get_subscription()`

### `segnals_list_connections`
- **Scope:** `read:account`
- **Purpose:** Check which exchanges are connected (booleans only — no secrets)
- **Example:** `segnals_list_connections()`

### `segnals_get_account_risk_limits`
- **Scope:** `read:account`
- **Purpose:** Read account portfolio circuit-breaker limits and live drawdown evaluation (`GET /user/risk-limits`). Returns `evaluated_at` and `limits[]` with daily/weekly loss caps, live PnL windows, `is_tripped`, `tripped_reason`, `headroom_pct`, and `auto_pause_bots`. Strictly read-only: changing or resetting limits is human-only in the Segnals web Settings UI (never via MCP)
- **Example:** `segnals_get_account_risk_limits()`

## Stats / PnL / Performance

### `segnals_get_dashboard`
- **Scope:** `read:stats`
- **Params:** `timeframe` (optional: "24h" | "7d" | "30d" | "all", default "7d"), `start_date` and `end_date` (optional, ISO 8601, given together)
- **Purpose:** Get the trading dashboard overview for a period
- **Returns:** the `period` the answer covers; total PnL, win rate and trade count of that period; the equity curve; the current bot counts and the 10 latest trades (those two are not limited to the period)
- **Example:** `segnals_get_dashboard({ timeframe: "30d" })`

### `segnals_get_pnl_summary`
- **Scope:** `read:stats`
- **Params:** `timeframe` (optional: "24h" | "7d" | "30d" | "all", default "7d"), `start_date` and `end_date` (optional, ISO 8601, given together)
- **Purpose:** Get the PnL summary for a period
- **Returns:** the `period` the answer covers; total PnL, win rate and trade count of that period; the current bot counts
- **Example:** `segnals_get_pnl_summary({ start_date: "2026-10-01", end_date: "2026-11-01" })`

**Periods.** With no period the two tools above report the last 7 days and say so in
`period`. A date range takes precedence over `timeframe`. A bare date means 00:00 of that
day, so an `end_date` of `2026-10-31` leaves the 31st out: pass `2026-11-01` to include it.
One bound without the other, or a value that is not a date, is refused before the API is
called.

### `segnals_get_bot_performance`
- **Scope:** `read:stats`
- **Params:** `bot_id` (required, integer)
- **Purpose:** Get a specific bot's performance metrics
- **Example:** `segnals_get_bot_performance({ bot_id: 42 })`

### `segnals_get_trades`
- **Scope:** `read:stats`
- **Params:** `bot_id` (optional), `limit` (optional, max 100), `offset` (optional)
- **Purpose:** Get recent trade history
- **Example:** `segnals_get_trades({ limit: 20 })`

## Bots (Read)

### `segnals_list_bots`
- **Scope:** `read:bots`
- **Purpose:** List all trading bots
- **Returns:** id, name, exchange, status, symbol for each bot
- **Example:** `segnals_list_bots()`

### `segnals_get_bot`
- **Scope:** `read:bots`
- **Params:** `bot_id` (required, integer)
- **Purpose:** Get a single bot's full configuration and status
- **Example:** `segnals_get_bot({ bot_id: 42 })`

### `segnals_get_bot_logs`
- **Scope:** `read:bots`
- **Params:** `bot_id` (required), `limit` (optional, max 200)
- **Purpose:** Get bot execution logs
- **Example:** `segnals_get_bot_logs({ bot_id: 42 })`

### `segnals_get_strategy_schema`
- **Scope:** `read:bots`
- **Params:** `bot_id` (required, integer)
- **Purpose:** Get the configuration schema for a bot
- **Example:** `segnals_get_strategy_schema({ bot_id: 42 })`

### `segnals_explain_config`
- **Scope:** `read:bots`
- **Params:** `bot_id` (required, integer)
- **Purpose:** Review a bot's config for risk. Returns the config with warnings for: martingale enabled (`MARTINGALE.ENABLED`), hedge martingale enabled (`HEDGE_MARTINGALE_ENABLED`), leverage above 10x (`TRADING_PARAMS.LEVERAGE`), stop-loss missing or 0 (`STOP_LOSS.VALUE_PCT`), grid strategy without a positive basket stop-loss (`GRID_STRATEGY.ENABLED` with `BASKET_SL_USD <= 0` or unset), and news trading with tight hedge stop-loss (`NEWS_TRADE.ENABLED` with `HEDGE_SL_PCT < 0.25%`)
- **Example:** `segnals_explain_config({ bot_id: 42 })`

### `segnals_get_bot_capital`
- **Scope:** `read:bots`
- **Params:** `bot_id` (required, integer)
- **Purpose:** Read a bot's declared trading capital, change history, 2x drawdown floor (`required_minimum` in USD), `save_currency`, offered `currencies` (USD/USC on MT5 cent accounts), and `works_with` basis when unset. Also works with a master key
- **Example:** `segnals_get_bot_capital({ bot_id: 42 })`

### `segnals_get_tv_webhook_status`
- **Scope:** `read:bots`
- **Params:** `bot_id` (required, integer), `limit` (optional, 1–50, default 20)
- **Purpose:** Read secret-free TradingView webhook operational diagnostics (`GET /bots/<id>/tv-webhook/status`): `configured`, `enabled`, `enforce_tv_ip_allowlist`, `allowed_actions`, `max_signal_age_sec`, `queue_depth`, `queue_ttl_sec`, `executed_count`, `rejected_count`, `consumer_status`, and sanitized `recent_deliveries`. Never exposes webhook URLs, tokens, secrets, or client IPs
- **Example:** `segnals_get_tv_webhook_status({ bot_id: 42, limit: 10 })`

## Bots (Write/Control) ✋

### `segnals_create_bot` ✋
- **Scope:** `write:bots`
- **Params:** `exchange` (required: "bybit" | "phemex" | "mt5"), `confirm` (boolean)
- **Purpose:** Create a new trading bot (starts in 'stopped' state)
- **Disclaimer:** Risk disclaimer included in response
- **Example:** `segnals_create_bot({ exchange: "bybit", confirm: true })`

### `segnals_update_bot` ✋
- **Scope:** `write:bots`
- **Params:** `bot_id` (required), `name` (optional), `config` (optional), `confirm` (boolean)
- **Purpose:** Update bot config. The config is merged into the stored one, so send only the keys you change, nested as `segnals_get_bot` shows them
- **Preview:** Reads the bot (scope `read:bots`) and warns about the config it would hold after the update: martingale enabled, leverage above 10x, stop-loss missing or 0. `warnings_basis` says what the warnings were judged on; if the bot cannot be read, that is only the keys in the update
- **Safety:** Rejects exchange API keys/MT5 passwords in config
- **Example:** `segnals_update_bot({ bot_id: 42, config: { TRADING_PARAMS: { LEVERAGE: 5 } }, confirm: true })`

### `segnals_start_bot` ✋
- **Scope:** `control:bots`
- **Params:** `bot_id` (required), `confirm` (boolean)
- **Purpose:** Start a stopped bot. Cold-start cycle: starting → warming_up → running
- **Disclaimer:** Risk disclaimer included in response
- **Example:** `segnals_start_bot({ bot_id: 42, confirm: true })`

### `segnals_stop_bot`
- **Scope:** `control:bots`
- **Params:** `bot_id` (required)
- **Purpose:** Stop a running bot (safe action — no confirmation needed)
- **Example:** `segnals_stop_bot({ bot_id: 42 })`

### `segnals_restart_bot` ✋
- **Scope:** `control:bots`
- **Params:** `bot_id` (required), `confirm` (boolean)
- **Purpose:** Restart a bot (resets loss streaks, goes through cold-start)
- **Example:** `segnals_restart_bot({ bot_id: 42, confirm: true })`

### `segnals_delete_bot` ✋
- **Scope:** `write:bots`
- **Params:** `bot_id` (required), `confirm` (boolean)
- **Purpose:** Permanently delete a bot (irreversible)
- **Example:** `segnals_delete_bot({ bot_id: 42, confirm: true })`

### `segnals_set_bot_capital` ✋
- **Scope:** `write:bots`
- **Params:** `bot_id` (required), `capital` (required, > 0), `currency` (optional: `USD` | `USC` | `USDT` | `USDC`), `note` (optional, max 200 chars), `confirm` (boolean)
- **Purpose:** Declare a bot's trading capital via `PATCH /bots/<id>/capital`. Appends to capital history, confirms capital, and arms cycle profit/loss guards. Must meet the 2x max-drawdown floor (`1,000 USC = $10`). Master keys declare capital via `segnals_plan_fleet` instead
- **Example:** `segnals_set_bot_capital({ bot_id: 42, capital: 1000, currency: "USD", confirm: true })`

### `segnals_set_pattern_recognition` ✋
- **Scope:** `write:bots` (also reads the bot via `read:bots` to verify its exchange and stored config)
- **Params:** `bot_id` (required), `enabled` (required), `selected_patterns` (optional, subset of the 14 hardened patterns), `minimum_confidence` (optional, 0–100, default 70), `timeframe` (optional; MT5 EA spellings: `1`/`m1`/`1m`, `5`/`m5`/`5m`, `15`/`m15`/`15m`, `30`/`m30`/`30m`, `60`/`h1`/`1h`, `240`/`h4`/`4h`, `1440`/`d1`/`d`/`1d`; Crypto spellings: `1`/`1m`, `3`/`3m`, `5`/`5m`, `15`/`15m`, `30`/`30m`, `60`/`1h`, `120`/`2h`, `240`/`4h`, `360`/`6h`, `720`/`12h`, `1440`/`d`/`1d`, `10080`/`w`/`1w`), `lookback_periods` (optional, 1–500, default 50), `pattern_recency_candles` (optional, 0–100, default 2), `lookback_hours` (optional, > 0–720, default 8), `pattern_scan_min_interval_s` (optional, Crypto only, 0–3600, default 60), `confirm` (boolean)
- **Purpose:** Configure chart-pattern entry selection (`PATTERN_RECOGNITION`) on **MT5, Bybit, or Phemex** bots. Fails closed on unsupported or unreadable exchanges (e.g., `grid`) and refuses Crypto-only `pattern_scan_min_interval_s` on MT5. `SELECTION_MODE` is unused by both engines and never written
- **Example:** `segnals_set_pattern_recognition({ bot_id: 42, enabled: true, selected_patterns: ["bull_flag", "double_bottom"], timeframe: "1h", minimum_confidence: 70, confirm: true })`

### `segnals_set_news_trade` ✋
- **Scope:** `write:bots`
- **Params:** `bot_id` (required), `engine` (required: `"mt5"` | `"bybit"` | `"phemex"`), `enabled` (required), `time_exit_minutes` (optional, 1–240), `confirm` (boolean); MT5 only: `impact`, `currencies`, `entry_delay_seconds` (0–300), `entry_window_seconds` (15–600), `max_spread_pct` (0.001–2.0); Bybit/Phemex only: `event_types` (12 AI types + 4 venue listing/delisting classes), `max_age_seconds` (30–900), `min_confidence` (0–1)
- **Purpose:** Configure universal `NEWS_TRADE` across **MT5, Bybit, and Phemex** on **Demo and Live accounts** (preview explicitly discloses Demo vs Live real-money risk). Requires `HEDGE_MODE` on, martingale off, and (on MT5) `NEWS_FILTER` off
- **Example:** `segnals_set_news_trade({ bot_id: 42, engine: "mt5", enabled: true, impact: ["high"], currencies: ["USD", "EUR"], time_exit_minutes: 30, confirm: true })`

### `segnals_set_news_filter`
- **Scope:** `write:bots`
- **Params:** `bot_id` (required), `enabled` (required), `impact` (optional: `high` | `medium` | `low` | `holiday`), `minutes_before` (optional, 0–120, default 15), `minutes_after` (optional, 0–120, default 15), `currencies` (optional, up to 20 FX codes; `[]` derives from traded symbol)
- **Purpose:** Configure the MT5 economic-calendar news pause (`NEWS_FILTER`, no confirmation required). Pauses fresh entries around matching events while open positions and protections continue. MT5 only (cannot be enabled alongside `NEWS_TRADE.ENABLED`)
- **Example:** `segnals_set_news_filter({ bot_id: 42, enabled: true, impact: ["high", "medium"], minutes_before: 15, minutes_after: 15 })`

### `segnals_set_swap_filter`
- **Scope:** `write:bots`
- **Params:** `bot_id` (required), `enabled` (required), `max_swap` (optional, finite number `<= 0`, default `-5.0`)
- **Purpose:** Configure the MT5 overnight swap cost filter (`SWAP_FILTER`, risk-reducing, no confirmation required). Rejects entries whose overnight swap rate is worse (lower) than `MAX_SWAP` in the broker's swap unit. MT5 only
- **Example:** `segnals_set_swap_filter({ bot_id: 42, enabled: true, max_swap: -5.0 })`

### `segnals_set_multi_tp` ✋
- **Scope:** `write:bots`
- **Params:** `bot_id` (required), `enabled` (required), `targets` (optional array of 2–5 `{ profit_pct, size_pct }` objects; required when `enabled=true`), `confirm` (boolean)
- **Purpose:** Configure Multi-Take-Profit (`TRADING_PARAMS.multiple_tp_enabled` and `TRADING_PARAMS.TAKE_PROFIT_TARGETS`) on MT5, Bybit, or Phemex bots. Strictly validates 2–5 targets when enabled, strictly monotonically increasing `profit_pct > 0`, every `size_pct > 0`, and `size_pct` summing to 100% (±0.01%)
- **Example:** `segnals_set_multi_tp({ bot_id: 42, enabled: true, targets: [{ profit_pct: 1.0, size_pct: 50 }, { profit_pct: 2.5, size_pct: 50 }], confirm: true })`

## Strategies (Write)

### `segnals_create_strategy` ✋
- **Scope:** `write:strategies`
- **Params:** `exchange` (required), `name` (required), `config` (required), `confirm` (boolean)
- **Purpose:** Create a fully configured strategy (bot + config in one call). The config is nested as `segnals_get_bot` shows it; settings it does not name keep the platform default
- **Safety:** Flags martingale, leverage above 10x and a stop-loss of 0 in the config it is given; rejects credentials
- **Disclaimer:** Risk disclaimer included in response
- **Example:** `segnals_create_strategy({ exchange: "bybit", name: "Scalper", config: { TRADING_PARAMS: { LEVERAGE: 3 }, STOP_LOSS: { VALUE_PCT: 2 } }, confirm: true })`

### `segnals_set_indicator_filter`
- **Scope:** `write:bots`
- **Params:** `bot_id` (required), `filter_type` (required: "adx" | "rsi" | "ema" | "atr"), `enabled` (required), `params` (optional)
- **Purpose:** Switch one gate of a bot's indicator filter on or off and set its parameters (no confirmation)
- **Writes:** `INDICATOR_FILTER.<NAME>.ENABLED` and the given params. Enabling a gate also sets the master switch `INDICATOR_FILTER.ENABLED`, which the engine needs before it runs any gate, so a gate already stored as enabled becomes active too. Disabling leaves the master switch alone
- **Params per gate:** `adx`: `period`, `min`, `max`. `rsi`: `period`, `mode` ("filter_extremes" | "require_band"), `overbought`, `oversold`. `ema`: `fast`, `slow`. `atr`: `period`, `min_pct`, `max_pct`. Any other key, or a value of the wrong type, is refused and nothing is written
- **Note:** All gates share `INDICATOR_FILTER.TIMEFRAME` (default "D"); change it with `segnals_update_bot`. If the bot is running, restart it to be sure the change is applied
- **Example:** `segnals_set_indicator_filter({ bot_id: 42, filter_type: "adx", enabled: true, params: { period: 14, min: 25 } })`

## Marketplace (Read)

### `segnals_browse_marketplace`
- **Scope:** `read:marketplace`
- **Params:** `page` (optional), `per_page` (optional, max 50), `exchange` (optional)
- **Purpose:** Browse strategy listings
- **Example:** `segnals_browse_marketplace({ exchange: "bybit" })`

### `segnals_get_listing`
- **Scope:** `read:marketplace`
- **Params:** `listing_id` (required, string or number)
- **Purpose:** Get listing details and performance report
- **Example:** `segnals_get_listing({ listing_id: "abc123" })`

### `segnals_my_listings`
- **Scope:** `read:marketplace`
- **Purpose:** View your own marketplace listings and sales
- **Example:** `segnals_my_listings()`

## Marketplace (Write) ✋

### `segnals_copy_strategy` ✋
- **Scope:** `write:marketplace`
- **Params:** `listing_id` (required), `confirm` (boolean)
- **Purpose:** Copy a marketplace strategy to your bots
- **Flow:** Free = immediate copy. Paid = returns invoice URL for crypto payment
- **Disclaimer:** Risk disclaimer and buyer consent included
- **Example:** `segnals_copy_strategy({ listing_id: "abc123", confirm: true })`

### `segnals_publish_listing` ✋
- **Scope:** `write:marketplace`
- **Params:** `source_bot_id` (required), `title` (required), `description` (required), `price_usd` (required), `confirm` (boolean)
- **Purpose:** Publish a bot as a marketplace listing (goes to admin review)
- **Requires:** VIP tier
- **Example:** `segnals_publish_listing({ source_bot_id: 42, title: "My Strategy", description: "...", price_usd: 29.99, confirm: true })`

## News

### `segnals_get_news`
- **Scope:** `read:news`
- **Purpose:** Get the market newsfeed
- **Example:** `segnals_get_news()`

### `segnals_get_news_calendar`
- **Scope:** `read:news`
- **Params:** `currencies` (optional, list of codes), `impact` (optional: `high` | `medium` | `low` | `holiday`), `hours` (optional, 1–168, default 72)
- **Purpose:** Read the shared economic calendar (`GET /news/calendar`, ForexFactory + BLS US actuals) that drives MT5 `NEWS_FILTER` and `NEWS_TRADE`. Always returns `fetched_at` and `stale`
- **Example:** `segnals_get_news_calendar({ currencies: ["USD", "EUR"], impact: ["high"], hours: 48 })`

### `segnals_get_news_items`
- **Scope:** `read:news`
- **Params:** `source` (optional, list of intake source names), `since` (optional, ISO 8601 timestamp with timezone), `limit` (optional, 1–500, default 100)
- **Purpose:** Read ingested crypto and central-bank news items (`GET /news/items`) newest first by `ingested_at` — the feed backing Bybit and Phemex `NEWS_TRADE`
- **Example:** `segnals_get_news_items({ source: ["binance_announcements", "bybit_announcements"], limit: 25 })`

Market sentiment, live prices and help search have no tool, and the `read:knowledge`
scope has no tool yet.

## Notifications

### `segnals_get_notifications`
- **Scope:** `manage:notifications`
- **Purpose:** Get notification preferences
- **Example:** `segnals_get_notifications()`

### `segnals_set_notifications`
- **Scope:** `manage:notifications`
- **Params:** `preferences` (required, object with valid keys)
- **Purpose:** Update notification preferences (deep-merged, non-destructive)
- **Valid keys:** `system_reminders`, `daily_report`, `performance_alerts`, `weekly_summary`, `custom_alerts`
- **Example:** `segnals_set_notifications({ preferences: { daily_report: { enabled: true, hour_utc: 8 } } })`

## Settings catalog and fleet (SPEC 453)

The three tools read and change nothing. Each carries `readOnlyHint`, and each of their errors ends with "What to do next".

### `segnals_get_settings_catalog`
- **Scope:** any valid key
- **Params:** `engine` (required: `mt5`, `bybit`, `phemex` or `grid`), `paths` (optional: full paths such as `TRADING_PARAMS.LEVERAGE`, or blocks such as `MARTINGALE`)
- **Purpose:** Every setting of one engine, from `GET /settings/catalog`. Read it before planning or changing any bot setting
- **Returns:** `engine`, `version` (a hash of the catalog: unchanged means nothing changed), `generated_from` (the API's commit), `count` (settings in the catalog), and `settings`, each with `path`, `type`, `default`, `source`, `unit`, `range`, `depends_on`, `money`, `key_may_change`, `meaning_en`, `meaning_de` (and `venues` for bybit and phemex). With `paths`, also `returned` and `not_found`
- **Example:** `segnals_get_settings_catalog({ engine: "bybit", paths: ["TRADING_PARAMS", "MARTINGALE.ENABLED"] })`

### Resource `segnals://settings/{engine}`
- **Scope:** any valid key
- **Lists:** `segnals://settings/mt5`, `segnals://settings/bybit`, `segnals://settings/phemex`, `segnals://settings/grid`
- **Reads:** the API's catalog for the engine, as JSON, with the first account the server holds. The catalog is the same for every key; to read it with another account, use `segnals_get_settings_catalog` with `account`

### `segnals_get_fleet`
- **Scope:** `manage:fleet` (a master key, created by the account holder in Settings → Bot manager)
- **Purpose:** The fleet this master key manages, from `GET /fleet`. Read it before planning anything for the account
- **Returns:** `account` (`tier`, `bot_limit`, `bot_count`) and `fleets`: the key's fleet with `id`, `status` (`active`, `stopped_all`, `disabled`), `policy` (the caps every change must fit), `bot_ids`, `counts`, and per allowed connection: `id`, `name`, `exchange`, `network` (`"demo"`, `"testnet"`, or `"mainnet"` for crypto; `null` for MT5), `demo`, `real_money_reason`, `currency` (`"USD"`/`"USC"` for MT5, `"USDT"` default for Bybit/Phemex), live `equity`, `equity_source` (`"mt5_telemetry"` for MT5, `"bot_telemetry"` when a bot is running on the Bybit/Phemex connection, or `"venue_wallet"` direct cached exchange wallet read even when 0 bots are running), `active_bots_on_connection` (running bots across the user's account on that connection, integer only — shows whether manual bots are active without leaking non-fleet bot details), and `fleet_bots_on_connection` (bots belonging to this fleet on that connection). No email, username, credentials, or billing
- **Master keys vs Manual API keys:** A master key sees only its own fleet's bots in `bot_ids` / `segnals_list_bots` / `segnals_fleet_report`, and changes bots only through fleet plans; `active_bots_on_connection` tells the agent whether manually created bots are already running on the same connection. A manual key from **Settings → API Keys** has no fleet and manages all account bots directly. Crypto (`bybit`/`phemex`) fleet plans still evaluate risk against each bot's declared `capital` (`capital` + `capital_currency: "USD"`), not `connections[].equity`
- **Errors:** `fleet_manager_off` (the server's bot manager is off), `master_key_only` and `insufficient_scope` (not a master key), `fleet_disabled` and `key_not_accepted` each say what to do next. A 404 means the server predates the fleet routes
- **Example:** `segnals_get_fleet()`

### `segnals_fleet_report`
- **Scope:** `read:stats`, on a master key
- **Params:** `period` (optional: `24h`, `7d` default, `30d`)
- **Purpose:** How the fleet is doing, from `GET /fleet/report`
- **Returns:** `period`, `period_start`, `previous_start`, `fleets` (per fleet `account_currency`, `policy`, `kpis`, `previous`, and per bot `exchange`, `symbols`, `demo`, `status`, `kpis`, `previous`, `health`), and `totals` in USD. A KPI is null when it is not measured, never 0. `trades` and `net_pnl` count closed trades; `open_positions` and `unrealised_pnl` (with `margin_used_pct`) are what each bot, fleet and the total hold now, and are null in `previous`. A fleet's or the total's exposure is null when one bot's is not measured
- **Errors:** as `segnals_get_fleet`, except a 404: a key from Settings → API Keys holding `read:stats` gets it while the bot manager is off, so it means switched off or an older server
- **Example:** `segnals_fleet_report({ period: "30d" })`

## Fleet plans (SPEC 453)

A master key changes its fleet only through plans: check a plan, show the person the diff, apply the plan the person approved, by its id. The server judges every item and enforces every rule; the tools decide none. Every other write tool answers a master key 403 `use_fleet_plans`, and its answer names these tools. Each error ends with "What to do next", and each answer has a `next_step` for the plan's status.

### `segnals_plan_fleet`
- **Scope:** `manage:fleet` (a master key)
- **Params:** `items` (required, 1 to 500, in the order they apply), each one of:
  - `{ action: "create", exchange: "mt5" | "bybit" | "phemex", connection_id, name?, from?: "default" | { bot_id }, config?, start? }`
  - `{ action: "update", bot_id, config }`
  - `{ action: "start" | "stop" | "delete", bot_id }`

  `config` is nested by catalog path (`{ TRADING_PARAMS: { LEVERAGE: 3 } }`). A field an action does not take is refused by name, `risk_acknowledged` among them, and so is a credential field (`API_KEY`, `MT5_PASSWORD`, a passphrase, …) at any depth; neither is sent
- **Purpose:** Check a plan with `POST /fleet/plans`. It changes no bot; the server stores the plan for 24 hours. Carries `readOnlyHint`
- **Returns:** `plan_id`, `status` (`checked` or `refused`), `plan_sha`, `expires_at`, `counts` per action and `new_running`, `items` (each with its `diff` before → after, `risk`, `real_money`, `needs_confirmation`, `status`), `accounts` (totals against the caps), `caps`, `needs_confirmation`, `refusals` (each with `item`, `path`, `code`, `message`) and `warnings`
- **Errors:** `rate_limited` (30 checks per fleet an hour), the fleet errors of `segnals_get_fleet`, and a 404 when the server has no plan routes
- **Example:** `segnals_plan_fleet({ items: [{ action: "create", exchange: "bybit", connection_id: "<id>", name: "BTC grid 1", config: { TRADING_PARAMS: { LEVERAGE: 3 } }, start: true }] })`

### `segnals_get_fleet_plan`
- **Scope:** `manage:fleet`
- **Params:** `plan_id` (required)
- **Purpose:** One plan, from `GET /fleet/plans/<id>`: to show it again, and to follow an apply until it says `applied`
- **Returns:** the plan as `segnals_plan_fleet` answers it, with each item's present status. A plan of another fleet or account answers 404
- **Example:** `segnals_get_fleet_plan({ plan_id: "<plan_id>" })`

### `segnals_apply_fleet_plan` ✋
- **Scope:** `manage:fleet`
- **Params:** `plan_id` (required), `confirm` (default false)
- **Purpose:** Without `confirm`, a preview: it reads the stored plan with a GET and sends nothing that writes. With `confirm: true`, one `POST /fleet/plans/<id>/apply` with the header `Idempotency-Key: segnals-mcp-apply-<plan_id>`, so applying the same plan again answers the first result and does nothing more. The client never resends it and waits 50 s for it; after a 5xx or a timeout, read the plan: follow it if it is `applying` or later, and apply again only if it is still `checked` after a minute. Carries `destructiveHint`
- **Returns:** the preview (`preview`, `can_apply`, `instruction`, `plan`), or the applied plan with its status: `applying` (starts are released in batches, 25 a minute by default), `applied`, `applied_with_errors` or `awaiting_confirmation` (the account holder confirms in Settings → Bot manager)
- **Errors:** `plan_stale` (a bot changed since the check; nothing applied), a 409 or 410 for a plan that is not `checked`, `rate_limited` (10 applies an hour), `fleet_stopped_all`, and a 404 when the server has no apply route
- **Example:** `segnals_apply_fleet_plan({ plan_id: "<plan_id>", confirm: true })`

### `segnals_stop_all_fleet`
- **Scope:** `manage:fleet`
- **Purpose:** `POST /fleet/stop-all`: stops every running bot of the fleet through the dashboard's stop, cancels plans not yet applied, and leaves the fleet `stopped_all` until the account holder resumes it. No preview: it only reduces risk. Carries `destructiveHint`
- **Returns:** the bots stopped and those skipped (a protected bot, and for a test key a real-money bot), which still run
- **Errors:** `rate_limited` (3 stop-alls an hour). Sent once, with 50 s to answer: after a 5xx or a timeout, read `segnals_get_fleet` and send it again only if the fleet is not `stopped_all`. On any error, assume the fleet still runs and tell the person: the account holder can stop each bot from the dashboard
- **Example:** `segnals_stop_all_fleet()`
