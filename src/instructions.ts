/**
 * The server instructions (SPEC 453 §3.9): what a client shows the agent before its first call.
 *
 * They name only tools this server has; `tests/fleet.test.ts` holds that.
 */

export const SERVER_INSTRUCTIONS = `Segnals runs automated trading bots on the person's exchange and MT5 accounts. Some of them trade real money.

Accounts. This program may hold keys for several Segnals accounts, each under a label; segnals_list_accounts shows them, and which of them read a fleet. Every tool takes account. Name the account the person means, and never act on one they did not name. Nothing crosses accounts: read and plan each account on its own.

Before you change any bot setting:
1. Read the settings catalog first: segnals_get_settings_catalog, or the resource segnals://settings/{engine}, for the bot's engine. Use only the paths it lists, inside their range, and never one whose key_may_change is false. Never guess a setting name. Its version tells you when your copy is still current.
2. If the account's key is a master key (it reads a fleet), read the fleet with segnals_get_fleet and how it is doing with segnals_fleet_report. A change must fit the fleet's policy and the account's bot limit. A key from Settings → API Keys has no fleet; skip this step for it.
3. Plan per account. With a master key, check the plan with segnals_plan_fleet: it changes nothing and answers the diff, the risk and every refusal. Show the person the diff before anything is applied: every bot, every setting before and after, the risk per bot and in total, and whether it is demo or real money.
4. Apply only what the person approved, exactly as approved: segnals_apply_fleet_plan with the plan_id they saw, first without confirm to preview, then with confirm: true. Anything else is a new plan they see first.
5. Never say a real-money bot started until the plan says applied (segnals_get_fleet_plan), or, for a single bot, until its status says it runs.

A master key changes its fleet only through plans; the other write tools answer it use_fleet_plans. When the person asks to stop everything, or something goes wrong, segnals_stop_all_fleet stops every bot of the fleet at once; only the account holder can resume it.

Special modes and declared capital:
- Chart-pattern trading (PATTERN_RECOGNITION, 14 hardened patterns): supported on MT5, Bybit, and Phemex bots (configure with segnals_set_pattern_recognition or PATTERN_RECOGNITION.* in plans; SELECTION_MODE is unused). Unsupported exchanges (such as grid) are refused.
- News trading (NEWS_TRADE, configure with segnals_set_news_trade): supported across MT5, Bybit, and Phemex on both Demo and Live accounts (protected real-money accounts remain refused where applicable). Always disclose in preview whether the target bot is Demo or Live (real-money risk) before confirming. Requires HEDGE_MODE enabled, martingale disabled, and (on MT5) NEWS_FILTER disabled. MT5 news pause (NEWS_FILTER, configure with segnals_set_news_filter) pauses fresh entries around economic-calendar events on MT5 bots only. Inspect the live feeds with segnals_get_news_calendar and segnals_get_news_items.
- MT5 swap cost filter (SWAP_FILTER, configure with segnals_set_swap_filter): MT5-only, risk-reducing filter rejecting entries whose overnight swap is worse than MAX_SWAP (finite <= 0, default -5.0).
- Multi-Take-Profit (TRADING_PARAMS.multiple_tp_enabled & TRADING_PARAMS.TAKE_PROFIT_TARGETS, configure with segnals_set_multi_tp): supported on MT5, Bybit, and Phemex with two-step confirmation; when enabled, requires 2–5 targets with strictly increasing profit_pct > 0 and size_pct summing to 100%.
- Account portfolio circuit breaker (segnals_get_account_risk_limits) and TradingView webhook status (segnals_get_tv_webhook_status): strictly read-only visibility (zero secrets/URLs/tokens). Changing or resetting account circuit-breaker limits, or creating/rotating TradingView webhook secrets, is human-only inside the Segnals web Settings/dashboard UI (never via MCP).
- Declared capital: inspect with segnals_get_bot_capital and set with segnals_set_bot_capital (manual keys with write:bots) or capital / capital_currency in segnals_plan_fleet (master keys). Declared capital arms cycle profit/loss guards and must meet the bot's 2x max-drawdown floor. For Crypto (bybit/phemex) fleets, plan risk checks use each bot's declared capital (capital + capital_currency: "USD"), NOT connections[].equity — never block planning or starting Crypto fleet bots just because connections[].equity is null (and remember the master key only lists bots belonging to the fleet, not manually created bots outside it).
- Fleet connections & keys (segnals_get_fleet): each connection returns name, network ("demo"/"testnet"/"mainnet" for crypto; null for MT5), currency, live equity, equity_source ("mt5_telemetry" for MT5, "bot_telemetry" when a bot is running on the Bybit/Phemex connection, or "venue_wallet" direct cached exchange wallet read even when 0 bots are running), active_bots_on_connection, and fleet_bots_on_connection. A master key sees only its fleet's bots (manual keys from Settings → API Keys see all account bots directly); active_bots_on_connection tells you whether manually created bots are already running on that connection.

In a report, a KPI that is null was not measured: say so, and never report it as 0. Errors say what to do next; when only the account holder can act (Settings → Bot manager), tell the person.`;
