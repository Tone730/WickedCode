import {
  validateAgentObservationMemory,
  type AgentObservation,
  type AgentObservationLimits,
  type AgentObservationMemory,
} from "./agent-observations";

export interface AgentObservationKeyValueStorage {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<void>;
}

interface AgentObservationStoreDocument {
  version: 1;
  sessions: AgentObservationMemory[];
}

export interface AgentObservationStoreOptions {
  storage: AgentObservationKeyValueStorage;
  namespace: string;
  limits?: AgentObservationLimits;
  now?: () => number;
}

const MAX_SESSIONS = 500;
function validNamespace(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= 256;
}

function parseDocument(value: unknown, limits?: AgentObservationLimits): AgentObservationStoreDocument {
  if (value === undefined || value === null) return { version: 1, sessions: [] };
  if (!value || typeof value !== "object") throw new Error("Agent observation store data is invalid.");
  const item = value as Record<string, unknown>;
  if (item.version !== 1 || !Array.isArray(item.sessions) ||
      item.sessions.length > MAX_SESSIONS) {
    throw new Error("Agent observation store has an unsupported version or invalid session list.");
  }
  const sessions = item.sessions.map((session) => validateAgentObservationMemory(session, limits));
  const ids = new Set<string>();
  for (const session of sessions) {
    if (ids.has(session.sessionId)) throw new Error("Agent observation store contains duplicate session IDs.");
    ids.add(session.sessionId);
  }
  return { version: 1, sessions };
}

/** Namespaced persistence adapter; encryption and physical storage are host responsibilities. */
export class WickedAgentObservationStore {
  private readonly key: string;
  private readonly now: () => number;
  private queue: Promise<void> = Promise.resolve();

  constructor(private readonly options: AgentObservationStoreOptions) {
    if (!validNamespace(options.namespace)) throw new Error("A stable observation storage namespace is required.");
    this.key = "wicked.agent-observations.v1." + options.namespace;
    this.now = options.now ?? Date.now;
  }

  private async mutate<T>(operation: (document: AgentObservationStoreDocument) => T): Promise<T> {
    let resolve!: (value: T) => void;
    let reject!: (reason: unknown) => void;
    const result = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
    this.queue = this.queue.then(async () => {
      try {
        const document = parseDocument(await this.options.storage.get(this.key), this.options.limits);
        const value = operation(document);
        await this.options.storage.set(this.key, document);
        resolve(value);
      } catch (error) {
        reject(error);
      }
    });
    await result;
    return result;
  }

  private async read(): Promise<AgentObservationStoreDocument> {
    await this.queue;
    return parseDocument(await this.options.storage.get(this.key), this.options.limits);
  }

  async get(sessionId: string): Promise<AgentObservationMemory | undefined> {
    if (!validNamespace(sessionId)) throw new Error("A session ID is required.");
    const document = await this.read();
    const memory = document.sessions.find((item) => item.sessionId === sessionId);
    return memory ? structuredClone(memory) : undefined;
  }

  async save(memory: AgentObservationMemory): Promise<AgentObservationMemory> {
    const validated = validateAgentObservationMemory(memory, this.options.limits);
    return this.mutate((document) => {
      const index = document.sessions.findIndex((item) => item.sessionId === validated.sessionId);
      if (index < 0 && document.sessions.length >= MAX_SESSIONS) {
        throw new Error("Observation session limit reached; clear an old session first.");
      }
      const saved = { ...validated, updatedAt: this.now() };
      if (index < 0) document.sessions.push(saved);
      else document.sessions[index] = saved;
      return structuredClone(saved);
    });
  }

  async append(sessionId: string, observations: readonly AgentObservation[]): Promise<AgentObservationMemory> {
    if (!validNamespace(sessionId)) throw new Error("A session ID is required.");
    if (!Array.isArray(observations) || observations.length < 1 || observations.length > 500) {
      throw new RangeError("Append requires between 1 and 500 observations.");
    }
    const validatedBatch = validateAgentObservationMemory({
      version: 1,
      sessionId,
      observations,
      updatedAt: this.now(),
    }, this.options.limits).observations;
    return this.mutate((document) => {
      const memory = document.sessions.find((item) => item.sessionId === sessionId);
      if (!memory) throw new Error("Observation session not found.");
      const ids = new Set(memory.observations.map((item) => item.id));
      const next = validatedBatch.map((item) => {
        if (ids.has(item.id)) throw new Error("Observation ID already exists in this session.");
        ids.add(item.id);
        return item;
      });
      const updated = validateAgentObservationMemory({
        ...memory,
        observations: [...memory.observations, ...next],
        updatedAt: this.now(),
      }, this.options.limits);
      const index = document.sessions.findIndex((item) => item.sessionId === sessionId);
      document.sessions[index] = updated;
      return structuredClone(updated);
    });
  }

  async delete(sessionId: string): Promise<boolean> {
    if (!validNamespace(sessionId)) throw new Error("A session ID is required.");
    return this.mutate((document) => {
      const index = document.sessions.findIndex((item) => item.sessionId === sessionId);
      if (index < 0) return false;
      document.sessions.splice(index, 1);
      return true;
    });
  }

  async list(): Promise<AgentObservationMemory[]> {
    const document = await this.read();
    return document.sessions
      .slice()
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map((memory) => structuredClone(memory));
  }

  async clear(): Promise<number> {
    return this.mutate((document) => {
      const count = document.sessions.length;
      document.sessions = [];
      return count;
    });
  }
}
