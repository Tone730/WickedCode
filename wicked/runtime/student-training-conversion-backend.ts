import {
  assertStudentAdapterBaseCompatibility,
  validateStudentAdapterManifest,
  type ExpectedStudentAdapterBase,
  type StudentAdapterManifest,
} from "./student-adapter-manifest";
import {
  convertAndImportStudentAdapterToGguf,
  type StudentAdapterConverterRequest,
} from "./student-adapter-converter";
import type { PersistentStudentAdapterStore } from "./student-adapter-store";
import type {
  StudentAdapter,
  StudentTrainingBackend,
  StudentTrainingBackendReadiness,
  StudentTrainingExample,
} from "./student-training-pipeline";

export type StudentAdapterConversionImport = typeof convertAndImportStudentAdapterToGguf;

export interface ConvertedStudentTrainingBackendOptions {
  /** Local PEFT trainer. It must return a Safetensors adapter plus its manifest. */
  trainer: StudentTrainingBackend;
  /** Persistent store used for the converted GGUF candidate. */
  store: PersistentStudentAdapterStore;
  expectedBaseModel: ExpectedStudentAdapterBase;
  /** Resolves local converter/runtime paths for this just-trained candidate. */
  conversionRequestFor(adapter: StudentAdapter, manifest: StudentAdapterManifest): Omit<StudentAdapterConverterRequest, "sourceManifest" | "expectedBaseModel">;
  /** Injectable seam for deterministic orchestration tests. */
  convertAndImport?: StudentAdapterConversionImport;
}

/**
 * Bridges the existing local PEFT trainer to the production GGUF inference
 * path. Readiness is delegated unchanged; training output is validated,
 * converted with the pinned offline llama.cpp worker, streamed into immutable
 * storage, and verified before it is returned to the benchmark/promotion gate.
 *
 * This is orchestration only: it does not install ML dependencies or pretend
 * that the underlying trainer is present when it is not.
 */
export function createConvertedStudentTrainingBackend(
  options: ConvertedStudentTrainingBackendOptions,
): StudentTrainingBackend {
  const convertAndImport = options.convertAndImport ?? convertAndImportStudentAdapterToGguf;

  return {
    checkReadiness(signal: AbortSignal): Promise<StudentTrainingBackendReadiness> {
      return options.trainer.checkReadiness(signal);
    },

    async train(examples: readonly StudentTrainingExample[], signal: AbortSignal): Promise<StudentAdapter> {
      if (signal.aborted) throw new Error("Student training was cancelled before adapter conversion.");
      const trained = await options.trainer.train(examples, signal);
      if (!trained || !trained.manifest) {
        throw new Error("PEFT training backend must return a manifest-verified Safetensors adapter.");
      }
      const sourceManifest = validateStudentAdapterManifest(trained.manifest);
      if (sourceManifest.format !== "peft-safetensors" ||
          sourceManifest.adapterId !== trained.id ||
          trained.artifactPath !== trained.id + "/" + sourceManifest.artifact.path ||
          trained.sha256.toLowerCase() !== sourceManifest.artifact.sha256) {
        throw new Error("PEFT trainer output does not match its Safetensors compatibility manifest.");
      }
      assertStudentAdapterBaseCompatibility(sourceManifest, options.expectedBaseModel);
      if (signal.aborted) throw new Error("Student training was cancelled before GGUF conversion.");

      const localPaths = options.conversionRequestFor(trained, sourceManifest);
      const result = await convertAndImport({
        ...localPaths,
        sourceManifest,
        expectedBaseModel: options.expectedBaseModel,
      }, signal, options.store);
      if (signal.aborted) throw new Error("Student training was cancelled after GGUF import.");
      if (!result.adapter.manifest || result.adapter.manifest.format !== "gguf-lora") {
        throw new Error("GGUF conversion/import did not return a typed GGUF LoRA adapter.");
      }
      const importedManifest = validateStudentAdapterManifest(result.adapter.manifest);
      if (importedManifest.adapterId !== result.adapter.id ||
          result.adapter.artifactPath !== result.adapter.id + "/" + importedManifest.artifact.path ||
          result.adapter.sha256.toLowerCase() !== importedManifest.artifact.sha256) {
        throw new Error("Imported GGUF adapter metadata does not match its immutable manifest.");
      }
      assertStudentAdapterBaseCompatibility(importedManifest, options.expectedBaseModel);
      if (!(await options.store.verify(result.adapter))) {
        throw new Error("Imported GGUF adapter failed immutable store verification.");
      }
      return result.adapter;
    },
  };
}
