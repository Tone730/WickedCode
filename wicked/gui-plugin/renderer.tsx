import { createMemo, createSignal, For, onMount, Show, type Component } from "solid-js";
import { Command, SettingsPage, Style, type Plugin } from "@opencode/plugin/gui";
import type definition from "./index";
import { MODEL_HUB_CSS } from "./style";
import { readProviderModels, type ModelOption } from "./inventory";
import { AgentRouterRpc } from "./rpc-contract";

type Role = "orchestrator" | "planner" | "coder" | "reviewer" | "debugger" | "researcher" | "tester" | "documentation";
type Assignment = { primary: ModelOption & { baseUrl?: string }; fallback?: ModelOption & { baseUrl?: string }; temperature?: number; maxOutputTokens?: number };

const ROLES: readonly { id: Role; title: string; description: string }[] = [
  { id: "orchestrator", title: "Orchestrator", description: "Coordinates work and delegates tasks." },
  { id: "planner", title: "Planner", description: "Breaks requests into implementation steps." },
  { id: "coder", title: "Coder", description: "Writes and modifies project code." },
  { id: "reviewer", title: "Reviewer", description: "Reviews changes and identifies risks." },
  { id: "debugger", title: "Debugger", description: "Investigates failures and regressions." },
  { id: "researcher", title: "Researcher", description: "Researches APIs, libraries, and technical options." },
  { id: "tester", title: "Tester", description: "Creates and runs tests." },
  { id: "documentation", title: "Documentation", description: "Writes and maintains project documentation." },
];

