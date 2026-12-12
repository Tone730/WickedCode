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

  test("returns only steps whose dependencies have completed", () => {
    expect(nextRunnableSteps(plan).map((step) => step.id)).toEqual(["inspect"]);
    const progressed = structuredClone(plan);
    progressed.steps[0]!.status = "completed";
    expect(nextRunnableSteps(progressed).map((step) => step.id)).toEqual(["build"]);
  });
});
