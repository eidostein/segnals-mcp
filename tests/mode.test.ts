/**
 * SEGNALS_MCP_TRANSPORT (segnals-test SPEC 443 §3.7, §4.2 case 1): unset is the local server it always was.
 */

import { afterEach, describe, expect, it } from "vitest";
import { ApiKeyError, ForbiddenError, NetworkError, ScopeError } from "../src/errors.js";
import { isConnectorMode, transportMode, TransportChoiceError } from "../src/mode.js";

afterEach(() => {
  delete process.env.SEGNALS_MCP_TRANSPORT;
});

describe("transportMode", () => {
  it("is stdio when unset, empty or stdio, http for http, and refuses anything else", () => {
    expect(transportMode({})).toBe("stdio");
    expect(transportMode({ SEGNALS_MCP_TRANSPORT: "" })).toBe("stdio");
    expect(transportMode({ SEGNALS_MCP_TRANSPORT: "stdio" })).toBe("stdio");
    expect(transportMode({ SEGNALS_MCP_TRANSPORT: "http" })).toBe("http");
    expect(() => transportMode({ SEGNALS_MCP_TRANSPORT: "HTTP" })).toThrow(TransportChoiceError);
    expect(() => transportMode({ SEGNALS_MCP_TRANSPORT: "sse" })).toThrow(TransportChoiceError);
    expect(isConnectorMode({})).toBe(false);
  });
});

describe("error texts", () => {
  it("say to make a key in the local server, as before", () => {
    expect(new ApiKeyError().message).toContain("Settings → API Keys");
    expect(new ScopeError("read:bots").message).toBe(
      "This key lacks the required scope (`read:bots`). Add it to your key or create a new key with this scope at Settings → API Keys.",
    );
    expect(new ForbiddenError().message).toContain("check the key's scopes at Settings → API Keys");
  });

  it("say to reconnect in the hosted connector, and never name SEGNALS_API_KEY or SEGNALS_API_BASE", () => {
    process.env.SEGNALS_MCP_TRANSPORT = "http";
    const texts = [
      new ApiKeyError("Invalid or revoked API key").message,
      new ScopeError(["write:bots", "write:strategies"]).message,
      new ForbiddenError().message,
    ];
    for (const text of texts) {
      expect(text).toContain("Settings → Connectors");
      expect(text).not.toContain("SEGNALS_API_KEY");
      expect(text).not.toContain("API Keys");
    }
    expect(texts[1]).toContain("`write:bots` or `write:strategies`");
    const network = new NetworkError("ECONNREFUSED").message;
    expect(network).not.toContain("SEGNALS_API_BASE");
    expect(network).not.toContain("SEGNALS_API_KEY");
  });
});
