import { describe, expect, test } from "bun:test";
import { planBackgroundTeacherJobs } from "./teacher-resource-scheduler";

const resources = {
  availableRamMiB: 16_384,
  availableVramMiB: 12_288,
  thermal: "normal" as const,
  foregroundBusy: false,
};

describe("background teacher resource scheduler", () => {
  test("runs at most one GPU teacher by default and defers overflow", () => {
    const decisions = planBackgroundTeacherJobs([
      { id: "code", enabled: true, memoryMiB: 5000 },
      { id: "reasoning", enabled: true, memoryMiB: 4000 },
    ], resources, { allowCpuFallback: false });
    expect(decisions.map((item) => item.mode)).toEqual(["gpu", "deferred"]);
  });

  test("uses CPU fallback only when GPU capacity is unavailable and RAM reserve is preserved", () => {
    const decisions = planBackgroundTeacherJobs([
      { id: "code", enabled: true, memoryMiB: 5000 },
      { id: "vision", enabled: true, memoryMiB: 3000 },
    ], resources, { maxGpuJobs: 1, maxCpuJobs: 1 });
    expect(decisions.map((item) => item.mode)).toEqual(["gpu", "cpu"]);
  });

  test("respects priority without changing returned teacher order", () => {
    const decisions = planBackgroundTeacherJobs([
      { id: "general", enabled: true, memoryMiB: 4000, priority: 1 },
      { id: "code", enabled: true, memoryMiB: 4000, priority: 10 },
    ], { ...resources, availableVramMiB: 6000, availableRamMiB: 6000 }, {
      reserveVramMiB: 1000, reserveRamMiB: 3000, allowCpuFallback: false,
    });
    expect(decisions.map((item) => [item.teacherId, item.mode])).toEqual([
      ["general", "deferred"], ["code", "gpu"],
    ]);
  });

  test("pauses all background work while foreground work is active", () => {
    const decisions = planBackgroundTeacherJobs([
      { id: "code", enabled: true, memoryMiB: 1000 },
    ], { ...resources, foregroundBusy: true });
    expect(decisions[0].mode).toBe("deferred");
    expect(decisions[0].reason).toContain("Foreground");
  });

  test("defers work during unsafe thermal conditions", () => {
    const decisions = planBackgroundTeacherJobs([
      { id: "code", enabled: true, memoryMiB: 1000 },
    ], { ...resources, thermal: "hot" });
    expect(decisions[0].mode).toBe("deferred");
    expect(decisions[0].reason).toContain("Thermal");
  });

  test("accounts for active jobs and keeps configured memory reserves", () => {
    const decisions = planBackgroundTeacherJobs([
      { id: "code", enabled: true, memoryMiB: 2000 },
      { id: "reasoning", enabled: true, memoryMiB: 2000 },
    ], { ...resources, activeGpuJobs: 1, availableRamMiB: 5000, availableVramMiB: 6000 }, {
      reserveRamMiB: 3000, reserveVramMiB: 1000,
    });
    expect(decisions.map((item) => item.mode)).toEqual(["cpu", "deferred"]);
  });

  test("keeps conservative scheduling available when no thermal sensor is exposed", () => {
    const decisions = planBackgroundTeacherJobs([
      { id: "code", enabled: true, memoryMiB: 2048 },
    ], { ...resources, thermal: "unknown" });
    expect(decisions[0].mode).toBe("gpu");
  });

  test("never schedules disabled teachers or teachers with invalid estimates", () => {
    const decisions = planBackgroundTeacherJobs([
      { id: "disabled", enabled: false, memoryMiB: 1000 },
      { id: "unknown-size", enabled: true, memoryMiB: Number.NaN },
    ], resources);
    expect(decisions.map((item) => item.mode)).toEqual(["deferred", "deferred"]);
  });
});
