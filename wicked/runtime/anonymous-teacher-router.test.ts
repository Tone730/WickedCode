import { describe, expect, test } from "bun:test";
import {
  AnonymousTeacherHttpError,
  AnonymousTeacherRouter,
  BUILT_IN_TEACHER_CURRICULUM,
  type AnonymousTeacherProvider,
  type AnonymousTeacherState,
} from "./anonymous-teacher-router";

const providers: AnonymousTeacherProvider[] = [
  { id: "provider-a", name: "Provider A", baseUrl: "https://a.example/v1", models: ["a1", "a2", "a3"], minIntervalMs: 0, privacy: "synthetic only" },
  { id: "provider-b", name: "Provider B", baseUrl: "https://b.example/v1", models: ["b1"], minIntervalMs: 0, privacy: "synthetic only" },
];

function response(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers });
}

describe("Wicked730-derived anonymous teacher routing", () => {
  test("only exposes fixed built-in synthetic curriculum IDs, never arbitrary prompt input", async () => {
    const router = new AnonymousTeacherRouter({ providers, fetcher: async () => response({ choices: [{ message: { content: "lesson" } }] }) });
    await expect(router.ask("private-user-prompt" as keyof typeof BUILT_IN_TEACHER_CURRICULUM)).rejects.toThrow("Only built-in synthetic");
    await expect(router.ask("toString" as keyof typeof BUILT_IN_TEACHER_CURRICULUM)).rejects.toThrow("Only built-in synthetic");
    expect(Object.keys(BUILT_IN_TEACHER_CURRICULUM).length).toBeGreaterThan(5);
  });

  test("moves the same question to the next model after a 429, then returns the successful answer", async () => {
    const seen: string[] = [];
    let saved: unknown;
    const router = new AnonymousTeacherRouter({
      providers,
      fetcher: async (url, init) => {
        const body = JSON.parse(String(init.body));
        seen.push(body.model);
        if (body.model === "a1") return response({ error: "busy" }, 429, { "retry-after": "300" });
        return response({ model: body.model, choices: [{ message: { content: "verified teaching answer" } }] });
      },
    });
    const result = await router.ask("typescript-retries");
    expect(seen).toEqual(["a1", "a2"]);
    expect(result).toMatchObject({ providerId: "provider-a", requestedModel: "a2", servedModel: "a2", attempts: 2 });
  });

  test("honours a long Retry-After without blocking other providers", async () => {
    const seen: string[] = [];
    let saved: unknown;
    const stateStore = { async load() { return saved; }, async save(state: AnonymousTeacherState) { saved = state; } };
    const router = new AnonymousTeacherRouter({
      providers,
      stateStore,
      fetcher: async (url, init) => {
        const body = JSON.parse(String(init.body));
        seen.push(body.model);
        if (body.model === "a1") return response({}, 429, { "retry-after": "21600" });
        if (body.model === "a2" || body.model === "a3") return response({}, 429, { "retry-after": "21600" });
        return response({ choices: [{ message: { content: "fallback answer" } }] });
      },
      maxAttemptsPerQuestion: 8,
    });
    const result = await router.ask("git-recovery");
    expect(result.providerId).toBe("provider-b");
    expect(seen).toEqual(["a1", "a2", "a3", "b1"]);
    const persisted = saved as AnonymousTeacherState;
    expect(persisted.modelCooldownUntil["provider-a/a1"]).toBeGreaterThan(Date.now() + 5 * 60 * 60 * 1000);
    expect(router.getStatus().providers.find((item) => item.id === "provider-a")?.available).toBe(false);
  });

  test("persists model cursor and per-model cooldowns between router instances", async () => {
    let saved: unknown;
    const stateStore = { async load() { return saved; }, async save(state: AnonymousTeacherState) { saved = state; } };
    const first = new AnonymousTeacherRouter({
      providers,
      stateStore,
      fetcher: async (_url, init) => {
        const model = JSON.parse(String(init.body)).model;
        if (model === "a1") return response({}, 429, { "retry-after": "60" });
        return response({ choices: [{ message: { content: "answer" } }] });
      },
    });
    await first.ask("dns-diagnostics");
    const secondSeen: string[] = [];
    const second = new AnonymousTeacherRouter({
      providers,
      stateStore,
      fetcher: async (_url, init) => {
        const model = JSON.parse(String(init.body)).model;
        secondSeen.push(model);
        return response({ choices: [{ message: { content: "next-day answer" } }] });
      },
      now: () => Date.now() + 86_400_000,
    });
    await second.ask("windows-packaging");
    expect(secondSeen[0]).toBe("a3");
  });

  test("excludes the answer provider from judge priority but can use it last", async () => {
    const seen: string[] = [];
    const router = new AnonymousTeacherRouter({
      providers,
      fetcher: async (url) => {
        seen.push(url.includes("a.example") ? "provider-a" : "provider-b");
        return response({ choices: [{ message: { content: "judge answer" } }] });
      },
    });
    await router.ask("secure-tool-execution", "provider-a");
    expect(seen[0]).toBe("provider-b");
  });

  test("gives each model an independent daily quota and exposes per-model usage", async () => {
    const seen: string[] = [];
    const router = new AnonymousTeacherRouter({
      providers: [{ ...providers[0], models: ["a1", "a2"] }],
      maxRequestsPerModelPerDay: 1,
      fetcher: async (_url, init) => {
        const model = JSON.parse(String(init.body)).model;
        seen.push(model);
        return response({ choices: [{ message: { content: "answer from " + model } }] });
      },
    });
    await router.ask("python-project-quality");
    await router.ask("model-license-audit");
    expect(seen).toEqual(["a1", "a2"]);
    const modelStatus = router.getStatus().providers[0].models;
    expect(modelStatus).toMatchObject([
      { id: "a1", requestsToday: 1, dailyLimit: 1, limitReached: true },
      { id: "a2", requestsToday: 1, dailyLimit: 1, limitReached: true },
    ]);
  });


  test("allows failover to other models after one model exhausts its own daily quota", async () => {
    const seen: string[] = [];
    const router = new AnonymousTeacherRouter({
      providers: [{ ...providers[0], models: ["a1", "a2"] }],
      maxRequestsPerModelPerDay: 1,
      fetcher: async (_url, init) => {
        const model = JSON.parse(String(init.body)).model;
        seen.push(model);
        if (model === "a1") return response({ error: "busy" }, 429, { "retry-after": "60" });
        return response({ choices: [{ message: { content: "fallback answer" } }] });
      },
    });
    const answer = await router.ask("git-recovery");
    expect(answer.requestedModel).toBe("a2");
    expect(seen).toEqual(["a1", "a2"]);
    expect(router.getStatus().providers[0].models).toMatchObject([
      { id: "a1", requestsToday: 1, limitReached: true },
      { id: "a2", requestsToday: 1, limitReached: true },
    ]);
  });

  test("uses provider-specific model rotation and response model substitution metadata", async () => {
    const router = new AnonymousTeacherRouter({
      providers: [providers[1]],
      fetcher: async () => response({ model: "substituted-model", choices: [{ message: { content: "answer" } }] }),
    });
    const answer = await router.ask("model-license-audit");
    expect(answer.servedModel).toBe("substituted-model");
    expect(answer.requestedModel).toBe("b1");
  });

  test("keeps retry-after parsing available as a typed failure for adapters", () => {
    const failure = new AnonymousTeacherHttpError("rate limited", 429, 6 * 60 * 60 * 1000);
    expect(failure.retryAfterMs).toBe(21_600_000);
  });
});
