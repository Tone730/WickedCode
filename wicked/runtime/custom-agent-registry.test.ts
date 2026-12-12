import { describe, expect, test } from "bun:test";
import { createCustomAgentRegistry } from "./custom-agent-registry";
import type { WickedCustomAgentProfile } from "./custom-agent";

const profile = (name: string, mode: WickedCustomAgentProfile["mode"] = "subagent"): WickedCustomAgentProfile => ({
  version: 1,
  name,
  description: name + " specialist",
  mode,
  systemPrompt: "Perform the assigned specialist task.",
  maxIterations: 10,
  disabled: false,
  permissions: { read: "allow" },
});

describe("custom agent registry", () => {
  test("saves, retrieves, filters, sorts, and removes profiles", () => {
    const registry = createCustomAgentRegistry([profile("z-review"), profile("a-plan", "primary")]);
    expect(registry.list().map((agent) => agent.name)).toEqual(["a-plan", "z-review"]);
    expect(registry.list({ mode: "primary" }).map((agent) => agent.name)).toEqual(["a-plan"]);
    expect(registry.get("z-review")?.description).toBe("z-review specialist");
    expect(registry.remove("z-review")).toBe(true);
    expect(registry.remove("z-review")).toBe(false);
    expect(registry.size).toBe(1);
  });

  test("supports updates and disabled-state filtering", () => {
    const registry = createCustomAgentRegistry([profile("tester")]);
    const disabled = registry.setDisabled("tester", true);
    expect(disabled.disabled).toBe(true);
    expect(registry.list()).toHaveLength(0);
    expect(registry.list({ includeDisabled: true })).toHaveLength(1);
    expect(registry.save({ ...disabled, description: "Updated tester." }).description).toBe("Updated tester.");
  });

  test("returns defensive copies", () => {
    const registry = createCustomAgentRegistry([profile("reviewer")]);
    const returned = registry.get("reviewer")!;
    returned.permissions.read = "deny";
    expect(registry.get("reviewer")?.permissions.read).toBe("allow");
  });

  test("rejects duplicate names, malformed profiles, and capacity overflow", () => {
    expect(() => createCustomAgentRegistry([profile("same"), profile("same")])).toThrow("unique");
    expect(() => createCustomAgentRegistry([{}])).toThrow("invalid");
    const full = Array.from({ length: 100 }, (_, i) => profile("agent-" + i));
    const registry = createCustomAgentRegistry(full);
    expect(() => registry.save(profile("overflow"))).toThrow("100 agent limit");
  });

  test("rejects updates to missing agents", () => {
    const registry = createCustomAgentRegistry();
    expect(() => registry.setDisabled("missing", true)).toThrow("does not exist");
  });
});
