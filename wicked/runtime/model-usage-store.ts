export interface ModelUsageRecord {
  id: string;
  provider: string;
  /** OpenCode provider instance ID; use separate provider instances for separate credential accounts. */
  accountId: string;
  modelId: string;
  sessionId: string;
  requestKind: "primary" | "compaction" | "title" | "generate";
  observedAt: number;
  inputTokens?: number;
  outputTokens?: number;
  cachedInputTokens?: number;
  totalTokens?: number;
  costUsd?: number;
}

export interface ModelUsageSummary {
  provider: string;
  accountId: string;
  modelId: string;
  requestCount: number;
  inputTokens: number;
  outputTokens: number;
  cachedInputTokens: number;
  totalTokens: number;
  costUsd: number;
  lastUsedAt: number;
}

export interface ModelUsagePersistence {
  load(): Promise<unknown>;
  save(records: readonly ModelUsageRecord[]): Promise<void>;
}

const MAX_RECORDS = 20_000;
const MAX_AGE_MS = 180 * 24 * 60 * 60 * 1000;
const IDENTIFIER = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,159}$/;

function identifier(value: unknown, label: string): string {
  if (typeof value !== "string" || !IDENTIFIER.test(value)) throw new Error(label + " is invalid.");
  return value;
}

function optionalCount(value: unknown, label: string): number | undefined {
  if (value === undefined) return undefined;
  if (!Number.isSafeInteger(value) || (value as number) < 0) throw new Error(label + " must be a non-negative safe integer.");
  return value as number;
}

export function validateModelUsageRecord(value: unknown): ModelUsageRecord {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Usage record must be an object.");
  const raw = value as Record<string, unknown>;
  const id = identifier(raw.id, "Usage record ID");
  const provider = identifier(raw.provider, "Provider ID");
  const accountId = identifier(raw.accountId, "Account ID");
  const modelId = identifier(raw.modelId, "Model ID");
  const sessionId = identifier(raw.sessionId, "Session ID");
  if (!["primary", "compaction", "title", "generate"].includes(String(raw.requestKind))) throw new Error("Usage request kind is invalid.");
  if (!Number.isSafeInteger(raw.observedAt) || (raw.observedAt as number) < 0) throw new Error("Usage observation time is invalid.");
  const inputTokens = optionalCount(raw.inputTokens, "Input tokens");
  const outputTokens = optionalCount(raw.outputTokens, "Output tokens");
  const cachedInputTokens = optionalCount(raw.cachedInputTokens, "Cached input tokens");
  const totalTokens = optionalCount(raw.totalTokens, "Total tokens");
  const costUsd = raw.costUsd;
  if (costUsd !== undefined && (typeof costUsd !== "number" || !Number.isFinite(costUsd) || costUsd < 0)) throw new Error("Usage cost is invalid.");
  if ([inputTokens, outputTokens, cachedInputTokens, totalTokens].every((entry) => entry === undefined) && costUsd === undefined) {
    throw new Error("Usage record must contain at least one measured usage value.");
  }
  return {
    id, provider, accountId, modelId, sessionId,
    requestKind: raw.requestKind as ModelUsageRecord["requestKind"],
    observedAt: raw.observedAt as number,
    ...(inputTokens === undefined ? {} : { inputTokens }),
    ...(outputTokens === undefined ? {} : { outputTokens }),
    ...(cachedInputTokens === undefined ? {} : { cachedInputTokens }),
    ...(totalTokens === undefined ? {} : { totalTokens }),
    ...(costUsd === undefined ? {} : { costUsd }),
  };
}

export function parseProviderUsagePayload(payload: unknown): Omit<ModelUsageRecord, "id" | "provider" | "accountId" | "modelId" | "sessionId" | "requestKind" | "observedAt"> | undefined {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return undefined;
  const raw = payload as Record<string, unknown>;
  const nestedMessage = raw.message && typeof raw.message === "object" ? raw.message as Record<string, unknown> : undefined;
  const usage = (raw.usage && typeof raw.usage === "object"
    ? raw.usage
    : raw.usageMetadata && typeof raw.usageMetadata === "object"
      ? raw.usageMetadata
      : nestedMessage?.usage) as Record<string, unknown> | undefined;
  if (!usage || typeof usage !== "object" || Array.isArray(usage)) return undefined;

  const first = (...values: unknown[]): number | undefined => {
    for (const value of values) if (Number.isSafeInteger(value) && (value as number) >= 0) return value as number;
    return undefined;
  };
  const inputTokens = first(usage.input_tokens, usage.prompt_tokens, usage.promptTokenCount);
  const outputTokens = first(usage.output_tokens, usage.completion_tokens, usage.candidatesTokenCount);
  const cachedInputTokens = first(usage.cache_read_input_tokens, usage.cachedContentTokenCount, usage.cached_tokens);
  const totalTokens = first(usage.total_tokens, usage.totalTokenCount) ??
    (inputTokens === undefined && outputTokens === undefined ? undefined : (inputTokens ?? 0) + (outputTokens ?? 0));
  const costValue = usage.cost_usd ?? raw.cost_usd;
  const costUsd = typeof costValue === "number" && Number.isFinite(costValue) && costValue >= 0 ? costValue : undefined;
  if (inputTokens === undefined && outputTokens === undefined && cachedInputTokens === undefined && totalTokens === undefined && costUsd === undefined) return undefined;
  return {
    ...(inputTokens === undefined ? {} : { inputTokens }),
    ...(outputTokens === undefined ? {} : { outputTokens }),
    ...(cachedInputTokens === undefined ? {} : { cachedInputTokens }),
    ...(totalTokens === undefined ? {} : { totalTokens }),
    ...(costUsd === undefined ? {} : { costUsd }),
  };
}

