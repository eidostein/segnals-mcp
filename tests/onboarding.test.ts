/**
 * Tests for the Onboarding & Broker Concierge resource (`segnals://onboarding/guide`)
 * and the matching concierge guidance in `SERVER_INSTRUCTIONS`.
 */

import { describe, it, expect, afterEach } from "vitest";
import { randomBytes } from "node:crypto";
import { request as httpRequest } from "node:http";
import { createServer as createNetServer, type AddressInfo } from "node:net";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { Accounts } from "../src/accounts.js";
import { SegnalsClient } from "../src/client.js";
import { createHostedServer, loadHttpSettings, type HostedServer } from "../src/http.js";
import { SERVER_INSTRUCTIONS } from "../src/instructions.js";
import {
  ONBOARDING_GUIDE,
  ONBOARDING_URI,
  registerOnboardingResource,
} from "../src/resources/onboarding.js";
import { registerSettingsResource } from "../src/resources/settings.js";
import { registerAllTools } from "../src/tools/index.js";
import { TOOL_CATALOG } from "../src/tools/meta.js";
import { FakePlatform } from "./helpers/fake-platform.js";

const PARTNER_VENUES = [
  { name: "Bybit", url: "https://partner.bybit.com/b/141103", code: "141103" },
  { name: "TegasFX", url: "https://dash.tegasfx.com/links/go/16677" },
  { name: "Solantis", url: "https://register.solantis.pro/register?ibid=141763" },
  {
    name: "Phemex",
    url: "https://phemex.com/de/register?group=8304&referralCode=EJSNS7",
    code: "EJSNS7",
  },
] as const;

async function connectWithOnboarding(): Promise<Client> {
  const client = new SegnalsClient({
    apiKey: `sk_test_${randomBytes(12).toString("hex")}`,
    apiBase: "https://api.test.segnals.com",
    timeoutMs: 5000,
    maxRetries: 0,
  });
  const accounts = Accounts.single(client);
  const server = new McpServer(
    { name: "segnals-mcp", version: "test" },
    { instructions: SERVER_INSTRUCTIONS },
  );
  registerAllTools(server, accounts);
  registerSettingsResource(server, accounts);
  registerOnboardingResource(server);
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.connect(serverSide);
  const mcp = new Client({ name: "test-onboarding", version: "test" });
  await mcp.connect(clientSide);
  return mcp;
}

