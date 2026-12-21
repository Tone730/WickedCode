import {
  createSharedKnowledgeEntry,
  evaluateSharedLearningContribution,
  validateSharedKnowledgeRelease,
  validateSharedLearningContribution,
  type SharedKnowledgeRelease,
  type SharedLearningContribution,
  type SharedLearningEvaluation,
} from "./shared-learning";

export interface SharedLearningKeyValueStorage {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<void>;
}

export type SharedLearningQueueStatus = "pending" | "approved" | "rejected";

export interface SharedLearningQueueItem {
  contribution: SharedLearningContribution;
  status: SharedLearningQueueStatus;
  evaluation?: SharedLearningEvaluation;
  updatedAt: number;
}

interface SharedLearningQueueDocument {
  version: 1;
  items: SharedLearningQueueItem[];
}

export interface SharedLearningStoreOptions {
  storage: SharedLearningKeyValueStorage;
  /** Separate this namespace per installation/user; never share private queue storage between accounts. */
  namespace: string;
  now?: () => number;
}

const MAX_ITEMS = 5_000;

function validText(value: unknown, max = 256): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= max;
}

function parseDocument(value: unknown): SharedLearningQueueDocument {
  if (value === undefined || value === null) return { version: 1, items: [] };
  if (!value || typeof value !== "object") throw new Error("Shared learning queue data is invalid.");
  const item = value as Record<string, unknown>;
  if (item.version !== 1 || !Array.isArray(item.items) || item.items.length > MAX_ITEMS) {
    throw new Error("Shared learning queue has an unsupported version or invalid item list.");
  }
  const ids = new Set<string>();
  const items = item.items.map((raw) => {
    if (!raw || typeof raw !== "object") throw new Error("Shared learning queue item is invalid.");
    const row = raw as Record<string, unknown>;
    const contribution = validateSharedLearningContribution(row.contribution);
    if (ids.has(contribution.id)) throw new Error("Shared learning queue contains duplicate contribution IDs.");
    ids.add(contribution.id);
    if (!["pending", "approved", "rejected"].includes(row.status as string) ||
        typeof row.updatedAt !== "number" || !Number.isFinite(row.updatedAt)) {
      throw new Error("Shared learning queue item has invalid status or timestamp.");
    }
    let evaluation: SharedLearningEvaluation | undefined;
    if (row.evaluation !== undefined) {
      const candidate = row.evaluation as SharedLearningEvaluation;
      evaluation = evaluateSharedLearningContribution(contribution, candidate);
      if (row.status === "approved" && evaluation.decision !== "approved") {
        throw new Error("Approved queue item does not have an approved evaluation.");
      }
      if (row.status === "rejected" && evaluation.decision !== "rejected") {
        throw new Error("Rejected queue item does not have a rejected evaluation.");
      }
    } else if (row.status !== "pending") {
      throw new Error("Reviewed queue items must include an evaluation.");
    }
    return {
      contribution,
      status: row.status as SharedLearningQueueStatus,
      ...(evaluation ? { evaluation } : {}),
      updatedAt: row.updatedAt,
    };
  });
  return { version: 1, items };
}

/**
 * Local, namespaced moderation queue. It never publishes data or sends it to
 * another harness; a separate authenticated sync adapter owns that boundary.
 */
export class WickedSharedLearningStore {
  private readonly key: string;
  private readonly now: () => number;
  private queue: Promise<void> = Promise.resolve();

  constructor(private readonly options: SharedLearningStoreOptions) {
    if (!validText(options.namespace)) throw new Error("A stable shared-learning storage namespace is required.");
    this.key = "wicked.shared-learning.v1." + options.namespace;
    this.now = options.now ?? Date.now;
  }

  private async mutate<T>(operation: (document: SharedLearningQueueDocument) => T): Promise<T> {
    let resolve!: (value: T) => void;
    let reject!: (reason: unknown) => void;
    const result = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
    this.queue = this.queue.then(async () => {
      try {
        const document = parseDocument(await this.options.storage.get(this.key));
        const value = operation(document);
        await this.options.storage.set(this.key, document);
        resolve(value);
      } catch (error) {
        reject(error);
      }
    });
    return result;
  }

  private async read(): Promise<SharedLearningQueueDocument> {
    await this.queue;
    return parseDocument(await this.options.storage.get(this.key));
  }

  async submit(value: unknown): Promise<SharedLearningQueueItem> {
    const contribution = validateSharedLearningContribution(value);
    return this.mutate((document) => {
      if (document.items.some((item) => item.contribution.id === contribution.id)) {
        throw new Error("Contribution ID already exists in the local learning queue.");
      }
      if (document.items.length >= MAX_ITEMS) {
        throw new Error("Shared learning queue is full; export or clear reviewed items first.");
      }
      const saved = { contribution, status: "pending" as const, updatedAt: this.now() };
      document.items.push(saved);
      return structuredClone(saved);
    });
  }

  async review(contributionId: string, evaluation: SharedLearningEvaluation): Promise<SharedLearningQueueItem> {
    if (!validText(contributionId, 128)) throw new Error("A contribution ID is required.");
    return this.mutate((document) => {
      const item = document.items.find((row) => row.contribution.id === contributionId);
      if (!item) throw new Error("Contribution not found in the local learning queue.");
      if (item.status !== "pending") throw new Error("Contribution has already been reviewed.");
      const reviewed = evaluateSharedLearningContribution(item.contribution, evaluation);
      const status: SharedLearningQueueStatus = reviewed.decision === "approved"
        ? "approved"
        : reviewed.decision === "rejected" ? "rejected" : "pending";
      const saved = { ...item, status, evaluation: reviewed, updatedAt: this.now() };
      Object.assign(item, saved);
      return structuredClone(saved);
    });
  }

  async get(contributionId: string): Promise<SharedLearningQueueItem | undefined> {
    if (!validText(contributionId, 128)) throw new Error("A contribution ID is required.");
    const document = await this.read();
    const item = document.items.find((row) => row.contribution.id === contributionId);
    return item ? structuredClone(item) : undefined;
  }

  async list(status?: SharedLearningQueueStatus): Promise<SharedLearningQueueItem[]> {
    if (status !== undefined && !["pending", "approved", "rejected"].includes(status)) {
      throw new Error("Unsupported shared-learning queue status.");
    }
    const document = await this.read();
    return document.items
      .filter((item) => status === undefined || item.status === status)
      .slice()
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map((item) => structuredClone(item));
  }

  async buildRelease(releaseId: string): Promise<SharedKnowledgeRelease> {
    if (!validText(releaseId, 128)) throw new Error("A stable knowledge release ID is required.");
    const document = await this.read();
    const approved = document.items.filter((item) => item.status === "approved" && item.evaluation);
    if (approved.length > 1_000) {
      throw new Error("Release exceeds 1,000 entries; publish smaller versioned batches.");
    }
    const entries = approved.map((item) => createSharedKnowledgeEntry(
      item.contribution,
      item.evaluation!,
      item.contribution.id,
    ));
    return validateSharedKnowledgeRelease({
      schemaVersion: 1,
      releaseId,
      createdAt: this.now(),
      entries,
    });
  }

  async delete(contributionId: string): Promise<boolean> {
    if (!validText(contributionId, 128)) throw new Error("A contribution ID is required.");
    return this.mutate((document) => {
      const index = document.items.findIndex((item) => item.contribution.id === contributionId);
      if (index < 0) return false;
      document.items.splice(index, 1);
      return true;
    });
  }

  async clear(): Promise<number> {
    return this.mutate((document) => {
      const count = document.items.length;
      document.items = [];
      return count;
    });
  }
}
