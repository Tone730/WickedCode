/**
 * Continuous autonomous teacher loop.
 *
 * Host code starts this daemon while the app is idle. It uses installed teacher
 * models against a built-in synthetic curriculum, evaluates each lesson, and
 * writes approved knowledge to an injected local sink. Optional model training
 * is a separate adapter; producing lessons alone never mutates model weights.
 */

export interface BackgroundTeacherModel {
  id: string;
  role: "code" | "reasoning" | "vision" | "general";
  enabled: boolean;
  /** Optional independent per-teacher daily lesson cap. */
  dailyLimit?: number;
}

export interface BackgroundTeacherRuntime {
  teach(modelId: string, topic: BackgroundTeacherTopic, signal: AbortSignal): Promise<string>;
}

export interface BackgroundTeacherTopic {
  id: string;
  category: "coding-solution" | "debugging" | "tooling" | "documentation" | "workflow" | "model-evaluation" | "general";
  title: string;
  prompt: string;
  /** When present, this topic is scheduled only for matching specialist teachers. */
  roles?: BackgroundTeacherModel["role"][];
}

export interface BackgroundTeacherEvaluation {
  approved: boolean;
  score: number;
  checksPassed: boolean;
  rationale: string;
}

export interface BackgroundTeacherEvaluator {
  evaluate(topic: BackgroundTeacherTopic, lesson: string, signal: AbortSignal): Promise<BackgroundTeacherEvaluation>;
}

export interface BackgroundTeacherKnowledgeSink {
  save(entry: {
    id: string;
    teacherModelId: string;
    topicId: string;
    category: BackgroundTeacherTopic["category"];
    title: string;
    content: string;
    qualityScore: number;
    createdAt: number;
  }): Promise<void>;
}

export interface BackgroundTeacherStateStore {
  load(): Promise<unknown>;
  save(state: BackgroundTeacherState): Promise<void>;
}

export interface BackgroundTeacherState {
  version: 1;
  cursorByTeacher: Record<string, number>;
  dailyLessonsByTeacher: Record<string, number>;
  day: string;
  completed: number;
  rejected: number;
  lastRunAt: number;
  lastError?: string;
}

export interface AutonomousTeacherDaemonOptions {
  teachers: readonly BackgroundTeacherModel[];
  topics: readonly BackgroundTeacherTopic[];
  runtime: BackgroundTeacherRuntime;
  evaluator: BackgroundTeacherEvaluator;
  knowledge: BackgroundTeacherKnowledgeSink;
  stateStore?: BackgroundTeacherStateStore;
  now?: () => number;
  intervalMs?: number;
  maxLessonsPerTeacherPerDay?: number;
  maxLessonsPerCycle?: number;
  minQualityScore?: number;
  onStatus?: (status: AutonomousTeacherStatus) => void;
  /** Host gate for quiet hours, memory pressure, thermal limits, and foreground priority. */
  shouldRunTeacher?: (teacher: BackgroundTeacherModel) => boolean | Promise<boolean>;
  initiallyPaused?: boolean;
  /** Recheck idle/resource gates sooner than the full curriculum interval after a deferred cycle. */
  idleRetryMs?: number;
}

export interface AutonomousTeacherStatus {
  running: boolean;
  paused: boolean;
  completed: number;
  rejected: number;
  lastRunAt: number;
  lastError?: string;
  teachers: Array<{ id: string; role: BackgroundTeacherModel["role"]; lessonsToday: number; dailyLimit: number }>;
}

function emptyState(day: string): BackgroundTeacherState {
  return { version: 1, cursorByTeacher: {}, dailyLessonsByTeacher: {}, day, completed: 0, rejected: 0, lastRunAt: 0 };
}

function restoreState(value: unknown, day: string): BackgroundTeacherState {
  if (!value || typeof value !== "object" || (value as Record<string, unknown>).version !== 1) return emptyState(day);
  const v = value as Record<string, unknown>;
  const numericMap = (raw: unknown): Record<string, number> => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    return Object.fromEntries(Object.entries(raw).filter(([, n]) => typeof n === "number" && Number.isFinite(n) && n >= 0)) as Record<string, number>;
  };
  return {
    version: 1,
    cursorByTeacher: numericMap(v.cursorByTeacher),
    dailyLessonsByTeacher: v.day === day ? numericMap(v.dailyLessonsByTeacher) : {},
    day,
    completed: typeof v.completed === "number" && v.completed >= 0 ? v.completed : 0,
    rejected: typeof v.rejected === "number" && v.rejected >= 0 ? v.rejected : 0,
    lastRunAt: typeof v.lastRunAt === "number" && v.lastRunAt >= 0 ? v.lastRunAt : 0,
    ...(typeof v.lastError === "string" ? { lastError: v.lastError.slice(0, 500) } : {}),
  };
}

