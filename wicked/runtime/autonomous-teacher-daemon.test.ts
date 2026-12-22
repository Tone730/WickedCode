import { describe, expect, test } from "bun:test";
import {
  AutonomousTeacherDaemon,
  type BackgroundTeacherState,
} from "./autonomous-teacher-daemon";

const teachers = [
  { id: "qwen-teacher", role: "code" as const, enabled: true },
  { id: "deepseek-teacher", role: "reasoning" as const, enabled: true },
];
const topics = [
  { id: "safe-retries", category: "coding-solution" as const, title: "Safe retries", prompt: "Create a synthetic lesson about safe retries." },
  { id: "test-design", category: "tooling" as const, title: "Test design", prompt: "Create a synthetic lesson about test design." },
];

describe("AutonomousTeacherDaemon", () => {
  test("runs installed teachers in the background without a user prompt", async () => {
    const taught: string[] = [];
    const saved: unknown[] = [];
    const daemon = new AutonomousTeacherDaemon({
      teachers, topics, maxLessonsPerCycle: 2,
      runtime: { async teach(id, topic) { taught.push(id + ":" + topic.id); return "A verified synthetic teaching lesson."; } },
      evaluator: { async evaluate() { return { approved: true, score: 0.95, checksPassed: true, rationale: "Passes." }; } },
      knowledge: { async save(entry) { saved.push(entry); } },
    });
    const count = await daemon.runCycle();
    expect(count).toBe(2);
    expect(taught).toEqual(["qwen-teacher:safe-retries", "deepseek-teacher:safe-retries"]);
    expect(saved).toHaveLength(2);
    expect(daemon.getStatus().completed).toBe(2);
  });

  test("retries an idle-gated cycle promptly instead of waiting the full curriculum interval", async () => {
    let gateCalls = 0;
    let taught = 0;
    const daemon = new AutonomousTeacherDaemon({
      teachers: [teachers[0]], topics, intervalMs: 60_000, idleRetryMs: 1_000,
      shouldRunTeacher: async () => ++gateCalls >= 2,
      runtime: { async teach() { taught++; return "A verified synthetic lesson."; } },
      evaluator: { async evaluate() { return { approved: true, score: 0.95, checksPassed: true, rationale: "Passes." }; } },
      knowledge: { async save() {} },
    });
    const running = daemon.start();
    const deadline = Date.now() + 3_000;
    while (taught === 0 && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 50));
    expect(gateCalls).toBeGreaterThanOrEqual(2);
    expect(taught).toBe(1);
    await daemon.stop();
    await running;
  });

  test("resume wakes a paused daemon immediately rather than waiting the full interval", async () => {
    let taught = 0;
    const daemon = new AutonomousTeacherDaemon({
      teachers: [teachers[0]], topics, intervalMs: 60_000, initiallyPaused: true,
      runtime: { async teach() { taught++; return "A verified synthetic lesson."; } },
      evaluator: { async evaluate() { return { approved: true, score: 0.95, checksPassed: true, rationale: "Passes." }; } },
      knowledge: { async save() {} },
    });
    const running = daemon.start();
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(taught).toBe(0);
    daemon.resume();
    const deadline = Date.now() + 1_000;
    while (taught === 0 && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 20));
    expect(taught).toBe(1);
    await daemon.stop();
    await running;
  });

  test("keeps an independent daily lesson allowance for every teacher", async () => {
    const taught: string[] = [];
    const daemon = new AutonomousTeacherDaemon({
      teachers, topics, maxLessonsPerTeacherPerDay: 1, maxLessonsPerCycle: 5,
      runtime: { async teach(id) { taught.push(id); return "Independent synthetic lesson."; } },
      evaluator: { async evaluate() { return { approved: true, score: 1, checksPassed: true, rationale: "Passes." }; } },
      knowledge: { async save() {} },
    });
    await daemon.runCycle();
    await daemon.runCycle();
    expect(taught).toEqual(["qwen-teacher", "deepseek-teacher"]);
    expect(daemon.getStatus().teachers).toMatchObject([
      { id: "qwen-teacher", lessonsToday: 1, dailyLimit: 1 },
      { id: "deepseek-teacher", lessonsToday: 1, dailyLimit: 1 },
    ]);
  });

  test("applies independent per-teacher daily budgets instead of one shared limit", async () => {
    const taught: string[] = [];
    const daemon = new AutonomousTeacherDaemon({
      teachers: [
        { id: "qwen-teacher", role: "code", enabled: true, dailyLimit: 1 },
        { id: "deepseek-teacher", role: "reasoning", enabled: true, dailyLimit: 2 },
      ],
      topics, maxLessonsPerCycle: 5,
      runtime: { async teach(id) { taught.push(id); return "Independent synthetic lesson."; } },
      evaluator: { async evaluate() { return { approved: true, score: 1, checksPassed: true, rationale: "Passes." }; } },
      knowledge: { async save() {} },
    });
    await daemon.runCycle();
    await daemon.runCycle();
    await daemon.runCycle();
    expect(taught).toEqual(["qwen-teacher", "deepseek-teacher", "deepseek-teacher"]);
    expect(daemon.getStatus().teachers).toMatchObject([
      { id: "qwen-teacher", lessonsToday: 1, dailyLimit: 1 },
      { id: "deepseek-teacher", lessonsToday: 2, dailyLimit: 2 },
    ]);
  });

  test("rejects unsafe or unverified lessons and does not write them to knowledge", async () => {
    let writes = 0;
    const daemon = new AutonomousTeacherDaemon({
      teachers: [teachers[0]], topics,
      runtime: { async teach() { return "api_key=supersecretcredential"; } },
      evaluator: { async evaluate() { return { approved: true, score: 1, checksPassed: true, rationale: "Should not be reached." }; } },
      knowledge: { async save() { writes++; } },
    });
    await daemon.runCycle();
    expect(writes).toBe(0);
    expect(daemon.getStatus().completed).toBe(0);
    expect(daemon.getStatus().lastError).toContain("privacy");
  });

  test("requires independent evaluation before saving lessons", async () => {
    let writes = 0;
    const daemon = new AutonomousTeacherDaemon({
      teachers: [teachers[0]], topics,
      runtime: { async teach() { return "A lesson that has not passed review."; } },
      evaluator: { async evaluate() { return { approved: false, score: 0.99, checksPassed: true, rationale: "Needs review." }; } },
      knowledge: { async save() { writes++; } },
    });
    await daemon.runCycle();
    expect(writes).toBe(0);
    expect(daemon.getStatus().rejected).toBe(1);
  });

  test("persists each teacher's independent counters and resumes after restart", async () => {
    let persisted: unknown;
    const stateStore = { async load() { return persisted; }, async save(state: BackgroundTeacherState) { persisted = state; } };
    const create = () => new AutonomousTeacherDaemon({
      teachers, topics, maxLessonsPerTeacherPerDay: 1,
      stateStore,
      runtime: { async teach() { return "A valid lesson."; } },
      evaluator: { async evaluate() { return { approved: true, score: 0.9, checksPassed: true, rationale: "Passes." }; } },
      knowledge: { async save() {} },
    });
    await create().runCycle();
    const second = create();
    await second.runCycle();
    expect(second.getStatus().teachers.every((teacher) => teacher.lessonsToday === 1)).toBe(true);
    expect((persisted as BackgroundTeacherState).completed).toBe(2);
  });

  test("advances the curriculum cursor independently for each teacher", async () => {
    const seen: string[] = [];
    const daemon = new AutonomousTeacherDaemon({
      teachers, topics, maxLessonsPerCycle: 2,
      runtime: { async teach(id, topic) { seen.push(id + ":" + topic.id); return "Valid lesson."; } },
      evaluator: { async evaluate() { return { approved: true, score: 0.9, checksPassed: true, rationale: "Passes." }; } },
      knowledge: { async save() {} },
    });
    await daemon.runCycle();
    await daemon.runCycle();
    expect(seen).toEqual([
      "qwen-teacher:safe-retries", "deepseek-teacher:safe-retries",
      "qwen-teacher:test-design", "deepseek-teacher:test-design",
    ]);
  });
  test("schedules role-targeted curriculum only to matching teachers", async () => {
    const taught: string[] = [];
    const roleTopics = [
      { id: "code-only", category: "coding-solution" as const, title: "Code", prompt: "Code lesson.", roles: ["code" as const] },
      { id: "reason-only", category: "model-evaluation" as const, title: "Reasoning", prompt: "Reasoning lesson.", roles: ["reasoning" as const] },
    ];
    const daemon = new AutonomousTeacherDaemon({
      teachers, topics: roleTopics, maxLessonsPerCycle: 2,
      runtime: { async teach(id, topic) { taught.push(id + ":" + topic.id); return "Role-specific synthetic lesson."; } },
      evaluator: { async evaluate() { return { approved: true, score: 0.9, checksPassed: true, rationale: "Passes." }; } },
      knowledge: { async save() {} },
    });
    await daemon.runCycle();
    expect(taught).toEqual(["qwen-teacher:code-only", "deepseek-teacher:reason-only"]);
  });

  test("defers teachers blocked by host resource or quiet-hours gates without consuming their budget", async () => {
    const taught: string[] = [];
    const daemon = new AutonomousTeacherDaemon({
      teachers, topics, maxLessonsPerCycle: 2,
      shouldRunTeacher: async (teacher) => teacher.id !== "qwen-teacher",
      runtime: { async teach(id) { taught.push(id); return "Approved synthetic lesson."; } },
      evaluator: { async evaluate() { return { approved: true, score: 0.95, checksPassed: true, rationale: "Passes." }; } },
      knowledge: { async save() {} },
    });
    await daemon.runCycle();
    expect(taught).toEqual(["deepseek-teacher"]);
    expect(daemon.getStatus().teachers).toMatchObject([
      { id: "qwen-teacher", lessonsToday: 0 },
      { id: "deepseek-teacher", lessonsToday: 1 },
    ]);
  });

  test("rejects empty or invalid topic role constraints", () => {
    expect(() => new AutonomousTeacherDaemon({
      teachers, topics: [{ ...topics[0], roles: [] }],
      runtime: { async teach() { return "lesson"; } },
      evaluator: { async evaluate() { return { approved: true, score: 1, checksPassed: true, rationale: "ok" }; } },
      knowledge: { async save() {} },
    })).toThrow("curriculum");
  });


  test("resets each teacher's independent daily allowance at UTC day rollover", async () => {
    let now = Date.UTC(2026, 11, 22, 23, 59);
    let taught = 0;
    const daemon = new AutonomousTeacherDaemon({
      teachers: [{ id: "qwen-teacher", role: "code", enabled: true, dailyLimit: 1 }],
      topics,
      now: () => now,
      maxLessonsPerCycle: 2,
      runtime: { async teach() { taught++; return "Valid synthetic lesson."; } },
      evaluator: { async evaluate() { return { approved: true, score: 0.95, checksPassed: true, rationale: "Passes." }; } },
      knowledge: { async save() {} },
    });
    await daemon.runCycle();
    expect(daemon.getStatus().teachers[0].lessonsToday).toBe(1);

    now += 2 * 60 * 1000;
    await daemon.runCycle();
    expect(taught).toBe(2);
    expect(daemon.getStatus().teachers[0].lessonsToday).toBe(1);
  });

});
