import { createConvertedStudentTrainingBackend } from "./student-training-conversion-backend";
import {
  createCatalogStudentTrainingBackend,
  type CatalogStudentTrainingHostOptions,
} from "./student-training-host";
import type { StudentAdapterConverterRequest } from "./student-adapter-converter";
import type { StudentAdapterManifest, ExpectedStudentAdapterBase } from "./student-adapter-manifest";
import type { PersistentStudentAdapterStore } from "./student-adapter-store";
import {
  runStudentTrainingWithInference,
} from "./student-training-inference";
import type { StudentLlamaServerManager } from "./student-llama-server-manager";
import type {
  StudentAdapter,
  StudentBenchmark,
  StudentTrainingExample,
  StudentTrainingOptions,
  StudentTrainingResult,
} from "./student-training-pipeline";

export interface CatalogStudentTrainingSessionOptions extends CatalogStudentTrainingHostOptions {
  /** Persistent verified GGUF adapter store shared by conversion, benchmark, and inference. */
  store: PersistentStudentAdapterStore;
  benchmark: StudentBenchmark;
  inference: Pick<StudentLlamaServerManager, "activateAdapter">;
  /** Resolves only app-managed converter paths for the newly created PEFT artifact. */
  conversionRequestFor(
    adapter: StudentAdapter,
    manifest: StudentAdapterManifest,
  ): Omit<StudentAdapterConverterRequest, "sourceManifest" | "expectedBaseModel">;
  /** Optional pipeline thresholds; backend/store/base identity are always supplied by this session. */
  trainingPolicy?: Omit<
    StudentTrainingOptions,
    "enabled" | "examples" | "backend" | "adapters" | "expectedBaseModel" | "benchmark"
  >;
}

export interface CatalogStudentTrainingRunRequest {
  /** Must be explicitly true for training to proceed. */
  enabled: boolean;
  examples: readonly StudentTrainingExample[];
  signal?: AbortSignal;
}

export interface CatalogStudentTrainingSession {
  /** Freshly probes the provisioned worker without starting training. */
  checkReadiness(signal?: AbortSignal): ReturnType<import("./student-training-pipeline").StudentTrainingBackend["checkReadiness"]>;
  /** Runs worker → GGUF conversion/import → held-out benchmark → promotion → inference activation. */
  run(request: CatalogStudentTrainingRunRequest): Promise<StudentTrainingResult>;
}

/**
 * Composes the already-verified worker, converter, immutable adapter store,
 * benchmark gate, and inference activation into one opt-in desktop service.
 * This does not provision Python or download checkpoints; setup must do those
 * explicitly before this factory can be created.
 */
export async function createCatalogStudentTrainingSession(
  options: CatalogStudentTrainingSessionOptions,
): Promise<CatalogStudentTrainingSession> {
  const host = await createCatalogStudentTrainingBackend(options);
  const backend = createConvertedStudentTrainingBackend({
    trainer: host.backend,
    store: options.store,
    expectedBaseModel: host.expectedBaseModel,
    conversionRequestFor: options.conversionRequestFor,
  });

  return {
    checkReadiness(signal = new AbortController().signal) {
      return host.backend.checkReadiness(signal);
    },
    run(request) {
      const trainingOptions: StudentTrainingOptions = {
        ...options.trainingPolicy,
        benchmark: options.benchmark,
        enabled: request.enabled === true,
        examples: request.examples,
        backend,
        adapters: options.store,
        expectedBaseModel: host.expectedBaseModel as ExpectedStudentAdapterBase,
      };
      return runStudentTrainingWithInference(
        trainingOptions,
        options.inference,
        request.signal ?? new AbortController().signal,
      );
    },
  };
}
