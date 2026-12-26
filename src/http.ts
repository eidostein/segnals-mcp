/**
 * The hosted connector: Streamable HTTP with bearer tokens (segnals-test SPEC 443 §3.7).
 *
 * A customer adds `https://mcp.segnals.com/mcp` in Claude (Settings → Connectors → Add custom connector), signs in to
 * Segnals and allows it. Claude then calls `POST /mcp` with a Segnals access token. For each request this server asks
 * the platform whether the token is live, builds a new McpServer whose one client holds that request's upstream token,
 * and answers through a stateless transport. Nothing about one caller outlives its request except the 60 s check cache.
 *
 * Routes:
 *   GET    /, HEAD /                                 HTML landing/discovery page (Accept: text/html) or JSON descriptor
 *   POST   /mcp (case-insensitive, opt. trailing /)  the MCP endpoint (JSON answers, no session)
 *   GET    /mcp, HEAD /mcp (Accept: text/html)       HTML landing/discovery page (for mobile/desktop browsers)
 *   GET    /mcp (non-HTML), DELETE /mcp              405
 *   GET    /.well-known/oauth-protected-resource[/mcp]   RFC 9728, naming the platform as the one authorization server
 *   GET    /.well-known/oauth-authorization-server   404: that document is the platform's
 *   GET    /healthz                                  version, commit, transport, ready; no secret, no caller data
 */

import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { Accounts } from "./accounts.js";
import { SegnalsClient, type RequestOptions } from "./client.js";
import type { SegnalsConfig } from "./config.js";
import { ApiKeyError } from "./errors.js";
import { SERVER_INSTRUCTIONS } from "./instructions.js";
import {
  acceptsHtml,
  buildRootDescriptor,
  renderLandingPage,
  ROOT_SECURITY_HEADERS,
} from "./landing.js";
import { PlatformAuth, PlatformUnavailable, type TokenCheck } from "./platform-auth.js";
import { registerSettingsResource } from "./resources/settings.js";
import { registerOnboardingResource } from "./resources/onboarding.js";
import { registerOnboardingPrompts } from "./prompts/onboarding.js";
import { registerAllTools } from "./tools/index.js";
import { TOOL_CATALOG } from "./tools/meta.js";

export const SERVER_VERSION = "0.4.2";

export const DEFAULT_ALLOWED_ORIGINS = [
  "https://claude.ai",
  "https://chatgpt.com",
  "https://chat.openai.com",
  "https://antigravity.google",
  "https://antigravity.google.com",
] as const;

/** The API's own body ceiling (`MAX_API_KEY_BODY_BYTES`). */
export const MAX_BODY_BYTES = 1024 * 1024;
const DOCUMENT_RETRY_MS = 30_000;
/** One retry of a slow API call, so a tool call stays under Cloudflare's 100 s. */
const HTTP_DEFAULT_TIMEOUT_MS = 20_000;
const HTTP_MAX_RETRIES = 1;

export class HttpConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "HttpConfigError";
  }
}

export interface HttpSettings {
  port: number;
  host: string;
  /** The connector URL a customer pastes, `https://mcp.segnals.com/mcp`: the OAuth resource. */
  publicUrl: string;
  publicOrigin: string;
  publicHost: string;
  resourcePath: string;
  apiBase: string;
  resourceSecret: string;
  allowedOrigins: string[];
  timeoutMs: number;
  maxRetries: number;
  commit: string;
}

const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]"]);

/** An https address; plain http only on a loopback host (a local run, the tests). */
function url(value: string | undefined, name: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(String(value ?? ""));
  } catch {
    throw new HttpConfigError(`${name} must be an https:// address.`);
  }
  if (
    parsed.protocol === "https:" ||
    (parsed.protocol === "http:" && LOOPBACK.has(parsed.hostname))
  ) {
    return parsed;
  }
  throw new HttpConfigError(`${name} must be an https:// address.`);
}

/**
 * The hosted server's settings from the environment.
 *
 * @throws {HttpConfigError} when one is missing or malformed, and when SEGNALS_API_KEY or SEGNALS_ACCOUNTS_FILE is
 *   set: a hosted server holds no key of its own.
 */