function safeLessonText(value: string): boolean {
  if (!value.trim() || value.length > 16_000) return false;
  return ![
    /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/i,
    /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/,
    /\bsk-[A-Za-z0-9_-]{16,}\b/,
    /\b(?:api[_-]?key|private[_-]?key|access[_-]?token|password|passwd|client[_-]?secret)\s*[:=]\s*[^\s]{8,}/i,
    /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i,
    /(?:[A-Z]:\\Users\\|\/Users\/)[^\\/\s]+/i,
  ].some((pattern) => pattern.test(value));
}

/**
 * A lifecycle-managed worker. start() runs until stop()/pause(); the host should
 * start it on app launch and keep it alive during idle time. Each teacher has an
 * independent daily lesson budget and round-robin topic cursor.
 */
export class AutonomousTeacherDaemon {
  private state: BackgroundTeacherState;
  private controller?: AbortController;
  private loop?: Promise<void>;
  private wakeLoop?: () => void;
  private paused = false;
  private loaded = false;
  private readonly now: () => number;
  private readonly intervalMs: number;
  private readonly idleRetryMs: number;
  private readonly dailyLimit: number;
  private readonly cycleLimit: number;
  private readonly minQuality: number;

  constructor(private readonly options: AutonomousTeacherDaemonOptions) {
    if (!options.teachers.length || !options.topics.length) throw new Error("At least one teacher and one curriculum topic are required.");
    const ids = new Set<string>();
    for (const teacher of options.teachers) {
      if (!/^[a-z0-9][a-z0-9._/-]{0,127}$/i.test(teacher.id) || ids.has(teacher.id)) throw new Error("Teacher model IDs must be unique and valid.");
      if (teacher.dailyLimit !== undefined && (!Number.isInteger(teacher.dailyLimit) || teacher.dailyLimit < 0 || teacher.dailyLimit > 96)) throw new Error("Teacher daily limits must be integers from 0 to 96.");
      ids.add(teacher.id);
    }
    const topicIds = new Set<string>();
    for (const topic of options.topics) {
      if (!/^[a-z0-9][a-z0-9-]{0,127}$/.test(topic.id) || topicIds.has(topic.id) || !topic.title.trim() || !topic.prompt.trim() ||
          (topic.roles !== undefined && (!Array.isArray(topic.roles) || topic.roles.length === 0 || topic.roles.some((role) => !["code", "reasoning", "vision", "general"].includes(role)) || new Set(topic.roles).size !== topic.roles.length))) {
        throw new Error("Background teacher curriculum is invalid.");
      }
      topicIds.add(topic.id);
    }
    this.paused = options.initiallyPaused ?? false;
    this.now = options.now ?? Date.now;
    this.intervalMs = Math.max(5_000, options.intervalMs ?? 15 * 60_000);
    this.idleRetryMs = Math.max(1_000, Math.min(this.intervalMs, options.idleRetryMs ?? 60_000));
    this.dailyLimit = Math.max(1, options.maxLessonsPerTeacherPerDay ?? 24);
    this.cycleLimit = Math.max(1, options.maxLessonsPerCycle ?? 3);
    this.minQuality = Math.min(1, Math.max(0, options.minQualityScore ?? 0.8));
    this.state = emptyState(this.day());
  }

  private day(): string { return new Date(this.now()).toISOString().slice(0, 10); }

  private async ensureLoaded(): Promise<void> {
    if (this.loaded) return;
    this.state = restoreState(await this.options.stateStore?.load(), this.day());
    this.loaded = true;
  }

  private async persist(): Promise<void> { await this.options.stateStore?.save(structuredClone(this.state)); }

  private status(running = Boolean(this.loop)): AutonomousTeacherStatus {
    return {
      running,
      paused: this.paused,
      completed: this.state.completed,
      rejected: this.state.rejected,
      lastRunAt: this.state.lastRunAt,
      ...(this.state.lastError ? { lastError: this.state.lastError } : {}),
      teachers: this.options.teachers.map((teacher) => ({
        id: teacher.id,
        role: teacher.role,
        lessonsToday: this.state.dailyLessonsByTeacher[teacher.id] ?? 0,
        dailyLimit: teacher.dailyLimit ?? this.dailyLimit,
      })),
    };
  }

  getStatus(): AutonomousTeacherStatus { return this.status(); }

