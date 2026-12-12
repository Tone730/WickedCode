import { createMemo, createSignal, For, Show, type Component } from "solid-js";
import type { AgentModelAssignment, AgentRole, ModelProvider, ModelReference } from "./model-assignment";
import type { OpenCodeModelHubState } from "./opencode-model-hub";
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
}

/**
 * SolidJS desktop panel. The host owns provider refresh and persistence; this
 * component only renders the supplied snapshot and requests validated mutations.
 */
export const ModelHubPanel: Component<ModelHubPanelProps> = (props) => {
  const [query, setQuery] = createSignal("");
  const [provider, setProvider] = createSignal<ModelProvider | "all">("all");
  const [message, setMessage] = createSignal("");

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
