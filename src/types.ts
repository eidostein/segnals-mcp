/**
 * Shared TypeScript interfaces for Segnals API responses.
 *
 * These types reflect the data shapes returned by the Segnals REST API.
 * They are used by tool implementations to provide structured output.
 */

/** User profile from GET /api/auth/me */
export interface UserProfile {
  id: number;
  username: string;
  email: string;
  tier: string;
  is_admin: boolean;
  is_frozen: boolean;
  subscription_ends_at: string | null;
  trial_expires_at: string | null;
  language: string;
  has_completed_onboarding: boolean;
}

/** Bot summary from GET /api/bots/ */
export interface BotSummary {
  id: number;
  name: string;
  exchange: string;
  status: string;
  symbol?: string;
  timeframe?: string;
  created_at?: string;
  declared_capital?: number | null;
  declared_capital_currency?: string | null;
  capital_confirmed?: boolean;
}

/** Bot detail from GET /api/bots/<id> */
export interface BotDetail extends BotSummary {
  config: Record<string, unknown>;
  user_id: number;
}

/** Trade record from GET /api/bots/trades */
export interface TradeRecord {
  id: number;
  bot_id: number;
  symbol: string;
  side: string;
  entry_price: number;
  exit_price?: number;
  quantity: number;
  pnl?: number;
  opened_at: string;
  closed_at?: string;
}

/** Dashboard summary from GET /api/bots/dashboard */
export interface DashboardData {
  total_pnl: number;
  win_rate: number;
  active_bots: number;
  total_bots: number;
  total_trades: number;
  [key: string]: unknown;
}

/** Bot performance from GET /api/bots/<id>/performance */
export interface BotPerformance {
  net_pnl: number;
  win_rate: number;
  total_trades: number;
  drawdown?: number;
  [key: string]: unknown;
}

/** Marketplace listing summary */
export interface MarketplaceListing {
  id: string | number;
  name: string;
  description?: string;
  exchange: string;
  symbol?: string;
  price?: number;
  performance?: Record<string, unknown>;
  [key: string]: unknown;
}

/** Connection status (booleans only — no secrets) */
export interface ConnectionStatus {
  mt5: boolean;
  bybit: boolean;
  phemex: boolean;
  telegram: boolean;
}

/** Source of a fleet connection's live equity reading from `GET /fleet`. */
export type FleetEquitySource = "mt5_telemetry" | "bot_telemetry" | "venue_wallet";

/** Non-sensitive connection summary returned inside `GET /fleet` (`fleets[].connections[]`). */
export interface FleetConnection {
  id: string;
  /** Connection display name. */
  name?: string | null;
  exchange: string;
  /** `"demo"` | `"testnet"` | `"mainnet"` for crypto, `null` for MT5. */
  network?: string | null;
  demo: boolean;
  real_money_reason: string | null;
  /** `"USD"`/`"USC"` for MT5, `"USDT"` default for Bybit/Phemex. */
  currency?: string | null;
  /** Live account balance. */
  equity?: number | null;
  equity_source?: FleetEquitySource | null;
  /** Running bots across the user's account on this connection (integer only). */
  active_bots_on_connection?: number;
  /** Bots belonging to this fleet on this connection. */
  fleet_bots_on_connection?: number;
  demo_check?: Record<string, unknown> | null;
  progress?: Record<string, unknown> | null;
  [key: string]: unknown;
}

/** Fleet summary returned inside `GET /fleet` (`fleets[]`). */
export interface FleetSummary {
  id: number;
  status: string;
  created_by?: string;
  issued_by_segnals?: boolean;
  accepted_at?: string | null;
  created_at?: string;
  key?: { id: string; prefix: string; mode: string } | null;
  policy: Record<string, unknown>;
  bot_ids: number[];
  counts: { bots: number; running: number; [key: string]: unknown };
  connections: FleetConnection[];
  [key: string]: unknown;
}

/** Response from `GET /fleet`. */
export interface FleetResponse {
  account: { tier: string; bot_limit: number; bot_count: number; [key: string]: unknown };
  fleets: FleetSummary[];
  [key: string]: unknown;
}

/** Notification preferences from GET /api/user/notification-preferences */
export interface NotificationPreferences {
  system_reminders?: boolean;
  daily_report?: { enabled: boolean; hour_utc: number };
  performance_alerts?: { enabled: boolean; threshold_pnl_usd: number };
  weekly_summary?: { enabled: boolean; day: string; hour_utc: number };
  [key: string]: unknown;
}

/** Single account portfolio circuit-breaker limit from GET /api/user/risk-limits */
export interface AccountRiskLimit {
  id: number;
  exchange: string;
  account_scope: string;
  enabled: boolean;
  daily_max_loss_pct: number | null;
  weekly_max_loss_pct: number | null;
  daily_max_loss_usd: number | null;
  auto_pause_bots: boolean;
  tripped_at: string | null;
  reset_at: string | null;
  created_at: string | null;
  updated_at: string | null;
  bot_count: number;
  reference_equity_usd: number | null;
  daily_pnl_usd: number;
  weekly_pnl_usd: number;
  daily_loss_usd: number;
  weekly_loss_usd: number;
  daily_loss_pct: number | null;
  weekly_loss_pct: number | null;
  is_tripped: boolean;
  newly_tripped: boolean;
  latched_trip: boolean;
  tripped_reason: string | null;
  tripped_detail: string | null;
  headroom_pct: number | null;
  [key: string]: unknown;
}

/** Response from GET /api/user/risk-limits */
export interface AccountRiskLimitsResponse {
  status?: string;
  evaluated_at: string;
  limits: AccountRiskLimit[];
  [key: string]: unknown;
}

/** Sanitized TradingView webhook delivery record from GET /api/bots/<id>/tv-webhook/status */
export interface TvWebhookDelivery {
  received_at: string | null;
  status: string | null;
  reason: string | null;
  action: string | null;
  symbol: string | null;
  signal_id: string | null;
  auth_mode: string | null;
}

/** Consumer status counters from GET /api/bots/<id>/tv-webhook/status */
export interface TvWebhookConsumerStatus {
  executed_count: number;
  rejected_count: number;
  last_signal_id: string | null;
  last_action: string | null;
  last_symbol: string | null;
  last_status: string | null;
  last_reason: string | null;
  last_processed_at: string | null;
}

/** Secret-free operational status from GET /api/bots/<id>/tv-webhook/status */
export interface TvWebhookStatusResponse {
  configured: boolean;
  bot_id: number;
  bot_status: string;
  enabled: boolean;
  enforce_tv_ip_allowlist: boolean;
  allowed_actions: string[];
  supported_payload_actions?: string[];
  max_signal_age_sec: number | null;
  apply_tech_filters?: boolean | null;
  last_received_at?: string | null;
  rotated_at?: string | null;
  created_at?: string | null;
  queue_depth: number;
  queue_ttl_sec: number;
  executed_count: number;
  rejected_count: number;
  telemetry_available?: boolean;
  consumer_status: TvWebhookConsumerStatus;
  recent_deliveries: TvWebhookDelivery[];
  [key: string]: unknown;
}

/** Multi-take-profit target entry for TRADING_PARAMS.TAKE_PROFIT_TARGETS */
export interface TakeProfitTarget {
  profit_pct: number;
  size_pct: number;
}