describe("Onboarding resource & concierge instructions", () => {
  let platform: FakePlatform | undefined;
  let hosted: HostedServer | undefined;

  afterEach(async () => {
    if (hosted) {
      await hosted.close();
      hosted = undefined;
    }
    if (platform) {
      await platform.stop();
      platform = undefined;
    }
  });

  it("registers segnals://onboarding/guide and serves it as text/markdown", async () => {
    const mcp = await connectWithOnboarding();

    const { resources } = await mcp.listResources();
    const uris = resources.map((r) => r.uri);
    expect(uris).toContain(ONBOARDING_URI);

    const { resourceTemplates } = await mcp.listResourceTemplates();
    expect(resourceTemplates.map((t) => t.uriTemplate)).toEqual(["segnals://settings/{engine}"]);

    const { contents } = await mcp.readResource({ uri: ONBOARDING_URI });
    expect(contents).toHaveLength(1);
    const [doc] = contents as { uri: string; mimeType?: string; text?: string }[];
    expect(doc.uri).toBe("segnals://onboarding/guide");
    expect(doc.mimeType).toBe("text/markdown");
    expect(doc.text).toBe(ONBOARDING_GUIDE);
  });

  it("includes all 4 verified partner URLs and codes in both the guide and SERVER_INSTRUCTIONS", () => {
    for (const surface of [ONBOARDING_GUIDE, SERVER_INSTRUCTIONS]) {
      for (const venue of PARTNER_VENUES) {
        expect(surface, `${venue.name} URL`).toContain(venue.url);
        if ("code" in venue) {
          expect(surface, `${venue.name} code`).toContain(venue.code);
        }
      }
    }
  });

  it("covers all 4 onboarding stages, non-custodial flow, secret-handling rule, and upgrade path", () => {
    for (const surface of [ONBOARDING_GUIDE, SERVER_INSTRUCTIONS]) {
      expect(surface).toContain("non-custodial");
      expect(surface).toContain("Settings → Connections");
      expect(surface).toMatch(/never\s+.*paste.*passwords.*secrets.*chat/is);
      expect(surface).toContain("Stage 1");
      expect(surface).toContain("Stage 2");
      expect(surface).toContain("Stage 3");
      expect(surface).toContain("Stage 4");
      expect(surface).toContain("Stop-Loss");
      expect(surface).toContain("Daily Loss Lock");
      expect(surface).toContain("Demo");
      expect(surface).toContain("Live");
      expect(surface).toContain("Segnals → Upgrade");
      expect(surface).toMatch(/Annual/i);
    }
  });

  it("contains zero profit-guarantee / UWG-violating claims and zero credentials", () => {
    for (const surface of [ONBOARDING_GUIDE, SERVER_INSTRUCTIONS]) {
      // No API keys or bearer tokens
      expect(surface).not.toMatch(/sk_(live|test)_/i);
      expect(surface).not.toMatch(/Bearer\s+[A-Za-z0-9._-]+/);

      // Check every line that does NOT explicitly state the NEVER prohibition
      const nonProhibitionLines = surface
        .split("\n")
        .filter((line) => !/\bNEVER\b|\bdo not\b|\bnot\b/i.test(line));
      const nonProhibitionText = nonProhibitionLines.join("\n");

      expect(nonProhibitionText).not.toMatch(
        /guaranteed?\s+(?:profit|return|income|gain)|promise\s+profits?|risk[-\s]?free\s+(?:live|trading|profit)|always\s+wins?|cannot\s+lose|sure\s+profit/i,
      );
    }
  });

  it("names only valid tools from TOOL_CATALOG in both ONBOARDING_GUIDE and SERVER_INSTRUCTIONS", () => {
    const validTools = new Set(TOOL_CATALOG.map((tool) => tool.name));
    for (const surface of [ONBOARDING_GUIDE, SERVER_INSTRUCTIONS]) {
      const mentioned = [...new Set(surface.match(/segnals_[a-z_]+/g) ?? [])];
      expect(mentioned.length).toBeGreaterThanOrEqual(8);
      expect(mentioned.filter((name) => !validTools.has(name))).toEqual([]);
    }
  });

  it("exposes segnals://onboarding/guide over the hosted HTTP connector as well", async () => {
    platform = new FakePlatform();
    await platform.start();
    const probe = createNetServer();
    await new Promise<void>((resolve) => probe.listen(0, "127.0.0.1", resolve));
    const { port } = probe.address() as AddressInfo;
    await new Promise<void>((resolve) => probe.close(() => resolve()));

    const publicUrl = `http://127.0.0.1:${port}/mcp`;
    platform.protectedResources = [publicUrl];
    const settings = loadHttpSettings({
      SEGNALS_MCP_PUBLIC_URL: publicUrl,
      SEGNALS_API_BASE: platform.apiBase,
      SEGNALS_RESOURCE_SECRET: platform.secret,
      PORT: String(port),
      HOST: "127.0.0.1",
    });
    const server = createHostedServer(settings, { log: () => {}, documentRetryMs: 0 });
    hosted = server;
    await new Promise<void>((resolve) => server.server.listen(port, "127.0.0.1", resolve));
    await server.readPlatformDocument();

    const ann = platform.connect("ann");
    const post = (method: string, params: Record<string, unknown> = {}) =>
      new Promise<{ status: number; json: Record<string, unknown> }>((resolve, reject) => {
        const req = httpRequest(
          {
            host: "127.0.0.1",
            port,
            method: "POST",
            path: "/mcp",
            headers: {
              host: `127.0.0.1:${port}`,
              "Content-Type": "application/json",
              Accept: "application/json, text/event-stream",
              Authorization: `Bearer ${ann.access}`,
            },
          },
          (res) => {
            const chunks: Buffer[] = [];
            res.on("data", (c: Buffer) => chunks.push(c));
            res.on("end", () =>
              resolve({
                status: res.statusCode ?? 0,
                json: JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<string, unknown>,
              }),
            );
          },
        );
        req.on("error", reject);
        req.write(JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }));
        req.end();
      });

    const listed = await post("resources/list");
    expect(listed.status).toBe(200);
    const resources = (listed.json.result as { resources: { uri: string }[] }).resources;
    expect(resources.some((r) => r.uri === ONBOARDING_URI)).toBe(true);

    const read = await post("resources/read", { uri: ONBOARDING_URI });
    expect(read.status).toBe(200);
    const contents = (read.json.result as { contents: { uri: string; text: string }[] }).contents;
    expect(contents[0]).toMatchObject({ uri: ONBOARDING_URI, text: ONBOARDING_GUIDE });
  });
});
