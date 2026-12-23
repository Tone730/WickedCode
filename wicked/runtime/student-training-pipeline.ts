import { createHash } from "node:crypto";
import type { ExpectedStudentAdapterBase, StudentAdapterManifest } from "./student-adapter-manifest";
import { assertStudentAdapterBaseCompatibility, validateStudentAdapterManifest } from "./student-adapter-manifest";

export type StudentTrainingSource =
  | "approved-synthetic"
  | "user-contributed-consented"
  | "raw-user-content";

export interface StudentTrainingExample {
  id: string;
  prompt: string;
  expected: string;
  qualityScore: number;
  source: StudentTrainingSource;
  consented?: boolean;
}

export interface StudentBenchmarkResult {
  overall: number;
  metrics: Record<string, number>;
  sampleCount: number;
}

export interface StudentAdapter {
  id: string;
  artifactPath: string;
  sha256: string;
  createdAt: number;
  manifest?: StudentAdapterManifest;
}

export interface StudentTrainingBackendReadiness {
  backend: string;
  device: "cpu" | "amd" | "nvidia";
  ready: boolean;
  availableRamMiB: number;
  requiredRamMiB: number;
  availableVramMiB: number;
  requiredVramMiB: number;
  reason?: string;
}

export interface StudentTrainingBackend {
  /** Required: report freshly probed resource availability before any benchmark or training work. */
  checkReadiness(signal: AbortSignal): Promise<StudentTrainingBackendReadiness>;
  train(examples: readonly StudentTrainingExample[], signal: AbortSignal): Promise<StudentAdapter>;
}

export interface StudentBenchmark {
  evaluate(adapter: StudentAdapter | null, signal: AbortSignal): Promise<StudentBenchmarkResult>;
}

export interface StudentAdapterStore {
  getActive(): Promise<StudentAdapter | null>;
  /** Verify the candidate exists inside the managed adapter store and its bytes match sha256. */
  verify(candidate: StudentAdapter): Promise<boolean>;
  promote(candidate: StudentAdapter): Promise<void>;
  restore(previous: StudentAdapter | null): Promise<void>;
}

export interface StudentTrainingOptions {
  /** Explicit user opt-in is mandatory; defaults to disabled. */
  enabled?: boolean;
  examples: readonly StudentTrainingExample[];
  backend: StudentTrainingBackend;
  benchmark: StudentBenchmark;
  adapters: StudentAdapterStore;
  /** When supplied, every active/candidate adapter must carry this exact pinned base identity. */
  expectedBaseModel?: ExpectedStudentAdapterBase;
  minimumExamples?: number;
  maximumExamples?: number;
  minimumQualityScore?: number;
  minimumImprovement?: number;
  maximumMetricRegression?: number;
  now?: () => number;
}

export type StudentTrainingResult =
  | { status: "disabled"; reason: string }
  | { status: "deferred"; reason: string; backend: string; device: "cpu" | "amd" | "nvidia" }
  | { status: "insufficient-data"; accepted: number; rejected: number }
  | { status: "rejected"; reason: string; baseline: StudentBenchmarkResult; candidate: StudentBenchmarkResult }
  | { status: "promoted"; adapter: StudentAdapter; baseline: StudentBenchmarkResult; candidate: StudentBenchmarkResult; accepted: number; rejected: number };

const SECRET_PATTERNS = [
  /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/i,
  /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/,
  /\bsk-[A-Za-z0-9_-]{16,}\b/,
  /\b(?:api[_-]?key|private[_-]?key|access[_-]?token|password|passwd|client[_-]?secret)\s*[:=]\s*[^\s]{8,}/i,
];

function isSafeText(value: string): boolean {
  return value.length > 0 && value.length <= 16_000 &&
    !SECRET_PATTERNS.some((pattern) => pattern.test(value)) &&
    !/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i.test(value) &&
    !/(?:[A-Z]:\\Users\\|\/Users\/)[^\\/\s]+/i.test(value);
}

function validateBenchmark(result: StudentBenchmarkResult): boolean {
  if (!result || !Number.isInteger(result.sampleCount) || result.sampleCount <= 0 ||
      !Number.isFinite(result.overall) || result.overall < 0 || result.overall > 1 ||
      !result.metrics || typeof result.metrics !== "object" || Array.isArray(result.metrics)) return false;
  return Object.entries(result.metrics).every(([key, value]) =>
    /^[a-z0-9][a-z0-9._-]{0,63}$/i.test(key) && Number.isFinite(value) && value >= 0 && value <= 1);
}

