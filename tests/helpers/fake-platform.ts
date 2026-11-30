/**
 * A stand-in for the Segnals platform, for the hosted connector's tests: its RFC 8414 document, its introspection
 * endpoint (with the resource secret), and the API routes the tools call, each answering per upstream token.
 *
 * Every token is made at run time, so no token-shaped literal sits in the repository.
 */

import { randomBytes } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

export interface FakeConnection {
  access: string;
  upstream: string;
  username: string;
  active: boolean;
  aud?: string;
  /** Seconds since the epoch; default an hour from now. */
  exp?: number;
  /** What `/api/user/me` does for this upstream token: answer, refuse (401), lack a scope (403), or never answer. */
  api?: "ok" | "refuse" | "scope" | "hang";
}

export interface ApiCall {
  method: string;
  path: string;
  authorization: string;
  body: string;
}

export function token(prefix: string): string {
  return `${prefix}${randomBytes(32).toString("base64url")}`;
}

export class FakePlatform {
  readonly secret = `resource-${randomBytes(24).toString("hex")}`;
  readonly connections: FakeConnection[] = [];
  readonly apiCalls: ApiCall[] = [];
  introspections = 0;
  /** Set to 500, 401, or "down" to make introspection fail that way. */
  introspectFault: number | "down" | null = null;
  issuer = "https://platform.test";
  protectedResources: string[] = [];
  documentStatus = 200;
  private server: Server | null = null;
  baseUrl = "";

  async start(): Promise<void> {
    const server = createServer((req, res) => {
      void this.handle(req, res);
    });
    this.server = server;
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    this.baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  }

  async stop(): Promise<void> {
    const server = this.server;
    if (!server) return;
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  get apiBase(): string {
    return `${this.baseUrl}/api`;
  }

  /** A new live connection for `username`. */
  connect(username: string, over: Partial<FakeConnection> = {}): FakeConnection {
    const connection: FakeConnection = {
      access: token("sgc_at_"),
      upstream: token("sk_test_"),
      username,
      active: true,
      api: "ok",
      ...over,
    };
    this.connections.push(connection);
    return connection;
  }

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const body = Buffer.concat(chunks).toString("utf8");
    const path = (req.url ?? "/").split("?")[0];
    const send = (status: number, payload: unknown) => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(payload));
    };

    if (path === "/api/oauth/metadata") {
      if (this.documentStatus !== 200) return send(this.documentStatus, { error: "x" });
      return send(200, {
        issuer: this.issuer,
        protected_resources: this.protectedResources,
        scopes_supported: ["read:bots", "read:stats"],
      });
    }

    if (path === "/api/oauth/introspect") {
      this.introspections += 1;
      if (this.introspectFault === "down") {
        res.socket?.destroy();
        return;
      }
      if (typeof this.introspectFault === "number")
        return send(this.introspectFault, { error: "x" });
      if (req.headers.authorization !== `Bearer ${this.secret}`)
        return send(401, { error: "invalid_client" });
      const presented = new URLSearchParams(body).get("token");
      const connection = this.connections.find((c) => c.access === presented);
      if (!connection || !connection.active) return send(200, { active: false });
      return send(200, {
        active: true,
        token_type: "Bearer",
        aud: connection.aud ?? this.protectedResources[0],
        client_id: "dcr_test",
        scope: "read:bots",
        exp: connection.exp ?? Math.floor(Date.now() / 1000) + 3600,
        connection_id: `conn-${connection.username}`,
        upstream_token: connection.upstream,
      });
    }

    if (path.startsWith("/api/")) {
      const authorization = String(req.headers.authorization ?? "");
      this.apiCalls.push({ method: req.method ?? "", path, authorization, body });
      const connection = this.connections.find((c) => authorization === `Bearer ${c.upstream}`);
      if (!connection || connection.api === "refuse") {
        return send(401, { error: "invalid_api_key", message: "Invalid or revoked API key" });
      }
      if (connection.api === "hang") return; // never answers
      if (connection.api === "scope") {
        return send(403, {
          error: "insufficient_scope",
          message: "needs control:bots",
          required: "control:bots",
        });
      }
      if (path === "/api/user/me") return send(200, { username: connection.username, tier: "vip" });
      return send(200, {});
    }
    send(404, { error: "not_found" });
  }
}
