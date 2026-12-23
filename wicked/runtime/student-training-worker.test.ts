import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { spawn } from "node:child_process";
import { ProcessStudentTrainingBackend } from "./student-training-worker";
import type { StudentTrainingExample } from "./student-training-pipeline";

const readiness = {"backend":"unsloth-worker","device":"amd","ready":true,"availableRamMiB":65536,"requiredRamMiB":32768,"availableVramMiB":24576,"requiredVramMiB":16384};
const adapter = {"id":"student-candidate-1","artifactPath":"student-candidate-1/adapter.bin","sha256":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","createdAt":1800000000000};
const examples: StudentTrainingExample[] = [{
  id: "example-1",
  prompt: "Write a safe parser.",
  expected: "Validate the input before parsing.",
  qualityScore: 0.99,
  source: "approved-synthetic",
}];

function backend(script: string, overrides: Partial<ConstructorParameters<typeof ProcessStudentTrainingBackend>[0]> = {}) {
  return new ProcessStudentTrainingBackend({
    executable: process.execPath,
    args: ["-e", script],
    cwd: process.cwd(),
    artifactRoot: join(tmpdir(), "wicked-training-worker-test-artifacts"),
    readinessTimeoutMs: 2_000,
    trainingTimeoutMs: 2_000,
    ...overrides,
  });
}

describe("process-backed student training worker protocol", () => {
  test("probes fresh worker readiness over a separate process", async () => {
    const worker = backend(`
      let input = "";
      process.stdin.setEncoding("utf8");
      process.stdin.on("data", chunk => input += chunk);
      process.stdin.on("end", () => {
        JSON.parse(input);
        process.stdout.write(JSON.stringify({ type: "readiness", readiness: ${JSON.stringify(readiness)} }));
      });
    `);
    await expect(worker.checkReadiness(new AbortController().signal)).resolves.toEqual(readiness);
  });

  test("sends the training envelope and returns adapter metadata", async () => {
    const worker = backend(`
      let input = "";
      process.stdin.setEncoding("utf8");
      process.stdin.on("data", chunk => input += chunk);
      process.stdin.on("end", () => {
        const request = JSON.parse(input);
        if (request.protocolVersion !== 1 || request.action !== "train" || request.examples.length !== 1) process.exit(3);
        process.stdout.write(JSON.stringify({ type: "trained", adapter: ${JSON.stringify(adapter)} }));
      });
    `);
    await expect(worker.train(examples, new AbortController().signal)).resolves.toEqual(adapter);
  });

  test("forwards validated progress events from stderr without corrupting stdout", async () => {
    const progress: unknown[] = [];
    const worker = backend(`
      let input = "";
      process.stdin.setEncoding("utf8");
      process.stdin.on("data", chunk => input += chunk);
      process.stdin.on("end", () => {
        process.stderr.write("WICKED_TRAINING_PROGRESS:{\\"phase\\":\\"training\\",\\"completedSteps\\":2,\\"totalSteps\\":8,\\"message\\":\\"Training student adapter\\"}\\n");
        process.stdout.write(JSON.stringify({ type: "trained", adapter: ${JSON.stringify(adapter)} }));
      });
    `, { onProgress: value => progress.push(value) });
    await expect(worker.train(examples, new AbortController().signal)).resolves.toEqual(adapter);
    expect(progress).toEqual([{ phase: "training", completedSteps: 2, totalSteps: 8, message: "Training student adapter" }]);
  });

  test("rejects an oversized dataset before launching the worker", async () => {
    let launched = false;
    const worker = backend("process.stdout.write('{}')", {
      maximumDatasetBytes: 32,
      launch: (() => { launched = true; throw new Error("must not launch"); }) as typeof spawn,
    });
    await expect(worker.train(examples, new AbortController().signal)).rejects.toThrow("input limit");
    expect(launched).toBe(false);
  });

  test("rejects invalid worker output and non-zero exit codes", async () => {
    const malformed = backend("process.stdout.write('not-json')");
    await expect(malformed.checkReadiness(new AbortController().signal)).rejects.toThrow("valid JSON");
    const failed = backend("process.stderr.write('worker failed'); process.exit(7)");
    await expect(failed.checkReadiness(new AbortController().signal)).rejects.toThrow("code 7");
  });

  test("enforces a worker timeout and stops the process", async () => {
    const worker = backend("setInterval(() => {}, 1000)", { readinessTimeoutMs: 50 });
    await expect(worker.checkReadiness(new AbortController().signal)).rejects.toThrow("timed out");
  });

  test("stops a worker that exceeds the bounded stdout response size", async () => {
    const worker = backend('process.stdout.write("x".repeat(2 * 1024 * 1024))', {
      maximumOutputBytes: 1024,
      readinessTimeoutMs: 2_000,
    });
    await expect(worker.checkReadiness(new AbortController().signal)).rejects.toThrow("output limit");
  });

  test("rejects malformed readiness capability fields at the process boundary", async () => {
    const worker = backend(`process.stdout.write(JSON.stringify({
      type: "readiness",
      readiness: { backend: "worker", device: "mystery", ready: true,
        availableRamMiB: 1, requiredRamMiB: 1, availableVramMiB: 0, requiredVramMiB: 0 }
    }))`);
    await expect(worker.checkReadiness(new AbortController().signal)).rejects.toThrow("invalid readiness");
  });

  test("validates absolute executable, working directory and artifact root", () => {
    expect(() => backend("process.stdout.write('{}')", { executable: "python" })).toThrow("absolute path");
    expect(() => backend("process.stdout.write('{}')", { artifactRoot: "relative/artifacts" })).toThrow("absolute path");
  });
});