function prepareExamples(
  examples: readonly StudentTrainingExample[],
  minimumQuality: number,
  maximum: number,
): { accepted: StudentTrainingExample[]; rejected: number } {
  const seen = new Set<string>();
  const accepted: StudentTrainingExample[] = [];
  let rejected = 0;
  for (const example of examples) {
    if (accepted.length >= maximum) { rejected++; continue; }
    if (!example || typeof example.id !== "string" || !/^[a-z0-9][a-z0-9._-]{0,127}$/i.test(example.id) ||
        typeof example.prompt !== "string" || typeof example.expected !== "string" ||
        !isSafeText(example.prompt) || !isSafeText(example.expected) ||
        !Number.isFinite(example.qualityScore) || example.qualityScore < minimumQuality || example.qualityScore > 1 ||
        example.source === "raw-user-content" ||
        (example.source === "user-contributed-consented" && example.consented !== true) ||
        !["approved-synthetic", "user-contributed-consented"].includes(example.source)) {
      rejected++;
      continue;
    }
    const digest = createHash("sha256").update(example.prompt + "\0" + example.expected).digest("hex");
    if (seen.has(digest)) { rejected++; continue; }
    seen.add(digest);
    accepted.push({
      id: example.id,
      prompt: example.prompt,
      expected: example.expected,
      qualityScore: example.qualityScore,
      source: example.source,
      ...(example.source === "user-contributed-consented" ? { consented: true } : {}),
    });
  }
  return { accepted, rejected };
}

function passesPromotionGate(
  baseline: StudentBenchmarkResult,
  candidate: StudentBenchmarkResult,
  minimumImprovement: number,
  maximumRegression: number,
): boolean {
  if (!validateBenchmark(baseline) || !validateBenchmark(candidate)) return false;
  if (candidate.sampleCount !== baseline.sampleCount) return false;
  if (candidate.overall < baseline.overall + minimumImprovement) return false;
  const baselineMetrics = Object.keys(baseline.metrics).sort();
  const candidateMetrics = Object.keys(candidate.metrics).sort();
  if (baselineMetrics.length !== candidateMetrics.length ||
      baselineMetrics.some((metric, index) => metric !== candidateMetrics[index])) return false;
  for (const [metric, baselineValue] of Object.entries(baseline.metrics)) {
    const candidateValue = candidate.metrics[metric];
    if (typeof candidateValue !== "number" || candidateValue < baselineValue - maximumRegression) return false;
  }
  return true;
}

/**
 * Fine-tunes a student adapter only after explicit opt-in, using approved and
 * consented examples. Promotion is benchmark-gated and reversible. This module
 * never changes base weights or uploads data; the injected backend is local-host
 * responsibility and must produce a versioned adapter artifact.
 */