  async runCycle(signal?: AbortSignal): Promise<number> {
    await this.ensureLoaded();
    if (this.state.day !== this.day()) {
      this.state.day = this.day();
      this.state.dailyLessonsByTeacher = {};
    }
    let processed = 0;
    const teachers = this.options.teachers.filter((teacher) => teacher.enabled);
    if (!teachers.length) return 0;

    for (const teacher of teachers) {
      if (processed >= this.cycleLimit || signal?.aborted) break;
      const used = this.state.dailyLessonsByTeacher[teacher.id] ?? 0;
      if (used >= (teacher.dailyLimit ?? this.dailyLimit)) continue;
      if (this.options.shouldRunTeacher) {
        try {
          if (!(await this.options.shouldRunTeacher(teacher))) continue;
        } catch (error) {
          this.state.lastError = error instanceof Error ? error.message.slice(0, 500) : "Background teacher resource gate failed.";
          await this.persist();
          this.options.onStatus?.(this.status());
          continue;
        }
      }
      if (signal?.aborted) break;
      const curriculum = this.options.topics.filter((item) => !item.roles?.length || item.roles.includes(teacher.role));
      if (curriculum.length === 0) continue;
      const cursor = this.state.cursorByTeacher[teacher.id] ?? 0;
      const topic = curriculum[cursor % curriculum.length];
      this.state.cursorByTeacher[teacher.id] = (cursor + 1) % curriculum.length;
      this.state.dailyLessonsByTeacher[teacher.id] = used + 1;
      this.state.lastRunAt = this.now();
      await this.persist();

      try {
        const lesson = await this.options.runtime.teach(teacher.id, topic, signal ?? new AbortController().signal);
        if (signal?.aborted) break;
        if (!safeLessonText(lesson)) throw new Error("Teacher output failed privacy, size, or empty-content checks.");
        const evaluation = await this.options.evaluator.evaluate(topic, lesson, signal ?? new AbortController().signal);
        if (signal?.aborted) break;
        if (!Number.isFinite(evaluation.score) || evaluation.score < 0 || evaluation.score > 1) {
          throw new Error("Teacher evaluation returned an invalid quality score.");
        }
        if (evaluation.approved && evaluation.checksPassed && evaluation.score >= this.minQuality) {
          await this.options.knowledge.save({
            id: "background-" + teacher.id.replace(/[^a-z0-9-]/gi, "-") + "-" + topic.id + "-" + this.now(),
            teacherModelId: teacher.id,
            topicId: topic.id,
            category: topic.category,
            title: topic.title,
            content: lesson.trim(),
            qualityScore: evaluation.score,
            createdAt: this.now(),
          });
          this.state.completed++;
        } else {
          this.state.rejected++;
        }
        this.state.lastError = "";
        processed++;
      } catch (error) {
        if (signal?.aborted) break;
        this.state.lastError = error instanceof Error ? error.message.slice(0, 500) : "Background teacher cycle failed.";
      }
      await this.persist();
      this.options.onStatus?.(this.status());
    }
    return processed;
  }

  async start(): Promise<void> {
    if (this.loop) return this.loop;
    this.controller = new AbortController();
    const signal = this.controller.signal;
    this.loop = (async () => {
      await this.ensureLoaded();
      while (!signal.aborted) {
        let processed = 0;
        if (!this.paused) {
          try {
            processed = await this.runCycle(signal);
          } catch (error) {
            this.state.lastError = error instanceof Error ? error.message.slice(0, 500) : "Background teacher cycle failed.";
            await this.persist().catch(() => undefined);
            this.options.onStatus?.(this.status());
          }
        }
        if (signal.aborted) break;
        const delay = this.paused ? this.intervalMs : processed === 0 ? this.idleRetryMs : this.intervalMs;
        await new Promise<void>((resolve) => {
          let settled = false;
          let timer: ReturnType<typeof setTimeout>;
          const finish = () => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            signal.removeEventListener("abort", finish);
            if (this.wakeLoop === finish) this.wakeLoop = undefined;
            resolve();
          };
          timer = setTimeout(finish, delay);
          this.wakeLoop = finish;
          signal.addEventListener("abort", finish, { once: true });
        });
      }
    })().finally(() => {
      this.loop = undefined;
      this.controller = undefined;
      this.options.onStatus?.(this.status(false));
    });
    this.options.onStatus?.(this.status(true));
    return this.loop;
  }

  pause(): void {
    this.paused = true;
    this.wakeLoop?.();
    this.options.onStatus?.(this.status());
  }
  resume(): void {
    this.paused = false;
    this.wakeLoop?.();
    this.options.onStatus?.(this.status());
  }
  async stop(): Promise<void> {
    this.controller?.abort();
    await this.loop;
  }
}
