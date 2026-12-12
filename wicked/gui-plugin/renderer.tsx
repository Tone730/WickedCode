import { createMemo, createSignal, For, onMount, Show, type Component } from "solid-js";
import { Command, SettingsPage, type Plugin } from "@opencode/plugin/gui";
import type definition from "./index";
import "./model-hub.css";

type ModelOption = { provider: string; modelId: string };
type Role = "orchestrator" | "planner" | "coder" | "reviewer" | "debugger" | "researcher" | "tester" | "documentation";
type Assignment = { primary: ModelOption; fallback?: ModelOption };
type Assignments = Partial<Record<Role, Assignment>>;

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

function readModels(value: unknown): ModelOption[] {
  const root = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const source = Array.isArray(root.all) ? root.all : Array.isArray(root.providers) ? root.providers : [];
  const result: ModelOption[] = [];
  for (const item of source) {
    if (!item || typeof item !== "object") continue;
    const provider = item as Record<string, unknown>;
    const providerID = typeof provider.id === "string" ? provider.id : typeof provider.providerID === "string" ? provider.providerID : undefined;
    const models = provider.models && typeof provider.models === "object" ? provider.models as Record<string, unknown> : {};
    if (!providerID) continue;
    for (const [modelId, metadata] of Object.entries(models)) {
      if (metadata && typeof metadata === "object" && (metadata as Record<string, unknown>).status === "disabled") continue;
      result.push({ provider: providerID, modelId });
    }
  }
  return result.sort((a, b) => a.provider.localeCompare(b.provider) || a.modelId.localeCompare(b.modelId));
}

function ModelHubPage(props: {
  ctx: Parameters<Plugin.Setup<typeof definition>>[0];
  target?: string;
}) {
  const ctx = props.ctx;
  const saved = ctx.stores.assignments;
  const [models, setModels] = createSignal<ModelOption[]>([]);
  const [loading, setLoading] = createSignal(false);
  const [error, setError] = createSignal("");
  const [filter, setFilter] = createSignal("");
  const [selectedServer, setSelectedServer] = createSignal("");\n\n  onMount(() => void refresh());

  const servers = createMemo(() => ctx.servers.list().map((id) => ctx.servers.get(id)).filter((item) => item));
  const server = createMemo(() => {
    const list = servers();
    return list.find((item) => item?.id === selectedServer()) ?? list.find((item) => item?.builtin) ?? list[0];
  });

  const refresh = async () => {
    const active = server();
    if (!active) {
      setModels([]);
      setError("No connected OpenCode server is available.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      // The authenticated server ref is supplied by OpenCode; credentials never enter plugin storage.
      const client = active.client as unknown as { provider: { list(): Promise<unknown> } };
      const response = await client.provider.list();
      const payload = response && typeof response === "object" && "data" in response
        ? (response as { data: unknown }).data
        : response;
      setModels(readModels(payload));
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
  const parse = (value: string) => {
    const split = value.indexOf("::");
    if (split < 1) return undefined;
    const found = models().find((item) => item.provider === value.slice(0, split) && item.modelId === value.slice(split + 2));
    return found ? { ...found } : undefined;
  };

  const save = (role: Role, slot: "primary" | "fallback", value: string) => {
    const reference = parse(value);
    const current = saved.value?.[role] as Assignment | undefined;
    if (!value && slot === "primary") {
      saved.update((draft) => { delete draft[role]; });
      return;
    }
    if (!value && slot === "fallback") {
      if (!current) return;
      saved.update((draft) => {
        const assignment = draft[role] as Assignment | undefined;
        if (assignment) delete assignment.fallback;
      });
      return;
    }
    if (!reference) return;
    const next: Assignment = current ? structuredClone(current) : { primary: reference };
    if (slot === "primary") next.primary = reference;
    else next.fallback = reference;
    if (next.fallback && key(next.primary) === key(next.fallback)) {
      setError("Primary and fallback must be different models.");
      return;
    }
    setError("");
    saved.update((draft) => { draft[role] = next; });
  };

  return (
    <ctx.ui.SettingsLayout
      title="Wicked Model Hub"
      description="Discover connected models and assign specialized models to Wicked Code agents."
      actions={<ctx.ui.Button variant="neutral" busy={loading()} onClick={() => void refresh()}>Refresh models</ctx.ui.Button>}
    >
      <ctx.ui.SettingsSection title="Model inventory" footer={error() || "Only models reported by the selected connected server are listed. Capability details are not inferred."}>
        <div class="wicked-hub-toolbar">
          <label>
            <span>Server</span>
            <select value={selectedServer() || server()?.id || ""} onChange={(event) => { setSelectedServer(event.currentTarget.value); void refresh(); }}>
              <For each={servers()}>{(item) => <option value={item!.id}>{item!.name}</option>}</For>
            </select>
          </label>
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
      <ctx.ui.SettingsSection title="Agent model assignments" footer="Assignments are stored in OpenCode's plugin settings. These preferences do not override OpenCode's tool permissions or confirm model capability support.">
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
