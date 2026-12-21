import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, test } from "bun:test";
import { createManagedTeacherInference } from "./managed-teacher-inference";

const directories: string[] = [];
afterEach(async () => {
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

describe("managed teacher inference", () => {
  test("routes teacher and evaluator through one sequentially swapped local model server", async () => {
    const modelDirectory = await mkdtemp(join(tmpdir(), "wicked-managed-teacher-"));
    directories.push(modelDirectory);
    await writeFile(join(modelDirectory, "code.gguf"), "model");
    await writeFile(join(modelDirectory, "judge.gguf"), "model");
    let running = false;
    const loaded: string[] = [];
    const inferred: string[] = [];
    let stopped = 0;
    const runtime = createManagedTeacherInference({
      executable: join(modelDirectory, "llama-server"),
      modelDirectory,
      port: 8123,
      contextSize: 2048,
      gpuLayers: 0,
      async fetchImpl(input, init) {
        const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
        if (url.endsWith("/health")) return new Response("", { status: running ? 200 : 503 });
        const model = (JSON.parse(init?.body as string) as { model: string }).model;
        inferred.push(model);
        return new Response(JSON.stringify({ choices: [{ message: { content: "verified lesson" } }] }), { status: 200 });
      },
      async launch({ args }) {
        loaded.push(args[args.indexOf("-m") + 1]);
        running = true;
        return {
          isAlive: () => running,
          async stop() { running = false; stopped++; },
        };
      },
    });

    const endpoint = "http://127.0.0.1:8123/v1/chat/completions";
    const send = (model: string) => runtime.fetch(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ model, messages: [{ role: "user", content: "synthetic curriculum" }] }),
    });
    const responses = await Promise.all([send("code.gguf"), send("code.gguf"), send("judge.gguf")]);
    expect(responses.every((response) => response.ok)).toBe(true);
    expect(loaded).toHaveLength(2);
    expect(inferred).toEqual(["code.gguf", "code.gguf", "judge.gguf"]);
    expect(runtime.getStatus()).toMatchObject({ running: true, modelId: "judge.gguf" });
    await runtime.close();
    expect(running).toBe(false);
    expect(stopped).toBe(2);
  });
});
