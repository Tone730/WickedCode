import { randomUUID } from "node:crypto";
import { DEFAULT_BACKGROUND_TEACHER_CURRICULUM } from "./background-teacher-curriculum";
import { mkdir, open, readFile, rename, unlink } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import {
  AutonomousTeacherDaemon,
  type AutonomousTeacherDaemonOptions,
  type BackgroundTeacherEvaluation,
  type BackgroundTeacherKnowledgeSink,
  type BackgroundTeacherModel,
  type BackgroundTeacherState,
  type BackgroundTeacherStateStore,
  type BackgroundTeacherTopic,
} from "./autonomous-teacher-daemon";

export interface LocalTeacherEndpoint {
  /** A loopback-only OpenAI-compatible endpoint, for example http://127.0.0.1:8080/v1. */
  baseUrl: string;
  /** Exact model identifier accepted by this local server. */
  model: string;
}

export interface ConfiguredBackgroundTeacher extends BackgroundTeacherModel {
  endpoint: LocalTeacherEndpoint;
}

export interface BackgroundTeacherHostOptions {
  teachers: readonly ConfiguredBackgroundTeacher[];
  /** Must be a different model from every teacher so lesson review is independent. */
  evaluator: LocalTeacherEndpoint;
  topics?: readonly BackgroundTeacherTopic[];
  statePath: string;
  knowledgePath: string;
  intervalMs?: number;
  maxLessonsPerTeacherPerDay?: number;
  maxLessonsPerCycle?: number;
  minQualityScore?: number;
  fetchImpl?: typeof fetch;
  now?: () => number;
  onStatus?: AutonomousTeacherDaemonOptions["onStatus"];
  /** Host gate for quiet hours, memory pressure, thermal limits, and foreground priority. */
  shouldRunTeacher?: AutonomousTeacherDaemonOptions["shouldRunTeacher"];
  paused?: boolean;
}

function assertLoopbackEndpoint(endpoint: LocalTeacherEndpoint, label: string): URL {
  if (!endpoint || typeof endpoint.baseUrl !== "string" || typeof endpoint.model !== "string" || !endpoint.model.trim()) {
    throw new Error(label + " endpoint requires a base URL and model identifier.");
  }
  let url: URL;
  try {
    url = new URL(endpoint.baseUrl);
  } catch {
    throw new Error(label + " endpoint URL is invalid.");
  }
  const host = url.hostname.toLowerCase();
  if (url.protocol !== "http:" || !["localhost", "127.0.0.1", "[::1]"].includes(host) ||
      url.username || url.password || url.search || url.hash) {
    throw new Error(label + " endpoint must be an unauthenticated HTTP loopback URL.");
  }
  return url;
}

function completionUrl(endpoint: LocalTeacherEndpoint, label: string): string {
  const base = assertLoopbackEndpoint(endpoint, label);
  const path = base.pathname.replace(/\/+$/, "") || "/v1";
  if (path !== "/v1") throw new Error(label + " endpoint path must be empty or /v1.");
  base.pathname = path + "/chat/completions";
  return base.toString();
}

interface ChatCompletionResponse {
  choices?: Array<{ message?: { content?: unknown } }>;
  error?: { message?: string };
}

async function complete(
  endpoint: LocalTeacherEndpoint,
  messages: Array<{ role: "system" | "user"; content: string }>,
  signal: AbortSignal,
  fetchImpl: typeof fetch,
  label: string,
): Promise<string> {
  const response = await fetchImpl(completionUrl(endpoint, label), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      model: endpoint.model,
      messages,
      temperature: 0.2,
      max_tokens: 1600,
      stream: false,
    }),
    signal,
  });
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 400);
    throw new Error(label + " local model returned HTTP " + response.status + (detail ? ": " + detail : "."));
  }
  const payload = await response.json() as ChatCompletionResponse;
  const content = payload.choices?.[0]?.message?.content;
  if (typeof content !== "string" || !content.trim()) {
    throw new Error(label + " local model returned no text content.");
  }
  return content.trim();
}

function roleInstructions(role: BackgroundTeacherModel["role"]): string {
  switch (role) {
    case "code": return "You are the coding teacher. Teach accurate, maintainable programming, debugging, tests, secure defaults, and practical software engineering.";
    case "reasoning": return "You are the reasoning teacher. Teach careful decomposition, explicit assumptions, verification, and calibrated conclusions. Never invent evidence.";
    case "vision": return "You are the vision teacher. Teach image understanding, visual QA, OCR limitations, multimodal workflows, and when visual evidence is insufficient. This text-only lesson task contains no image.";
    case "general": return "You are the generalist teacher. Teach useful, clear, factual knowledge across documentation, workflows, tools, and technical communication.";
  }
}