function ModelHubPage(props: {
  ctx: Parameters<Plugin.Setup<typeof definition>>[0];
  target?: string;
}) {
  const ctx = props.ctx;
  const saved = ctx.stores.assignments;
  const router = ctx.client.rpc(AgentRouterRpc) as unknown as {
    getAssignments(input: Record<string, never>): Promise<{ assignments: Record<string, Assignment> }>;
    setAssignments(input: { assignments: Record<string, Assignment> }): Promise<{ saved: boolean }>;
  };
  const [models, setModels] = createSignal<ModelOption[]>([]);
  const [loading, setLoading] = createSignal(false);
  const [error, setError] = createSignal("");
  const [filter, setFilter] = createSignal("");
  onMount(() => {
    void refresh();
    void syncAssignments();
  });

  const syncAssignments = async () => {
    try {
      const document = await router.getAssignments({});
      saved.set(document.assignments as typeof saved.value);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load saved agent assignments.");
    }
  };

  const refresh = async () => {
    setLoading(true);
    setError("");
    try {
      // The authenticated server ref is supplied by OpenCode; credentials never enter plugin storage.
      const client = ctx.client as unknown as { provider: { list(): Promise<unknown> } };
      const response = await client.provider.list();
      const payload = response && typeof response === "object" && "data" in response
        ? (response as { data: unknown }).data
        : response;
      setModels(readProviderModels(payload));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load provider inventory.");
    } finally {
      setLoading(false);
    }
  };

  const options = createMemo(() => {
    const query = filter().trim().toLocaleLowerCase();
    return models().filter((item) => !query ||
      item.modelId.toLocaleLowerCase().includes(query) ||
      item.provider.toLocaleLowerCase().includes(query));
  });

  const key = (model?: ModelOption) => model ? model.provider + "::" + model.modelId : "";
  let mutationQueue: Promise<void> = Promise.resolve();

  const parse = (value: string) => {
    const split = value.indexOf("::");
    if (split < 1) return undefined;
    const found = models().find((item) => item.provider === value.slice(0, split) && item.modelId === value.slice(split + 2));
    return found ? { ...found } : undefined;
  };

  const save = (role: Role, slot: "primary" | "fallback", value: string) => {
    const perform = async () => {
    const reference = parse(value);
    const next = structuredClone(saved.value ?? {}) as Record<string, Assignment>;
    const current = next[role];
    if (!value && slot === "primary") delete next[role];
    else if (!value && slot === "fallback") {
      if (current) delete current.fallback;
    } else {
      if (!reference) return;
      const assignment: Assignment = current ? structuredClone(current) : { primary: reference };
      if (slot === "primary") assignment.primary = reference;
      else assignment.fallback = reference;
      if (assignment.fallback && key(assignment.primary) === key(assignment.fallback)) {
        setError("Primary and fallback must be different models.");
        return;
      }
      next[role] = assignment;
    }
    setError("");
    try {
      await router.setAssignments({ assignments: next });
      saved.set(next as typeof saved.value);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save agent assignments.");
    }
    };
    const queued = mutationQueue.then(perform, perform);
    mutationQueue = queued.then(() => undefined, () => undefined);
    return queued;
  };

  return (
    <ctx.ui.SettingsLayout
      title="Wicked Model Hub"
      description="Discover connected models and assign specialized models to Wicked Code agents."
      actions={<ctx.ui.Button variant="neutral" busy={loading()} onClick={() => void refresh()}>Refresh models</ctx.ui.Button>}
    >
      <ctx.ui.SettingsSection title="Model inventory" footer={error() || "Only models reported by the OpenCode server running this plugin are listed. Capability details are not inferred."}>
        <div class="wicked-hub-toolbar">
          <label>
            <span>Search models</span>
            <input value={filter()} onInput={(event) => setFilter(event.currentTarget.value)} placeholder="Filter provider or model…" />
          </label>
        </div>
        <div class="wicked-hub-inventory">
          <Show when={!loading()} fallback={<p>Loading provider inventory…</p>}>
            <Show when={options().length > 0} fallback={<p>No models found. Connect a provider or refresh the inventory.</p>}>
              <For each={options()}>
                {(item) => <div class="wicked-hub-model"><strong>{item.modelId}</strong><span>{item.provider}</span></div>}
              </For>
            </Show>
          </Show>
        </div>
      </ctx.ui.SettingsSection>
      <ctx.ui.SettingsSection title="Agent model assignments" footer="Assignments are persisted by the server plugin. OpenCode's current model-resolve hook only switches within the active provider, so cross-provider assignments are saved but will not route yet. Capability support is not inferred, and tool permissions remain unchanged.">
        <For each={ROLES}>
          {(role) => {
            const assignment = () => saved.value?.[role.id] as Assignment | undefined;
            return (
              <div class="wicked-hub-role">
                <div class="wicked-hub-role-heading"><strong>{role.title}</strong><span>{assignment() ? "Configured" : "Unassigned"}</span></div>
                <p>{role.description}</p>
                <label>
                  <span>Primary model</span>
                  <select value={key(assignment()?.primary)} onChange={(event) => save(role.id, "primary", event.currentTarget.value)}>
                    <option value="">Not assigned</option>
                    <For each={models()}>{(item) => <option value={key(item)}>{item.provider} / {item.modelId}</option>}</For>
                  </select>
                </label>
                <label>
                  <span>Fallback model</span>
                  <select disabled={!assignment()?.primary} value={key(assignment()?.fallback)} onChange={(event) => save(role.id, "fallback", event.currentTarget.value)}>
                    <option value="">No fallback</option>
                    <For each={models()}>{(item) => <option value={key(item)}>{item.provider} / {item.modelId}</option>}</For>
                  </select>
                </label>
              </div>
            );
          }}
        </For>
      </ctx.ui.SettingsSection>
    </ctx.ui.SettingsLayout>
  );
}

const setup: Plugin.Setup<typeof definition> = (ctx) => {
  ctx.add(Style, MODEL_HUB_CSS);
  const Page: Component<{ target?: string }> = (props) => <ModelHubPage ctx={ctx} target={props.target} />;
  ctx.add(SettingsPage, {
    id: "wicked-model-hub",
    title: "Wicked Model Hub",
    entries: [
      { id: "wicked-model-hub", title: "Wicked Model Hub", keywords: "models providers agents routing local ollama lm studio" },
      ...ROLES.map((role) => ({ id: "wicked-agent-" + role.id, title: role.title + " model", description: role.description, keywords: "agent model primary fallback" })),
    ],
    render: (input) => <Page target={input.target} />,
  });
  ctx.add(Command, () => ({
    id: "open-model-hub",
    title: "Open Wicked Model Hub",
    group: "Wicked Code",
    run: () => ctx.layout.settings("wicked-model-hub"),
  }));
};

export default setup;