export function loadHttpSettings(env: NodeJS.ProcessEnv = process.env): HttpSettings {
  if (env.SEGNALS_API_KEY || env.SEGNALS_ACCOUNTS_FILE) {
    throw new HttpConfigError(
      "SEGNALS_API_KEY and SEGNALS_ACCOUNTS_FILE must not be set with SEGNALS_MCP_TRANSPORT=http: the hosted " +
        "server acts only with the token each request carries.",
    );
  }
  const publicUrl = url(env.SEGNALS_MCP_PUBLIC_URL, "SEGNALS_MCP_PUBLIC_URL");
  if (
    publicUrl.search ||
    publicUrl.hash ||
    publicUrl.username ||
    publicUrl.password ||
    publicUrl.pathname === "/"
  ) {
    throw new HttpConfigError(
      "SEGNALS_MCP_PUBLIC_URL must be the connector URL with its path, such as /mcp.",
    );
  }
  const apiBase = url(env.SEGNALS_API_BASE || "https://segnals.com/api", "SEGNALS_API_BASE");
  const resourceSecret = String(env.SEGNALS_RESOURCE_SECRET ?? "");
  if (Buffer.byteLength(resourceSecret) < 32) {
    throw new HttpConfigError(
      "SEGNALS_RESOURCE_SECRET must be the platform's OAUTH_RESOURCE_SECRET (32 bytes or more).",
    );
  }
  const port = Number(env.PORT ?? 8080);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new HttpConfigError("PORT must be a port number.");
  }
  const origins = (env.SEGNALS_MCP_ALLOWED_ORIGINS ?? DEFAULT_ALLOWED_ORIGINS.join(","))
    .split(/[\s,]+/)
    .filter(Boolean)
    .map((origin) => origin.replace(/\/+$/, ""));
  const timeoutMs = env.SEGNALS_TIMEOUT_MS
    ? parseInt(env.SEGNALS_TIMEOUT_MS, 10)
    : HTTP_DEFAULT_TIMEOUT_MS;
  return {
    port,
    host: env.HOST || "0.0.0.0",
    publicUrl: publicUrl.href,
    publicOrigin: publicUrl.origin,
    publicHost: publicUrl.host.toLowerCase(),
    resourcePath: publicUrl.pathname.replace(/\/+$/, ""),
    apiBase: apiBase.href.replace(/\/+$/, ""),
    resourceSecret,
    allowedOrigins: [...new Set([...origins, publicUrl.origin])],
    timeoutMs: Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : HTTP_DEFAULT_TIMEOUT_MS,
    maxRetries: HTTP_MAX_RETRIES,
    commit: env.SEGNALS_MCP_COMMIT || "unknown",
  };
}

/** One structured log line. Never a token, a secret or a tool argument. */
export type LogLine = Record<string, string | number | boolean | null>;
export type Logger = (line: LogLine) => void;

const defaultLogger: Logger = (line) =>
  console.error(JSON.stringify({ at: new Date().toISOString(), ...line }));

/**
 * The client a request's tools use: the upstream token of that request. When the API refuses it (401), the platform
 * is asked once more, bypassing the cache; a token still live is tried once with the fresh answer, and an ended one
 * ends the cached check, so the next request answers 401 and Claude refreshes.
 */
class ConnectionClient extends SegnalsClient {
  private renewed = false;

  constructor(
    private readonly config: SegnalsConfig,
    private readonly renew: () => Promise<TokenCheck | null>,
  ) {
    super(config);
  }

  override async request<T = unknown>(path: string, options: RequestOptions = {}): Promise<T> {
    try {
      return await super.request<T>(path, options);
    } catch (error) {
      if (!(error instanceof ApiKeyError) || this.renewed) throw error;
      this.renewed = true;
      const fresh = await this.renew().catch(() => null);
      if (fresh === null) throw error;
      return new SegnalsClient({ ...this.config, apiKey: fresh.upstreamToken }).request<T>(
        path,
        options,
      );
    }
  }
}

interface State {
  ready: boolean;
  issuer: string | null;
  scopes: string[];
  problem: string | null;
}

export interface HostedServer {
  server: Server;
  state: State;
  /** Read the platform's document once (the start does it, and again every 30 s until it succeeds). */
  readPlatformDocument(): Promise<void>;
  close(): Promise<void>;
}

export interface HostedServerOptions {
  auth?: PlatformAuth;
  log?: Logger;
  /** 0 turns the 30 s retry of the platform's document off (tests drive it). */
  documentRetryMs?: number;
}

function json(
  res: ServerResponse,
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
): void {
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    ...headers,
  });
  res.end(JSON.stringify(body));
}

function rpcError(
  res: ServerResponse,
  status: number,
  message: string,
  headers: Record<string, string> = {},
): void {
  json(res, status, { jsonrpc: "2.0", error: { code: -32000, message }, id: null }, headers);
}

/**
 * The request body, or null when it is larger than 1 MiB. A larger body is read to its end and dropped, not kept, so
 * the 413 reaches a client that is still sending instead of a reset connection.
 */
