import { describe, expect, it } from "vitest";
import { ROUTER_REFUSAL_NOTE, routerRefusalNote } from "@/lib/router-refusal-note";

describe("honest SSRF refusal message", () => {
  it("names the refusal for every router guard code", () => {
    for (const code of [
      "router_ip_literal",
      "router_private_host",
      "router_scheme",
      "router_port",
      "router_credentials",
      "router_not_allowed",
      "router_invalid",
    ]) {
      expect(routerRefusalNote(400, code)).toBe(ROUTER_REFUSAL_NOTE);
    }
    expect(ROUTER_REFUSAL_NOTE).toContain("That router address isn't allowed (private or metadata address).");
    expect(ROUTER_REFUSAL_NOTE).not.toMatch(/did not accept a test request/);
  });

  it("leaves other failures to the existing key messages", () => {
    expect(routerRefusalNote(400, "bad_body")).toBeNull();
    expect(routerRefusalNote(401, "router_ip_literal")).toBeNull();
    expect(routerRefusalNote(502, undefined)).toBeNull();
    expect(routerRefusalNote(400, undefined)).toBeNull();
  });

  it("is used by the key check in the page", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const src = readFileSync(resolve(__dirname, "../components/hearth-app.tsx"), "utf8");
    expect(src).toContain("routerRefusalNote(response.status, json.code)");
  });
});
