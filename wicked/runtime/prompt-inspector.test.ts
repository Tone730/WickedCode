import { describe, expect, test } from "bun:test";
import { inspectPromptPipeline, type PromptSectionInput } from "./prompt-inspector";

describe("inspectPromptPipeline", () => {
  test("orders prompt sections by precedence and preserves order within a source kind", () => {
    const input: PromptSectionInput[] = [
      { id: "request", kind: "user-request", title: "Request", content: "Do the task" },
      { id: "project-root", kind: "project-instructions", title: "Root rules", content: "Use Bun" },
      { id: "agent", kind: "agent-role", title: "Coder", content: "Implement carefully" },
      { id: "safety", kind: "platform-safety", title: "Safety", content: "Keep permissions enforced" },
      { id: "project-nested", kind: "project-instructions", title: "Nested rules", content: "Run tests" },
    ];

    const result = inspectPromptPipeline(input);
    expect(result.sections.map((section) => section.id)).toEqual([
      "safety",
      "agent",
      "project-root",
      "project-nested",
      "request",
    ]);
    expect(result.includedSectionCount).toBe(5);
    expect(result.promptPreview.indexOf("Keep permissions enforced")).toBeLessThan(result.promptPreview.indexOf("Use Bun"));
  });

  test("can preserve the exact order supplied by the live context hook", () => {
    const result = inspectPromptPipeline([
      { id: "system", kind: "system-unattributed", title: "System", content: "A" },
      { id: "project", kind: "project-instructions", title: "Project", content: "B" },
      { id: "role", kind: "agent-role", title: "Role", content: "C" },
      { id: "request", kind: "user-request", title: "Request", content: "D" },
    ], { preserveInputOrder: true });
    expect(result.sections.map((section) => section.id)).toEqual(["system", "project", "role", "request"]);
    expect(result.promptPreview).toBe(["A", "B", "C", "D"].join("\\n\\n"));
  });

  test("redacts common credential formats from previews without returning raw content", () => {
    const result = inspectPromptPipeline([
      {
        id: "project",
        kind: "project-instructions",
        title: "Project rules",
        content: "api_key=sk-test-secret-value Bearer abcdefghijklmnop ghp_123456789012345678901234",
      },
    ]);

    expect(result.sections[0].preview).not.toContain("sk-test-secret-value");
    expect(result.sections[0].preview).not.toContain("abcdefghijklmnop");
    expect(result.sections[0].preview).not.toContain("ghp_123456789012345678901234");
    expect(result.redactedValues).toBe(3);
  });

  test("marks combined system instructions as unattributed rather than guessing their source", () => {
    const result = inspectPromptPipeline([
      { id: "system", kind: "system-unattributed", title: "System instructions", content: "Combined host instructions" },
    ]);
    expect(result.sections[0]).toMatchObject({ trust: "unattributed", includedInPrompt: true });
  });

  test("shows tool policy separately and never adds it to the prompt preview", () => {
    const result = inspectPromptPipeline([
      { id: "request", kind: "user-request", title: "Request", content: "Change the README" },
      { id: "tools", kind: "tool-policy", title: "Host permissions", content: "Writes require approval" },
    ]);

    const tools = result.sections.find((section) => section.id === "tools")!;
    expect(tools.includedInPrompt).toBe(false);
    expect(tools.excludedReason).toBe("enforced-outside-prompt");
    expect(tools.trust).toBe("host-enforced");
    expect(result.promptPreview).not.toContain("Writes require approval");
  });

  test("marks disabled and empty sections as excluded", () => {
    const result = inspectPromptPipeline([
      { id: "off", kind: "run-context", title: "Disabled", content: "Old summary", enabled: false },
      { id: "empty", kind: "user-request", title: "Empty", content: "  " },
    ]);

    expect(result.sections.find((section) => section.id === "off")?.excludedReason).toBe("disabled");
    expect(result.sections.find((section) => section.id === "empty")?.excludedReason).toBe("empty");
    expect(result.promptPreview).toBe("");
  });

  test("rejects duplicate IDs, invalid IDs, and oversized content", () => {
    expect(() => inspectPromptPipeline([
      { id: "same", kind: "user-request", title: "A", content: "one" },
      { id: "same", kind: "user-request", title: "B", content: "two" },
    ])).toThrow("unique");
    expect(() => inspectPromptPipeline([
      { id: "../bad", kind: "user-request", title: "A", content: "one" },
    ])).toThrow("ID");
    expect(() => inspectPromptPipeline([
      { id: "large", kind: "user-request", title: "A", content: "x".repeat(32_001) },
    ])).toThrow("32000");
  });
});
