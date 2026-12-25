import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { buildDemoHousehold } from "@/lib/household";
import { runInquiry, type AgentNetwork, type LlmMessage, type RuntimeContext } from "@/lib/runtime";

const today = "2026-11-13";
const network = JSON.parse(readFileSync("public/hearth.network.json", "utf8")) as AgentNetwork;

describe("BYOK follow-up tool messages", () => {
  it("replays assistant tool calls in the OpenAI/xAI chat format", async () => {
    const seen: LlmMessage[][] = [];
    let calls = 0;
    const ctx: RuntimeContext = {
      household: buildDemoHousehold(today),
      today,
      scan: [],
      networkName: "hearth",
      origin: "http://localhost:43123",
      links: { pantry_watch: "/pantry_watch" },
      peerPolicy: { mode: "ask" },
      llm: async (input) => {
        calls += 1;
        seen.push(structuredClone(input.messages));
        if (calls === 1) {
          const tool = input.tools[0]?.name ?? "plan_dinner";
          return { content: null, toolCalls: [{ id: "call_1", name: tool, arguments: "{}" }] };
        }
        return { content: "Dinner is planned.", toolCalls: [] };
      },
    };
    const result = await runInquiry({ network, frontMan: "household_coordinator", inquiry: "What should we cook tonight?", ctx });
    expect(calls).toBeGreaterThanOrEqual(2);
    expect(result.source).toBe("llm");
    const followUp = seen[1] ?? [];
    const assistant = followUp.find((message) => message.role === "assistant" && message.tool_calls?.length);
    expect(assistant).toBeTruthy();
    const call = assistant && assistant.role === "assistant" ? assistant.tool_calls?.[0] : undefined;
    expect(call).toMatchObject({ id: "call_1", type: "function" });
    expect(call?.function.name).toBeTruthy();
    expect(typeof call?.function.arguments).toBe("string");
    expect(followUp.some((message) => message.role === "tool" && message.tool_call_id === "call_1")).toBe(true);
    const wire = JSON.parse(JSON.stringify(followUp)) as Record<string, unknown>[];
    const wired = wire.find((message) => message.role === "assistant") as { tool_calls: Record<string, unknown>[] };
    expect(wired.tool_calls[0]).not.toHaveProperty("name");
    expect(wired.tool_calls[0]).toHaveProperty("function");
  });
});