function parseEvaluation(raw: string): BackgroundTeacherEvaluation {
  const candidate = raw.match(/\{[\s\S]*\}/)?.[0];
  if (!candidate) throw new Error("Independent evaluator did not return a JSON decision.");
  let value: unknown;
  try { value = JSON.parse(candidate); } catch { throw new Error("Independent evaluator returned invalid JSON."); }
  if (!value || typeof value !== "object") throw new Error("Independent evaluator returned an invalid decision.");
  const item = value as Record<string, unknown>;
  if (typeof item.approved !== "boolean" || typeof item.checksPassed !== "boolean" ||
      typeof item.score !== "number" || !Number.isFinite(item.score) ||
      typeof item.rationale !== "string") {
    throw new Error("Independent evaluator decision is missing required fields.");
  }
  return {
    approved: item.approved,
    checksPassed: item.checksPassed,
    score: item.score,
    rationale: item.rationale.slice(0, 500),
  };
}

function createStateStore(path: string): BackgroundTeacherStateStore {
  const target = resolve(path);
  return {
    async load(): Promise<unknown> {
      try { return JSON.parse(await readFile(target, "utf8")) as unknown; }
      catch (error) {
        if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return undefined;
        throw error;
      }
    },
    async save(state: BackgroundTeacherState): Promise<void> {
      await mkdir(dirname(target), { recursive: true, mode: 0o700 });
      const temporary = target + "." + randomUUID() + ".tmp";
      let handle: Awaited<ReturnType<typeof open>> | undefined;
      try {
        handle = await open(temporary, "wx", 0o600);
        await handle.writeFile(JSON.stringify(state), "utf8");
        await handle.sync();
        await handle.close();
        handle = undefined;
        await rename(temporary, target);
      } catch (error) {
        if (handle) await handle.close().catch(() => undefined);
        await unlink(temporary).catch(() => undefined);
        throw error;
      }
    },
  };
}

function createKnowledgeSink(path: string): BackgroundTeacherKnowledgeSink {
  const target = resolve(path);
  let queue: Promise<void> = Promise.resolve();
  return {
    async save(entry): Promise<void> {
      const operation = queue.then(async () => {
        await mkdir(dirname(target), { recursive: true, mode: 0o700 });
        const handle = await open(target, "a", 0o600);
        try {
          await handle.writeFile(JSON.stringify(entry) + "\n", "utf8");
          await handle.sync();
        } finally {
          await handle.close();
        }
      });
      queue = operation.catch(() => undefined);
      await operation;
    },
  };
}

/**
 * Composes the daemon with local-only OpenAI-compatible teacher and judge
 * endpoints plus durable state/knowledge files. It never forwards user chats,
 * workspace files, credentials, or terminal output to a teacher endpoint.
 */
export function createLocalBackgroundTeacherHost(options: BackgroundTeacherHostOptions): AutonomousTeacherDaemon {
  const fetchImpl = options.fetchImpl ?? fetch;
  const teacherIds = new Set<string>();
  for (const teacher of options.teachers) {
    completionUrl(teacher.endpoint, "Teacher");
    if (teacher.endpoint.model === options.evaluator.model) {
      throw new Error("The evaluator must use a model distinct from every teacher.");
    }
    if (teacherIds.has(teacher.id)) throw new Error("Background teacher IDs must be unique.");
    teacherIds.add(teacher.id);
  }
  completionUrl(options.evaluator, "Evaluator");
  if (options.teachers.length === 0) throw new Error("At least one local background teacher is required.");

  return new AutonomousTeacherDaemon({
    teachers: options.teachers.map(({ id, role, enabled, dailyLimit }) => ({ id, role, enabled, dailyLimit })),
    topics: options.topics ?? DEFAULT_BACKGROUND_TEACHER_CURRICULUM,
    stateStore: createStateStore(options.statePath),
    knowledge: createKnowledgeSink(options.knowledgePath),
    runtime: {
      async teach(modelId, topic, signal) {
        const teacher = options.teachers.find((item) => item.id === modelId);
        if (!teacher) throw new Error("Background teacher is not configured.");
        return complete(teacher.endpoint, [
          { role: "system", content: roleInstructions(teacher.role) + " Produce one self-contained synthetic lesson. Do not request or include personal data, secrets, or real user content." },
          { role: "user", content: topic.prompt },
        ], signal, fetchImpl, "Teacher " + teacher.id);
      },
    },
    evaluator: {
      async evaluate(topic, lesson, signal) {
        const raw = await complete(options.evaluator, [
          { role: "system", content: "You are an independent quality evaluator. Return only JSON with keys approved (boolean), checksPassed (boolean), score (0..1), rationale (string). Reject incorrect, unsupported, unsafe, privacy-invasive, or low-value content. Do not reward verbosity." },
          { role: "user", content: "Evaluate this synthetic lesson.\nTopic: " + topic.title + "\nLesson:\n" + lesson },
        ], signal, fetchImpl, "Evaluator");
        return parseEvaluation(raw);
      },
    },
    now: options.now,
    intervalMs: options.intervalMs,
    maxLessonsPerTeacherPerDay: options.maxLessonsPerTeacherPerDay,
    maxLessonsPerCycle: options.maxLessonsPerCycle,
    minQualityScore: options.minQualityScore,
    onStatus: options.onStatus,
    shouldRunTeacher: options.shouldRunTeacher,
    initiallyPaused: options.paused,
  });
}
