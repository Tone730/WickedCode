import { spawn } from "node:child_process";
import { access, copyFile, mkdir, realpath, readdir, stat } from "node:fs/promises";
import { constants } from "node:fs";
import { delimiter, basename, isAbsolute, join, relative, resolve, sep } from "node:path";
import { randomUUID } from "node:crypto";
import { dialog } from "electron";
import { Schema } from "effect";
import type { Plugin } from "@opencode/plugin/gui";
import { OperatorIpc } from "./operator-ipc";
import { classifyIncomingFile } from "../runtime/file-intake";
import { evaluateCommand, type CommandRequest } from "../operator/command-policy";

const WorkspaceState = Schema.String;
const AuditState = Schema.Array(Schema.Struct({
  at: Schema.String,
  executable: Schema.String,
  purpose: Schema.String,
  risk: Schema.String,
  status: Schema.String,
  exitCode: Schema.optional(Schema.Number),
}));

function within(root: string, target: string): boolean {
  const rel = relative(root, target);
  return rel === "" || (!rel.startsWith(".."+sep) && rel !== ".." && !isAbsolute(rel));
}

function envForTools(): NodeJS.ProcessEnv {
  const allowed = ["PATH", "PATHEXT", "SYSTEMROOT", "WINDIR", "TEMP", "TMP", "USERPROFILE", "HOME", "APPDATA", "LOCALAPPDATA", "PROGRAMFILES", "PROGRAMFILES(X86)", "COMMONPROGRAMFILES", "LANG", "LC_ALL"];
  const result: NodeJS.ProcessEnv = {};
  for (const key of allowed) {
    const value = process.env[key];
    if (value !== undefined) result[key] = value;
  }
  return result;
}

async function resolveTool(executable: string, workspaceRoot: string): Promise<string> {
  const name = basename(executable);
  if (name !== executable || name.includes("/") || name.includes("\\")) throw new Error("Only a reviewed executable name is accepted.");
  const extensions = process.platform === "win32"
    ? (process.env.PATHEXT ?? ".EXE;.COM").split(";").filter((extension) => [".EXE", ".COM"].includes(extension.toUpperCase()))
    : [""];
  for (const folder of (process.env.PATH ?? "").split(delimiter).filter(Boolean)) {
    const candidateFolder = await realpath(folder).catch(() => undefined);
    if (!candidateFolder || within(workspaceRoot, candidateFolder)) continue;
    for (const extension of extensions) {
      const candidate = join(candidateFolder, name + extension);
      try {
        const resolved = await realpath(candidate);
        const info = await stat(resolved);
        if (!info.isFile() || within(workspaceRoot, resolved)) continue;
        if (process.platform !== "win32") await access(resolved, constants.X_OK);
        return resolved;
      } catch {
        // Try the next trusted PATH directory or platform executable extension.
      }
    }
  }
  throw new Error("Executable was not found in trusted system PATH directories.");
}

async function runProcess(executable: string, args: string[], cwd: string, signal: AbortSignal): Promise<{ exitCode: number; stdout: string; stderr: string; durationMs: number }> {
  const started = Date.now();
  return await new Promise((resolvePromise, reject) => {
    const child = spawn(executable, args, {
      cwd,
      env: envForTools(),
      shell: false,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    let outputBytes = 0;
    let finished = false;
    const finishError = (error: Error) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      reject(error);
    };
    const abort = () => { child.kill(); finishError(new Error("Command cancelled by the user.")); };
    signal.addEventListener("abort", abort, { once: true });
    const timer = setTimeout(() => {
      child.kill();
      finishError(new Error("Command timed out after 15 minutes."));
    }, 15 * 60_000);
    const collect = (target: "stdout" | "stderr", chunk: Buffer) => {
      outputBytes += chunk.byteLength;
      if (outputBytes > 2 * 1024 * 1024) {
        child.kill();
        finishError(new Error("Command output exceeded the 2 MiB limit."));
        return;
      }
      if (target === "stdout") stdout += chunk.toString("utf8");
      else stderr += chunk.toString("utf8");
    };
    child.stdout.on("data", (chunk: Buffer) => collect("stdout", chunk));
    child.stderr.on("data", (chunk: Buffer) => collect("stderr", chunk));
    child.on("error", (error) => finishError(error));
    child.on("close", (code) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      resolvePromise({ exitCode: code ?? -1, stdout, stderr, durationMs: Date.now() - started });
    });
  });
}

