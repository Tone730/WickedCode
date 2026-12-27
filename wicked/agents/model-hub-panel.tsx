import { createMemo, createSignal, For, Show, type Component } from "solid-js";
import type { AgentModelAssignment, AgentRole, ModelProvider, ModelReference } from "./model-assignment";
import type { OpenCodeModelHubState } from "./opencode-model-hub";
import type { ModelUsageSummary } from "../runtime/model-usage-store";
import type { ModelQuotaSnapshot } from "../runtime/model-routing";
import { buildModelHubScreenState } from "./model-hub-view";
import "./model-hub-panel.css";

const PROVIDERS: readonly ModelProvider[] = [
  "ollama", "lmstudio", "llamacpp", "openai", "anthropic", "openrouter", "custom",
];

const ROLE_LABELS: Record<AgentRole, string> = {
  orchestrator: "Orchestrator",
  planner: "Planner",
  coder: "Coder",
  reviewer: "Reviewer",
  debugger: "Debugger",
  researcher: "Researcher",
  tester: "Tester",
  documentation: "Documentation",
  "game-developer": "Game Developer",
  "roblox-luau": "Roblox / Luau",
  fivem: "FiveM / Cfx.re",
  "game-security": "Game Security",
};

export interface ModelHubPanelProps {
  state: OpenCodeModelHubState;
  busy?: boolean;
  error?: string;
  onAssign(role: AgentRole, assignment: {
    primary: ModelReference;
    fallback?: ModelReference;
    temperature?: number;
    maxOutputTokens?: number;
  }): void | Promise<void>;
  onClear(role: AgentRole): void | Promise<void>;
  onRefresh(): void | Promise<void>;
  usage?: readonly ModelUsageSummary[];
  quotas?: readonly ModelQuotaSnapshot[];
  onSetQuota?(quota: {
    provider: string;
    accountId: string;
    modelId: string;
    limit: number;
    used: number;
    resetAt?: number;
    observedAt: number;
  }): void | Promise<void>;
}

/**
 * SolidJS desktop panel. The host owns provider refresh and persistence; this
 * component only renders the supplied snapshot and requests validated mutations.
 */
