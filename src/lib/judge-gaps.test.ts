import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { buildDemoHousehold } from "@/lib/household";
import { scheduleErrands } from "@/lib/planner";
import { runInquiry, type AgentNetwork, type RuntimeContext } from "@/lib/runtime";
import nextConfig from "../../next.config";

const today = "2026-11-13";
const network = JSON.parse(readFileSync("public/hearth.network.json", "utf8")) as AgentNetwork;

function ctx(extra: Partial<RuntimeContext> = {}): RuntimeContext {
  return {
    household: buildDemoHousehold(today),
    today,
    scan: [],
    networkName: "hearth",
    origin: "http://localhost:43123",
    links: { pantry_watch: "/pantry_watch" },
    peerPolicy: { mode: "ask" },
    ...extra,
  };
}

describe("BYOK 422 falls back honestly", () => {
  it("reports deterministic-fallback when the follow-up model call is rejected with 422", async () => {
    let calls = 0;
    const result = await runInquiry({
      network,
      frontMan: "household_coordinator",
      inquiry: "What should we cook tonight?",
      ctx: ctx({
        llm: async (input) => {
          calls += 1;
          if (calls === 1) {
            return { content: null, toolCalls: [{ id: "call_1", name: input.tools[0]?.name ?? "plan_dinner", arguments: "{}" }] };
          }
          throw Object.assign(new Error("The router returned 422."), { status: 422 });
        },
      }),
    });
    expect(calls).toBeGreaterThanOrEqual(2);
    expect(result.source).toBe("deterministic-fallback");
    expect(result.heal.some((event) => event.op === "llm")).toBe(true);
  });

  it("UI stops claiming the model answered and shows a fallback notice", () => {
    const ui = readFileSync("src/components/hearth-app.tsx", "utf8");
    expect(ui).not.toContain("Grok via BYOK");
    expect(ui).not.toMatch(/\? "Key saved" :/);
    expect(ui).toContain("Built-in planner (your key did not answer)");
    expect(ui).toContain("Key did not work");
    expect(ui).toContain('result.source === "deterministic-fallback"');
    expect(ui).toContain("This answer came from the built-in planner instead.");
    expect(ui).toContain("Your model provider rejected this key.");
  });
});

describe("trademark strings are absent from Hearth UI copy", () => {
  it("does not show Grok, xAI Grok, or Otari labels", () => {
    const ui = readFileSync("src/components/hearth-app.tsx", "utf8");
    const visible = ui
      .split("\n")
      .filter((line) => !line.includes("baseUrl") && !line.includes("model:") && !/mode\??: "grok"/.test(line) && !line.includes('payload.mode === "grok"') && !(line.includes("Grok") && line.includes('"the model"')))
      .join("\n");
    expect(visible).not.toMatch(/\bGrok\b/);
    expect(visible).not.toMatch(/xAI Grok/);
    expect(visible).not.toMatch(/\bOtari\b/);
    expect(ui).toContain("Default model provider");
    expect(ui).toContain("Alternate model provider");
    const vision = readFileSync("src/lib/vision-request.ts", "utf8");
    expect(vision).not.toMatch(/Grok vision/);
  });
});

describe("published partner-network URLs", () => {
  it("rewrites /hearth and /pantry_watch to the network files that exist", async () => {
    const rewrites = await nextConfig.rewrites?.();
    const list = Array.isArray(rewrites) ? rewrites : [];
    expect(list).toEqual(
      expect.arrayContaining([
        { source: "/hearth", destination: "/hearth.network.json" },
        { source: "/pantry_watch", destination: "/pantry_watch.network.json" },
      ]),
    );
    expect(existsSync("public/hearth.network.json")).toBe(true);
    expect(existsSync("public/pantry_watch.network.json")).toBe(true);
    const links = JSON.parse(readFileSync("public/links.json", "utf8")) as { networks: Record<string, Record<string, string>> };
    expect(links.networks.hearth?.pantry_watch).toMatch(/\/pantry_watch$/);
    const manifest = readFileSync("public/agent-manifest.json", "utf8");
    expect(manifest).toContain("/hearth\"");
    expect(manifest).toContain("/pantry_watch\"");
  });
});

describe("favicon", () => {
  it("ships src/app/favicon.ico as an icon file", () => {
    expect(existsSync("src/app/favicon.ico")).toBe(true);
    const bytes = readFileSync("src/app/favicon.ico");
    expect(bytes.length).toBeGreaterThan(16);
    // ICO header: reserved 0, type 1.
    expect(bytes.readUInt16LE(0)).toBe(0);
    expect(bytes.readUInt16LE(2)).toBe(1);
  });
});

describe("grocery-run times stay consistent", () => {
  it("reports the approved grocery slot instead of proposing a later one", () => {
    const household = buildDemoHousehold(today);
    const first = scheduleErrands(household, today);
    expect(first.slot?.start).toBe("09:00");
    const approved = {
      ...household,
      schedule: [
        ...household.schedule,
        {
          id: first.slot!.id,
          date: first.slot!.date,
          start: first.slot!.start,
          end: first.slot!.end,
          title: first.slot!.title,
          who: first.slot!.who,
          kind: "errand" as const,
        },
      ],
    };
    const again = scheduleErrands(approved, today);
    expect(again.alreadyScheduled).toBe(true);
    expect(again.slot?.start).toBe("09:00");
    expect(again.slot?.end).toBe(first.slot?.end);
    expect(again.slot?.start).not.toBe("11:00");
  });
});