export const operatorMain: Plugin.MainSetup = async (ctx) => {\n  const { dialog } = await import("electron");
  const workspace = ctx.storage.store("operator-workspace", { schema: WorkspaceState, initial: "" });
  const audit = ctx.storage.store("operator-audit", { schema: AuditState, initial: [] });
  const state = () => ({ workspaceRoot: workspace.value, active: Boolean(workspace.value) });

  const provider = ctx.provide(OperatorIpc, {
    state,
    chooseWorkspace: async () => {
      const parent = ctx.windows.focused();
      const options = { title: "Choose Wicked Code workspace", properties: ["openDirectory", "createDirectory"] as ("openDirectory" | "createDirectory")[] };
      const result = parent ? await dialog.showOpenDialog(parent, options) : await dialog.showOpenDialog(options);
      if (result.canceled || !result.filePaths[0]) return workspace.value;
      const root = await realpath(result.filePaths[0]);
      const info = await stat(root);
      if (!info.isDirectory()) throw new Error("Selected workspace is not a directory.");
      workspace.set(root);
      provider.changed();
      ctx.log.write("info", "Wicked Operator workspace selected", { workspace: root });
      return root;
    },
    listWorkspaceFiles: async (input) => {
      if (!workspace.value) throw new Error("Choose a workspace first.");
      const root = await realpath(workspace.value);
      const requested = resolve(root, input.path ?? ".");
      const directory = await realpath(requested);
      if (!within(root, directory)) throw new Error("Directory is outside the selected workspace.");
      const entries = await readdir(directory, { withFileTypes: true });
      return entries.slice(0, 500).map((entry) => (entry.isDirectory() ? "[DIR] " : "") + entry.name).sort();
    },
    attachFiles: async () => {
      if (!workspace.value) throw new Error("Choose a workspace first.");
      const root = await realpath(workspace.value);
      const parent = ctx.windows.focused();
      const options = { title: "Attach files to Wicked Code workspace", properties: ["openFile", "multiSelections"] as ("openFile" | "multiSelections")[] };
      const result = parent ? await dialog.showOpenDialog(parent, options) : await dialog.showOpenDialog(options);
      if (result.canceled) return [];
      if (result.filePaths.length > 30) throw new Error("Attach up to 30 files at a time.");
      const directory = join(root, ".wicked", "attachments");
      await mkdir(directory, { recursive: true });
      const realDirectory = await realpath(directory);
      if (!within(root, realDirectory)) throw new Error("Attachment directory escaped the workspace.");
      const attached = [];
      let totalAttachmentBytes = 0;
      const maxSingleAttachmentBytes = 250 * 1024 * 1024;
      const maxTotalAttachmentBytes = 500 * 1024 * 1024;
      for (const selected of result.filePaths) {
        const source = await realpath(selected);
        const info = await stat(source);
        if (!info.isFile()) continue;
        if (info.size > maxSingleAttachmentBytes) throw new Error("Each attachment must be 250 MiB or smaller.");
        totalAttachmentBytes += info.size;
        if (totalAttachmentBytes > maxTotalAttachmentBytes) throw new Error("Attachments in one batch must total 500 MiB or less.");
        const record = classifyIncomingFile({ name: basename(source), sizeBytes: info.size });
        if (!record.accepted) throw new Error(record.warnings.join(" "));
        const destinationName = randomUUID() + "-" + basename(source).replace(/[^a-zA-Z0-9._-]/g, "_").slice(-160);
        const destination = join(realDirectory, destinationName);
        await copyFile(source, destination, constants.COPYFILE_EXCL);
        attached.push({
          name: record.name,
          relativePath: relative(root, destination),
          kind: record.kind,
          extraction: record.extraction,
          sizeBytes: record.sizeBytes,
          warnings: [...record.warnings],
        });
      }
      ctx.log.write("info", "Files attached to Wicked workspace", { count: attached.length });
      return attached;
    },
    runCommand: async (input, caller) => {
      if (!workspace.value) throw new Error("Choose a workspace first.");
      const root = await realpath(workspace.value);
      const cwd = await realpath(resolve(root, input.cwd));
      if (!within(root, cwd)) throw new Error("Command working directory escaped the workspace.");
      const request: CommandRequest = {
        executable: input.executable,
        args: [...input.args],
        cwd,
        workspaceRoot: root,
        purpose: input.purpose,
      };
      const decision = evaluateCommand(request);
      if (!decision.allowed || decision.approval === "blocked") {
        ctx.log.write("warn", "Wicked Operator command denied", { executable: input.executable, reason: decision.reason });
        return { status: "denied", risk: decision.risk, approval: decision.approval, reason: decision.reason };
      }
      if (decision.approval === "per-command") {
        const details = [
          "Purpose: " + input.purpose,
          "Executable: " + input.executable,
          "Arguments: " + JSON.stringify(input.args),
          "Working directory: " + cwd,
          "Risk: " + decision.risk,
          "Reason: " + decision.reason,
        ].join("\n");
        const parent = ctx.windows.focused();
        const confirmation = parent
          ? await dialog.showMessageBox(parent, { type: "warning", title: "Approve Wicked Operator command?", message: "Wicked Code wants to run a command that can change files or affect external services.", detail: details, buttons: ["Run command", "Cancel"], defaultId: 1, cancelId: 1, noLink: true })
          : await dialog.showMessageBox({ type: "warning", title: "Approve Wicked Operator command?", message: "Wicked Code wants to run a command.", detail: details, buttons: ["Run command", "Cancel"], defaultId: 1, cancelId: 1, noLink: true });
        if (confirmation.response !== 0) return { status: "approval-required", risk: decision.risk, approval: decision.approval, reason: "User declined or did not approve the command." };
      }
      if (caller.signal.aborted) return { status: "failed", risk: decision.risk, approval: decision.approval, reason: "Request cancelled." };
      try {
        const resolvedExecutable = await resolveTool(input.executable, root);
        const output = await runProcess(resolvedExecutable, [...input.args], cwd, caller.signal);
        audit.set([...audit.value.slice(-199), { at: new Date().toISOString(), executable: input.executable, purpose: input.purpose, risk: decision.risk, status: "completed", exitCode: output.exitCode }]);
        ctx.log.write("info", "Wicked Operator command completed", { executable: input.executable, risk: decision.risk, exitCode: output.exitCode });
        return { status: "completed", risk: decision.risk, approval: decision.approval, reason: decision.reason, ...output };
      } catch (error) {
        const message = error instanceof Error ? error.message : "Command failed.";
        audit.set([...audit.value.slice(-199), { at: new Date().toISOString(), executable: input.executable, purpose: input.purpose, risk: decision.risk, status: "failed" }]);
        ctx.log.write("error", "Wicked Operator command failed", { executable: input.executable, error: message });
        return { status: "failed", risk: decision.risk, approval: decision.approval, reason: message };
      }
    },
  });

  return () => provider.dispose();
};
