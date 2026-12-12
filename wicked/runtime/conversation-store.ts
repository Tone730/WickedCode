/**
 * User-controlled local conversation and project memory persistence.
 *
 * Storage is injected by the host (desktop key/value storage, encrypted store,
 * or test adapter). This module never performs network requests or telemetry.
 */
export type StoredConversationRole = "system" | "user" | "assistant";

export interface StoredConversationMessage {
  id: string;
  role: StoredConversationRole;
  content: string;
  createdAt: number;
}

export interface StoredConversation {
  id: string;
  title: string;
  projectId: string;
  createdAt: number;
  updatedAt: number;
  messages: StoredConversationMessage[];
}

export interface ConversationStoreDocument {
  version: 1;
  conversations: StoredConversation[];
}

export interface ConversationKeyValueStorage {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<void>;
}

export interface ConversationStoreOptions {
  storage: ConversationKeyValueStorage;
  /** Stable namespace supplied by the host; never derived from prompt text. */
  namespace: string;
  /** Optional retention window. Omit to retain until the user deletes data. */
  retentionDays?: number;
  /** Injectable clock for deterministic tests. */
  now?: () => number;
  /** Injectable IDs for deterministic tests. */
  createId?: () => string;
}

export interface CreateConversationInput {
  projectId: string;
  title?: string;
}

const MAX_CONVERSATIONS = 500;
const MAX_MESSAGES_PER_CONVERSATION = 10_000;
const MAX_CONTENT_LENGTH = 1_000_000;

function validText(value: unknown, max = 512): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= max;
}

function emptyDocument(): ConversationStoreDocument {
  return { version: 1, conversations: [] };
}

