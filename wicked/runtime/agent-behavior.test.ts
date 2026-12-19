import { describe, expect, test } from "bun:test";
import {
  DEFAULT_AGENT_BEHAVIOR_PROFILE,
  formatAgentBehaviorPreferences,
  validateAgentBehaviorProfile,
} from "./agent-behavior";

describe("Wicked agent behavior profiles", () => {
  test("validates and normalizes a profile", () => {
    expect(validateAgentBehaviorProfile({ ...DEFAULT_AGENT_BEHAVIOR_PROFILE, name: "  My Profile  " }).name).toBe("My Profile");
  });

  test("formats preferences without granting authority or tool permissions", () => {
    const output = formatAgentBehaviorPreferences({
      ...DEFAULT_AGENT_BEHAVIOR_PROFILE,
      initiative: "proactive",
      customInstructions: "Prefer concise implementation summaries.",
    });
    expect(output).toContain("Initiative: proactive");
    expect(output).toContain("Prefer concise implementation summaries.");
    expect(output).toContain("do not grant tools, permissions");
    expect(output).toContain("Host tool permissions govern actions only");
    expect(output).toContain("must not silently rewrite or filter generated text");
    expect(output).not.toContain("safety requirements");
  });

  test("rejects invalid enums, oversized instructions, and malformed metadata", () => {
    expect(() => validateAgentBehaviorProfile({ ...DEFAULT_AGENT_BEHAVIOR_PROFILE, initiative: "unrestricted" })).toThrow("invalid");
    expect(() => validateAgentBehaviorProfile({ ...DEFAULT_AGENT_BEHAVIOR_PROFILE, customInstructions: "x".repeat(4_001) })).toThrow("invalid");
    expect(() => validateAgentBehaviorProfile(null)).toThrow("object");
  });
});
