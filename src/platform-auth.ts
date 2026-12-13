/**
 * The hosted connector's questions to the Segnals platform (segnals-test SPEC 443 §3.3 step 12, §3.7).
 *
 * The platform is the authorization server. This server never sees a password or a key: it asks the platform whether
 * an access token is live (`POST <api>/oauth/introspect`, authenticated with the resource secret) and gets back the
 * upstream token that the tools send to the API instead. A live answer is kept for 60 s and never past the token's
 * `exp`, keyed by the token's hash, so the token itself is held nowhere but in the request that carries it.
 */

import { createHash } from "node:crypto";

/** The platform's RFC 8414 document, the two fields this server reads. */
export interface PlatformDocument {
  issuer: string;
  protected_resources: string[];
  scopes_supported: string[];
}

/** A live access token, as the platform describes it. */
export interface TokenCheck {
  upstreamToken: string;
  connectionId: string;
  clientId: string;
  scope: string;
  /** Seconds since the epoch. */
  exp: number;
}

/**
 * The platform could not be asked: unreachable, a 5xx, or it refused this server's own secret. The caller answers
 * 503, never 401: a 401 would send every user through sign-in again for a fault that is not theirs.
 */
export class PlatformUnavailable extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PlatformUnavailable";
  }
}

export interface PlatformAuthOptions {
  /** The API base, `https://segnals.com/api`. */
  apiBase: string;
  /** `OAUTH_RESOURCE_SECRET` on the platform. */
  resourceSecret: string;
  /** This server's public URL; a token whose `aud` is anything else is refused. */
  resource: string;
  cacheMs?: number;
  timeoutMs?: number;
  now?: () => number;
  fetchFn?: typeof fetch;
}

/** The shape of an access token the platform issues; anything else is refused without asking. */
const ACCESS_TOKEN = /^sgc_at_[A-Za-z0-9_-]{20,200}$/;
const UPSTREAM_TOKEN = /^sk_(live|test)_[A-Za-z0-9_-]{16,}$/;

function digest(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export class PlatformAuth {
  private readonly apiBase: string;
  private readonly resourceSecret: string;
  private readonly resource: string;
  private readonly cacheMs: number;
  private readonly timeoutMs: number;
  private readonly now: () => number;
  private readonly fetchFn: typeof fetch;
  private readonly cache = new Map<string, { check: TokenCheck; until: number }>();
  private readonly inflight = new Map<string, Promise<TokenCheck | null>>();

  constructor(options: PlatformAuthOptions) {
    this.apiBase = options.apiBase.replace(/\/+$/, "");
    this.resourceSecret = options.resourceSecret;
    this.resource = options.resource;
    this.cacheMs = options.cacheMs ?? 60_000;
    this.timeoutMs = options.timeoutMs ?? 10_000;
    this.now = options.now ?? Date.now;
    this.fetchFn = options.fetchFn ?? fetch;
  }

  /** `GET <api>/oauth/metadata`. @throws {PlatformUnavailable} */
  async readDocument(): Promise<PlatformDocument> {
    const response = await this.call(`${this.apiBase}/oauth/metadata`, { method: "GET" });
    if (!response.ok) {
      throw new PlatformUnavailable(`the platform's document answered ${response.status}`);
    }
    const body = (await response.json().catch(() => null)) as Partial<PlatformDocument> | null;
    if (!body || typeof body.issuer !== "string" || !Array.isArray(body.protected_resources)) {
      throw new PlatformUnavailable(
        "the platform's document is not an authorization server document",
      );
    }
    return {
      issuer: body.issuer,
      protected_resources: body.protected_resources.filter(
        (value): value is string => typeof value === "string",
      ),
      scopes_supported: Array.isArray(body.scopes_supported)
        ? body.scopes_supported.filter((value): value is string => typeof value === "string")
        : [],
    };
  }

  /**
   * The live token's description, or null when it is not one: malformed, inactive, ended, or issued for another
   * resource. `fresh` skips the cache (the API refused the upstream token the cache gave).
   *
   * @throws {PlatformUnavailable}
   */
  async check(
    token: string,
    { fresh = false }: { fresh?: boolean } = {},
  ): Promise<TokenCheck | null> {
    if (!ACCESS_TOKEN.test(token)) return null;
    const key = digest(token);
    const cached = this.cache.get(key);
    if (!fresh && cached && cached.until > this.now()) return cached.check;
    this.cache.delete(key);
    // Requests that arrive together with one token share one question to the platform.
    const pending = this.inflight.get(key);
    if (pending && !fresh) return pending;
    const asking = this.ask(token, key).finally(() => {
      if (this.inflight.get(key) === asking) this.inflight.delete(key);
    });
    this.inflight.set(key, asking);
    return asking;
  }

  private async ask(token: string, key: string): Promise<TokenCheck | null> {
    const now = this.now();
    const response = await this.call(`${this.apiBase}/oauth/introspect`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.resourceSecret}`,
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body: new URLSearchParams({ token }).toString(),
    });
    if (response.status === 401 || response.status === 403) {
      throw new PlatformUnavailable("the platform refused this server's resource secret");
    }
    if (!response.ok) {
      throw new PlatformUnavailable(`the platform's introspection answered ${response.status}`);
    }
    const body = (await response.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || body.active !== true) return null;
    if (body.aud !== this.resource) return null;
    const exp = Number(body.exp);
    const upstream = body.upstream_token;
    if (typeof upstream !== "string" || !UPSTREAM_TOKEN.test(upstream) || !Number.isFinite(exp))
      return null;
    if (exp * 1000 <= now) return null;

    const check: TokenCheck = {
      upstreamToken: upstream,
      connectionId: String(body.connection_id ?? ""),
      clientId: String(body.client_id ?? ""),
      scope: String(body.scope ?? ""),
      exp,
    };
    this.cache.set(key, { check, until: Math.min(now + this.cacheMs, exp * 1000) });
    return check;
  }

  /** Drop the cached answer for this token. */
  forget(token: string): void {
    this.cache.delete(digest(token));
  }

  private async call(url: string, init: RequestInit): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      return await this.fetchFn(url, { ...init, signal: controller.signal, redirect: "error" });
    } catch (error) {
      const reason = error instanceof Error ? error.name : "error";
      throw new PlatformUnavailable(`the platform could not be reached (${reason})`);
    } finally {
      clearTimeout(timer);
    }
  }
}
