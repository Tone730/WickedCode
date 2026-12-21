export type TeacherComputeMode = "gpu" | "cpu" | "deferred";

export interface TeacherResourceRequest {
  id: string;
  enabled: boolean;
  /** Estimated resident model + context footprint in MiB. */
  memoryMiB: number;
  /** Prefer keeping specialist teachers responsive when resources permit. */
  priority?: number;
}

export interface TeacherResourceSnapshot {
  availableRamMiB: number;
  availableVramMiB: number;
  /** Thermal state reported by the host hardware monitor. */
  thermal: "normal" | "warm" | "hot" | "critical" | "unknown";
  foregroundBusy: boolean;
  /** Number of model inference jobs already running on each device. */
  activeGpuJobs?: number;
  activeCpuJobs?: number;
}

export interface TeacherResourcePolicy {
  reserveRamMiB?: number;
  reserveVramMiB?: number;
  maxCpuJobs?: number;
  maxGpuJobs?: number;
  allowCpuFallback?: boolean;
  pauseWhenForegroundBusy?: boolean;
  maxTemperatureState?: "normal" | "warm" | "hot";
}

export interface TeacherResourceDecision {
  teacherId: string;
  mode: TeacherComputeMode;
  reason: string;
  estimatedMemoryMiB: number;
}

// Unknown means no sensor is available; treat it as warm and retain the conservative memory/concurrency caps.
const thermalRank = { normal: 0, warm: 1, hot: 2, critical: 3, unknown: 1 } as const;
const defaultPolicy: Required<TeacherResourcePolicy> = {
  reserveRamMiB: 3072,
  reserveVramMiB: 1024,
  maxCpuJobs: 1,
  maxGpuJobs: 1,
  allowCpuFallback: true,
  pauseWhenForegroundBusy: true,
  maxTemperatureState: "warm",
};

/**
 * Produces a deterministic, conservative plan. It does not load models or
 * monitor hardware itself; the desktop host supplies fresh resource readings
 * before every job and must release reservations when inference exits.
 */
export function planBackgroundTeacherJobs(
  teachers: readonly TeacherResourceRequest[],
  resources: TeacherResourceSnapshot,
  policy: TeacherResourcePolicy = {},
): TeacherResourceDecision[] {
  const config = { ...defaultPolicy, ...policy };
  const thermalLimit = thermalRank[config.maxTemperatureState];
  const thermalBlocked = thermalRank[resources.thermal] > thermalLimit;
  const ramBudget = Math.max(0, resources.availableRamMiB - config.reserveRamMiB);
  const vramBudget = Math.max(0, resources.availableVramMiB - config.reserveVramMiB);
  let ramUsed = 0;
  let vramUsed = 0;
  let gpuJobs = Math.max(0, resources.activeGpuJobs ?? 0);
  let cpuJobs = Math.max(0, resources.activeCpuJobs ?? 0);

  const ordered = teachers.map((teacher, index) => ({ teacher, index }))
    .sort((a, b) => (b.teacher.priority ?? 0) - (a.teacher.priority ?? 0) || a.index - b.index);
  const decisions = new Map<string, TeacherResourceDecision>();

  for (const { teacher } of ordered) {
    const defer = (reason: string): TeacherResourceDecision => ({
      teacherId: teacher.id, mode: "deferred", reason, estimatedMemoryMiB: teacher.memoryMiB,
    });
    let decision: TeacherResourceDecision;
    if (!teacher.enabled) decision = defer("Teacher is disabled.");
    else if (!Number.isFinite(teacher.memoryMiB) || teacher.memoryMiB <= 0) decision = defer("Invalid memory estimate; refusing to start.");
    else if (thermalBlocked) decision = defer("Thermal pressure exceeds the configured background-work limit.");
    else if (config.pauseWhenForegroundBusy && resources.foregroundBusy) decision = defer("Foreground work has priority; background teaching is paused.");
    else if (gpuJobs < config.maxGpuJobs && vramUsed + teacher.memoryMiB <= vramBudget) {
      gpuJobs++;
      vramUsed += teacher.memoryMiB;
      decision = { teacherId: teacher.id, mode: "gpu", reason: "Fits the reserved VRAM budget and GPU concurrency limit.", estimatedMemoryMiB: teacher.memoryMiB };
    } else if (config.allowCpuFallback && cpuJobs < config.maxCpuJobs && ramUsed + teacher.memoryMiB <= ramBudget) {
      cpuJobs++;
      ramUsed += teacher.memoryMiB;
      decision = { teacherId: teacher.id, mode: "cpu", reason: "GPU capacity is unavailable; fits the reserved system-RAM budget.", estimatedMemoryMiB: teacher.memoryMiB };
    } else {
      decision = defer("Insufficient safe memory or device concurrency; retry on a later scheduler cycle.");
    }
    decisions.set(teacher.id, decision);
  }
  return teachers.map((teacher) => decisions.get(teacher.id) ?? {
    teacherId: teacher.id, mode: "deferred", reason: "No scheduling decision was produced.", estimatedMemoryMiB: teacher.memoryMiB,
  });
}
