import {
  runStudentTraining,
  type StudentTrainingOptions,
  type StudentTrainingResult,
} from "./student-training-pipeline";
import type { StudentLlamaServerManager } from "./student-llama-server-manager";

/**
 * Runs the consent/readiness/held-out benchmark promotion pipeline, then loads
 * the newly promoted GGUF adapter in the managed student server. If inference
 * activation fails, both the durable active pointer and server are restored.
 *
 * The training backend must return an already imported, manifest-verified GGUF
 * candidate. PEFT/Safetensors conversion remains a separate explicit stage.
 */
export async function runStudentTrainingWithInference(
  options: StudentTrainingOptions,
  inference: Pick<StudentLlamaServerManager, "activateAdapter">,
  signal = new AbortController().signal,
): Promise<StudentTrainingResult> {
  const previous = await options.adapters.getActive();
  const result = await runStudentTraining(options, signal);
  if (result.status !== "promoted") return result;
  if (signal.aborted) {
    await options.adapters.restore(previous);
    await inference.activateAdapter(previous);
    throw new Error("Student training was cancelled before inference activation; previous adapter restored.");
  }
  try {
    await inference.activateAdapter(result.adapter, signal);
    return result;
  } catch (activationError) {
    try {
      await options.adapters.restore(previous);
      await inference.activateAdapter(previous);
    } catch (rollbackError) {
      throw new Error(
        "Student adapter inference activation failed and rollback was incomplete. Activation: " +
        String(activationError).slice(0, 300) + "; rollback: " + String(rollbackError).slice(0, 300),
      );
    }
    throw activationError;
  }
}