function readBody(req: IncomingMessage): Promise<Buffer | null> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let tooLarge = Number(req.headers["content-length"] ?? 0) > MAX_BODY_BYTES;
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) tooLarge = true;
      if (!tooLarge) chunks.push(chunk);
    });
    req.on("end", () => resolve(tooLarge ? null : Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

/** What a request asks for, for the log: the JSON-RPC method and a called tool's name. Never an argument. */
function summarize(body: unknown): { method: string; tool: string | null } {
  const first = Array.isArray(body) ? body[0] : body;
  const message = (first ?? {}) as { method?: unknown; params?: { name?: unknown } };
  const method = typeof message.method === "string" ? message.method.slice(0, 64) : "unknown";
  const tool =
    method === "tools/call" && typeof message.params?.name === "string"
      ? message.params.name.slice(0, 64)
      : null;
  return { method, tool };
}

/** Strip at most one trailing slash (keeping "/" intact) and lowercase for case-insensitive route matching. */
function normalizeRoutePath(path: string): string {
  const withoutSingleSlash = path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path;
  return withoutSingleSlash.toLowerCase();
}

function sendRootResponse(
  req: IncomingMessage,
  res: ServerResponse,
  body: string,
  contentType: string,
): void {
  res.writeHead(200, {
    ...ROOT_SECURITY_HEADERS,
    "Content-Type": contentType,
    "Content-Length": String(Buffer.byteLength(body, "utf8")),
  });
  res.end(req.method === "HEAD" ? undefined : body);
}

export function createHostedServer(
  settings: HttpSettings,
  options: HostedServerOptions = {},
): HostedServer {
  const log = options.log ?? defaultLogger;
  const auth =
    options.auth ??
    new PlatformAuth({
      apiBase: settings.apiBase,
      resourceSecret: settings.resourceSecret,
      resource: settings.publicUrl,
    });
  const retryMs = options.documentRetryMs ?? DOCUMENT_RETRY_MS;
  const state: State = {
    ready: false,
    issuer: null,
    scopes: [],
    problem: "the platform has not answered yet",
  };
  const metadataPath = `/.well-known/oauth-protected-resource${settings.resourcePath}`;
  const metadataUrl = `${settings.publicOrigin}${metadataPath}`;
  const normalizedResourcePath = normalizeRoutePath(settings.resourcePath);
  const normalizedMetadataPath = normalizeRoutePath(metadataPath);
  const challenge = `Bearer resource_metadata="${metadataUrl}"`;
  let retry: NodeJS.Timeout | null = null;

  async function readPlatformDocument(): Promise<void> {
    try {
      const document = await auth.readDocument();
      if (!document.protected_resources.includes(settings.publicUrl)) {
        state.ready = false;
        state.problem = "the platform does not list this server";
        log({
          event: "platform_document_refused",
          reason: "protected_resources does not list this server",
          this_server: settings.publicUrl,
          platform_lists: document.protected_resources.join(" ") || "(nothing)",
        });
      } else {
        state.ready = true;
        state.issuer = document.issuer;
        state.scopes = document.scopes_supported;
        state.problem = null;
        log({ event: "platform_document_read", issuer: document.issuer });
        return;
      }
    } catch (error) {
      state.ready = false;
      state.problem =
        error instanceof PlatformUnavailable
          ? error.message
          : "the platform's document could not be read";
      log({ event: "platform_document_unavailable", reason: state.problem });
    }
    if (retryMs > 0 && retry === null) {
      retry = setTimeout(() => {
        retry = null;
        void readPlatformDocument();
      }, retryMs);
      retry.unref();
    }
  }

  function protectedResource() {
    return {
      resource: settings.publicUrl,
      authorization_servers: [state.issuer],
      bearer_methods_supported: ["header"],
      scopes_supported: state.scopes,
      resource_name: "Segnals",
      resource_documentation: "https://github.com/eidostein/segnals-mcp#readme",
    };
  }

  async function handleMcp(
    req: IncomingMessage,
    res: ServerResponse,
    started: number,
  ): Promise<void> {
    if (!state.ready) {
      rpcError(res, 503, "The Segnals connector is starting or misconfigured. Try again shortly.", {
        "Retry-After": "30",
      });
      return;
    }
    const raw = await readBody(req);
    if (raw === null) {
      rpcError(res, 413, "The request body is larger than 1 MiB.");
      return;
    }
    let body: unknown;
    try {
      body = raw.length ? JSON.parse(raw.toString("utf8")) : undefined;
    } catch {
      rpcError(res, 400, "The body is not JSON.");
      return;
    }
    const { method, tool } = summarize(body);

    const header = req.headers.authorization ?? "";
    const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
    let check: TokenCheck | null = null;
    try {
      check = token ? await auth.check(token) : null;
    } catch (error) {
      log({
        event: "request",
        method,
        tool,
        status: 503,
        reason: (error as Error).message,
        ms: Date.now() - started,
      });
      rpcError(res, 503, "Segnals cannot check this connection right now. Try again shortly.", {
        "Retry-After": "10",
      });
      return;
    }
    if (check === null) {
      log({ event: "request", method, tool, status: 401, ms: Date.now() - started });
      json(
        res,
        401,
        { error: "invalid_token", error_description: "Sign in to Segnals again." },
        { "WWW-Authenticate": token ? `${challenge}, error="invalid_token"` : challenge },
      );
      return;
    }

    const live = check;
    const client = new ConnectionClient(
      {
        apiKey: live.upstreamToken,
        apiBase: settings.apiBase,
        timeoutMs: settings.timeoutMs,
        maxRetries: settings.maxRetries,
      },
      async () => {
        auth.forget(token);
        return auth.check(token, { fresh: true });
      },
    );
    const server = new McpServer(
      { name: "segnals-mcp", version: SERVER_VERSION },
      { instructions: SERVER_INSTRUCTIONS },
    );
    const accounts = Accounts.single(client);
    registerAllTools(server, accounts);
    registerSettingsResource(server, accounts);
    registerOnboardingResource(server);
    registerOnboardingPrompts(server);
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    res.on("close", () => {
      void transport.close();
      void server.close();
      log({
        event: "request",
        method,
        tool,
        connection: live.connectionId.slice(0, 8),
        status: res.statusCode,
        ms: Date.now() - started,
      });
    });
    await server.connect(transport);
    await transport.handleRequest(req, res, body);
  }

  function landingInput() {
    return {
      version: SERVER_VERSION,
      publicUrl: settings.publicUrl,
      publicOrigin: settings.publicOrigin,
      resourcePath: settings.resourcePath,
      toolCount: TOOL_CATALOG.length,
      ready: state.ready,
    };
  }

  async function route(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const started = Date.now();
    const path = (req.url ?? "/").split("?")[0];
    const normalizedPath = normalizeRoutePath(path);

    if (path === "/healthz" && req.method === "GET") {
      json(res, 200, {
        version: SERVER_VERSION,
        commit: settings.commit,
        transport: "http",
        ready: state.ready,
      });
      return;
    }
    const host = String(req.headers.host ?? "").toLowerCase();
    if (host !== settings.publicHost) {
      json(res, 403, { error: "forbidden", error_description: "Unknown host." });
      return;
    }
    const origin = req.headers.origin;
    if (origin !== undefined && !settings.allowedOrigins.includes(origin.replace(/\/+$/, ""))) {
      json(res, 403, { error: "forbidden", error_description: "Origin not allowed." });
      return;
    }

    if (path === "/") {
      if (req.method !== "GET" && req.method !== "HEAD") {
        json(res, 405, { error: "method_not_allowed" }, { Allow: "GET, HEAD" });
        return;
      }
      const input = landingInput();
      const isHtml = acceptsHtml(req.headers.accept);
      const body = isHtml ? renderLandingPage(input) : JSON.stringify(buildRootDescriptor(input));
      sendRootResponse(
        req,
        res,
        body,
        isHtml ? "text/html; charset=utf-8" : "application/json; charset=utf-8",
      );
      return;
    }

    if (
      normalizedPath === normalizedMetadataPath ||
      normalizedPath === "/.well-known/oauth-protected-resource"
    ) {
      if (req.method !== "GET") {
        json(res, 405, { error: "method_not_allowed" }, { Allow: "GET" });
      } else if (!state.ready) {
        json(res, 503, { error: "temporarily_unavailable" }, { "Retry-After": "30" });
      } else {
        json(res, 200, protectedResource());
      }
      return;
    }
    if (normalizedPath === normalizedResourcePath) {
      if (req.method === "POST") {
        await handleMcp(req, res, started);
        return;
      }
      if ((req.method === "GET" || req.method === "HEAD") && acceptsHtml(req.headers.accept)) {
        sendRootResponse(req, res, renderLandingPage(landingInput()), "text/html; charset=utf-8");
        return;
      }
      json(res, 405, { error: "method_not_allowed" }, { Allow: "POST" });
      return;
    }
    json(res, 404, { error: "not_found" });
  }

  const server = createServer((req, res) => {
    route(req, res).catch((error: unknown) => {
      log({ event: "error", reason: error instanceof Error ? error.name : "error" });
      if (!res.headersSent) rpcError(res, 500, "Internal error.");
      else res.end();
    });
  });

  return {
    server,
    state,
    readPlatformDocument,
    close: () =>
      new Promise<void>((resolve) => {
        if (retry) clearTimeout(retry);
        server.closeAllConnections?.();
        server.close(() => resolve());
      }),
  };
}

/** Start the hosted server: listen, then read the platform's document. */
export async function startHostedServer(settings: HttpSettings): Promise<HostedServer> {
  const hosted = createHostedServer(settings);
  await new Promise<void>((resolve) => hosted.server.listen(settings.port, settings.host, resolve));
  console.error(
    `segnals-mcp ${SERVER_VERSION} serving ${settings.publicUrl} on ${settings.host}:${settings.port}`,
  );
  await hosted.readPlatformDocument();
  return hosted;
}