export async function runStudentTraining(options: StudentTrainingOptions, signal = new AbortController().signal): Promise<StudentTrainingResult> {
  if (options.enabled !== true) return { status: "disabled", reason: "Student training requires explicit opt-in." };
  if (signal.aborted) throw new Error("Student training was cancelled.");
  {
    if (typeof options.backend.checkReadiness !== "function") {
      return { status: "deferred", reason: "Training backend does not implement the required hardware capability preflight.", backend: "unknown", device: "cpu" };
    }
    const readiness = await options.backend.checkReadiness(signal);
    if (signal.aborted) throw new Error("Student training was cancelled.");
    const valid = readiness && typeof readiness.backend === "string" && readiness.backend.trim().length > 0 &&
      ["cpu", "amd", "nvidia"].includes(readiness.device) &&
      typeof readiness.ready === "boolean" &&
      [readiness.availableRamMiB, readiness.requiredRamMiB, readiness.availableVramMiB, readiness.requiredVramMiB]
        .every((value) => Number.isFinite(value) && value >= 0);
    if (!valid) {
      return { status: "deferred", reason: "Training backend returned invalid or incomplete hardware capability data.", backend: "unknown", device: "cpu" };
    }
    const enoughMemory = readiness.availableRamMiB >= readiness.requiredRamMiB &&
      readiness.availableVramMiB >= readiness.requiredVramMiB;
    if (!readiness.ready || !enoughMemory) {
      const reason = readiness.reason?.trim() ||
        (enoughMemory ? "Training backend is unavailable on this system." : "Detected memory is below the training backend's declared requirements.");
      return { status: "deferred", reason, backend: readiness.backend, device: readiness.device };
    }
  }
  const minimumExamples = Math.max(2, Math.min(10_000, Math.floor(options.minimumExamples ?? 20)));
  const maximumExamples = Math.max(minimumExamples, Math.min(20_000, Math.floor(options.maximumExamples ?? 2_000)));
  const minimumQuality = Math.min(1, Math.max(0, options.minimumQualityScore ?? 0.85));
  const minimumImprovement = Math.min(1, Math.max(0, options.minimumImprovement ?? 0.01));
  const maximumRegression = Math.min(0.25, Math.max(0, options.maximumMetricRegression ?? 0));
  const prepared = prepareExamples(options.examples, minimumQuality, maximumExamples);
  if (prepared.accepted.length < minimumExamples) {
    return { status: "insufficient-data", accepted: prepared.accepted.length, rejected: prepared.rejected };
  }

  const previous = await options.adapters.getActive();
  if (previous && !(await options.adapters.verify(previous))) {
    throw new Error("Active adapter artifact is missing or its SHA-256 checksum does not match.");
  }
  if (options.expectedBaseModel && previous) {
    if (!previous.manifest) {
      throw new Error("Active adapter is missing its required compatibility manifest.");
    }
    const activeManifest = validateStudentAdapterManifest(previous.manifest);
    if (activeManifest.adapterId !== previous.id ||
        activeManifest.artifact.sha256 !== previous.sha256.toLowerCase() ||
        previous.artifactPath !== previous.id + "/" + activeManifest.artifact.path) {
      throw new Error("Active adapter metadata does not match its compatibility manifest.");
    }
    assertStudentAdapterBaseCompatibility(activeManifest, options.expectedBaseModel);
  }
  const baseline = await options.benchmark.evaluate(previous, signal);
  if (!validateBenchmark(baseline)) throw new Error("Baseline benchmark returned invalid metrics.");
  if (signal.aborted) throw new Error("Student training was cancelled.");

  const candidate = await options.backend.train(prepared.accepted, signal);
  if (!candidate || !/^[a-z0-9][a-z0-9._-]{0,127}$/i.test(candidate.id) ||
      typeof candidate.artifactPath !== "string" || !candidate.artifactPath.trim() ||
      candidate.artifactPath.includes("\\\\") || candidate.artifactPath.startsWith("/") ||
      /^[a-z]:/i.test(candidate.artifactPath) ||
      candidate.artifactPath.split("/").some((part) => !part || part === "." || part === "..") ||
      !/^[a-f0-9]{64}$/i.test(candidate.sha256) || !Number.isFinite(candidate.createdAt) ||
      candidate.createdAt < 0 || candidate.id === previous?.id || candidate.artifactPath === previous?.artifactPath) {
    throw new Error("Training backend returned an invalid, reused, or unsafe adapter artifact.");
  }
  if (options.expectedBaseModel) {
    if (!candidate.manifest) {
      throw new Error("Candidate adapter is missing its required compatibility manifest.");
    }
    const candidateManifest = validateStudentAdapterManifest(candidate.manifest);
    if (candidateManifest.adapterId !== candidate.id ||
        candidateManifest.artifact.sha256 !== candidate.sha256.toLowerCase() ||
        candidate.artifactPath !== candidate.id + "/" + candidateManifest.artifact.path) {
      throw new Error("Candidate adapter metadata does not match its compatibility manifest.");
    }
    assertStudentAdapterBaseCompatibility(candidateManifest, options.expectedBaseModel);
  }
  if (!(await options.adapters.verify(candidate))) {
    throw new Error("Candidate adapter artifact is missing or its SHA-256 checksum does not match.");
  }
  if (signal.aborted) throw new Error("Student training was cancelled.");

  const result = await options.benchmark.evaluate(candidate, signal);
  if (signal.aborted) throw new Error("Student training was cancelled.");
  if (!validateBenchmark(result)) throw new Error("Candidate benchmark returned invalid metrics.");
  if (!passesPromotionGate(baseline, result, minimumImprovement, maximumRegression)) {
    return {
      status: "rejected",
      reason: "Candidate failed the held-out improvement or regression gate; active adapter was not changed.",
      baseline,
      candidate: result,
    };
  }
  if (signal.aborted) throw new Error("Student training was cancelled.");

  try {
    await options.adapters.promote(candidate);
  } catch (error) {
    await options.adapters.restore(previous);
    throw error;
  }
  return {
    status: "promoted",
    adapter: candidate,
    baseline,
    candidate: result,
    accepted: prepared.accepted.length,
    rejected: prepared.rejected,
  };
}
