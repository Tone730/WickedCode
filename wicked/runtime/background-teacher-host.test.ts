import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, test } from "bun:test";
import { createLocalBackgroundTeacherHost } from "./background-teacher-host";

const directories: string[] = [];
const topic = {
  id: "safe-retries",
  category: "coding-solution" as const,
  title: "Safe retries",
  prompt: "Create a synthetic lesson about safe retries.",
};
const teacher = {
  id: "code-teacher",
  role: "code" as const,
  enabled: true,
  endpoint: { baseUrl: "http://127.0.0.1:8080/v1", model: "local-code" },
};
const evaluator = { baseUrl: "http://localhost:8081/v1", model: "local-judge" };

async function temporaryDirectory(): Promise<string> {
  const path = await mkdtemp(join(tmpdir(), "wicked-teachers-"));
  directories.push(path);
  return path;
}

afterEach(async () => {
  await Promise.all(directories.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

describe("local background teacher host", () => {
  test("rejects remote, HTTPS, credentialed, and non-v1 endpoints", () => {
    const base = {
      teachers: [teacher],
      evaluator,
      topics: [topic],
      statePath: "/tmp/teacher-state.json",
      knowledgePath: "/tmp/teacher-knowledge.jsonl",
    };
    expect(() => createLocalBackgroundTeacherHost({
      ...base,
      teachers: [{ ...teacher, endpoint: { baseUrl: "https://example.com/v1", model: "remote" } }],
    })).toThrow("loopback");
    expect(() => createLocalBackgroundTeacherHost({
      ...base,
      teachers: [{ ...teacher, endpoint: { baseUrl: "http://user:pass@127.0.0.1:8080/v1", model: "local" } }],
    })).toThrow("loopback");
    expect(() => createLocalBackgroundTeacherHost({
      ...base,
      teachers: [{ ...teacher, endpoint: { baseUrl: "http://127.0.0.1:8080/custom", model: "local" } }],
    })).toThrow("/v1");
  });

  test("requires an independent evaluator model", () => {
    expect(() => createLocalBackgroundTeacherHost({
      teachers: [teacher],
      evaluator: { ...evaluator, model: teacher.endpoint.model },
      topics: [topic],
      statePath: "/tmp/teacher-state.json",
      knowledgePath: "/tmp/teacher-knowledge.jsonl",
    })).toThrow("distinct");
  });

  test("teaches and evaluates through loopback endpoints, then persists approved knowledge", async () => {
    const directory = await temporaryDirectory();
    const calls: Array<{ url: string; body: Record<string, unknown>; headers: Headers }> = [];
    const fetchImpl: typeof fetch = async (input, init) => {
      const url = String(input);
      const headers = new Headers(init?.headers);
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      calls.push({ url, body, headers });
      const content = calls.length === 1
        ? "A retry policy should use bounded exponential backoff and jitter."
        : JSON.stringify({ approved: true, checksPassed: true, score: 0.96, rationale: "Accurate and actionable." });
      return new Response(JSON.stringify({ choices: [{ message: { content } }] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    };
    const daemon = createLocalBackgroundTeacherHost({
      teachers: [teacher],
      evaluator,
      topics: [topic],
      statePath: join(directory, "state", "teachers.json"),
      knowledgePath: join(directory, "knowledge", "lessons.jsonl"),
      fetchImpl,
      maxLessonsPerTeacherPerDay: 2,
    });

    expect(await daemon.runCycle()).toBe(1);
    expect(daemon.getStatus().completed).toBe(1);
    expect(calls.map((call) => call.url)).toEqual([
      "http://127.0.0.1:8080/v1/chat/completions",
      "http://localhost:8081/v1/chat/completions",
    ]);
    expect(calls.map((call) => call.body.model)).toEqual(["local-code", "local-judge"]);
    expect(calls.every((call) => !call.headers.has("authorization"))).toBe(true);

    const saved = await readFile(join(directory, "knowledge", "lessons.jsonl"), "utf8");
    expect(JSON.parse(saved.trim())).toMatchObject({
      teacherModelId: "code-teacher",
      topicId: "safe-retries",
      qualityScore: 0.96,
    });
    const state = JSON.parse(await readFile(join(directory, "state", "teachers.json"), "utf8"));
    expect(state.dailyLessonsByTeacher["code-teacher"]).toBe(1);
    expect(state.completed).toBe(1);
  });

  test("does not persist lessons when the independent judge rejects them", async () => {
    const directory = await temporaryDirectory();
    const fetchImpl: typeof fetch = async (_input, init) => {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      const content = body.model === "local-code"
        ? "An unverified lesson."
        : JSON.stringify({ approved: false, checksPassed: false, score: 0.2, rationale: "Not sufficiently supported." });
      return new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 });
    };
    const daemon = createLocalBackgroundTeacherHost({
      teachers: [teacher],
      evaluator,
      topics: [topic],
      statePath: join(directory, "state.json"),
      knowledgePath: join(directory, "lessons.jsonl"),
      fetchImpl,
    });
    await daemon.runCycle();
    expect(daemon.getStatus().rejected).toBe(1);
    await expect(readFile(join(directory, "lessons.jsonl"), "utf8")).rejects.toThrow();
  });
});
