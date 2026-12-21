import {
  createSerializedLocalModelFetch,
  type SerializedLocalModelFetch,
} from "./serialized-local-model-fetch";
import {
  createTeacherLlamaServerManager,
  type TeacherLlamaServerOptions,
  type TeacherLlamaServerStatus,
} from "./teacher-llama-server-manager";

/**
 * Combines a single-model llama-server supervisor with the serialized fetch
 * adapter expected by the local teacher host. The evaluator and specialists
 * share one server and are loaded one at a time.
 */
export function createManagedTeacherInference(options: TeacherLlamaServerOptions): {
  fetch: typeof fetch;
  getStatus(): TeacherLlamaServerStatus;
  close(): Promise<void>;
} {
  const manager = createTeacherLlamaServerManager(options);
  const serialized: SerializedLocalModelFetch = createSerializedLocalModelFetch({
    baseUrl: "http://127.0.0.1:" + options.port + "/v1",
    activateModel: (modelId, signal) => manager.activateModel(modelId, signal),
    deactivateModel: () => manager.deactivateModel(),
    fetchImpl: options.fetchImpl,
    validateModelId: (modelId) => modelId.length <= 192 &&
      !modelId.includes("/") && !modelId.includes("\\") &&
      modelId.toLowerCase().endsWith(".gguf"),
  });
  let closePromise: Promise<void> | undefined;
  return {
    fetch: serialized.fetch,
    getStatus: () => manager.getStatus(),
    close() {
      if (!closePromise) {
        closePromise = serialized.close().finally(() => manager.close());
      }
      return closePromise;
    },
  };
}
