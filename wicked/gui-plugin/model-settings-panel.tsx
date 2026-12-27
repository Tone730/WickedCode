import { createSignal, For, onMount, Show, type Component } from "solid-js";
import type { Plugin } from "@opencode/plugin/gui";
import { AgentRouterRpc } from "./rpc-contract";
import "./model-settings-panel.css";
import type { definition } from "./definition";

type Context = Parameters<Plugin.Setup<typeof definition>>[0];
type ModelRecord = {
  providerID: string;
  id: string;
  enabled: boolean;
  tools: boolean;
  context: number;
};
type ModelReference = { provider: string; modelId: string };
type Assignment = { primary: ModelReference; fallback?: ModelReference; temperature?: number; maxOutputTokens?: number };
type Assignments = Record<string, Assignment>;

const ROLES = [
  { id: "orchestrator", label: "Lead / Orchestrator" },
  { id: "planner", label: "Planner" },
  { id: "coder", label: "Implementation worker" },
  { id: "reviewer", label: "Independent reviewer" },
  { id: "tester", label: "Test specialist" },
  { id: "researcher", label: "Research specialist" },
  { id: "explorer", label: "Codebase explorer" },
  { id: "refactor", label: "Refactoring specialist" },
  { id: "executor", label: "Execution specialist" },
] as const;

function modelKey(model: Pick<ModelRecord, "providerID" | "id">): string {
  return JSON.stringify([model.providerID, model.id]);
}

function parseModelKey(value: string): ModelReference | undefined {
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!Array.isArray(parsed) || parsed.length !== 2 || typeof parsed[0] !== "string" || typeof parsed[1] !== "string") return undefined;
    return { provider: parsed[0], modelId: parsed[1] };
  } catch {
    return undefined;
  }
}

export const ModelSettingsPanel: Component<{ ctx: Context }> = (props) => {
  const [models, setModels] = createSignal<ModelRecord[]>([]);
  const [assignments, setAssignments] = createSignal<Assignments>({});
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");
  const [notice, setNotice] = createSignal("");

  const router = () => props.ctx.client.rpc(AgentRouterRpc) as unknown as {
    getModelInventory(input: Record<string, never>): Promise<{ models: ModelRecord[] }>;
    getAssignments(input: Record<string, never>): Promise<{ assignments: Assignments }>;
    setAssignments(input: { assignments: Assignments }, options?: { signal?: AbortSignal }): Promise<{ saved: boolean }>;
  };

  const refresh = async () => {
    setBusy(true);
    setError("");
    try {
      const [inventory, saved] = await Promise.all([
        router().getModelInventory({}),
        router().getAssignments({}),
      ]);
      setModels(inventory.models);
      setAssignments(saved.assignments);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load provider and model settings.");
    } finally {
      setBusy(false);
    }
  };

  onMount(() => { void refresh(); });

  const selectedKey = (reference?: ModelReference) => {
    if (!reference) return "";
    const candidate = models().find((item) => item.providerID === reference.provider && item.id === reference.modelId);
    return candidate ? modelKey(candidate) : "";
  };

  const saveSlot = async (role: string, slot: "primary" | "fallback", value: string) => {
    const current = assignments();
    const next: Assignments = structuredClone(current);
    if (!value) {
      if (slot === "primary") delete next[role];
      else if (next[role]) delete next[role]!.fallback;
    } else {
      const reference = parseModelKey(value);
      if (!reference || !models().some((item) => item.providerID === reference.provider && item.id === reference.modelId && item.enabled)) {
        setError("That model is no longer available. Refresh the provider inventory and try again.");
        return;
      }
      if (slot === "fallback" && next[role]?.primary.provider !== reference.provider) {
        setError("The current OpenCode resolver supports fallback models only within the active provider.");
        return;
      }
      if (slot === "primary") {
        const previous = next[role];
        next[role] = {
          primary: reference,
          ...(previous?.fallback?.provider === reference.provider ? { fallback: previous.fallback } : {}),
          ...(previous?.temperature === undefined ? {} : { temperature: previous.temperature }),
          ...(previous?.maxOutputTokens === undefined ? {} : { maxOutputTokens: previous.maxOutputTokens }),
        };
      } else {
        if (!next[role]) {
          setError("Choose a primary model before adding a fallback.");
          return;
        }
        next[role]!.fallback = reference;
      }
    }

    setBusy(true);
    setError("");
    setNotice("");
    try {
      await router().setAssignments({ assignments: next }, { signal: props.ctx.signal });
      setAssignments(next);
      setNotice("Agent team assignment saved. It will apply to subsequent model requests.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save agent model assignment.");
    } finally {
      setBusy(false);
    }
  };

  const fallbackOptions = (role: string) => {
    const primary = assignments()[role]?.primary;
    return models().filter((model) => model.enabled && primary && model.providerID === primary.provider);
  };

  return (
    <section class="wicked-model-settings">
      <header class="wicked-model-settings__header">
        <div>
          <strong>Providers & model assignments</strong>
          <p>Live OpenCode inventory · saved on the server · no API keys are displayed here</p>
          <small>Connect or authorize providers in OpenCode's Providers settings; use this panel to assign their available models to Wicked Code agents.</small>
        </div>
        <button type="button" disabled={busy()} onClick={() => void refresh()}>{busy() ? "Refreshing…" : "Refresh providers"}</button>
      </header>
      <div class="wicked-model-settings__provider-list">
        <For each={[...new Set(models().map((model) => model.providerID))].sort()}>
          {(provider) => <span>{provider} · {models().filter((model) => model.providerID === provider).length} models</span>}
        </For>
        <Show when={models().length === 0}><small>No provider models returned by OpenCode yet.</small></Show>
      </div>
      <div class="wicked-model-settings__roles">
        <For each={ROLES}>
          {(role) => (
            <div class="wicked-model-settings__role">
              <strong>{role.label}</strong>
              <label>
                <span>Primary model</span>
                <select value={selectedKey(assignments()[role.id]?.primary)} disabled={busy()} onChange={(event) => void saveSlot(role.id, "primary", event.currentTarget.value)}>
                  <option value="">Not assigned</option>
                  <For each={models().filter((model) => model.enabled)}>
                    {(model) => <option value={modelKey(model)}>{model.providerID} / {model.id}</option>}
                  </For>
                </select>
              </label>
              <label>
                <span>Same-provider fallback</span>
                <select value={selectedKey(assignments()[role.id]?.fallback)} disabled={busy() || !assignments()[role.id]?.primary} onChange={(event) => void saveSlot(role.id, "fallback", event.currentTarget.value)}>
                  <option value="">No fallback</option>
                  <For each={fallbackOptions(role.id)}>
                    {(model) => <option value={modelKey(model)}>{model.providerID} / {model.id}</option>}
                  </For>
                </select>
              </label>
            </div>
          )}
        </For>
      </div>
      <Show when={error()}><p class="wicked-model-settings__error" role="alert">{error()}</p></Show>
      <Show when={notice()}><p class="wicked-model-settings__notice">{notice()}</p></Show>
      <p class="wicked-model-settings__note">The current OpenCode model.resolve hook cannot switch providers mid-request. A role's primary assignment is applied only when the active request already uses that provider; fallback choices are restricted to the same provider. Cross-provider session dispatch is a separate integration milestone.</p>
    </section>
  );
};
