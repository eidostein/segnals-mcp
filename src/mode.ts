/**
 * Which transport this process serves (segnals-test SPEC 443 §3.7).
 *
 * `SEGNALS_MCP_TRANSPORT` unset or `stdio`: the local server, as it always was. `http`: the hosted connector, where
 * each request carries a user's token and the process holds no key of its own. Any other value is refused at start.
 */

export type Transport = "stdio" | "http";

export class TransportChoiceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TransportChoiceError";
  }
}

/** @throws {TransportChoiceError} for a value that is neither `stdio` nor `http`. */
export function transportMode(env: NodeJS.ProcessEnv = process.env): Transport {
  const value = (env.SEGNALS_MCP_TRANSPORT ?? "").trim();
  if (value === "" || value === "stdio") return "stdio";
  if (value === "http") return "http";
  throw new TransportChoiceError(
    `SEGNALS_MCP_TRANSPORT must be "stdio" or "http", not "${value.slice(0, 20)}".`,
  );
}

/** True in the hosted connector: texts then say to reconnect in the AI assistant instead of setting SEGNALS_API_KEY. */
export function isConnectorMode(env: NodeJS.ProcessEnv = process.env): boolean {
  return (env.SEGNALS_MCP_TRANSPORT ?? "").trim() === "http";
}

/** What a user of the hosted connector does when the connection's access is not enough or has ended. */
export const RECONNECT_HINT =
  "In your AI assistant (Claude, ChatGPT, Antigravity, Cursor — e.g., Settings → Connectors), disconnect Segnals, connect it again and allow the permissions you need.";
