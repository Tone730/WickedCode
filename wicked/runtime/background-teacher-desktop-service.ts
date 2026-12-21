import { freemem } from "node:os";
import { createLocalBackgroundTeacherHost } from "./background-teacher-host";
import { isWithinBackgroundTeacherQuietHours, type BackgroundTeacherPreferences } from "./background-teacher-preferences";
import { createManagedTeacherInference } from "./managed-teacher-inference";
import type { TeacherServerHandle, TeacherServerLaunchRequest } from "./teacher-llama-server-manager";
import { probeHardware } from "./probe";
import { planBackgroundTeacherJobs, type TeacherResourceDecision } from "./teacher-resource-scheduler";
import type { AutonomousTeacherStatus } from "./autonomous-teacher-daemon";

export interface BackgroundTeacherDesktopServiceOptions {
  preferences: BackgroundTeacherPreferences;
  executable: string;
  cpuExecutable?: string;
  gpuLayers?: number;
  modelDirectory: string;
  statePath: string;
  knowledgePath: string;
  port?: number;
  contextSize?: number;
  idleSeconds?: () => number;
  now?: () => Date;
  hardwareProbe?: () => Promise<{ gpuMemoryGiB?: number }>;
  availableRamMiB?: () => number;
  fetchImpl?: typeof fetch;
  launch?: (request: TeacherServerLaunchRequest) => Promise<TeacherServerHandle>;
  onStatus?: (status: AutonomousTeacherStatus) => void;
}

export interface BackgroundTeacherDesktopStatus {
  enabled: boolean;
  configured: boolean;
  running: boolean;
  paused: boolean;
  completed: number;
  rejected: number;
  lastRunAt: number;
  lastError?: string;
  inference: { running: boolean; modelId: string; gpuLayers: number; lastError?: string };
  teachers: Array<{ id: string; role: string; lessonsToday: number; dailyLimit: number }>;
  lastResourceDecisions: TeacherResourceDecision[];
}

const rolePriority = { code: 40, reasoning: 30, vision: 20, general: 10 } as const;

/**
 * Desktop lifecycle for the opt-in background teacher daemon. The host starts
 * only with explicitly saved preferences and installed GGUFs. A single managed
 * llama-server is shared by teachers and evaluator, with models swapped serially.
 */