export const ModelHubPanel: Component<ModelHubPanelProps> = (props) => {
  const [query, setQuery] = createSignal("");
  const [provider, setProvider] = createSignal<ModelProvider | "all">("all");
  const [message, setMessage] = createSignal("");
  const [quotaDrafts, setQuotaDrafts] = createSignal<Record<string, { limit: string; used: string; resetAt: string }>>({});
  const [quotaBusy, setQuotaBusy] = createSignal<string | undefined>();
  const quotaKey = (providerId: string, accountId: string, modelId: string) => JSON.stringify([providerId, accountId, modelId]);
  const quotaFor = (providerId: string, accountId: string, modelId: string) =>
    props.quotas?.find((item) => item.provider === providerId && item.accountId === accountId && item.modelId === modelId);
  const draftFor = (providerId: string, accountId: string, modelId: string) => {
    const key = quotaKey(providerId, accountId, modelId);
    const existing = quotaDrafts()[key];
    if (existing) return existing;
    const quota = quotaFor(providerId, accountId, modelId);
    return {
      limit: quota?.limit === undefined ? "" : String(quota.limit),
      used: quota?.used === undefined ? "" : String(quota.used),
      resetAt: quota?.resetAt === undefined ? "" : new Date(quota.resetAt).toISOString().slice(0, 16),
    };
  };
  const updateQuotaDraft = (key: string, field: "limit" | "used" | "resetAt", value: string) =>
    setQuotaDrafts((current) => ({ ...current, [key]: { ...(current[key] ?? { limit: "", used: "", resetAt: "" }), [field]: value } }));
  const saveQuota = async (providerId: string, modelId: string) => {
    if (!props.onSetQuota) return;
    const accountId = providerId;
    const key = quotaKey(providerId, accountId, modelId);
    const draft = draftFor(providerId, accountId, modelId);
    const limit = Number(draft.limit);
    const used = Number(draft.used);
    const resetAt = draft.resetAt ? Date.parse(draft.resetAt) : undefined;
    if (!draft.limit || !draft.used || !Number.isFinite(limit) || !Number.isFinite(used) || limit < 0 || used < 0 || used > limit ||
        (resetAt !== undefined && !Number.isSafeInteger(resetAt))) {
      setMessage("Quota limit and used amount must be valid non-negative numbers, and used cannot exceed limit.");
      return;
    }
    setQuotaBusy(key);
    setMessage("");
    try {
      await props.onSetQuota({ provider: providerId, accountId, modelId, limit, used, ...(resetAt === undefined ? {} : { resetAt }), observedAt: Date.now() });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save model quota.");
    } finally {
      setQuotaBusy(undefined);
    }
  };

  const view = createMemo(() => buildModelHubScreenState({
    inventory: props.state.inventory,
    overview: props.state.assignments.overview,
    query: query(),
    ...(provider() === "all" ? {} : { provider: provider() }),
  }));

  const keyOf = (reference?: ModelReference) =>
    reference ? `${reference.provider}::${reference.modelId}` : "";

  const parseKey = (value: string): ModelReference | undefined => {
    const split = value.indexOf("::");
    if (split < 1) return undefined;
    const candidate = props.state.inventory.find((entry) =>
      entry.provider === value.slice(0, split) && entry.modelId === value.slice(split + 2) && entry.enabled,
    );
    return candidate ? { provider: candidate.provider, modelId: candidate.modelId } : undefined;
  };

  const updateSlot = async (role: AgentRole, slot: "primary" | "fallback", value: string) => {
    const current = props.state.assignments.assignments[role];
    if (!value) {
      if (slot === "primary") {
        await props.onClear(role);
        return;
      }
      if (!current) return;
      const withoutFallback: AgentModelAssignment = structuredClone(current);
      delete withoutFallback.fallback;
      setMessage("");
      try {
        await props.onAssign(role, withoutFallback);
      } catch (error) {
        setMessage(error instanceof Error ? error.message : "Could not save model assignment.");
      }
      return;
    }
    const reference = parseKey(value);
    if (!reference) return;
    const assignment: AgentModelAssignment = current ? structuredClone(current) : { primary: reference };
    if (slot === "primary") assignment.primary = reference;
    else assignment.fallback = reference;
    if (assignment.fallback &&
        assignment.fallback.provider === assignment.primary.provider &&
        assignment.fallback.modelId === assignment.primary.modelId) {
      setMessage("Fallback must be a different model from the primary.");
      return;
    }
    setMessage("");
    try {
      await props.onAssign(role, assignment);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save model assignment.");
    }
  };

  return (
    <section class="wicked-model-hub" aria-label="Wicked Code Model Hub">
      <header class="wicked-model-hub__header">
        <div>
          <p class="wicked-model-hub__eyebrow">WICKED CODE / CONTROL CENTER</p>
          <h2>Model Hub</h2>
          <p class="wicked-model-hub__subheading">Installed models · provider health · agent routing</p>
        </div>
        <button type="button" class="wicked-model-hub__refresh" disabled={props.busy} onClick={() => void props.onRefresh()}>
          {props.busy ? "Refreshing…" : "Refresh inventory"}
        </button>
      </header>

      <div class="wicked-model-hub__stats" aria-live="polite">
        <div><strong>{view().counts.ready}</strong><span>Ready agents</span></div>
        <div><strong>{view().counts.unassigned}</strong><span>Unassigned</span></div>
        <div><strong>{view().counts.unavailable + view().counts.invalid}</strong><span>Needs attention</span></div>
        <div><strong>{props.state.inventory.length}</strong><span>Discovered models</span></div>
      </div>

      <div class="wicked-model-hub__toolbar">
        <label>
          <span>Search models</span>
          <input value={query()} onInput={(event) => setQuery(event.currentTarget.value)} placeholder="Search by model or provider…" />
        </label>
        <label>
          <span>Provider</span>
          <select value={provider()} onChange={(event) => setProvider(event.currentTarget.value as ModelProvider | "all")}>
            <option value="all">All providers</option>
            <For each={PROVIDERS}>{(item) => <option value={item}>{item}</option>}</For>
          </select>
        </label>
      </div>

      <Show when={message() || props.error}>
        <p class="wicked-model-hub__notice" role="alert">{message() || props.error}</p>
      </Show>


      <section class="wicked-model-hub__usage" aria-label="Per-account model usage">
        <div class="wicked-model-hub__section-heading">
          <h3>Usage & limits</h3>
          <span>Saved locally · no prompt content</span>
        </div>
        <Show when={(props.usage?.length ?? 0) > 0} fallback={<p class="wicked-model-hub__empty">No provider token usage has been measured yet. Usage appears after supported provider responses include token metadata.</p>}>
          <div class="wicked-model-hub__usage-table" role="table" aria-label="Model usage by provider account">
            <div class="wicked-model-hub__usage-row wicked-model-hub__usage-row--header" role="row">
              <span>Provider / account</span><span>Model</span><span>Requests</span><span>Input</span><span>Output</span><span>Total</span><span>Cost</span>
            </div>
            <For each={props.usage ?? []}>{(row) => (
              <div class="wicked-model-hub__usage-row" role="row">
                <span>{row.provider} · {row.accountId}</span><span>{row.modelId}</span>
                <span>{row.requestCount.toLocaleString()}</span><span>{row.inputTokens.toLocaleString()}</span>
                <span>{row.outputTokens.toLocaleString()}</span><span>{row.totalTokens.toLocaleString()}</span>
                <span>{row.costUsd > 0 ? "$" + row.costUsd.toFixed(4) : "—"}</span>
              </div>
            )}</For>
          </div>
        </Show>
        <Show when={props.onSetQuota}>
          <h4>Configure a model's quota</h4>
          <p class="wicked-model-hub__note">Limits are optional and never guessed. The current OpenCode provider instance is used as the account bucket; separate provider instances keep separate counters.</p>
          <For each={props.state.inventory.filter((item) => item.enabled)}>
            {(item) => {
              const key = quotaKey(item.provider, item.provider, item.modelId);
              const draft = () => draftFor(item.provider, item.provider, item.modelId);
              const quota = () => quotaFor(item.provider, item.provider, item.modelId);
              return (
                <div class="wicked-model-hub__quota">
                  <strong>{item.provider} / {item.modelId}</strong>
                  <small>{quota()?.limit === undefined ? "Limit unknown" : `${quota()?.used ?? 0} / ${quota()?.limit} used`}</small>
                  <div class="wicked-model-hub__quota-fields">
                    <label><span>Limit</span><input type="number" min="0" step="1" value={draft().limit} onInput={(event) => updateQuotaDraft(key, "limit", event.currentTarget.value)} /></label>
                    <label><span>Used</span><input type="number" min="0" step="1" value={draft().used} onInput={(event) => updateQuotaDraft(key, "used", event.currentTarget.value)} /></label>
                    <label><span>Reset (optional)</span><input type="datetime-local" value={draft().resetAt} onInput={(event) => updateQuotaDraft(key, "resetAt", event.currentTarget.value)} /></label>
                    <button type="button" class="wicked-model-hub__refresh" disabled={quotaBusy() === key} onClick={() => void saveQuota(item.provider, item.modelId)}>{quotaBusy() === key ? "Saving…" : "Save quota"}</button>
                  </div>
                </div>
              );
            }}
          </For>
        </Show>
      </section>

      <div class="wicked-model-hub__columns">
        <section class="wicked-model-hub__models">
          <div class="wicked-model-hub__section-heading">
            <h3>Model inventory</h3>
            <span>{view().candidates.length} shown</span>
          </div>
          <Show when={view().candidates.length} fallback={<p class="wicked-model-hub__empty">No models match this filter.</p>}>
            <For each={view().candidates}>
              {(candidate) => (
                <article class="wicked-model-hub__model" data-disabled={!candidate.selectable}>
                  <div class="wicked-model-hub__model-title">
                    <strong>{candidate.label}</strong>
                    <span>{candidate.provider}</span>
                  </div>
                  <div class="wicked-model-hub__capabilities">
                    <For each={candidate.capabilitySummary}>{(item) => <span>{item}</span>}</For>
                  </div>
                  <small>{candidate.selectable ? "Available" : "Disabled / unavailable"}</small>
                </article>
              )}
            </For>
          </Show>
        </section>

        <section class="wicked-model-hub__agents">
          <div class="wicked-model-hub__section-heading">
            <h3>Agent assignments</h3>
            <span>Primary + fallback</span>
          </div>
          <For each={view().roles}>
            {(role) => (
              <article class="wicked-model-hub__agent">
                <div class="wicked-model-hub__agent-heading">
                  <strong>{ROLE_LABELS[role.role]}</strong>
                  <span class={`wicked-model-hub__status wicked-model-hub__status--${role.status}`}>{role.status}</span>
                </div>
                <label>
                  <span>Primary model</span>
                  <select
                    value={keyOf(role.primary)}
                    disabled={props.busy}
                    onChange={(event) => void updateSlot(role.role, "primary", event.currentTarget.value)}
                  >
                    <option value="">Not assigned</option>
                    <For each={props.state.inventory.filter((item) => item.enabled)}>
                      {(item) => <option value={`${item.provider}::${item.modelId}`}>{item.provider} / {item.modelId}</option>}
                    </For>
                  </select>
                </label>
                <label>
                  <span>Fallback model</span>
                  <select
                    value={keyOf(role.fallback)}
                    disabled={props.busy || !role.primary}
                    onChange={(event) => void updateSlot(role.role, "fallback", event.currentTarget.value)}
                  >
                    <option value="">No fallback</option>
                    <For each={props.state.inventory.filter((item) => item.enabled)}>
                      {(item) => <option value={`${item.provider}::${item.modelId}`}>{item.provider} / {item.modelId}</option>}
                    </For>
                  </select>
                </label>
                <Show when={role.diagnostics.length}>
                  <ul class="wicked-model-hub__diagnostics">
                    <For each={role.diagnostics}>{(item) => <li>{item}</li>}</For>
                  </ul>
                </Show>
                <Show when={role.primary}>
                  <button type="button" class="wicked-model-hub__clear" disabled={props.busy} onClick={() => void props.onClear(role.role)}>
                    Clear assignment
                  </button>
                </Show>
              </article>
            )}
          </For>
        </section>
      </div>
    </section>
  );
};
