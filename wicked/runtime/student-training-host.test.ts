import { strict as assert } from "node:assert";
import { mkdtemp, mkdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import { createCatalogStudentTrainingBackend } from "./student-training-host";

const roots: string[] = [];
async function fixture() {
  const root = await mkdtemp(join(tmpdir(), "wicked-student-host-"));
  roots.push(root);
  const appData = join(root, "app-data");
  const python = join(root, "python-env");
  const worker = join(root, "worker");
  const checkpoints = join(appData, "training-checkpoints");
  const checkpoint = join(checkpoints, "qwen2.5-coder-1.5b-instruct");
  await Promise.all([
    mkdir(appData, { recursive: true }),
    mkdir(python, { recursive: true }),
    mkdir(worker, { recursive: true }),
    mkdir(checkpoint, { recursive: true }),
  ]);
  await Promise.all([
    writeFile(join(python, "python"), ""),
    writeFile(join(worker, "worker.py"), "# pinned worker"),
    writeFile(join(checkpoint, "config.json"), JSON.stringify({ model_type: "qwen2" })),
    writeFile(join(checkpoint, "model.safetensors"), "weights"),
  ]);
  return { appData, python, worker, checkpoints, checkpoint, executable: join(python, "python") };
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

describe("catalog-pinned student training host", () => {
  it("constructs fixed worker arguments and derives base identity from the catalog", async () => {
    const f = await fixture();
    const result = await createCatalogStudentTrainingBackend({
      appDataDirectory: f.appData,
      pythonEnvironmentDirectory: f.python,
      workerPackageDirectory: f.worker,
      pythonExecutable: f.executable,
      checkpointStorageDirectory: f.checkpoints,
      checkpointId: "qwen2.5-coder-1.5b-instruct",
    });
    assert.equal(result.expectedBaseModel.repository, "Qwen/Qwen2.5-Coder-1.5B-Instruct");
    assert.equal(result.expectedBaseModel.revision, "2e1fd397ee46e1388853d2af2c993145b0f1098a");
    assert.equal(result.artifactRoot, join(f.appData, "student-adapters"));
    assert.ok(result.backend);
  });

  it("rejects a checkpoint whose config model family disagrees with the catalog", async () => {
    const f = await fixture();
    await writeFile(join(f.checkpoint, "config.json"), JSON.stringify({ model_type: "llama" }));
    await assert.rejects(() => createCatalogStudentTrainingBackend({
      appDataDirectory: f.appData,
      pythonEnvironmentDirectory: f.python,
      workerPackageDirectory: f.worker,
      pythonExecutable: f.executable,
      checkpointStorageDirectory: f.checkpoints,
      checkpointId: "qwen2.5-coder-1.5b-instruct",
    }), /model_type does not match/);
  });

  it("rejects unknown checkpoint IDs before starting a process", async () => {
    const f = await fixture();
    await assert.rejects(() => createCatalogStudentTrainingBackend({
      appDataDirectory: f.appData,
      pythonEnvironmentDirectory: f.python,
      workerPackageDirectory: f.worker,
      pythonExecutable: f.executable,
      checkpointStorageDirectory: f.checkpoints,
      checkpointId: "user-supplied-model",
    }), /Unknown training checkpoint/);
  });

  it("rejects incomplete checkpoints and symlinked worker files", async () => {
    const f = await fixture();
    await rm(join(f.checkpoint, "model.safetensors"));
    await assert.rejects(() => createCatalogStudentTrainingBackend({
      appDataDirectory: f.appData,
      pythonEnvironmentDirectory: f.python,
      workerPackageDirectory: f.worker,
      pythonExecutable: f.executable,
      checkpointStorageDirectory: f.checkpoints,
      checkpointId: "qwen2.5-coder-1.5b-instruct",
    }), /checkpoint is incomplete/);

    await writeFile(join(f.checkpoint, "model.safetensors"), "weights");
    const outside = join(f.appData, "outside-worker.py");
    await writeFile(outside, "# not trusted");
    await rm(join(f.worker, "worker.py"));
    await symlink(outside, join(f.worker, "worker.py"));
    await assert.rejects(() => createCatalogStudentTrainingBackend({
      appDataDirectory: f.appData,
      pythonEnvironmentDirectory: f.python,
      workerPackageDirectory: f.worker,
      pythonExecutable: f.executable,
      checkpointStorageDirectory: f.checkpoints,
      checkpointId: "qwen2.5-coder-1.5b-instruct",
    }), /regular file, not a symlink/);
  });
});
