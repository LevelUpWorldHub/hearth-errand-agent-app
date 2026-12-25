/**
 * Honest message when the server-side router guard refuses a visitor's router address.
 * Returns null when the failure is not a router refusal, so the key-status messages stay as they were.
 */
const ROUTER_REFUSAL_CODES = new Set([
  "router_ip_literal",
  "router_private_host",
  "router_scheme",
  "router_port",
  "router_credentials",
  "router_not_allowed",
  "router_invalid",
]);

export const ROUTER_REFUSAL_NOTE =
  "That router address isn't allowed (private or metadata address). Hearth will use the built-in planner until an allowed router is saved.";

export function routerRefusalNote(status: number, code: string | undefined): string | null {
  if (status !== 400 || typeof code !== "string") return null;
  return ROUTER_REFUSAL_CODES.has(code) ? ROUTER_REFUSAL_NOTE : null;
}