function isMessage(value: unknown): value is StoredConversationMessage {
  if (!value || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;
  return validText(item.id, 128) &&
    (item.role === "system" || item.role === "user" || item.role === "assistant") &&
    typeof item.content === "string" && item.content.length <= MAX_CONTENT_LENGTH &&
    typeof item.createdAt === "number" && Number.isFinite(item.createdAt);
}

function isConversation(value: unknown): value is StoredConversation {
  if (!value || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;
  return validText(item.id, 128) && validText(item.title, 512) &&
    validText(item.projectId, 512) &&
    typeof item.createdAt === "number" && Number.isFinite(item.createdAt) &&
    typeof item.updatedAt === "number" && Number.isFinite(item.updatedAt) &&
    Array.isArray(item.messages) && item.messages.length <= MAX_MESSAGES_PER_CONVERSATION &&
    item.messages.every(isMessage);
}

function parseDocument(value: unknown): ConversationStoreDocument {
  if (value === undefined || value === null) return emptyDocument();
  if (!value || typeof value !== "object") throw new Error("Conversation store data is invalid.");
  const item = value as Record<string, unknown>;
  if (item.version !== 1 || !Array.isArray(item.conversations) ||
      item.conversations.length > MAX_CONVERSATIONS || !item.conversations.every(isConversation)) {
    throw new Error("Conversation store data has an unsupported version or invalid records.");
  }
  return { version: 1, conversations: item.conversations.map((conversation) => ({
    ...conversation,
    messages: conversation.messages.map((message) => ({ ...message })),
  })) };
}

/** Persistent conversation CRUD with explicit retention, export, and deletion. */
export class WickedConversationStore {
  private readonly key: string;
  private readonly now: () => number;
  private readonly createId: () => string;
  private queue: Promise<void> = Promise.resolve();

  constructor(private readonly options: ConversationStoreOptions) {
    if (!validText(options.namespace, 256)) throw new Error("A stable conversation storage namespace is required.");
    if (options.retentionDays !== undefined &&
        (!Number.isInteger(options.retentionDays) || options.retentionDays < 1 || options.retentionDays > 36_500)) {
      throw new RangeError("retentionDays must be an integer between 1 and 36500.");
    }
    this.key = "wicked.conversations.v1." + options.namespace;
    this.now = options.now ?? Date.now;
    this.createId = options.createId ?? (() => crypto.randomUUID());
  }

  private async mutate<T>(operation: (document: ConversationStoreDocument) => T): Promise<T> {
    let resolve!: (value: T) => void;
    let reject!: (reason: unknown) => void;
    const result = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
    this.queue = this.queue.then(async () => {
      try {
        const document = parseDocument(await this.options.storage.get(this.key));
        const value = operation(document);
        await this.options.storage.set(this.key, document);
        resolve(value);
      } catch (error) { reject(error); }
    });
    await result;
    return result;
  }

  private async read(): Promise<ConversationStoreDocument> {
    await this.queue;
    return parseDocument(await this.options.storage.get(this.key));
  }

  private prune(document: ConversationStoreDocument): void {
    if (this.options.retentionDays === undefined) return;
    const cutoff = this.now() - this.options.retentionDays * 24 * 60 * 60 * 1000;
    document.conversations = document.conversations.filter((conversation) => conversation.updatedAt >= cutoff);
  }

  async list(projectId?: string): Promise<StoredConversation[]> {
    const document = await this.read();
    this.prune(document);
    return document.conversations
      .filter((conversation) => projectId === undefined || conversation.projectId === projectId)
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map((conversation) => ({ ...conversation, messages: conversation.messages.map((message) => ({ ...message })) }));
  }

  async create(input: CreateConversationInput): Promise<StoredConversation> {
    if (!validText(input.projectId, 512)) throw new Error("A project ID is required.");
    return this.mutate((document) => {
      this.prune(document);
      if (document.conversations.length >= MAX_CONVERSATIONS) throw new Error("Conversation limit reached; delete an older conversation first.");
      const timestamp = this.now();
      const conversation: StoredConversation = {
        id: this.createId(),
        title: input.title?.trim().slice(0, 512) || "New conversation",
        projectId: input.projectId,
        createdAt: timestamp,
        updatedAt: timestamp,
        messages: [],
      };
      document.conversations.push(conversation);
      return { ...conversation, messages: [] };
    });
  }

  async append(conversationId: string, message: Omit<StoredConversationMessage, "id" | "createdAt"> & { id?: string; createdAt?: number }): Promise<StoredConversation> {
    if (!validText(conversationId, 128)) throw new Error("A conversation ID is required.");
    if (!message || !["system", "user", "assistant"].includes(message.role) ||
        typeof message.content !== "string" || message.content.length > MAX_CONTENT_LENGTH) {
      throw new Error("Conversation message is invalid or too large.");
    }
    return this.mutate((document) => {
      const conversation = document.conversations.find((item) => item.id === conversationId);
      if (!conversation) throw new Error("Conversation not found.");
      if (conversation.messages.length >= MAX_MESSAGES_PER_CONVERSATION) throw new Error("Conversation message limit reached.");
      const createdAt = message.createdAt ?? this.now();
      if (!Number.isFinite(createdAt)) throw new Error("Message timestamp is invalid.");
      conversation.messages.push({
        id: message.id ?? this.createId(),
        role: message.role,
        content: message.content,
        createdAt,
      });
      conversation.updatedAt = this.now();
      return { ...conversation, messages: conversation.messages.map((item) => ({ ...item })) };
    });
  }

  async rename(conversationId: string, title: string): Promise<void> {
    if (!validText(title, 512)) throw new Error("Conversation title must contain 1–512 characters.");
    await this.mutate((document) => {
      const conversation = document.conversations.find((item) => item.id === conversationId);
      if (!conversation) throw new Error("Conversation not found.");
      conversation.title = title.trim();
      conversation.updatedAt = this.now();
    });
  }

  async deleteConversation(conversationId: string): Promise<boolean> {
    return this.mutate((document) => {
      const index = document.conversations.findIndex((item) => item.id === conversationId);
      if (index < 0) return false;
      document.conversations.splice(index, 1);
      return true;
    });
  }

  async clearProject(projectId: string): Promise<number> {
    if (!validText(projectId, 512)) throw new Error("A project ID is required.");
    return this.mutate((document) => {
      const before = document.conversations.length;
      document.conversations = document.conversations.filter((item) => item.projectId !== projectId);
      return before - document.conversations.length;
    });
  }

  async clearAll(): Promise<void> {
    this.queue = this.queue.then(async () => {
      await this.options.storage.delete(this.key);
    });
    await this.queue;
  }

  async exportData(): Promise<string> {
    const document = await this.read();
    this.prune(document);
    return JSON.stringify(document, null, 2);
  }

  async importData(serialized: string, mode: "replace" | "merge" = "merge"): Promise<number> {
    if (typeof serialized !== "string" || serialized.length > 50_000_000) throw new Error("Conversation import is too large.");
    let parsed: unknown;
    try { parsed = JSON.parse(serialized); } catch { throw new Error("Conversation import must be valid JSON."); }
    const imported = parseDocument(parsed);
    return this.mutate((document) => {
      const existing = mode === "replace" ? [] : document.conversations;
      const ids = new Set(existing.map((item) => item.id));
      const additions = imported.conversations.filter((item) => !ids.has(item.id));
      if (existing.length + additions.length > MAX_CONVERSATIONS) throw new Error("Import exceeds the conversation limit.");
      document.conversations = [...existing, ...additions];
      this.prune(document);
      return additions.length;
    });
  }
}
