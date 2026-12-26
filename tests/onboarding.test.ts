/**
 * Tests for the Onboarding & Broker Concierge resource (`segnals://onboarding/guide`),
 * the phone-first onboarding prompts (`setup_my_first_bot`, `morning_briefing`),
 * canonical deep-link coverage, and the matching concierge guidance in `SERVER_INSTRUCTIONS`.
 */

import { describe, it, expect, afterEach } from "vitest";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { request as httpRequest } from "node:http";
import { createServer as createNetServer, type AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { Accounts } from "../src/accounts.js";
import { SegnalsClient } from "../src/client.js";
import { createHostedServer, loadHttpSettings, type HostedServer } from "../src/http.js";
import { SERVER_INSTRUCTIONS } from "../src/instructions.js";
import { PARTNER_LINKS, SEGNALS_LINKS } from "../src/links.js";
import {
  buildGoLiveAndBrokerMatchText,
  buildMorningBriefingText,
  buildSetupMyFirstBotText,
  PROMPT_CATALOG,
  registerOnboardingPrompts,
} from "../src/prompts/onboarding.js";
import {
  ONBOARDING_GUIDE,
  ONBOARDING_URI,
  registerOnboardingResource,
} from "../src/resources/onboarding.js";
import { registerSettingsResource } from "../src/resources/settings.js";
import { registerAllTools } from "../src/tools/index.js";
import { TOOL_CATALOG } from "../src/tools/meta.js";
import { FakePlatform } from "./helpers/fake-platform.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

const ALL_SEGNALS_DEEP_LINKS = [
  SEGNALS_LINKS.signUp,
  SEGNALS_LINKS.startAi,
  SEGNALS_LINKS.connectMt5,
  SEGNALS_LINKS.connectCrypto,
  SEGNALS_LINKS.connectTelegram,
  SEGNALS_LINKS.apiKeys,
  SEGNALS_LINKS.riskLimits,
  SEGNALS_LINKS.security2fa,
  SEGNALS_LINKS.billing,
  SEGNALS_LINKS.botsManager,
  SEGNALS_LINKS.createBot,
  SEGNALS_LINKS.createBotMt5,
  SEGNALS_LINKS.createBotBybit,
  SEGNALS_LINKS.marketplace,
  SEGNALS_LINKS.upgrade,
  SEGNALS_LINKS.fastTrackGuide,
  SEGNALS_LINKS.goLiveGuide,
] as const;

const PARTNER_VENUES = [
  PARTNER_LINKS.bybit,
  PARTNER_LINKS.tegasfx,
  PARTNER_LINKS.solantis,
  PARTNER_LINKS.phemex,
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
  registerOnboardingPrompts(server);
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.connect(serverSide);
  const mcp = new Client({ name: "test-onboarding", version: "test" });
  await mcp.connect(clientSide);
  return mcp;
}

describe("Onboarding resource, deep-link directory & concierge prompts", () => {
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

  it("includes EVERY canonical Segnals deep link and partner URL + code in both ONBOARDING_GUIDE and SERVER_INSTRUCTIONS", () => {
    expect(ALL_SEGNALS_DEEP_LINKS).toEqual([
      "https://segnals.com/sign-up?redirect=/start?focus=ai",
      "https://segnals.com/start?focus=ai",
      "https://segnals.com/settings?tab=connections&section=mt5",
      "https://segnals.com/settings?tab=connections&section=crypto",
      "https://segnals.com/settings?tab=connections&section=telegram",
      "https://segnals.com/settings?tab=apikeys",
      "https://segnals.com/settings?tab=risk",
      "https://segnals.com/settings?tab=security",
      "https://segnals.com/settings?tab=billing",
      "https://segnals.com/bots-manager",
      "https://segnals.com/bots-manager?create=true",
      "https://segnals.com/bots-manager?create=true&exchange=mt5",
      "https://segnals.com/bots-manager?create=true&exchange=bybit",
      "https://segnals.com/marketplace",
      "https://segnals.com/upgrade",
      "https://algopath.academy/en/fast-track",
      "https://algopath.academy/en/go-live",
    ]);

    expect(PARTNER_VENUES).toEqual([
      { name: "Bybit", code: "141103", url: "https://partner.bybit.com/b/141103" },
      { name: "TegasFX", code: "16677", url: "https://dash.tegasfx.com/links/go/16677" },
      { name: "Solantis", code: "141763", url: "https://register.solantis.pro/register?ibid=141763" },
      {
        name: "Phemex",
        code: "EJSNS7",
        url: "https://phemex.com/register?group=8304&referralCode=EJSNS7",
      },
    ]);

    for (const surface of [ONBOARDING_GUIDE, SERVER_INSTRUCTIONS]) {
      for (const link of ALL_SEGNALS_DEEP_LINKS) {
        expect(surface, `missing deep link ${link}`).toContain(link);
      }
      for (const venue of PARTNER_VENUES) {
        expect(surface, `${venue.name} URL`).toContain(venue.url);
        expect(surface, `${venue.name} code`).toContain(venue.code);
      }
    }
  });

  it("contains zero bare https://segnals.com dead instructions or generic Settings -> Connections directions", () => {
    const bareUrlPattern = /https:\/\/segnals\.com(?![/a-zA-Z0-9?&=_-])/;
    const checkedFiles = [
      "src/resources/onboarding.ts",
      "src/instructions.ts",
      "src/prompts/onboarding.ts",
      "src/tools/account.ts",
      "src/tools/meta.ts",
      "src/tools/write-bots.ts",
      "src/tools/write-strategies.ts",
      "src/tools/fleet-plans.ts",
      "src/errors.ts",
      "src/config.ts",
    ];

    for (const relPath of checkedFiles) {
      const content = readFileSync(`${ROOT}${relPath}`, "utf8");
      const lines = content.split("\n");
      for (const [idx, line] of lines.entries()) {
        expect(
          line,
          `${relPath}:${idx + 1} has bare https://segnals.com`,
        ).not.toMatch(bareUrlPattern);
        // Ignore lines that explicitly forbid telling users "go find Settings -> Connections"
        if (!/never\s+tell/i.test(line)) {
          expect(
            line,
            `${relPath}:${idx + 1} has generic Settings -> Connections instruction`,
          ).not.toMatch(/Settings\s*(?:→|->)\s*Connections/i);
        }
      }
    }

    for (const surface of [ONBOARDING_GUIDE, SERVER_INSTRUCTIONS]) {
      expect(surface).not.toMatch(/https:\/\/segnals\.com\)/);
      expect(surface).not.toMatch(/Segnals\s*(?:→|->)\s*Settings\s*(?:→|->)\s*Connections/i);
    }
  });

  it("covers Phone-First One-Tap Link Rule, all 4 onboarding stages, non-custodial flow, secret-handling rule, and upgrade path", () => {
    for (const surface of [ONBOARDING_GUIDE, SERVER_INSTRUCTIONS]) {
      expect(surface).toContain("Phone-First One-Tap Link Rule");
      expect(surface).toContain("1 clear next action per message");
      expect(surface).toContain("non-custodial");
      expect(surface).toMatch(/never\s+ask\s+.*passwords.*secrets.*chat/is);
      expect(surface).toContain("Stage 1");
      expect(surface).toContain("Stage 2");
      expect(surface).toContain("Stage 3");
      expect(surface).toContain("Stage 4");
      expect(surface).toContain("Stop-Loss");
      expect(surface).toContain("Daily Loss Lock");
      expect(surface).toContain("Demo");
      expect(surface).toContain("Live");
      expect(surface).toContain(SEGNALS_LINKS.upgrade);
      expect(surface).toContain(SEGNALS_LINKS.goLiveGuide);
      expect(surface).toContain("7-Day Free Promo Pass");
      expect(surface).toContain("Pro Cent Trader");
      expect(surface).toContain(".c");
      expect(surface).toContain("ALEX50");
      expect(surface).toContain("TegasFX Funded");
      expect(surface).toMatch(/Annual/i);
    }
  });

  it("registers setup_my_first_bot, morning_briefing, and go_live_and_broker_match prompts with full deep links and phone-first guardrails", async () => {
    const mcp = await connectWithOnboarding();
    const { prompts } = await mcp.listPrompts();
    const names = prompts.map((p) => p.name).sort();
    expect(names).toEqual(["go_live_and_broker_match", "morning_briefing", "setup_my_first_bot"]);
    expect(PROMPT_CATALOG.map((p) => p.name).sort()).toEqual(names);

    const setupPrompt = await mcp.getPrompt({ name: "setup_my_first_bot", arguments: { account: "demo-acct" } });
    const setupText = (setupPrompt.messages[0].content as { type: string; text: string }).text;
    expect(setupText).toContain('Target the Segnals account labelled "demo-acct"');
    expect(setupText).toContain("3 plain-English questions");
    expect(setupText).toContain("$0 Demo");
    expect(setupText).toContain("$100 USC Cent");
    expect(setupText).toContain(SEGNALS_LINKS.connectMt5);
    expect(setupText).toContain(SEGNALS_LINKS.connectCrypto);
    expect(setupText).toContain(SEGNALS_LINKS.connectTelegram);
    expect(setupText).toContain(SEGNALS_LINKS.startAi);
    expect(setupText).toContain(SEGNALS_LINKS.fastTrackGuide);
    expect(setupText).toContain(SEGNALS_LINKS.createBot);
    expect(setupText).toContain(SEGNALS_LINKS.createBotMt5);
    expect(setupText).toContain(SEGNALS_LINKS.createBotBybit);
    expect(setupText).toContain(SEGNALS_LINKS.marketplace);
    expect(setupText).toContain(SEGNALS_LINKS.riskLimits);
    for (const venue of PARTNER_VENUES) {
      expect(setupText).toContain(venue.url);
    }

    const briefingPrompt = await mcp.getPrompt({ name: "morning_briefing" });
    const briefingText = (briefingPrompt.messages[0].content as { type: string; text: string }).text;
    expect(briefingText).toContain("30-Second Phone Morning Briefing");
    expect(briefingText).toContain("Open Positions");
    expect(briefingText).toContain("24h Closed P&L");
    expect(briefingText).toContain("Active Bot Health");
    expect(briefingText).toContain("Risk Headroom");
    expect(briefingText).toContain(SEGNALS_LINKS.botsManager);
    expect(briefingText).toContain(SEGNALS_LINKS.createBot);
    expect(briefingText).toContain(SEGNALS_LINKS.riskLimits);
    expect(briefingText).toContain(SEGNALS_LINKS.connectTelegram);
    expect(briefingText).toContain(SEGNALS_LINKS.upgrade);

    const goLivePrompt = await mcp.getPrompt({
      name: "go_live_and_broker_match",
      arguments: { account: "live-acct" },
    });
    const goLiveText = (goLivePrompt.messages[0].content as { type: string; text: string }).text;
    expect(goLiveText).toContain('Target the Segnals account labelled "live-acct"');
    expect(goLiveText).toContain("Pro Cent Trader");
    expect(goLiveText).toContain(".c");
    expect(goLiveText).toContain("ALEX50");
    expect(goLiveText).toContain(SEGNALS_LINKS.goLiveGuide);
    expect(goLiveText).toContain(SEGNALS_LINKS.upgrade);
    expect(goLiveText).toContain(SEGNALS_LINKS.connectMt5);
    expect(goLiveText).toContain(SEGNALS_LINKS.connectCrypto);
    expect(goLiveText).toContain(SEGNALS_LINKS.riskLimits);
    expect(goLiveText).toContain(SEGNALS_LINKS.security2fa);
    for (const venue of PARTNER_VENUES) {
      expect(goLiveText).toContain(venue.url);
    }
  });

  it("contains zero profit-guarantee / UWG-violating claims and zero credentials across guide, instructions, and prompts", () => {
    const surfaces = [
      ONBOARDING_GUIDE,
      SERVER_INSTRUCTIONS,
      buildSetupMyFirstBotText(),
      buildMorningBriefingText(),
      buildGoLiveAndBrokerMatchText(),
    ];

    for (const surface of surfaces) {
      // No API keys or bearer tokens
      expect(surface).not.toMatch(/sk_(live|test)_/i);
      expect(surface).not.toMatch(/Bearer\s+[A-Za-z0-9._-]+/);

      // Check every line that does NOT explicitly state a prohibition
      const nonProhibitionLines = surface
        .split("\n")
        .filter((line) => !/\bNEVER\b|\bzero\b|\bdo not\b|\bnot\b/i.test(line));
      const nonProhibitionText = nonProhibitionLines.join("\n");

      expect(nonProhibitionText).not.toMatch(
        /guaranteed?\s+(?:profit|return|income|gain)|promise\s+profits?|passive\s+income|risk[-\s]?free\s+(?:live|trading|profit)|always\s+wins?|cannot\s+lose|sure\s+profit/i,
      );
    }
  });

  it("names only valid tools from TOOL_CATALOG in ONBOARDING_GUIDE, SERVER_INSTRUCTIONS, and prompts", () => {
    const validTools = new Set(TOOL_CATALOG.map((tool) => tool.name));
    for (const surface of [
      ONBOARDING_GUIDE,
      SERVER_INSTRUCTIONS,
      buildSetupMyFirstBotText(),
      buildMorningBriefingText(),
      buildGoLiveAndBrokerMatchText(),
    ]) {
      const mentioned = [...new Set(surface.match(/segnals_[a-z_]+/g) ?? [])];
      expect(mentioned.length).toBeGreaterThanOrEqual(4);
      expect(mentioned.filter((name) => !validTools.has(name))).toEqual([]);
    }
  });

  it("exposes segnals://onboarding/guide and onboarding prompts over the hosted HTTP connector as well", async () => {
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

    const listedPrompts = await post("prompts/list");
    expect(listedPrompts.status).toBe(200);
    const prompts = (listedPrompts.json.result as { prompts: { name: string }[] }).prompts;
    expect(prompts.map((p) => p.name).sort()).toEqual([
      "go_live_and_broker_match",
      "morning_briefing",
      "setup_my_first_bot",
    ]);

    const gotPrompt = await post("prompts/get", { name: "go_live_and_broker_match" });
    expect(gotPrompt.status).toBe(200);
    const messages = (gotPrompt.json.result as { messages: { role: string; content: { text: string } }[] }).messages;
    expect(messages[0].content.text).toContain(SEGNALS_LINKS.goLiveGuide);
  });
});
