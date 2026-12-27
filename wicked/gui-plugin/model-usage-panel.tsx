import { createSignal, For, onMount, Show, type Component } from "solid-js";
import type { Plugin } from "@opencode/plugin/gui";
import { AgentRouterRpc } from "./rpc-contract";
import "./model-usage-panel.css";
import type { definition } from "./definition";

type Context = Parameters<Plugin.Setup<typeof definition>>[0];
type ModelRow = { providerID: string; id: string; enabled: boolean };
type UsageRow = {
  provider: string; accountId: string; modelId: string; requestCount: number;
  inputTokens: number; outputTokens: number; cachedInputTokens: number; totalTokens: number;
  costUsd: number; lastUsedAt: number;
};
type QuotaRow = {
  provider: string; accountId: string; modelId: string; limit?: number; used?: number;
  resetAt?: number; observedAt: number; source: "provider" | "local-policy" | "user-configured";
};
type Draft = { limit: string; used: string; resetAt: string };

export const ModelUsagePanel: Component<{ ctx: Context }> = (props) => {
  const [usage, setUsage] = createSignal<UsageRow[]>([]);
  const [models, setModels] = createSignal<ModelRow[]>([]);
  const [quotas, setQuotas] = createSignal<QuotaRow[]>([]);
  const [drafts, setDrafts] = createSignal<Record<string, Draft>>({});
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");
  const [notice, setNotice] = createSignal("");

  const router = () => props.ctx.client.rpc(AgentRouterRpc) as unknown as {
    getModelInventory(input: Record<string, never>): Promise<{ models: ModelRow[] }>;
    getModelUsageSummary(input: Record<string, never>): Promise<{ models: UsageRow[] }>;
    getModelQuotas(input: Record<string, never>): Promise<{ quotas: QuotaRow[] }>;
    setModelQuota(input: QuotaRow): Promise<{ saved: boolean; quota: QuotaRow }>;
  };
  const keyOf = (provider: string, accountId: string, modelId: string) => JSON.stringify([provider, accountId, modelId]);
  const quotaFor = (provider: string, accountId: string, modelId: string) =>
    quotas().find((row) => row.provider === provider && row.accountId === accountId && row.modelId === modelId);
  const draftFor = (provider: string, accountId: string, modelId: string): Draft => {
    const key = keyOf(provider, accountId, modelId);
    const saved = quotaFor(provider, accountId, modelId);
    return drafts()[key] ?? {
      limit: saved?.limit === undefined ? "" : String(saved.limit),
      used: saved?.used === undefined ? "" : String(saved.used),
      resetAt: saved?.resetAt === undefined ? "" : new Date(saved.resetAt).toISOString().slice(0, 16),
    };
  };
  const refresh = async () => {
    setBusy(true);
    setError("");
    try {
      const [inventoryResult, usageResult, quotaResult] = await Promise.all([
        router().getModelInventory({}),
        router().getModelUsageSummary({}),
        router().getModelQuotas({}),
      ]);
      setModels(inventoryResult.models.filter((model) => model.enabled));
      setUsage(usageResult.models);
      setQuotas(quotaResult.quotas);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load model usage.");
    } finally {
      setBusy(false);
    }
  };
  const updateDraft = (provider: string, accountId: string, modelId: string, field: keyof Draft, value: string) => {
    const key = keyOf(provider, accountId, modelId);
    const current = draftFor(provider, accountId, modelId);
    setDrafts((previous) => ({ ...previous, [key]: { ...current, [field]: value } }));
  };
  const saveQuota = async (provider: string, accountId: string, modelId: string) => {
    const draft = draftFor(provider, accountId, modelId);
    const limit = Number(draft.limit);
    const used = Number(draft.used);
    const resetAt = draft.resetAt ? Date.parse(draft.resetAt) : undefined;
    if (!draft.limit || !draft.used || !Number.isFinite(limit) || !Number.isFinite(used) || limit < 0 || used < 0 || used > limit ||
        (resetAt !== undefined && !Number.isSafeInteger(resetAt))) {
      setError("Enter a non-negative limit and used amount. Used cannot exceed limit.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await router().setModelQuota({
        provider, accountId, modelId, limit, used,
        ...(resetAt === undefined ? {} : { resetAt }),
        observedAt: Date.now(), source: "user-configured",
      });
      setQuotas((current) => [
        ...current.filter((row) => !(row.provider === provider && row.accountId === accountId && row.modelId === modelId)),
        result.quota,
      ]);
      setNotice("Quota saved. Routing will skip this model when its configured limit is exhausted.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save quota.");
    } finally {
      setBusy(false);
    }
  };

  onMount(() => { void refresh(); });

  return (
    <section class="wicked-model-usage">
      <header class="wicked-model-usage__header">
        <div><strong>Model usage & limits</strong><p>Measured from provider responses · stored locally · prompts and outputs are not saved</p></div>
        <button type="button" disabled={busy()} onClick={() => void refresh()}>{busy() ? "Refreshing…" : "Refresh usage"}</button>
      </header>
      <Show when={usage().length > 0} fallback={<p class="wicked-model-usage__note">No token usage has been reported yet. A provider must return usage metadata for it to appear.</p>}>
        <div class="wicked-model-usage__table">
          <div class="wicked-model-usage__row wicked-model-usage__row--header"><span>Provider / account</span><span>Model</span><span>Requests</span><span>Input</span><span>Output</span><span>Total</span><span>Cost</span></div>
          <For each={usage()}>{(row) => (
            <div class="wicked-model-usage__row">
              <span>{row.provider} / {row.accountId}</span><span>{row.modelId}</span>
              <span>{row.requestCount.toLocaleString()}</span><span>{row.inputTokens.toLocaleString()}</span>
              <span>{row.outputTokens.toLocaleString()}</span><span>{row.totalTokens.toLocaleString()}</span>
              <span>{row.costUsd > 0 ? "$" + row.costUsd.toFixed(4) : "—"}</span>
            </div>
          )}</For>
        </div>
      </Show>
      <strong>Optional per-model quota limits</strong>
      <p class="wicked-model-usage__note">Limits are never guessed. OpenCode exposes the provider instance ID as the current account bucket; separate provider instances are tracked separately.</p>
      <For each={models()}>{(model) => {
        const accountId = model.providerID;
        const draft = () => draftFor(model.providerID, accountId, model.id);
        return (
          <div class="wicked-model-usage__quota">
            <strong>{model.providerID} / {model.id}</strong>
            <div class="wicked-model-usage__fields">
              <label><span>Limit</span><input type="number" min="0" step="1" value={draft().limit} onInput={(event) => updateDraft(model.providerID, accountId, model.id, "limit", event.currentTarget.value)} /></label>
              <label><span>Used</span><input type="number" min="0" step="1" value={draft().used} onInput={(event) => updateDraft(model.providerID, accountId, model.id, "used", event.currentTarget.value)} /></label>
              <label><span>Reset time (optional)</span><input type="datetime-local" value={draft().resetAt} onInput={(event) => updateDraft(model.providerID, accountId, model.id, "resetAt", event.currentTarget.value)} /></label>
              <button type="button" disabled={busy()} onClick={() => void saveQuota(model.providerID, accountId, model.id)}>Save quota</button>
            </div>
          </div>
        );
      }}</For>
      <Show when={error()}><p class="wicked-model-usage__error">{error()}</p></Show>
      <Show when={notice()}><p class="wicked-model-usage__notice">{notice()}</p></Show>
    </section>
  );
};