export function createBackgroundTeacherDesktopService(options: BackgroundTeacherDesktopServiceOptions) {
  const port = options.port ?? 8189;
  const idleSeconds = options.idleSeconds ?? (() => 9999);
  const availableRamMiB = options.availableRamMiB ?? (() => Math.floor(freemem() / (1024 * 1024)));
  const now = options.now ?? (() => new Date());
  const hardwareProbe = options.hardwareProbe ?? (async () => {
    const report = await probeHardware({ llamacppPort: port });
    return { gpuMemoryGiB: report.snapshot.gpu?.memoryGiB };
  });
  let daemon: ReturnType<typeof createLocalBackgroundTeacherHost> | undefined;
  let inference: ReturnType<typeof createManagedTeacherInference> | undefined;
  let startPromise: Promise<void> | undefined;
  let status: AutonomousTeacherStatus = {
    running: false, paused: options.preferences.paused, completed: 0, rejected: 0, lastRunAt: 0, teachers: [],
  };
  let lastResourceDecisions: TeacherResourceDecision[] = [];
  let gpuMemoryMiB = 0;
  let lastProbeAt = 0;
  let probePromise: Promise<void> | undefined;
  let closed = false;

  const refreshHardware = async () => {
    if (Date.now() - lastProbeAt < 60_000) return;
    if (!probePromise) {
      probePromise = hardwareProbe().then((report) => {
        gpuMemoryMiB = Math.max(0, Math.floor((report.gpuMemoryGiB ?? 0) * 1024 * 0.7));
        lastProbeAt = Date.now();
      }).catch(() => {
        // Missing telemetry is not fatal; use CPU-only inference and conservative RAM gates.
        gpuMemoryMiB = 0;
        lastProbeAt = Date.now();
      }).finally(() => { probePromise = undefined; });
    }
    await probePromise;
  };

  const shouldRunTeacher = async (teacher: { id: string; role: "code" | "reasoning" | "vision" | "general"; enabled: boolean; dailyLimit?: number }) => {
    if (closed || !options.preferences.enabled || options.preferences.paused) return false;
    if (isWithinBackgroundTeacherQuietHours(now(), options.preferences.quietHours)) return false;
    const idle = idleSeconds();
    if (!Number.isFinite(idle) || idle < 120) return false;
    await refreshHardware();
    const ramAvailable = availableRamMiB();
    const decisions = planBackgroundTeacherJobs(
      [{
        id: teacher.id,
        enabled: teacher.enabled,
        memoryMiB: options.preferences.teachers.find((item) => item.id === teacher.id)?.memoryMiB ?? 0,
        priority: rolePriority[teacher.role],
      }],
      {
        availableRamMiB: ramAvailable,
        availableVramMiB: gpuMemoryMiB,
        thermal: "unknown",
        foregroundBusy: idle < 120,
      },
      {
        reserveRamMiB: 4096,
        reserveVramMiB: 1536,
        maxGpuJobs: 1,
        maxCpuJobs: 1,
        allowCpuFallback: true,
        pauseWhenForegroundBusy: true,
        maxTemperatureState: "warm",
      },
    );
    lastResourceDecisions = decisions;
    const selected = decisions.find((item) => item.teacherId === teacher.id);
    return Boolean(selected && selected.mode !== "deferred");
  };

  const getStatus = (): BackgroundTeacherDesktopStatus => {
    const inferenceStatus = inference?.getStatus() ?? { running: false, modelId: "", gpuLayers: 0 };
    return {
      enabled: options.preferences.enabled,
      configured: options.preferences.teachers.some((teacher) => teacher.enabled) &&
        options.preferences.evaluatorModelId.length > 0,
      running: status.running,
      paused: status.paused,
      completed: status.completed,
      rejected: status.rejected,
      lastRunAt: status.lastRunAt,
      ...(status.lastError ? { lastError: status.lastError } : {}),
      inference: inferenceStatus,
      teachers: status.teachers,
      lastResourceDecisions,
    };
  };

  const start = async (): Promise<BackgroundTeacherDesktopStatus> => {
    if (closed) throw new Error("Background teacher service is closed.");
    if (daemon) return getStatus();
    if (!options.preferences.enabled) throw new Error("Autonomous teaching is disabled. Enable it in Background Teacher settings first.");
    const teachers = options.preferences.teachers.filter((teacher) => teacher.enabled);
    if (!teachers.length) throw new Error("Add and enable at least one installed local teacher model first.");
    if (!options.preferences.evaluatorModelId) throw new Error("Select a separate installed evaluator model first.");
    const installed = new Set<string>();
    for (const teacher of options.preferences.teachers) installed.add(teacher.modelId);
    if (installed.has(options.preferences.evaluatorModelId)) throw new Error("The evaluator must be different from every teacher model.");
    await refreshHardware();
    if (options.gpuLayers === 0) gpuMemoryMiB = 0;
    const requestedGpuLayers = options.gpuLayers ?? 20;
    const gpuLayers = requestedGpuLayers > 0 && gpuMemoryMiB >= 4096 ? requestedGpuLayers : 0;
    inference = createManagedTeacherInference({
      executable: options.executable,
      cpuExecutable: options.cpuExecutable,
      modelDirectory: options.modelDirectory,
      port,
      contextSize: options.contextSize ?? 2048,
      gpuLayers,
      fetchImpl: options.fetchImpl,
      launch: options.launch,
    });
    const baseUrl = "http://127.0.0.1:" + port + "/v1";
    daemon = createLocalBackgroundTeacherHost({
      teachers: teachers.map((teacher) => ({
        id: teacher.id,
        role: teacher.role,
        enabled: true,
        dailyLimit: teacher.dailyBudget,
        endpoint: { baseUrl, model: teacher.modelId },
      })),
      evaluator: { baseUrl, model: options.preferences.evaluatorModelId },
      statePath: options.statePath,
      knowledgePath: options.knowledgePath,
      intervalMs: options.preferences.intervalMinutes * 60_000,
      paused: options.preferences.paused,
      maxLessonsPerTeacherPerDay: 24,
      maxLessonsPerCycle: options.preferences.maxLessonsPerCycle,
      fetchImpl: inference.fetch,
      shouldRunTeacher,
      onStatus: (next) => {
        status = next;
        options.onStatus?.(next);
      },
    });
    status = { ...status, paused: false };
    startPromise = daemon.start().catch(async (error) => {
      status = { ...status, running: false, lastError: error instanceof Error ? error.message.slice(0, 500) : String(error) };
      options.onStatus?.(status);
      await inference?.close().catch(() => undefined);
      inference = undefined;
      daemon = undefined;
      startPromise = undefined;
    });
    // start() resolves only when stopped; do not await the background loop here.
    void startPromise;
    return getStatus();
  };

  const pause = () => {
    daemon?.pause();
    status = { ...status, paused: true };
    return getStatus();
  };

  const resume = () => {
    if (!daemon) throw new Error("Background teachers are not running.");
    daemon.resume();
    status = { ...status, paused: false };
    return getStatus();
  };

  const stop = async () => {
    const current = daemon;
    daemon = undefined;
    if (current) await current.stop();
    const runtime = inference;
    inference = undefined;
    if (runtime) await runtime.close();
    status = { ...status, running: false, paused: false };
    return getStatus();
  };

  const close = async () => {
    closed = true;
    await stop();
  };

  return { start, pause, resume, stop, close, getStatus };
}
