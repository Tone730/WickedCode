import { describe, expect, test } from "bun:test";
import { nextRunnableSteps, validateTaskPlan, type TaskPlan } from "./task-plan";

const plan: TaskPlan = {
  id: "build-1", goal: "Build game", workspace: "/project", status: "planned",
  steps: [
    { id: "inspect", kind: "inspect", title: "Inspect", status: "pending", requiresApproval: false, dependsOn: [] },
    { id: "build", kind: "command", title: "Build", status: "pending", requiresApproval: true, dependsOn: ["inspect"] },
    { id: "review", kind: "review", title: "Review", status: "pending", requiresApproval: false, dependsOn: ["build"] },
  ],
};

describe("resumable operator plans", () => {
  test("validates dependency graph and approval boundary", () => {
    expect(validateTaskPlan(plan)).toEqual([]);
    const unsafe = structuredClone(plan);
    unsafe.steps[1]!.requiresApproval = false;
    expect(validateTaskPlan(unsafe)).toContain("Command steps must pass through the operator approval policy.");
  });

  test("requires approval for Blender PBR execution steps", () => {
    const blender: TaskPlan = {
      id: "blender-1", goal: "Generate a game prop", workspace: "/project", status: "planned",
      steps: [{
        id: "generate", kind: "blender-pbr", title: "Generate prop", status: "pending",
        requiresApproval: true, dependsOn: [], operation: {
          type: "blender-pbr", relativeSpecPath: "assets/prop.json", outputDirectory: "exports",
          generatorScriptPath: "/app/blender_asset_generator.py", reviewed: true,
        },
      }],
    };
    expect(validateTaskPlan(blender)).toEqual([]);
    const unsafe = structuredClone(blender);
    unsafe.steps[0]!.requiresApproval = false;
    expect(validateTaskPlan(unsafe)).toContain("Blender PBR steps must pass through the operator approval policy.");
  });

  test("returns only steps whose dependencies have completed", () => {
    expect(nextRunnableSteps(plan).map((step) => step.id)).toEqual(["inspect"]);
    const progressed = structuredClone(plan);
    progressed.steps[0]!.status = "completed";
    expect(nextRunnableSteps(progressed).map((step) => step.id)).toEqual(["build"]);
  });
});


describe("task plan operation references", () => {
  test("rejects review inputs that reference missing or self steps", () => {
    const base = {
      id: "plan-1", goal: "Review a change", workspace: "/workspace", status: "planned" as const,
      steps: [
        { id: "review-1", kind: "review" as const, title: "Review", status: "pending" as const, requiresApproval: false, dependsOn: [], operation: { type: "review" as const, prompt: "Review output", inputStepIds: ["missing"] } },
      ],
    };
    expect(validateTaskPlan(base).some((error) => error.includes("Review/report inputs"))).toBe(true);
    expect(validateTaskPlan({ ...base, steps: [{ ...base.steps[0], operation: { type: "review", prompt: "Review output", inputStepIds: ["review-1"] } }] }).some((error) => error.includes("Review/report inputs"))).toBe(true);
  });

  test("requires every review input to be an explicit dependency", () => {
    const base = {
      id: "plan-3", goal: "Review a change", workspace: "/workspace", status: "planned" as const,
      steps: [
        { id: "inspect-1", kind: "inspect" as const, title: "Inspect", status: "pending" as const, requiresApproval: false, dependsOn: [], operation: { type: "inspect" as const, target: "workspace" as const } },
        { id: "review-1", kind: "review" as const, title: "Review", status: "pending" as const, requiresApproval: false, dependsOn: [], operation: { type: "review" as const, prompt: "Review output", inputStepIds: ["inspect-1"] } },
      ],
    };
    expect(validateTaskPlan(base).some((error) => error.includes("explicit dependency"))).toBe(true);
  });

  test("does not throw while reporting malformed review operation shapes", () => {
    const base = {
      id: "plan-2", goal: "Review a change", workspace: "/workspace", status: "planned" as const,
      steps: [
        { id: "review-1", kind: "review" as const, title: "Review", status: "pending" as const, requiresApproval: false, dependsOn: [], operation: { type: "review", prompt: "Review output" } as never },
      ],
    };
    expect(() => validateTaskPlan(base)).not.toThrow();
  });
});
