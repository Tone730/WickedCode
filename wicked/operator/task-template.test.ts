import { describe, expect, test } from "bun:test";
import { exportTaskTemplate, importTaskTemplate } from "./task-template";
import type { TaskPlan } from "./task-plan";

const plan: TaskPlan = {
  id: "task-old",
  goal: "Inspect, fix, and verify the project.",
  workspace: "C:/Users/me/private-project",
  status: "completed",
  steps: [
    { id: "inspect", kind: "inspect", title: "Inspect project", status: "completed", requiresApproval: false, dependsOn: [], result: "old result" },
    { id: "edit", kind: "edit", title: "Apply reviewed fixes", status: "completed", requiresApproval: false, dependsOn: ["inspect"], approved: true, result: "changed files" },
    { id: "test", kind: "command", title: "Run tests", status: "completed", requiresApproval: true, dependsOn: ["edit"], approved: true, result: "all passed" },
  ],
};

describe("portable reusable task templates", () => {
  test("exports a versioned template without workspace paths, results, or approvals", () => {
    const json = exportTaskTemplate(plan, { name: "Project repair", description: "Inspect, fix and test." });
    expect(json).toContain('"format": "wicked-code-task-template"');
    expect(json).not.toContain("C:/Users/me/private-project");
    expect(json).not.toContain("old result");
    expect(json).not.toContain("changed files");
    const imported = importTaskTemplate(json, { id: "task-new", workspace: "/new/workspace" });
    expect(imported).toMatchObject({ id: "task-new", workspace: "/new/workspace", status: "planned" });
    expect(imported.steps.every((step) => step.status === "pending" && step.approved === false && step.result === undefined)).toBe(true);
    expect(imported.steps[1].requiresApproval).toBe(true);
    expect(imported.steps[2].requiresApproval).toBe(true);
  });

  test("rejects malformed, unsupported, and oversized templates", () => {
    expect(() => importTaskTemplate("{", { id: "new", workspace: "/repo" })).toThrow("malformed");
    expect(() => importTaskTemplate(JSON.stringify({ format: "other", version: 1 }), { id: "new", workspace: "/repo" })).toThrow("Unsupported");
    expect(() => importTaskTemplate("x".repeat(300_000), { id: "new", workspace: "/repo" })).toThrow("256 KiB");
  });

  test("rejects duplicate IDs, missing dependencies, and dependency cycles", () => {
    const base = JSON.parse(exportTaskTemplate(plan, { name: "test" }));
    base.steps[1].dependsOn = ["missing"];
    expect(() => importTaskTemplate(JSON.stringify(base), { id: "new", workspace: "/repo" })).toThrow("cycle or missing");
    base.steps[1].dependsOn = ["test"];
    base.steps[2].dependsOn = ["edit"];
    expect(() => importTaskTemplate(JSON.stringify(base), { id: "new", workspace: "/repo" })).toThrow("cycle or missing");
    base.steps[1].dependsOn = ["inspect"];
    base.steps[2].dependsOn = ["edit"];
    base.steps[2].id = "edit";
    expect(() => importTaskTemplate(JSON.stringify(base), { id: "new", workspace: "/repo" })).toThrow("unique");
  });

  test("forces command and edit steps to require approval on import", () => {
    const base = JSON.parse(exportTaskTemplate(plan, { name: "test" }));
    base.steps[1].requiresApproval = false;
    base.steps[2].requiresApproval = false;
    const imported = importTaskTemplate(JSON.stringify(base), { id: "new", workspace: "/repo" });
    expect(imported.steps[1].requiresApproval).toBe(true);
    expect(imported.steps[2].requiresApproval).toBe(true);
  });

  test("requires a selected workspace and valid new task ID", () => {
    const json = exportTaskTemplate(plan, { name: "test" });
    expect(() => importTaskTemplate(json, { id: "../bad", workspace: "/repo" })).toThrow("valid new task ID");
    expect(() => importTaskTemplate(json, { id: "new", workspace: " " })).toThrow("valid new task ID");
  });
});
