import { createSignal, For, onMount, Show, type Component } from "solid-js";
import type { Plugin } from "@opencode/plugin/gui";
import { OperatorIpc } from "./operator-ipc";
import { AgentRouterRpc } from "./rpc-contract";
import type { definition } from "./definition";

type Context = Parameters<Plugin.Setup<typeof definition>>[0];

export const OperatorPanel: Component<{ ctx: Context }> = (props) => {
  const ctx = props.ctx;
  const operator = ctx.main(OperatorIpc);
  const router = () => ctx.client.rpc(AgentRouterRpc) as unknown as {
    getRobloxStudioMcp(input: Record<string, never>): Promise<{ enabled: boolean }>;
    setRobloxStudioMcp(input: { enabled: boolean }, options?: { signal?: AbortSignal }): Promise<{ enabled: boolean; message: string }>;
    getUnrealMcp(input: Record<string, never>): Promise<{ enabled: boolean; port: number }>;
    setUnrealMcp(input: { enabled: boolean; port: number }, options?: { signal?: AbortSignal }): Promise<{ enabled: boolean; port: number; message: string }>;
  };
  const SettingsSection = ctx.ui.SettingsSection;
  const Button = ctx.ui.Button;
  const [workspace, setWorkspace] = createSignal(operator.state()?.workspaceRoot ?? "");
  const [files, setFiles] = createSignal<string[]>([]);
  const [attachments, setAttachments] = createSignal<Array<{ name: string; relativePath: string; kind: string; extraction: string; sizeBytes: number; warnings: string[] }>>([]);
  const [executable, setExecutable] = createSignal("bun");
  const [argsJson, setArgsJson] = createSignal('["test"]');
  const [purpose, setPurpose] = createSignal("Run the project test suite");
  const [busy, setBusy] = createSignal(false);
  const [output, setOutput] = createSignal("");
  const [error, setError] = createSignal("");
  const [robloxMcpEnabled, setRobloxMcpEnabled] = createSignal(false);
  const [robloxMcpMessage, setRobloxMcpMessage] = createSignal("");
  const [unrealMcpEnabled, setUnrealMcpEnabled] = createSignal(false);
  const [unrealMcpPort, setUnrealMcpPort] = createSignal("8000");
  const [unrealMcpMessage, setUnrealMcpMessage] = createSignal("");

  onMount(() => { void refreshRobloxMcp(); void refreshUnrealMcp(); });

  const refreshRobloxMcp = async () => {
    try { setRobloxMcpEnabled((await router().getRobloxStudioMcp({})).enabled); }
    catch (cause) { setRobloxMcpMessage(cause instanceof Error ? cause.message : "Could not read Roblox Studio MCP state."); }
  };

  const refreshUnrealMcp = async () => {
    try {
      const state = await router().getUnrealMcp({});
      setUnrealMcpEnabled(state.enabled);
      setUnrealMcpPort(String(state.port));
    } catch (cause) { setUnrealMcpMessage(cause instanceof Error ? cause.message : "Could not read Unreal MCP state."); }
  };

  const toggleUnrealMcp = async () => {
    const port = Number(unrealMcpPort());
    if (!Number.isInteger(port) || port < 1024 || port > 65535) { setError("Unreal MCP port must be between 1024 and 65535."); return; }
    setBusy(true);
    setError("");
    try {
      const result = await router().setUnrealMcp({ enabled: !unrealMcpEnabled(), port }, { signal: ctx.signal });
      setUnrealMcpEnabled(result.enabled);
      setUnrealMcpMessage(result.message);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not update Unreal MCP connection."); }
    finally { setBusy(false); }
  };

  const toggleRobloxMcp = async () => {
    setBusy(true);
    setError("");
    try {
      const result = await router().setRobloxStudioMcp({ enabled: !robloxMcpEnabled() }, { signal: ctx.signal });
      setRobloxMcpEnabled(result.enabled);
      setRobloxMcpMessage(result.message);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update Roblox Studio MCP connection.");
    } finally { setBusy(false); }
  };

  const chooseWorkspace = async () => {
    setError("");
    try {
      const selected = await operator.chooseWorkspace({ signal: ctx.signal });
      setWorkspace(selected);
      if (selected) await refreshFiles();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not choose workspace.");
    }
  };

  const refreshFiles = async () => {
    try {
      setFiles([...(await operator.listWorkspaceFiles({ path: "." }, { signal: ctx.signal }))]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not list workspace files.");
    }
  };

  const attach = async () => {
    setBusy(true);
    setError("");
    try {
      const result = await operator.attachFiles({ signal: ctx.signal });
      setAttachments((current) => [...current, ...result.map((file) => ({ ...file, warnings: [...file.warnings] }))]);
      await refreshFiles();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not attach files.");
    } finally {
      setBusy(false);
    }
  };

  const run = async () => {
    let args: unknown;
    try { args = JSON.parse(argsJson()); } catch {
      setError("Arguments must be a JSON array of strings, for example [\"test\", \"--watch\"]");
      return;
    }
    if (!Array.isArray(args) || !args.every((value) => typeof value === "string")) {
      setError("Arguments must be a JSON array containing only strings.");
      return;
    }
    setBusy(true);
    setError("");
    setOutput("");
    try {
      const result = await operator.runCommand({
        executable: executable().trim(),
        args,
        cwd: ".",
        purpose: purpose().trim(),
      }, { signal: ctx.signal });
      setOutput([
        `Status: ${result.status}`,
        `Risk: ${result.risk} · Approval: ${result.approval}`,
        result.reason,
        result.exitCode === undefined ? "" : `Exit code: ${result.exitCode}`,
        result.stdout ?? "",
        result.stderr ?? "",
      ].filter(Boolean).join("\n"));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Operator command failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <SettingsSection title="Wicked Operator" footer="Read-only inspection can run directly. Builds, edits, installs, and network operations show a native approval prompt. Commands run without a shell and are limited to the selected workspace.">
      <div class="wicked-operator-workspace">
        <div><strong>Workspace</strong><p>{workspace() || "No project selected"}</p></div>
        <Button variant="neutral" onClick={() => void chooseWorkspace()}>Choose workspace</Button>
        <ctx.ui.Button variant="neutral" disabled={!workspace()} onClick={() => void refreshFiles()}>Refresh files</ctx.ui.Button>
        <ctx.ui.Button variant="neutral" busy={busy()} disabled={!workspace()} onClick={() => void attach()}>Attach files</ctx.ui.Button>
      </div>
      <div class="wicked-operator-roblox">
        <div><strong>Roblox Studio MCP</strong><p>Connect Wicked Code to your local Roblox Studio session for Luau editing, asset workflows, and private-place playtesting.</p></div>
        <Button variant="neutral" busy={busy()} onClick={() => void toggleRobloxMcp()}>{robloxMcpEnabled() ? "Disconnect Studio" : "Connect Studio"}</Button>
      </div>
      <Show when={robloxMcpMessage()}><p class="wicked-operator-note">{robloxMcpMessage()}</p></Show>
      <div class="wicked-operator-roblox">
        <div><strong>Unreal Engine / UEFN MCP</strong><p>Connect to the editor's local MCP server for scene, Blueprint, Verse, asset, and play-session workflows.</p></div>
        <label><span>Local port</span><input type="number" min="1024" max="65535" value={unrealMcpPort()} onInput={(event) => setUnrealMcpPort(event.currentTarget.value)} /></label>
        <Button variant="neutral" busy={busy()} onClick={() => void toggleUnrealMcp()}>{unrealMcpEnabled() ? "Disconnect Editor" : "Connect Editor"}</Button>
      </div>
      <Show when={unrealMcpMessage()}><p class="wicked-operator-note">{unrealMcpMessage()}</p></Show>
      <p class="wicked-operator-note">Before connecting, enable Assistant → Manage MCP Servers → Enable Studio as MCP server in Roblox Studio. Studio MCP can access places you can open; Roblox Studio's per-game permissions control Open Cloud actions.</p>
      <Show when={files().length > 0}>
        <div class="wicked-operator-files"><For each={files()}>{(file) => <span>{file}</span>}</For></div>
      </Show>
      <Show when={attachments().length > 0}>
        <div class="wicked-operator-attachments">
          <strong>Attached files</strong>
          <For each={attachments()}>{(file) => <div><span>{file.name}</span><small>{file.kind} · {file.extraction} · {(file.sizeBytes / 1024 / 1024).toFixed(2)} MiB</small></div>}</For>
        </div>
      </Show>
      <div class="wicked-operator-command">
        <label><span>Executable</span><input value={executable()} onInput={(event) => setExecutable(event.currentTarget.value)} placeholder="bun" /></label>
        <label><span>Arguments (JSON array, not shell text)</span><input value={argsJson()} onInput={(event) => setArgsJson(event.currentTarget.value)} /></label>
        <label><span>Purpose</span><input value={purpose()} onInput={(event) => setPurpose(event.currentTarget.value)} /></label>
        <ctx.ui.Button variant="neutral" busy={busy()} disabled={!workspace() || !executable().trim() || !purpose().trim()} onClick={() => void run()}>Run command</ctx.ui.Button>
      </div>
      <Show when={error()}><p class="wicked-operator-error">{error()}</p></Show>
      <Show when={output()}><pre class="wicked-operator-output">{output()}</pre></Show>
      <p class="wicked-operator-note">Unknown file formats can be attached as opaque originals. Archives are not extracted or executed automatically. Full document, image, audio, and video understanding depends on the configured parser/model tools.</p>
    </SettingsSection>
  );
};
