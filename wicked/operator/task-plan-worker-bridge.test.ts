import { describe, expect, it } from "vitest";
import { taskPlanToWorkerTasks } from "./task-plan-worker-bridge";
import type { TaskPlan } from "./task-plan";

const plan: TaskPlan = {
  id: "plan-1",
  goal: "Review and improve the project.",
  workspace: "C:/workspace",
  status: "planned",
  steps: [
    { id: "inspect", kind: "inspect", title: "Inspect source", status: "pending", requiresApproval: false, dependsOn: [], operation: { type: "inspect", target: "workspace" } },
    { id: "edit", kind: "edit", title: "Apply fix", status: "pending", requiresApproval: true, dependsOn: ["inspect"], operation: { type: "edit", path: "src/a.ts", content: "export {};", expectedSha256: "a".repeat(64) } },
    { id: "review", kind: "review", title: "Review fix", status: "pending", requiresApproval: false, dependsOn: ["edit"], operation: { type: "review", prompt: "Review the change.", inputStepIds: ["edit"] } },
    { id: "build", kind: "command", title: "Build", status: "pending", requiresApproval: true, dependsOn: ["review"], operation: { type: "command", executable: "npm", args: ["run", "build"], purpose: "Build project" } },
  ],
};

describe("taskPlanToWorkerTasks", () => {
  it("maps inspect, edit, and review steps with dependency order and access gates", () => {
    const result = taskPlanToWorkerTasks(plan);
    expect(result.tasks.map((task) => task.id)).toEqual(["inspect", "edit", "review"]);
    expect(result.tasks[0]).toMatchObject({ role: "researcher", access: "read-only", stage: "planning" });
    expect(result.tasks[1]).toMatchObject({ role: "coder", access: "mutating", requiresApproval: true, dependsOn: ["inspect"] });
    expect(result.tasks[2]).toMatchObject({ role: "reviewer", access: "read-only", stage: "review", dependsOn: ["edit"] });
    expect(result.diagnostics.some((item) => item.includes("build") && item.includes("native command runner"))).toBe(true);
  });

  it("does not dispatch AI steps that depend on an unfinished native command", () => {
    const blocked: TaskPlan = {
      ...plan,
      steps: [
        { id: "build", kind: "command", title: "Build", status: "pending", requiresApproval: true, dependsOn: [], operation: { type: "command", executable: "npm", args: ["run", "build"], purpose: "Build project" } },
        { id: "report", kind: "report", title: "Report build", status: "pending", requiresApproval: false, dependsOn: ["build"], operation: { type: "report", prompt: "Summarize build.", inputStepIds: ["build"] } },
      ],
    };
    const result = taskPlanToWorkerTasks(blocked);
    expect(result.tasks).toEqual([]);
    expect(result.diagnostics.some((item) => item.includes("report"))).toBe(true);
  });

  it("allows already completed native prerequisites and omits completed steps", () => {
    const completed: TaskPlan = {
      ...plan,
      steps: [
        { ...plan.steps[3]!, status: "completed", result: "Build passed." },
        { ...plan.steps[2]!, dependsOn: ["build"] },
      ],
    };
    const result = taskPlanToWorkerTasks(completed);
    expect(result.tasks).toHaveLength(1);
    expect(result.tasks[0]).toMatchObject({ id: "review", dependsOn: [] });
    expect(result.tasks[0]!.objective).toContain("Build passed.");
  });

  it("handles forward dependencies without incorrectly blocking the earlier-listed dependent", () => {
    const forward: TaskPlan = {
      ...plan,
      steps: [
        { ...plan.steps[1]!, dependsOn: ["inspect"] },
        { ...plan.steps[0]! },
      ],
    };
    const result = taskPlanToWorkerTasks(forward);
    expect(result.tasks.map((task) => task.id)).toEqual(["edit", "inspect"]);
    expect(result.tasks[0]!.dependsOn).toEqual(["inspect"]);
  });
});