function usagePayloads(text: string): unknown[] {
  const result: unknown[] = [];
  const trimmed = text.trim();
  if (!trimmed) return result;
  try {
    result.push(JSON.parse(trimmed));
    return result;
  } catch {
    // Streaming providers commonly return Server-Sent Events.
  }
  for (const line of text.split(/\r?\n/)) {
    if (!line.startsWith("data:")) continue;
    const data = line.slice(5).trim();
    if (!data || data === "[DONE]") continue;
    try { result.push(JSON.parse(data)); } catch { /* Ignore non-JSON stream frames. */ }
  }
  return result;
}

/** Merge cumulative usage frames; never add repeated cumulative counters together. */
export function parseProviderUsageText(text: string): Omit<ModelUsageRecord, "id" | "provider" | "accountId" | "modelId" | "sessionId" | "requestKind" | "observedAt"> | undefined {
  let merged: ReturnType<typeof parseProviderUsagePayload> = undefined;
  for (const payload of usagePayloads(text)) {
    const next = parseProviderUsagePayload(payload);
    if (!next) continue;
    merged = { ...(merged ?? {}), ...next };
  }
  return merged;
}

export async function readProviderUsage(response: Response, maxBytes = 2 * 1024 * 1024) {
  if (!response.ok || !response.body) return undefined;
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = "";
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        return undefined;
      }
      text += decoder.decode(chunk.value, { stream: true });
    }
    text += decoder.decode();
  } catch {
    return undefined;
  } finally {
    reader.releaseLock();
  }
  return parseProviderUsageText(text);
}

export function createModelUsageStore(persistence: ModelUsagePersistence, options: { now?: () => number; maxRecords?: number } = {}) {
  const now = options.now ?? Date.now;
  const maxRecords = Math.max(1, Math.min(options.maxRecords ?? MAX_RECORDS, MAX_RECORDS));
  let records: ModelUsageRecord[] = [];
  let loaded = false;
  let writes = Promise.resolve();

  const persist = () => {
    const snapshot = records.map((record) => ({ ...record }));
    writes = writes.catch(() => undefined).then(() => persistence.save(snapshot));
    return writes;
  };

  return {
    async load() {
      if (loaded) return;
      const stored = await persistence.load();
      if (stored !== undefined && stored !== null) {
        if (!Array.isArray(stored) || stored.length > maxRecords) throw new Error("Stored model usage ledger is invalid or exceeds its record limit.");
        records = stored.map(validateModelUsageRecord);
      }
      const cutoff = now() - MAX_AGE_MS;
      records = records.filter((record) => record.observedAt >= cutoff).slice(-maxRecords);
      loaded = true;
      await persist();
    },
    async append(raw: ModelUsageRecord) {
      if (!loaded) await this.load();
      const record = validateModelUsageRecord(raw);
      if (records.some((item) => item.id === record.id)) return false;
      records.push(record);
      if (records.length > maxRecords) records = records.slice(-maxRecords);
      await persist();
      return true;
    },
    async snapshot(): Promise<ModelUsageRecord[]> {
      if (!loaded) await this.load();
      return records.map((record) => ({ ...record }));
    },
    async summary(): Promise<ModelUsageSummary[]> {
      if (!loaded) await this.load();
      const grouped = new Map<string, ModelUsageSummary>();
      for (const record of records) {
        const key = JSON.stringify([record.provider, record.accountId, record.modelId]);
        const row = grouped.get(key) ?? {
          provider: record.provider, accountId: record.accountId, modelId: record.modelId,
          requestCount: 0, inputTokens: 0, outputTokens: 0, cachedInputTokens: 0,
          totalTokens: 0, costUsd: 0, lastUsedAt: 0,
        };
        row.requestCount += 1;
        row.inputTokens += record.inputTokens ?? 0;
        row.outputTokens += record.outputTokens ?? 0;
        row.cachedInputTokens += record.cachedInputTokens ?? 0;
        row.totalTokens += record.totalTokens ?? 0;
        row.costUsd += record.costUsd ?? 0;
        row.lastUsedAt = Math.max(row.lastUsedAt, record.observedAt);
        grouped.set(key, row);
      }
      return [...grouped.values()].sort((a, b) => b.lastUsedAt - a.lastUsedAt);
    },
  };
}
