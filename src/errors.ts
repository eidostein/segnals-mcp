/**
 * Typed error classes for the Segnals MCP server.
 *
 * Maps HTTP status codes from the Segnals API to clear, actionable messages
 * that help the agent (and user) understand what went wrong and how to fix it.
 *
 * In the hosted connector (SEGNALS_MCP_TRANSPORT=http) there is no key to replace: the fix is to connect again in
 * Claude and allow the permission, so the texts say that instead.
 */

import { isConnectorMode, RECONNECT_HINT } from "./mode.js";
import { SEGNALS_LINKS } from "./links.js";

/**
 * Base class for all Segnals API errors.
 */
export class SegnalsApiError extends Error {
  /**
   * The API's own error code, the `error` field of its answer (`fleet_manager_off`,
   * `master_key_only`, `unknown_engine`, …), when it sent one. Tools read it to say what to do next.
   */
  apiError?: string;

  constructor(
    message: string,
    public readonly statusCode: number,
    public readonly errorCode: string,
  ) {
    super(message);
    this.name = "SegnalsApiError";
  }
}

/**
 * 401 — Invalid, expired, or revoked API key.
 */
export class ApiKeyError extends SegnalsApiError {
  constructor(detail?: string) {
    super(
      isConnectorMode()
        ? `This Segnals connection has ended or expired. ${RECONNECT_HINT}`
        : `Your Segnals API key is invalid or expired. ${detail ?? `Generate a new one in Settings → API Keys at ${SEGNALS_LINKS.apiKeys}.`}`,
      401,
      "invalid_api_key",
    );
    this.name = "ApiKeyError";
  }
}

/** "`a`" or "`a` or `b`". */
function needs(requiredScope: string | string[]): string {
  const scopes = Array.isArray(requiredScope) ? requiredScope : [requiredScope];
  return scopes.map((scope) => `\`${String(scope)}\``).join(" or ");
}

/**
 * 403 — The API key lacks a required scope. Some routes accept any one of several.
 */
export class ScopeError extends SegnalsApiError {
  constructor(public readonly requiredScope: string | string[]) {
    super(
      isConnectorMode()
        ? `This connection lacks a required scope: it needs ${needs(requiredScope)}. ${RECONNECT_HINT}`
        : Array.isArray(requiredScope) && requiredScope.length > 1
          ? `This key lacks a required scope: it needs ${needs(requiredScope)}. Add one to your key or create a new key with it at Settings → API Keys.`
          : `This key lacks the required scope (\`${String(requiredScope)}\`). Add it to your key or create a new key with this scope at Settings → API Keys.`,
      403,
      "insufficient_scope",
    );
    this.name = "ScopeError";
  }
}

/**
 * 403 — The API refused the request for a reason other than a scope: a protected bot,
 * a tier limit, a frozen account. Its own message says which.
 */
export class ForbiddenError extends SegnalsApiError {
  constructor(detail?: string) {
    super(
      detail
        ? `Segnals refused this request (403): ${detail}`
        : isConnectorMode()
          ? `Segnals refused this request (403) and gave no reason. A permission the connection lacks is the usual cause. ${RECONNECT_HINT}`
          : "Segnals refused this request (403) and gave no reason. A scope the key lacks is the usual cause: check the key's scopes at Settings → API Keys.",
      403,
      "forbidden",
    );
    this.name = "ForbiddenError";
  }
}

/**
 * 429 — Rate limit exceeded.
 */
export class RateLimitError extends SegnalsApiError {
  constructor(public readonly retryAfter?: number) {
    super(
      `Rate limit reached — wait ${retryAfter ? `${retryAfter} seconds` : "a moment"} and retry.`,
      429,
      "rate_limit_exceeded",
    );
    this.name = "RateLimitError";
  }
}

/**
 * 5xx — Server-side error (may be transient).
 */
export class ServerError extends SegnalsApiError {
  constructor(statusCode: number, detail?: string) {
    super(
      `Segnals API returned a server error (${statusCode}). ${detail ?? "This may be temporary — try again shortly."}`,
      statusCode,
      "server_error",
    );
    this.name = "ServerError";
  }
}

/**
 * Network error (timeout, DNS, connection refused, etc.)
 */
export class NetworkError extends SegnalsApiError {
  constructor(detail: string) {
    super(
      isConnectorMode()
        ? `Could not reach the Segnals API: ${detail}. This may be temporary — try again shortly.`
        : `Could not reach the Segnals API: ${detail}. Check your network connection and SEGNALS_API_BASE setting.`,
      0,
      "network_error",
    );
    this.name = "NetworkError";
  }
}
