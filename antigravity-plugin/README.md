# Segnals Plugin for Google Antigravity

Connect Google Antigravity to your [Segnals](https://segnals.com) algorithmic trading account via the official hosted Model Context Protocol (MCP) connector (`https://mcp.segnals.com/mcp`).

## What Is Included

- **Hosted MCP Connector (`mcp_config.json`)**: Connects to `https://mcp.segnals.com/mcp` using OAuth 2.1 + PKCE in **Strict Read-Only Mode** by default (`read:account`, `read:stats`, `read:bots`, `read:marketplace`, `read:news`).
- **Skills (`skills/`)**:
  - `fleet-health-audit` — Audits bot status, exchange connectivity, risk settings (martingale, leverage, stop-loss), declared capital, logs, and upcoming high-impact economic calendar events.
  - `strategy-performance-review` — Reviews portfolio and per-bot PnL, win rate, drawdown, and recent trade history with sample-size and risk caveats.

## Security Model

- Runs in **Strict Read-Only Mode** by default on the hosted connector (`write:*` and `control:bots` are locked off).
- Never moves, transfers, or withdraws funds.
- Never reads or writes exchange API secrets or MT5 passwords.
- Instant 1-click disconnect anytime in **Segnals → Settings → API Keys → Connected Apps**.

## Local Validation & Installation

```bash
agy plugin validate ./antigravity-plugin --strict
agy plugin install ./antigravity-plugin
```

*Segnals is a software tool for managing algorithmic trading configurations, not financial advice. Past performance does not guarantee future results.*
