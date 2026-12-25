import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createCatalogStudentTrainingSession } from "./student-training-session";
import type { PersistentStudentAdapterStore } from "./student-adapter-store";

test("catalog training session composes the worker lifecycle but remains disabled without opt-in", async () => {
  const root = await mkdtemp(join(tmpdir(), "wicked-student-session-"));
  try {
    const appData = join(root, "app-data");
    const python = join(root, "python");
    const worker = join(root, "worker");
    const checkpoints = join(appData, "checkpoints");
    const checkpoint = join(checkpoints, "qwen2.5-coder-1.5b-instruct");
    await Promise.all([
      mkdir(appData, { recursive: true }),
      mkdir(python, { recursive: true }),
      mkdir(worker, { recursive: true }),
      mkdir(checkpoint, { recursive: true }),
    ]);
    await Promise.all([
      writeFile(join(python, "python.exe"), "test interpreter"),
      writeFile(join(worker, "worker.py"), "# test worker"),
      writeFile(join(checkpoint, "config.json"), JSON.stringify({ model_type: "qwen2" })),
      writeFile(join(checkpoint, "model.safetensors"), "test weights"),
    ]);

    const store = {
      async getActive() { return null; },
    } as unknown as PersistentStudentAdapterStore;
    const session = await createCatalogStudentTrainingSession({
      appDataDirectory: appData,
      pythonEnvironmentDirectory: python,
      workerPackageDirectory: worker,
      pythonExecutable: join(python, "python.exe"),
      checkpointStorageDirectory: checkpoints,
      checkpointId: "qwen2.5-coder-1.5b-instruct",
      store,
      benchmark: { async evaluate() { throw new Error("benchmark must not run without opt-in"); } },
      inference: { async activateAdapter() { throw new Error("inference must not activate without opt-in"); } },
      conversionRequestFor() { return {} as never; },
    });

    const result = await session.run({ enabled: false, examples: [] });
    assert.equal(result.status, "disabled");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
