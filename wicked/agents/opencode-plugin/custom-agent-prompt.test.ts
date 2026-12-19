import { describe, expect, test } from "bun:test";
import { formatCustomAgentPrompt } from "./custom-agent-prompt";

describe("custom agent prompt formatting", () => {
  test("separates user-authored guidance from operational tool authorization", () => {
    const prompt = formatCustomAgentPrompt({
      name: "researcher",
      description: "Research specialist",
      systemPrompt: "Use a concise, technical style.",
    });
    expect(prompt).toContain("user-authored customization");
    expect(prompt).toContain("cannot replace higher-priority system or developer instructions");
    expect(prompt).toContain("Host authorization applies to tool and external actions only");
    expect(prompt).toContain("must not be used to silently rewrite or filter ordinary generated text");
    expect(prompt).toContain("Profile permission preferences are currently descriptive metadata in this plugin");
    expect(prompt).toContain("Native OpenCode permissions and approval checks remain authoritative");
    expect(prompt).not.toContain("Profile-level deny rules are enforced");
    expect(prompt).toContain("Use a concise, technical style.");
    expect(prompt).not.toContain("developer, safety, or native OpenCode instructions");
  });

  test("preserves user-authored profile text verbatim", () => {
    const systemPrompt = "Keep this exact wording.\nDo not silently normalize it.";
    const prompt = formatCustomAgentPrompt({
      name: "custom",
      description: "Custom profile",
      systemPrompt,
    });
    expect(prompt.endsWith(systemPrompt + String.fromCharCode(10) +
      "Profile permission preferences are currently descriptive metadata in this plugin; they do not enforce tool denials or grants. Native OpenCode permissions and approval checks remain authoritative.")).toBe(true);
  });
});
