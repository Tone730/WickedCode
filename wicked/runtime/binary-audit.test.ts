import { describe, expect, test } from "bun:test";
import { createBinaryAuditPlan } from "./binary-audit";

describe("binary audit planning", () => {
  test("creates a traceable application audit checklist", () => {
    const plan = createBinaryAuditPlan({ fileName: "sample.exe", format: "PE", architecture: "x64", target: "application", imports: ["CreateFileW", "VirtualAlloc"] });
    expect(plan.tasks.map((task) => task.id)).toEqual(["metadata", "imports-strings", "entry-flow", "api-contracts", "risk-review", "validation"]);
    expect(plan.tasks[1].purpose).toContain("CreateFileW");
    expect(plan.reportSections).toContain("Findings with addresses and supporting evidence");
  });
  test("tailors focus to firmware and records entry point", () => {
    const plan = createBinaryAuditPlan({ fileName: "image.bin", target: "firmware", entryPoint: "0x80001000" });
    expect(plan.summary).toContain("entry 0x80001000");
    expect(plan.tasks[4].purpose).toContain("boot flow");
  });
  test("rejects malformed inputs and unknown target values", () => {
    expect(() => createBinaryAuditPlan({ fileName: "" })).toThrow();
    expect(() => createBinaryAuditPlan({ fileName: "x", target: "exploit" as never })).toThrow();
    expect(() => createBinaryAuditPlan({ fileName: "x".repeat(261) })).toThrow();
  });
});
