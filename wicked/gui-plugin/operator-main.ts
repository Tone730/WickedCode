import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { arch, cpus, freemem, homedir, platform, release, totalmem } from "node:os";
import { access, copyFile, link, lstat, mkdir, realpath, readdir, rename, stat, statfs, readFile, unlink, writeFile } from "node:fs/promises";
import { constants } from "node:fs";
import { delimiter, basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { Schema } from "effect";
import type { Plugin } from "@opencode/plugin/gui";
import { OperatorIpc } from "./operator-ipc";
import { classifyIncomingFile } from "../runtime/file-intake";
import { evaluateCommand, requiresNativeCommandApproval, type CommandRequest } from "../operator/command-policy";
import { authorizeFileOperation, validateWorkspaceRelativePath } from "../operator/file-management";
import { authorizeFileRestore, isFileRecoveryExpired, type FileRecoverySnapshot } from "../operator/file-recovery";
import { createOperatorJournal, type OperatorJournalEvent } from "../operator/action-journal";
import { buildLlamaServerArgs, llamaServerHealthUrl, validateLlamaServerOptions } from "../runtime/llama-server";
import { listInstallRecords } from "../runtime/install-store";
import { modelArtifactFilename } from "../runtime/download";
import { probeHardware } from "../runtime/probe";
import { resolveScreenDisplayId } from "../operator/screen-capture";
import { parseWindowsUiaSnapshot } from "../operator/windows-uia-protocol";
import type { AccessibilitySnapshot } from "../operator/desktop-accessibility";
import { prepareWindowsUiaAction, type WindowsUiaActionRequest } from "../operator/windows-uia-actions";
import { executeWindowsUiaAction } from "../operator/windows-uia-executor";
import { waitForWindowsForegroundHotkey } from "../operator/windows-foreground-hotkey";
import { createTemporaryWindowsUiaPermission } from "../operator/windows-uia-permission";
import { deleteTaskTemplate, listTaskTemplates, readTaskTemplate, saveTaskTemplate } from "../operator/task-template-library";
import { importTaskTemplate } from "../operator/task-template";
import { deleteTaskPlan, listTaskPlans, readTaskPlan, saveTaskPlan } from "../operator/task-plan-store";
import { TaskOperationApprovalRequiredError } from "../operator/task-errors";
import type { TaskPlan } from "../operator/task-plan";
import { createBlenderGameAssetJobPlan } from "../runtime/blender-game-asset-pipeline";
import { assertTaskWorkspace, getTaskWorkspaceRoot } from "../operator/task-workspace-binding";
import { createOperatorTaskProvider } from "../operator/operator-task-provider";
import type { OperatorTaskIpcHandlers, OperatorTaskCaller } from "../operator/operator-task-host";
import { awaitWithAbort } from "../operator/abortable";
import { isManagedProcessAlive, terminateManagedProcess } from "../runtime/managed-process";
import { createBackgroundTeacherPreferencesStore } from "../runtime/background-teacher-preferences-store";
import { createRecommendedBackgroundTeacherPreferences } from "../runtime/background-teacher-preferences";
import { createBackgroundTeacherDesktopService } from "../runtime/background-teacher-desktop-service";
import { PersistentStudentAdapterStore } from "../runtime/student-adapter-store";
import { createStudentLlamaServerManager } from "../runtime/student-llama-server-manager";
import { createStudentTrainingDesktopService, type StudentTrainingDesktopService } from "../runtime/student-training-desktop-service";
import { createCatalogStudentTrainingBackend } from "../runtime/student-training-host";
import { createStudentTrainingLocalBenchmark } from "../runtime/student-training-local-benchmark";
import { loadApprovedTeacherTrainingExamples } from "../runtime/student-training-example-source";
import { LLAMA_CPP_LORA_CONVERTER_REVISION } from "../runtime/student-adapter-conversion";

let llamaServerProcess: ChildProcess | undefined;
let llamaServerState = { running: false, port: 8080, modelId: "", executable: "", log: "" };

function configuredOpenCodeConfigDirectory(): string {
  const explicit = process.env.OPENCODE_CONFIG_DIR?.trim();
  const xdg = process.env.XDG_CONFIG_HOME?.trim();
  const appData = process.env.APPDATA?.trim();
  return explicit ? resolve(explicit) : xdg ? resolve(xdg, "opencode") : appData ? resolve(appData, "opencode") : resolve(homedir(), ".config", "opencode");
}

function configuredTaskTemplateDirectory(): string {
  return join(configuredOpenCodeConfigDirectory(), "wicked-code", "task-templates");
}

function configuredTaskPlanDirectory(): string {
  return join(configuredOpenCodeConfigDirectory(), "wicked-code", "task-plans");
}

function hasBundledVulkanDevice(): boolean {
  if (process.platform !== "win32" || process.arch !== "x64") return false;
  const executable = join(configuredOpenCodeConfigDirectory(), "wicked-code", "runtime", "win-x64-vulkan", "llama-server.exe");
  try {
    const result = spawnSync(executable, ["--list-devices"], {
      encoding: "utf8",
      timeout: 10_000,
      windowsHide: true,
      maxBuffer: 1024 * 1024,
    });
    const output = (result.stdout ?? "") + "\n" + (result.stderr ?? "");
    return result.status === 0 && /\bVulkan\d+\s*:/i.test(output);
  } catch {
    return false;
  }
}

async function resolveBundledLlamaServer(workspaceRoot: string, preferVulkan: boolean): Promise<string> {
  if (process.platform === "win32" && process.arch === "x64") {
    const runtimeRoots = [
      ...(preferVulkan ? [join(configuredOpenCodeConfigDirectory(), "wicked-code", "runtime", "win-x64-vulkan")] : []),
      join(configuredOpenCodeConfigDirectory(), "wicked-code", "runtime", "win-x64"),
    ];
    for (const runtimeRoot of runtimeRoots) {
      const candidate = join(runtimeRoot, "llama-server.exe");
      try {
        const realRoot = await realpath(runtimeRoot);
        const executable = await realpath(candidate);
        const info = await stat(executable);
        if (within(realRoot, executable) && info.isFile() && info.size > 0) return executable;
      } catch {
        // Try the next bundled runtime or a separately installed runtime.
      }
    }
  }
  return await resolveTool("llama-server", workspaceRoot);
}

function configuredModelDirectory(): string {
  const custom = process.env.WICKED_MODEL_DIR?.trim();
  return custom ? resolve(custom) : join(configuredOpenCodeConfigDirectory(), "models");
}

function appendLlamaLog(chunk: Buffer): void {
  llamaServerState = { ...llamaServerState, log: (llamaServerState.log + chunk.toString("utf8")).slice(-48_000) };
}

const WorkspaceState = Schema.String;
const JournalEventState = Schema.Struct({
  id: Schema.String,
  timestamp: Schema.String,
  kind: Schema.String,
  status: Schema.String,
  title: Schema.String,
  summary: Schema.optional(Schema.String),
  workspace: Schema.optional(Schema.String),
  tool: Schema.optional(Schema.String),
  target: Schema.optional(Schema.String),
  durationMs: Schema.optional(Schema.Number),
  risk: Schema.optional(Schema.String),
  approval: Schema.optional(Schema.String),
  artifactIds: Schema.optional(Schema.Array(Schema.String)),
});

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

async function resolveWindowsUiaHelper(filename: "windows-uia-snapshot.ps1" | "windows-uia-action.ps1" = "windows-uia-snapshot.ps1"): Promise<string> {
  const roots = [...new Set([
    configuredOpenCodeConfigDirectory(),
    resolve(process.cwd(), ".opencode"),
  ])];
  for (const root of roots) {
    try {
      const realRoot = await realpath(root);
      const pluginDirectory = join(root, "plugins", "wicked-code", "dist");
      const realDirectory = await realpath(pluginDirectory);
      if (!within(realRoot, realDirectory)) continue;
      const candidate = join(realDirectory, filename);
      const entry = await lstat(candidate);
      if (entry.isSymbolicLink() || !entry.isFile()) continue;
      const script = await realpath(candidate);
      if (!within(realDirectory, script)) continue;
      return script;
    } catch {
      // Try the next known OpenCode plugin discovery directory.
    }
  }
  throw new Error("The packaged Windows UI Automation helper was not found. Rebuild and restage the Wicked Code plugin.");
}

async function resolveWindowsPowerShell(): Promise<string> {
  const windowsRoot = process.env.SystemRoot ?? process.env.SYSTEMROOT ?? process.env.WINDIR;
  if (!windowsRoot) throw new Error("Windows system directory could not be resolved.");
  const candidate = join(windowsRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  const executable = await realpath(candidate).catch(() => undefined);
  if (!executable || !(await stat(executable).catch(() => undefined))?.isFile()) {
    throw new Error("Windows PowerShell 5.1 was not found at its standard system location.");
  }
  return executable;
}

export const operatorMain: Plugin.MainSetup = async (ctx) => {
  const { dialog, desktopCapturer, screen, globalShortcut, powerMonitor } = await import("electron");
  const workspace = ctx.storage.store("operator-workspace", { schema: WorkspaceState, initial: "" });
  const audit = ctx.storage.store("operator-audit", { schema: AuditState, initial: [] });
  const actionHistory = ctx.storage.store("operator-action-history", { schema: Schema.Array(JournalEventState), initial: [] });
  const journal = createOperatorJournal({ maxEvents: 1_000 });
  for (const event of actionHistory.value) {
    try { journal.append(event as OperatorJournalEvent); } catch { /* Ignore malformed legacy journal entries. */ }
  }
  const recordAction = (event: OperatorJournalEvent) => {
    journal.append(event);
    actionHistory.set(journal.list({ limit: 1_000 }).reverse());
  };
  const state = () => ({ workspaceRoot: workspace.value, active: Boolean(workspace.value) });
  const uiaPermission = createTemporaryWindowsUiaPermission(5 * 60_000);
  let uiaGeneration = 0;
  let uiaPermissionExpiryTimer: ReturnType<typeof setTimeout> | undefined;
  let lastAccessibilitySnapshot: AccessibilitySnapshot | undefined;
  let activeUiaController: AbortController | undefined;
  const revokeWindowsUiaPermission = () => {
    uiaGeneration += 1;
    uiaPermission.revoke();
    if (uiaPermissionExpiryTimer) clearTimeout(uiaPermissionExpiryTimer);
    uiaPermissionExpiryTimer = undefined;
    lastAccessibilitySnapshot = undefined;
    activeUiaController?.abort();
    activeUiaController = undefined;
  };


  const taskHandlers: OperatorTaskIpcHandlers = {
      listWorkspaceFiles: async (input, caller) => {
        if (!workspace.value) throw new Error("Choose a workspace first.");
        const root = await realpath(workspace.value);
        assertTaskWorkspace(root, getTaskWorkspaceRoot(caller));
        const requested = resolve(root, input.path ?? ".");
        const directory = await realpath(requested);
        if (!within(root, directory)) throw new Error("Directory is outside the selected workspace.");
        const entries = await readdir(directory, { withFileTypes: true });
        return entries.slice(0, 500).map((entry) => (entry.isDirectory() ? "[DIR] " : "") + entry.name).sort();
      },
      readTextFile: async (input, caller) => {
        if (!workspace.value) throw new Error("Choose a workspace first.");
        const relativePath = validateWorkspaceRelativePath(input.path);
        const decision = authorizeFileOperation({ kind: "read", path: relativePath }, ["workspace-read"]);
        if (!decision.allowed) throw new Error(decision.reason);
        const root = await realpath(workspace.value);
        assertTaskWorkspace(root, getTaskWorkspaceRoot(caller));
        const requested = resolve(root, ...relativePath.split("/"));
        const parent = await realpath(dirname(requested));
        if (!within(root, parent)) throw new Error("File parent directory is outside the selected workspace.");
        const target = join(parent, basename(requested));
        const entry = await lstat(target);
        if (entry.isSymbolicLink() || !entry.isFile()) throw new Error("Text preview only supports regular, non-symlink files.");
        const file = await realpath(target);
        if (!within(root, file)) throw new Error("File is outside the selected workspace.");
        const info = await stat(file);
        const maxTextBytes = 2 * 1024 * 1024;
        if (info.size > maxTextBytes) throw new Error("Text preview is limited to 2 MiB.");
        const bytes = await readFile(file);
        if (bytes.byteLength !== info.size || bytes.byteLength > maxTextBytes) throw new Error("File changed during preview or exceeded the size limit.");
        if (bytes.includes(0)) throw new Error("Binary files cannot be opened in the text editor.");
        let content: string;
        try { content = new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
        catch { throw new Error("File is not valid UTF-8 text and cannot be opened in the text editor."); }
        const displayPath = relative(root, file).split(sep).join("/");
        recordAction({ id: randomUUID(), timestamp: new Date().toISOString(), kind: "file", status: "completed", title: "Read text file", target: displayPath, workspace: root, summary: "Read-only UTF-8 preview (" + bytes.byteLength + " bytes)." });
        return { path: displayPath, content, sizeBytes: bytes.byteLength, sha256: createHash("sha256").update(bytes).digest("hex") };
      },
      writeTextFile: async (input, caller) => {
        if (!workspace.value) throw new Error("Choose a workspace first.");
        const relativePath = validateWorkspaceRelativePath(input.path);
        const contentBytes = Buffer.byteLength(input.content, "utf8");
        const decision = authorizeFileOperation({ kind: "write-file", path: relativePath, contentBytes }, ["workspace-write"]);
        if (!decision.allowed) throw new Error(decision.reason);
        if (!/^[a-f0-9]{64}$/.test(input.expectedSha256)) throw new Error("A valid original file hash is required before editing.");
        const root = await realpath(workspace.value);
        assertTaskWorkspace(root, getTaskWorkspaceRoot(caller));
        const requested = resolve(root, ...relativePath.split("/"));
        const parent = await realpath(dirname(requested));
        if (!within(root, parent)) throw new Error("File parent directory is outside the selected workspace.");
        const target = join(parent, basename(requested));
        const entry = await lstat(target);
        if (entry.isSymbolicLink() || !entry.isFile()) throw new Error("Editing only supports existing regular, non-symlink files.");
        const file = await realpath(target);
        if (!within(root, file)) throw new Error("File is outside the selected workspace.");
        const original = await readFile(file);
        if (original.byteLength > 2 * 1024 * 1024) throw new Error("Text editing is limited to 2 MiB.");
        if (original.includes(0)) throw new Error("Binary files cannot be edited in the text editor.");
        try { new TextDecoder("utf-8", { fatal: true }).decode(original); }
        catch { throw new Error("Only valid UTF-8 text files can be edited."); }
        const originalHash = createHash("sha256").update(original).digest("hex");
        if (originalHash !== input.expectedSha256) throw new Error("File changed since it was opened. Reopen it before saving to avoid overwriting newer work.");
        if (caller.signal.aborted) throw new Error("File editing was cancelled.");
        const details = [
          "Path: " + relativePath,
          "Workspace: " + root,
          "Original bytes: " + original.byteLength,
          "New bytes: " + contentBytes,
          "Backup: a recovery copy will be saved under .wicked/recovery before replacement.",
          "Conflict check: the original SHA-256 must still match before the replacement.",
        ].join("\n");
        const parentWindow = ctx.windows.focused();
        const confirmation = parentWindow
          ? await dialog.showMessageBox(parentWindow, { type: "warning", title: "Save changes to workspace file?", message: "Wicked Code wants to replace an existing file.", detail: details, buttons: ["Back up and save", "Cancel"], defaultId: 1, cancelId: 1, noLink: true })
          : await dialog.showMessageBox({ type: "warning", title: "Save changes to workspace file?", message: "Wicked Code wants to replace an existing file.", detail: details, buttons: ["Back up and save", "Cancel"], defaultId: 1, cancelId: 1, noLink: true });
        if (confirmation.response !== 0) throw new TaskOperationApprovalRequiredError("User declined the native file-edit confirmation.");
        if (caller.signal.aborted) throw new Error("File editing was cancelled.");
        const approvedEntry = await lstat(file);
        if (approvedEntry.isSymbolicLink() || !approvedEntry.isFile()) throw new Error("File was replaced by a link or non-regular entry after approval.");
        const approvedFile = await realpath(file);
        if (approvedFile !== file || !within(root, approvedFile)) throw new Error("File target changed after approval.");
        const current = await readFile(approvedFile);
        const currentHash = createHash("sha256").update(current).digest("hex");
        if (currentHash !== originalHash) throw new Error("File changed after approval. No changes were saved; reopen it and review the newer contents.");
        const recoveryRoot = join(root, ".wicked", "recovery");
        await mkdir(recoveryRoot, { recursive: true });
        const recoveryDirectory = await realpath(recoveryRoot);
        if (!within(root, recoveryDirectory)) throw new Error("Recovery directory escaped the selected workspace.");
        const recoveryId = randomUUID();
        const backupPath = join(recoveryDirectory, recoveryId + ".bak");
        const temporary = join(parent, "." + basename(requested) + "." + randomUUID() + ".wicked-tmp");
        const manifestPath = join(recoveryDirectory, recoveryId + ".json");
        let backupWritten = false;
        try {
          await writeFile(backupPath, original, { flag: "wx", mode: 0o600 });
          backupWritten = true;
          await writeFile(temporary, input.content, { encoding: "utf8", flag: "wx", mode: 0o600 });
          const newHash = createHash("sha256").update(input.content, "utf8").digest("hex");
          const createdAt = new Date().toISOString();
          const recoveryManifest = { id: recoveryId, path: relative(root, file).split(sep).join("/"), beforeSha256: originalHash, afterSha256: newHash, backupArtifactId: recoveryId, createdAt, byteLength: original.byteLength };
          // Persist metadata before replacement; incomplete snapshots are filtered from the browser.
          await writeFile(manifestPath, JSON.stringify(recoveryManifest), { encoding: "utf8", flag: "wx", mode: 0o600 });
          if (caller.signal.aborted) throw new Error("File editing was cancelled.");
          const latestParent = await realpath(parent);
          if (latestParent !== parent || !within(root, latestParent)) throw new Error("Workspace parent changed while the replacement was being prepared.");
          const latestEntry = await lstat(file);
          if (latestEntry.isSymbolicLink() || !latestEntry.isFile() || await realpath(file) !== file) {
            throw new Error("File target changed while the replacement was being prepared.");
          }
          const latest = await readFile(file);
          if (createHash("sha256").update(latest).digest("hex") !== originalHash) {
            throw new Error("File changed while the replacement was being prepared. The recovery copy was retained and no replacement was made.");
          }
          await rename(temporary, file);
        } catch (error) {
          if (backupWritten) {
            recordAction({ id: randomUUID(), timestamp: new Date().toISOString(), kind: "file", status: "completed", title: "Saved file recovery copy", target: relative(root, file).split(sep).join("/"), workspace: root, summary: "Original content retained in .wicked/recovery/" + recoveryId + ".bak after an interrupted or rejected edit." });
          }
          throw error;
        } finally {
          await unlink(temporary).catch(() => undefined);
        }
        const newHash = createHash("sha256").update(input.content, "utf8").digest("hex");
        const createdAt = new Date().toISOString();
        recordAction({ id: randomUUID(), timestamp: createdAt, kind: "file", status: "completed", title: "Updated workspace text file", target: relative(root, file).split(sep).join("/"), workspace: root, summary: contentBytes + " UTF-8 bytes saved; recovery copy .wicked/recovery/" + recoveryId + ".bak; SHA-256 " + newHash.slice(0, 12) + ".", approval: "approved", risk: "write" });
        ctx.log.write("info", "Wicked Operator updated workspace text file", { relativePath, sizeBytes: contentBytes, recoveryId });
        return { path: relative(root, file).split(sep).join("/"), sizeBytes: contentBytes, recoveryId, sha256: newHash };
      },
      runCommand: async (input, caller) => {
        if (!workspace.value) throw new Error("Choose a workspace first.");
        const root = await realpath(workspace.value);
        assertTaskWorkspace(root, getTaskWorkspaceRoot(caller));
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
          recordAction({ id: randomUUID(), timestamp: new Date().toISOString(), kind: "command", status: "denied", title: "Command blocked", summary: decision.reason, workspace: root, tool: input.executable, risk: decision.risk, approval: "denied" });
          ctx.log.write("warn", "Wicked Operator command denied", { executable: input.executable, reason: decision.reason });
          return { status: "denied", risk: decision.risk, approval: decision.approval, reason: decision.reason };
        }
        const nativeApprovalRequired = requiresNativeCommandApproval(decision, getTaskWorkspaceRoot(caller) !== undefined);
        if (nativeApprovalRequired) {
          const details = [
            "Purpose: " + input.purpose,
            "Executable: " + input.executable,
            "Arguments: " + JSON.stringify(input.args),
            "Working directory: " + cwd,
            "Risk: " + decision.risk,
            "Reason: " + decision.reason,
          ].join("\n");
          const parent = ctx.windows.focused();
          const confirmation = await awaitWithAbort(parent
            ? dialog.showMessageBox(parent, { type: "warning", title: "Approve Wicked Operator command?", message: "Wicked Code wants to run a command that can change files or affect external services.", detail: details, buttons: ["Run command", "Cancel"], defaultId: 1, cancelId: 1, noLink: true })
            : dialog.showMessageBox({ type: "warning", title: "Approve Wicked Operator command?", message: "Wicked Code wants to run a command.", detail: details, buttons: ["Run command", "Cancel"], defaultId: 1, cancelId: 1, noLink: true }), caller.signal, "Command request was cancelled.");
          if (confirmation.response !== 0) {
            recordAction({ id: randomUUID(), timestamp: new Date().toISOString(), kind: "command", status: "approval-required", title: "Command approval declined", summary: decision.reason, workspace: root, tool: input.executable, risk: decision.risk, approval: "denied" });
            return { status: "approval-required", risk: decision.risk, approval: decision.approval, reason: "User declined or did not approve the command." };
          }
        }
        if (caller.signal.aborted) return { status: "failed", risk: decision.risk, approval: decision.approval, reason: "Request cancelled." };
        try {
          const resolvedExecutable = await resolveTool(input.executable, root);
          const output = await runProcess(resolvedExecutable, [...input.args], cwd, caller.signal);
          audit.set([...audit.value.slice(-199), { at: new Date().toISOString(), executable: input.executable, purpose: input.purpose, risk: decision.risk, status: "completed", exitCode: output.exitCode }]);
          recordAction({ id: randomUUID(), timestamp: new Date().toISOString(), kind: "command", status: output.exitCode === 0 ? "completed" : "failed", title: "Command finished", summary: "Exit code: " + output.exitCode + ". " + input.purpose, workspace: root, tool: input.executable, durationMs: output.durationMs, risk: decision.risk, approval: nativeApprovalRequired ? "approved" : "not-required" });
          ctx.log.write("info", "Wicked Operator command completed", { executable: input.executable, risk: decision.risk, exitCode: output.exitCode });
          return { status: "completed", risk: decision.risk, approval: decision.approval, reason: decision.reason, ...output };
        } catch (error) {
          const message = error instanceof Error ? error.message : "Command failed.";
          audit.set([...audit.value.slice(-199), { at: new Date().toISOString(), executable: input.executable, purpose: input.purpose, risk: decision.risk, status: "failed" }]);
          recordAction({ id: randomUUID(), timestamp: new Date().toISOString(), kind: "command", status: "failed", title: "Command failed", summary: message, workspace: root, tool: input.executable, risk: decision.risk, approval: nativeApprovalRequired ? "approved" : "not-required" });
          ctx.log.write("error", "Wicked Operator command failed", { executable: input.executable, error: message });
          return { status: "failed", risk: decision.risk, approval: decision.approval, reason: message };
        }
      },
  };
  const taskProvider = createOperatorTaskProvider({
    directory: configuredTaskPlanDirectory(),
    handlers: taskHandlers,
    resolveCanonicalWorkspace: async () =>
      workspace.value ? realpath(workspace.value).catch(() => undefined) : undefined,
    getCurrentWorkspace: async () =>
      workspace.value ? realpath(workspace.value).catch(() => undefined) : undefined,
    requestApproval: async (step, taskPlan, context) => {
      if (context.signal?.aborted) return false;
      const detail = [
        "Task: " + taskPlan.goal,
        "Workspace: " + taskPlan.workspace,
        "Step: " + step.title,
        "Type: " + step.kind,
        "This approval allows this step only. File edits, commands, and Blender launches require their own native confirmations.",
      ].join("\n");
      const parent = ctx.windows.focused();
      const options = {
        type: "warning" as const,
        title: "Approve task step?",
        message: "Wicked Code wants to perform a task step.",
        detail,
        buttons: ["Approve this step", "Cancel"],
        defaultId: 1,
        cancelId: 1,
        noLink: true,
      };
      const confirmation = parent
        ? await dialog.showMessageBox(parent, options)
        : await dialog.showMessageBox(options);
      return confirmation.response === 0 && !context.signal?.aborted;
    },
  }).api;

  const teacherPreferencesPath = join(configuredOpenCodeConfigDirectory(), "wicked-code", "state", "background-teacher-preferences.json");
  const teacherPreferencesStore = createBackgroundTeacherPreferencesStore(teacherPreferencesPath);
  let backgroundTeacherService: ReturnType<typeof createBackgroundTeacherDesktopService> | undefined;
  let backgroundTeacherStartupError: string | undefined;
  let notifyTeacherStatus = () => {};
  const createTeacherService = async (preferences: Awaited<ReturnType<typeof teacherPreferencesStore.load>>) => {
    const modelDirectory = configuredModelDirectory();
    await mkdir(modelDirectory, { recursive: true });
    const modelRoot = await realpath(modelDirectory);
    const modelIds = [...preferences.teachers.filter((teacher) => teacher.enabled).map((teacher) => teacher.modelId), preferences.evaluatorModelId];
    for (const modelId of modelIds) {
      if (typeof modelId !== "string" || basename(modelId) !== modelId || /[\\/]/.test(modelId) || !modelId.toLowerCase().endsWith(".gguf")) {
        throw new Error("Background teacher settings must reference installed GGUF filenames only.");
      }
      const modelPath = await realpath(join(modelRoot, modelId));
      if (!within(modelRoot, modelPath)) throw new Error("A configured teacher model escaped the local model directory.");
      const info = await stat(modelPath);
      if (!info.isFile() || info.size <= 0) throw new Error("Configured teacher model is missing or empty: " + modelId);
    }
    const cpuExecutable = await resolveBundledLlamaServer(configuredOpenCodeConfigDirectory(), false);
    const vulkanAvailable = hasBundledVulkanDevice();
    const executable = vulkanAvailable
      ? await resolveBundledLlamaServer(configuredOpenCodeConfigDirectory(), true)
      : cpuExecutable;
    return createBackgroundTeacherDesktopService({
      preferences,
      executable,
      cpuExecutable,
      gpuLayers: vulkanAvailable ? 20 : 0,
      modelDirectory: modelRoot,
      statePath: join(configuredOpenCodeConfigDirectory(), "wicked-code", "state", "background-teacher-daemon.json"),
      knowledgePath: join(configuredOpenCodeConfigDirectory(), "wicked-code", "knowledge", "approved-lessons.jsonl"),
      idleSeconds: () => powerMonitor.getSystemIdleTime(),
      onStatus: () => notifyTeacherStatus(),
    });
  };
  const rebuildTeacherService = async (preferences: Awaited<ReturnType<typeof teacherPreferencesStore.load>>) => {
    if (backgroundTeacherService) {
      await backgroundTeacherService.close();
      backgroundTeacherService = undefined;
    }
    backgroundTeacherStartupError = undefined;
    if (preferences.enabled) {
      try {
        backgroundTeacherService = await createTeacherService(preferences);
        await backgroundTeacherService.start();
      } catch (error) {
        backgroundTeacherStartupError = error instanceof Error ? error.message.slice(0, 500) : String(error).slice(0, 500);
        if (backgroundTeacherService) {
          await backgroundTeacherService.close().catch(() => undefined);
          backgroundTeacherService = undefined;
        }
        notifyTeacherStatus();
        throw error;
      }
    }
    notifyTeacherStatus();
    return backgroundTeacherService;
  };

  const studentTrainingRoot = join(configuredOpenCodeConfigDirectory(), "wicked-code", "training");
  const studentTrainingWorkerDirectory = join(studentTrainingRoot, "peft-worker");
  const studentTrainingPythonDirectory = join(studentTrainingRoot, "python-env");
  const studentTrainingPythonExecutable = join(studentTrainingPythonDirectory,
    process.platform === "win32" ? "Scripts" : "bin",
    process.platform === "win32" ? "python.exe" : "python");
  const studentTrainingCheckpointId = "qwen2.5-coder-1.5b-instruct";
  const studentTrainingCheckpointDirectory = join(studentTrainingRoot, "checkpoints");
  const studentTrainingConverterDirectory = join(studentTrainingRoot, "llama.cpp");
  const studentTrainingConversionDirectory = join(studentTrainingRoot, "conversion-output");
  const studentTrainingKnowledgePath = join(configuredOpenCodeConfigDirectory(), "wicked-code", "knowledge", "approved-lessons.jsonl");
  const studentTrainingModelPath = join(configuredModelDirectory(), "qwen2.5-coder-1.5b-instruct-q4_k_m.gguf");
  const studentTrainingPort = 8091;
  let studentTrainingService: StudentTrainingDesktopService | undefined;
  let studentTrainingInference: ReturnType<typeof createStudentLlamaServerManager> | undefined;
  let unsubscribeStudentTrainingStatus: (() => void) | undefined;
  let studentTrainingStartupError: string | undefined;
  let notifyStudentTrainingStatus = () => {};

  const readStudentTrainingExamples = async () =>
    loadApprovedTeacherTrainingExamples(studentTrainingKnowledgePath, { minimumQualityScore: 0.85, maximumExamples: 2_000 });

  const createStudentTrainingService = async (): Promise<StudentTrainingDesktopService> => {
    await mkdir(studentTrainingRoot, { recursive: true, mode: 0o700 });
    await mkdir(studentTrainingCheckpointDirectory, { recursive: true, mode: 0o700 });
    await mkdir(studentTrainingConversionDirectory, { recursive: true, mode: 0o700 });

    const requireFile = async (path: string, message: string, requireNonEmpty = false) => {
      try {
        const info = await lstat(path);
        if (!info.isFile() || info.isSymbolicLink() || (requireNonEmpty && info.size <= 0)) throw new Error(message);
      } catch (error) {
        if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") throw new Error(message);
        throw error;
      }
    };
    const requireDirectory = async (path: string, message: string) => {
      try {
        const info = await lstat(path);
        if (!info.isDirectory() || info.isSymbolicLink()) throw new Error(message);
      } catch (error) {
        if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") throw new Error(message);
        throw error;
      }
    };
    await requireFile(join(studentTrainingWorkerDirectory, "worker.py"), "The bundled offline student-training worker is missing. Repair or reinstall Wicked Code.");
    await requireDirectory(studentTrainingPythonDirectory, "Student training needs a separately provisioned local Python environment at wicked-code/training/python-env. No packages are installed automatically.");
    await requireFile(studentTrainingPythonExecutable, "Student training needs the Python interpreter inside wicked-code/training/python-env.");
    await requireDirectory(studentTrainingConverterDirectory, "The pinned offline llama.cpp LoRA converter is missing. Set up the exact converter revision described in the student-training guide.");
    await requireFile(join(studentTrainingConverterDirectory, "convert_lora_to_gguf.py"), "The pinned llama.cpp converter script is missing from wicked-code/training/llama.cpp.");
    await requireFile(studentTrainingModelPath, "The bundled Qwen2.5-Coder GGUF base model is missing from the local model directory.", true);

    const gitExecutable = await resolveTool("git", studentTrainingRoot);
    const converterProbe = new AbortController();
    const converterProbeTimer = setTimeout(() => converterProbe.abort(), 10_000);
    try {
      const revision = await runProcess(gitExecutable, ["-C", studentTrainingConverterDirectory, "rev-parse", "--verify", "HEAD"], studentTrainingConverterDirectory, converterProbe.signal);
      if (revision.exitCode !== 0 || revision.stdout.trim() !== LLAMA_CPP_LORA_CONVERTER_REVISION) {
        throw new Error("The local llama.cpp checkout must be at pinned revision " + LLAMA_CPP_LORA_CONVERTER_REVISION + ".");
      }
    } finally {
      clearTimeout(converterProbeTimer);
    }
    const ggufPackageDirectory = join(studentTrainingConverterDirectory, "gguf-py");
    const ggufPackageInfo = await lstat(ggufPackageDirectory);
    if (!ggufPackageInfo.isDirectory() || ggufPackageInfo.isSymbolicLink()) {
      throw new Error("The pinned converter's gguf-py package directory is missing.");
    }
    const ggufProbe = new AbortController();
    const ggufProbeTimer = setTimeout(() => ggufProbe.abort(), 10_000);
    try {
      const imported = await runProcess(studentTrainingPythonExecutable, ["-I", "-c", "import gguf,sys; sys.stdout.write(gguf.__file__ or '')"], studentTrainingConverterDirectory, ggufProbe.signal);
      if (imported.exitCode !== 0 || !imported.stdout.trim()) {
        throw new Error("Install the pinned converter's gguf-py package into wicked-code/training/python-env before training.");
      }
      const packageRoot = await realpath(ggufPackageDirectory);
      const importedPath = await realpath(imported.stdout.trim());
      const packageRelative = relative(packageRoot, importedPath);
      if (packageRelative === ".." || packageRelative.startsWith(".." + sep) || isAbsolute(packageRelative)) {
        throw new Error("The active Python environment is importing gguf from outside the pinned local converter checkout.");
      }
    } finally {
      clearTimeout(ggufProbeTimer);
    }
    const cpuExecutable = await resolveBundledLlamaServer(studentTrainingRoot, false);
    const vulkanAvailable = hasBundledVulkanDevice();
    const executable = vulkanAvailable
      ? await resolveBundledLlamaServer(studentTrainingRoot, true)
      : cpuExecutable;

    let inference: ReturnType<typeof createStudentLlamaServerManager> | undefined;
    try {
      const host = await createCatalogStudentTrainingBackend({
        appDataDirectory: studentTrainingRoot,
        pythonEnvironmentDirectory: studentTrainingPythonDirectory,
        workerPackageDirectory: studentTrainingWorkerDirectory,
        pythonExecutable: studentTrainingPythonExecutable,
        checkpointStorageDirectory: studentTrainingCheckpointDirectory,
        checkpointId: studentTrainingCheckpointId,
        onProgress: (progress) => { studentTrainingService?.reportProgress(progress); },
      });
      const store = new PersistentStudentAdapterStore(host.artifactRoot);
      inference = createStudentLlamaServerManager({
        executable,
        cpuExecutable,
        modelPath: studentTrainingModelPath,
        adapterDirectory: host.artifactRoot,
        store,
        expectedBaseModel: host.expectedBaseModel,
        port: studentTrainingPort,
        contextSize: 4096,
        gpuLayers: vulkanAvailable ? 20 : 0,
      });
      const benchmark = createStudentTrainingLocalBenchmark({
        inference,
        adapters: store,
        port: studentTrainingPort,
      });
      const service = createStudentTrainingDesktopService({
        trainer: host.backend,
        store,
        expectedBaseModel: host.expectedBaseModel,
        benchmark,
        inference,
        minimumExamples: 20,
        maximumExamples: 2_000,
        minimumQualityScore: 0.85,
        conversionRequestFor: (adapter) => ({
          adapterDirectory: join(host.artifactRoot, adapter.id),
          baseConfigDirectory: join(studentTrainingCheckpointDirectory, studentTrainingCheckpointId),
          converterCheckout: studentTrainingConverterDirectory,
          pythonExecutable: studentTrainingPythonExecutable,
          gitExecutable,
          outputPath: join(studentTrainingConversionDirectory, adapter.id + "-" + randomUUID() + ".gguf"),
          outputType: "f16",
        }),
      });
      studentTrainingInference = inference;
      studentTrainingService = service;
      unsubscribeStudentTrainingStatus = service.subscribe(() => notifyStudentTrainingStatus());
      studentTrainingStartupError = undefined;
      return service;
    } catch (error) {
      if (inference) await inference.close().catch(() => undefined);
      throw error;
    }
  };

  let studentTrainingServicePromise: Promise<StudentTrainingDesktopService> | undefined;
  let studentTrainingCompletionPromise: Promise<void> | undefined;
  let studentTrainingClosing = false;
  const ensureStudentTrainingService = async (): Promise<StudentTrainingDesktopService> => {
    if (studentTrainingClosing) throw new Error("Student training desktop host is shutting down.");
    if (studentTrainingService) return studentTrainingService;
    if (studentTrainingServicePromise) return studentTrainingServicePromise;
    const creating = createStudentTrainingService();
    studentTrainingServicePromise = creating;
    try {
      return await creating;
    } finally {
      if (studentTrainingServicePromise === creating) studentTrainingServicePromise = undefined;
    }
  };

  const stopBackgroundTeacherResourcesForStudentTraining = async (): Promise<boolean> => {
    const current = backgroundTeacherService;
    const shouldRestart = Boolean(current?.getStatus().running && !current.getStatus().paused);
    if (current) {
      await current.stop();
      if (backgroundTeacherService === current) backgroundTeacherService = undefined;
      notifyTeacherStatus();
    }
    return shouldRestart;
  };

  const restartBackgroundTeachersAfterStudentTraining = async (shouldRestart: boolean) => {
    if (!shouldRestart || studentTrainingClosing || backgroundTeacherService !== undefined) return;
    try {
      const latestPreferences = await teacherPreferencesStore.load();
      if (latestPreferences.enabled && !latestPreferences.paused) await rebuildTeacherService(latestPreferences);
    } catch (error) {
      ctx.log.write("warn", "Unable to resume autonomous teachers after student training", {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  };

  const assertTeachersCanStart = () => {
    const phase = studentTrainingService?.getStatus().phase;
    if (phase === "checking" || phase === "training" || phase === "cancelling") {
      throw new Error("Autonomous teachers cannot be started while a student-training readiness check or training run is active.");
    }
  };

  const studentTrainingStatusJson = async () => {
    let examples: Awaited<ReturnType<typeof readStudentTrainingExamples>> = { examples: [], rejected: 0, bytesRead: 0, filePresent: false };
    let examplesError: string | undefined;
    try { examples = await readStudentTrainingExamples(); }
    catch (error) {
      examplesError = error instanceof Error ? error.message.slice(0, 500) : String(error).slice(0, 500);
      studentTrainingStartupError = examplesError;
    }
    try {
      const service = await ensureStudentTrainingService();
      if ((service.getStatus().phase === "completed" || service.getStatus().phase === "failed") && studentTrainingCompletionPromise) {
        await studentTrainingCompletionPromise;
      }
      return JSON.stringify({
        configured: true,
        setupError: examplesError ?? null,
        examples: { available: examples.examples.length, rejected: examples.rejected, filePresent: examples.filePresent },
        lifecycle: service.getStatus(),
        inference: studentTrainingInference?.getStatus(),
      });
    } catch (error) {
      const setupError = error instanceof Error ? error.message.slice(0, 500) : String(error).slice(0, 500);
      studentTrainingStartupError = setupError;
      return JSON.stringify({
        configured: false,
        setupError,
        examples: { available: examples.examples.length, rejected: examples.rejected, filePresent: examples.filePresent },
        lifecycle: { phase: "idle", updatedAt: Date.now(), ...(studentTrainingStartupError ? { error: studentTrainingStartupError } : {}) },
      });
    }
  };

  const provider = ctx.provide(OperatorIpc, {
    state,
    listTaskTemplates: async () => listTaskTemplates(configuredTaskTemplateDirectory()),
    readTaskTemplate: async (input) => JSON.stringify(await readTaskTemplate(configuredTaskTemplateDirectory(), input.id), null, 2),
    saveTaskTemplate: async (input) => {
      const saved = await saveTaskTemplate(configuredTaskTemplateDirectory(), input.id, input.serialized);
      recordAction({ id: randomUUID(), timestamp: new Date().toISOString(), kind: "workflow", status: "completed", title: "Saved reusable task template", summary: saved.name + " · " + saved.stepCount + " steps", risk: "write" });
      return saved;
    },
    deleteTaskTemplate: async (input) => {
      const parent = ctx.windows.focused();
      const confirmation = parent
        ? await dialog.showMessageBox(parent, { type: "warning", title: "Delete task template?", message: "Delete this reusable task template from the local library?", detail: "This does not affect existing tasks or workspace files.", buttons: ["Delete template", "Cancel"], defaultId: 1, cancelId: 1, noLink: true })
        : await dialog.showMessageBox({ type: "warning", title: "Delete task template?", message: "Delete this reusable task template from the local library?", detail: "This does not affect existing tasks or workspace files.", buttons: ["Delete template", "Cancel"], defaultId: 1, cancelId: 1, noLink: true });
      if (confirmation.response !== 0) return false;
      const deleted = await deleteTaskTemplate(configuredTaskTemplateDirectory(), input.id);
      if (deleted) recordAction({ id: randomUUID(), timestamp: new Date().toISOString(), kind: "workflow", status: "completed", title: "Deleted reusable task template", summary: "Template " + input.id, risk: "destructive", approval: "approved" });
      return deleted;
    },
    listTaskPlans: async () => listTaskPlans(configuredTaskPlanDirectory()),
    startTaskPlan: (input, caller: OperatorTaskCaller) => taskProvider.start(input, caller),
    cancelTaskPlan: async () => taskProvider.cancel(),
    isTaskPlanRunning: async () => taskProvider.isRunning(),
    readTaskPlan: async (input) => JSON.stringify(await readTaskPlan(configuredTaskPlanDirectory(), input.id), null, 2),
    deleteTaskPlan: async (input) => {
      const parent = ctx.windows.focused();
      const options = { type: "warning" as const, title: "Delete saved task plan?", message: "Delete this saved task plan and its local progress history?", detail: "This does not undo workspace changes already made by completed steps.", buttons: ["Delete plan", "Cancel"], defaultId: 1, cancelId: 1, noLink: true };
      const confirmation = parent ? await dialog.showMessageBox(parent, options) : await dialog.showMessageBox(options);
      if (confirmation.response !== 0) return false;
      const deleted = await deleteTaskPlan(configuredTaskPlanDirectory(), input.id);
      if (deleted) recordAction({ id: randomUUID(), timestamp: new Date().toISOString(), kind: "workflow", status: "completed", title: "Deleted saved task plan", summary: "Plan " + input.id, risk: "destructive", approval: "approved" });
      return deleted;
    },
    prepareBlenderAssetTask: async (input) => {
      if (!workspace.value) throw new Error("Choose a workspace before preparing a Blender task.");
      if (input.reviewed !== true) throw new Error("Review the asset specification before preparing an executable Blender task.");
      const root = await realpath(workspace.value);
      const generatorPath = join(configuredOpenCodeConfigDirectory(), "plugins", "wicked-code", "dist", "blender_asset_generator.py");
      const generatorInfo = await lstat(generatorPath).catch(() => undefined);
      if (!generatorInfo?.isFile() || generatorInfo.isSymbolicLink()) {
        throw new Error("The bundled Blender generator is missing or is not a regular file. Repair the Wicked Code plugin installation before creating this task.");
      }
      const request = {
        name: input.name,
        kind: input.kind,
        target: input.target,
        specPath: input.specPath,
        outputDirectory: input.outputDirectory,
      };
      const requestedSpecPath = resolve(root, input.specPath);
      const specInfo = await lstat(requestedSpecPath);
      if (specInfo.isSymbolicLink() || !specInfo.isFile() || specInfo.size <= 0 || specInfo.size > 2 * 1024 * 1024) {
        throw new Error("Reviewed Blender asset spec must be a non-empty regular file no larger than 2 MiB; symlinks are not allowed.");
      }
      const actualSpecPath = await realpath(requestedSpecPath);
      if (!within(root, actualSpecPath)) throw new Error("Blender asset spec resolves outside the selected workspace.");
      let assetSpec: unknown;
      try { assetSpec = JSON.parse(await readFile(actualSpecPath, "utf8")); }
      catch { throw new Error("Reviewed Blender asset spec must contain valid JSON."); }
      if (!assetSpec || typeof assetSpec !== "object" || Array.isArray(assetSpec)) throw new Error("Reviewed Blender asset spec must be a JSON object.");
      const asset = assetSpec as Record<string, unknown>;
      if (asset.name !== input.name || asset.kind !== input.kind || (asset.target ?? "generic") !== input.target) {
        throw new Error("Blender asset job fields must match the name, kind, and target in the reviewed JSON spec.");
      }
      Object.assign(request, {
        segments: asset.segments,
        linkRadius: asset.linkRadius,
        linkThickness: asset.linkThickness,
        spacing: asset.spacing,
        gridWidth: asset.gridWidth,
        gridDepth: asset.gridDepth,
        torsoWidth: asset.torsoWidth,
        torsoDepth: asset.torsoDepth,
        torsoHeight: asset.torsoHeight,
        sleeveLength: asset.sleeveLength,
        sleeveDepth: asset.sleeveDepth,
        clothingStyle: asset.clothingStyle,
        accessoryType: asset.accessoryType,
        accessoryWidth: asset.accessoryWidth,
        accessoryHeight: asset.accessoryHeight,
        accessoryDepth: asset.accessoryDepth,
      });
      const job = createBlenderGameAssetJobPlan(request as Parameters<typeof createBlenderGameAssetJobPlan>[0], root, generatorPath);
      const relativeSpecPath = relative(root, actualSpecPath).split(sep).join("/");
      const relativeOutputDirectory = relative(root, resolve(root, input.outputDirectory)).split(sep).join("/");
      const plan: TaskPlan = {
        id: randomUUID(),
        goal: "Generate " + input.name.trim() + " in Blender for " + input.target,
        workspace: root,
        status: "planned",
        steps: [{
          id: "generate-blender-asset",
          kind: "blender-pbr",
          title: "Generate and export " + input.name.trim(),
          status: "pending",
          requiresApproval: true,
          dependsOn: [],
          approved: false,
          operation: {
            type: "blender-pbr",
            relativeSpecPath,
            outputDirectory: relativeOutputDirectory,
            generatorScriptPath: generatorPath,
            reviewed: true,
          },
        }],
      };
      await saveTaskPlan(configuredTaskPlanDirectory(), plan);
      recordAction({ id: randomUUID(), timestamp: new Date().toISOString(), kind: "workflow", status: "completed", title: "Prepared executable Blender asset task", summary: plan.goal + " · review and native execution approval still required", workspace: root, risk: "write" });
      return JSON.stringify({ plan, job }, null, 2);
    },
    prepareTaskTemplate: async (input) => {
      if (!workspace.value) throw new Error("Choose a workspace before preparing a task plan.");
      const plan = importTaskTemplate(input.serialized, { id: randomUUID(), workspace: await realpath(workspace.value) });
      await saveTaskPlan(configuredTaskPlanDirectory(), plan);
      recordAction({ id: randomUUID(), timestamp: new Date().toISOString(), kind: "workflow", status: "completed", title: "Prepared and saved task plan", summary: plan.goal + " · " + plan.steps.length + " steps · no steps executed", risk: "write" });
      return JSON.stringify(plan, null, 2);
    },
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
    getActionHistory: async () => journal.list({ limit: 200 }),
    exportActionHistory: async () => JSON.stringify({
      format: "wicked-code-operator-history",
      version: 1,
      exportedAt: new Date().toISOString(),
      events: journal.list({ limit: 1_000 }),
    }, null, 2),
    clearActionHistory: async () => {
      const parentWindow = ctx.windows.focused();
      const detail = "This clears the local redacted Operator action history. It does not delete workspace files or model data.";
      const confirmation = parentWindow
        ? await dialog.showMessageBox(parentWindow, { type: "warning", title: "Clear Operator history?", message: "Delete the saved Operator action history?", detail, buttons: ["Clear history", "Cancel"], defaultId: 1, cancelId: 1, noLink: true })
        : await dialog.showMessageBox({ type: "warning", title: "Clear Operator history?", message: "Delete the saved Operator action history?", detail, buttons: ["Clear history", "Cancel"], defaultId: 1, cancelId: 1, noLink: true });
      if (confirmation.response !== 0) return false;
      journal.clear();
      actionHistory.set([]);
      ctx.log.write("info", "Wicked Operator action history cleared");
      return true;
    },
    getSystemDiagnostics: async () => {
      const processors = cpus();
      const totalMemoryGiB = Number((totalmem() / 1024 ** 3).toFixed(2));
      const freeMemoryGiB = Number((freemem() / 1024 ** 3).toFixed(2));
      let workspaceDiskTotalGiB: number | undefined;
      let workspaceDiskFreeGiB: number | undefined;
      if (workspace.value) {
        try {
          const root = await realpath(workspace.value);
          const disk = await statfs(root);
          workspaceDiskTotalGiB = Number((Number(disk.blocks) * Number(disk.bsize) / 1024 ** 3).toFixed(2));
          workspaceDiskFreeGiB = Number((Number(disk.bavail) * Number(disk.bsize) / 1024 ** 3).toFixed(2));
        } catch {
          // Disk capacity is unknown if the selected workspace filesystem cannot be queried.
        }
      }
      const hardware = await probeHardware();
      const capturedAt = new Date().toISOString();
      recordAction({ id: randomUUID(), timestamp: capturedAt, kind: "system", status: "completed", title: "System diagnostics collected", summary: "Read-only hardware, memory, and optional workspace disk probes.", risk: "read" });
      return {
        os: platform() + " " + release() + " " + arch(),
        cpuModel: processors[0]?.model ?? "Unknown",
        logicalCores: processors.length,
        totalMemoryGiB,
        freeMemoryGiB,
        workspaceDiskTotalGiB,
        workspaceDiskFreeGiB,
        gpuName: hardware.gpuName ?? "Not detected",
        gpuVendor: hardware.snapshot.gpu?.vendor ?? "unknown",
        gpuMemoryGiB: hardware.snapshot.gpu?.memoryGiB,
        backendCandidates: hardware.backendCandidates,
        diagnostics: hardware.diagnostics.slice(0, 20).map((item) => ({
          probe: item.probe.slice(0, 100),
          ok: item.ok,
          detail: item.detail.slice(0, 300),
        })),
      };
    },
    listScreenDisplays: async () => {
      const primaryId = String(screen.getPrimaryDisplay().id);
      return screen.getAllDisplays().slice(0, 16).map((display, index) => ({
        id: String(display.id),
        label: "Display " + (index + 1) + (String(display.id) === primaryId ? " (Primary)" : ""),
        width: display.bounds.width,
        height: display.bounds.height,
        primary: String(display.id) === primaryId,
      }));
    },
    confirmScreenShare: async (input) => {
      const parentWindow = ctx.windows.focused();
      const detail = "This sends the captured screenshot to the selected OpenCode session and the model/provider configured for that session. The image may leave this device if the session uses a remote provider. Session: " + input.sessionTitle + ". Display: " + input.displayLabel + " (" + input.width + " × " + input.height + ").";
      const confirmation = parentWindow
        ? await dialog.showMessageBox(parentWindow, { type: "warning", title: "Share screenshot with AI?", message: "Send this screenshot to the selected AI session?", detail, buttons: ["Send screenshot", "Cancel"], defaultId: 1, cancelId: 1, noLink: true })
        : await dialog.showMessageBox({ type: "warning", title: "Share screenshot with AI?", message: "Send this screenshot to the selected AI session?", detail, buttons: ["Send screenshot", "Cancel"], defaultId: 1, cancelId: 1, noLink: true });
      const approved = confirmation.response === 0;
      recordAction({ id: randomUUID(), timestamp: new Date().toISOString(), kind: "desktop", status: approved ? "completed" : "denied", title: approved ? "Approved screenshot sharing with AI" : "Declined screenshot sharing with AI", summary: input.displayLabel + " · session " + input.sessionTitle.slice(0, 120) + ". Screenshot bytes are not stored in the journal.", approval: approved ? "approved" : "denied", risk: "network" });
      return approved;
    },
    capturePrimaryScreen: async (input) => {
      const displays = screen.getAllDisplays().slice(0, 16);
      const requestedId = resolveScreenDisplayId(
        displays.map((item) => ({ id: String(item.id) })),
        input.displayId,
        String(screen.getPrimaryDisplay().id),
      );
      const display = displays.find((item) => String(item.id) === requestedId);
      if (!display) throw new Error("The selected display is no longer available. Refresh the display list and try again.");
      const displayIndex = displays.indexOf(display) + 1;
      const primary = String(display.id) === String(screen.getPrimaryDisplay().id);
      const label = "Display " + displayIndex + (primary ? " (Primary)" : "");
      const parentWindow = ctx.windows.focused();
      const detail = "Captures " + label + " (" + display.bounds.width + " × " + display.bounds.height + ") and previews it in the local Operator panel. The screenshot is not automatically uploaded or sent to a model.";
      const confirmation = parentWindow
        ? await dialog.showMessageBox(parentWindow, { type: "warning", title: "Capture " + label + "?", message: "Wicked Code wants to capture the selected display.", detail, buttons: ["Capture screen", "Cancel"], defaultId: 1, cancelId: 1, noLink: true })
        : await dialog.showMessageBox({ type: "warning", title: "Capture " + label + "?", message: "Wicked Code wants to capture the selected display.", detail, buttons: ["Capture screen", "Cancel"], defaultId: 1, cancelId: 1, noLink: true });
      if (confirmation.response !== 0) throw new Error("Screen capture was declined.");
      const sources = await desktopCapturer.getSources({
        types: ["screen"],
        thumbnailSize: { width: 1600, height: 900 },
        fetchWindowIcons: false,
      });
      const source = sources.find((item) => item.display_id === requestedId);
      if (!source || source.thumbnail.isEmpty()) throw new Error("The selected display did not provide a screenshot. Refresh the display list and try again.");
      const dimensions = source.thumbnail.getSize();
      const png = source.thumbnail.toPNG();
      if (png.byteLength === 0 || png.byteLength > 8 * 1024 * 1024) throw new Error("Screenshot is empty or exceeds the 8 MiB capture limit.");
      const capturedAt = new Date().toISOString();
      recordAction({ id: randomUUID(), timestamp: capturedAt, kind: "desktop", status: "completed", title: "Captured " + label, summary: dimensions.width + " × " + dimensions.height + " PNG preview.", approval: "approved", risk: "read" });
      return { dataUrl: "data:image/png;base64," + png.toString("base64"), width: dimensions.width, height: dimensions.height, capturedAt, displayId: requestedId, displayLabel: label };
    },
    getAccessibilitySnapshot: async () => {
      if (process.platform !== "win32") throw new Error("Windows UI Automation is available only on Windows.");
      const controller = new AbortController();
      activeUiaController?.abort();
      activeUiaController = controller;
      lastAccessibilitySnapshot = undefined;
      const started = Date.now();
      try {
        const script = await resolveWindowsUiaHelper();
        const powershell = await resolveWindowsPowerShell();
        const parentWindow = ctx.windows.focused();
        const detail = "This performs a one-time, read-only inspection of the foreground application's accessible control labels and geometry. After approving, switch to the target application and press Ctrl+Shift+F12 within 45 seconds. The global hotkey captures the app that is foreground at that moment without bringing Wicked Code to the front. It does not read text/value fields or password contents, and the result stays local.";
        const confirmation = parentWindow
          ? await dialog.showMessageBox(parentWindow, { type: "warning", title: "Inspect a foreground application?", message: "Allow a one-time local accessibility inspection?", detail, buttons: ["Allow one inspection", "Cancel"], defaultId: 1, cancelId: 1, noLink: true })
          : await dialog.showMessageBox({ type: "warning", title: "Inspect a foreground application?", message: "Allow a one-time local accessibility inspection?", detail, buttons: ["Allow one inspection", "Cancel"], defaultId: 1, cancelId: 1, noLink: true });
        if (confirmation.response !== 0) {
          recordAction({ id: randomUUID(), timestamp: new Date().toISOString(), kind: "desktop", status: "denied", title: "Foreground accessibility inspection declined", approval: "denied", risk: "read" });
          throw new Error("Foreground accessibility inspection was cancelled.");
        }
        if (controller.signal.aborted) throw new Error("Foreground accessibility inspection was cancelled.");
        await waitForWindowsForegroundHotkey(globalShortcut, controller.signal);
        const captureTimeout = setTimeout(() => controller.abort(), 15_000);
        let result: Awaited<ReturnType<typeof runProcess>>;
        try {
          result = await runProcess(powershell, [
            "-NoLogo", "-NoProfile", "-NonInteractive", "-File", script, "-MaxNodes", "300", "-MaxDepth", "8",
          ], process.cwd(), controller.signal);
        } finally {
          clearTimeout(captureTimeout);
        }
        if (result.exitCode !== 0) throw new Error("Windows UI Automation helper failed: " + result.stderr.slice(0, 1_000));
        const snapshot = parseWindowsUiaSnapshot(result.stdout, randomUUID());
        lastAccessibilitySnapshot = snapshot;
        recordAction({
          id: randomUUID(),
          timestamp: new Date().toISOString(),
          kind: "desktop",
          status: "completed",
          title: "Inspected foreground accessibility tree",
          summary: snapshot.nodeCount + " accessible UI elements; " + (snapshot.truncated ? "tree truncated at safety limit." : "tree within safety limits."),
          durationMs: Date.now() - started,
          approval: "approved",
          risk: "read",
        });
        return JSON.stringify(snapshot);
      } catch (cause) {
        recordAction({
          id: randomUUID(),
          timestamp: new Date().toISOString(),
          kind: "desktop",
          status: "failed",
          title: "Foreground accessibility inspection failed",
          summary: cause instanceof Error ? cause.message.slice(0, 300) : "Unknown helper error.",
          durationMs: Date.now() - started,
          approval: "approved",
          risk: "read",
        });
        throw cause;
      } finally {
        if (activeUiaController === controller) activeUiaController = undefined;
      }
    },
    getWindowsUiaControlState: async () => uiaPermission.isAuthorized(),
    enableWindowsUiaControl: async () => {
      if (process.platform !== "win32") throw new Error("Windows UI Automation control is available only on Windows.");
      const permissionGeneration = uiaGeneration;
      const parentWindow = ctx.windows.focused();
      const detail = "This grants Wicked Code a temporary local input-control permission for the current app session. It does not permit actions without a separate native confirmation for each selected control. You can revoke it at any time with Emergency stop.";
      const confirmation = parentWindow
        ? await dialog.showMessageBox(parentWindow, { type: "warning", title: "Enable Windows control permission?", message: "Allow Wicked Code to activate selected accessible controls?", detail, buttons: ["Enable control permission", "Cancel"], defaultId: 1, cancelId: 1, noLink: true })
        : await dialog.showMessageBox({ type: "warning", title: "Enable Windows control permission?", message: "Allow Wicked Code to activate selected accessible controls?", detail, buttons: ["Enable control permission", "Cancel"], defaultId: 1, cancelId: 1, noLink: true });
      if (confirmation.response !== 0 || permissionGeneration !== uiaGeneration) return false;
      uiaGeneration += 1;
      const expiresAt = uiaPermission.grant();
      if (uiaPermissionExpiryTimer) clearTimeout(uiaPermissionExpiryTimer);
      const grantGeneration = uiaGeneration;
      uiaPermissionExpiryTimer = setTimeout(() => {
        if (grantGeneration !== uiaGeneration) return;
        revokeWindowsUiaPermission();
        recordAction({ id: randomUUID(), timestamp: new Date().toISOString(), kind: "desktop", status: "cancelled", title: "Windows control permission expired", summary: "Temporary control permission expired automatically after five minutes; pending actions were cancelled.", approval: "denied", risk: "sensitive" });
      }, Math.max(0, expiresAt - Date.now()));
      recordAction({ id: randomUUID(), timestamp: new Date().toISOString(), kind: "desktop", status: "completed", title: "Enabled temporary Windows control permission", summary: "Permission automatically expires after five minutes.", approval: "approved", risk: "sensitive" });
      return true;
    },
    emergencyStopWindowsUia: async () => {
      revokeWindowsUiaPermission();
      recordAction({ id: randomUUID(), timestamp: new Date().toISOString(), kind: "desktop", status: "cancelled", title: "Windows control emergency stop", summary: "Temporary input-control permission revoked; pending helper execution cancelled.", approval: "denied", risk: "sensitive" });
      return true;
    },
    executeWindowsUiaAction: async (input) => {
      if (process.platform !== "win32") throw new Error("Windows UI Automation control is available only on Windows.");
      if (!uiaPermission.isAuthorized()) return { status: "denied", reason: "Temporary Windows control permission is inactive or has expired. Enable it again." };
      const snapshot = lastAccessibilitySnapshot;
      if (!snapshot || snapshot.snapshotId !== input.snapshotId ||
          !Number.isFinite(Date.parse(snapshot.capturedAt)) ||
          Date.now() - Date.parse(snapshot.capturedAt) > 120_000) {
        return { status: "denied", reason: "The selected accessibility snapshot is missing or older than two minutes. Inspect the foreground window again." };
      }
      if (!["invoke", "toggle", "select"].includes(input.action)) {
        return { status: "denied", reason: "Unsupported Windows UI Automation action." };
      }
      const request: WindowsUiaActionRequest = {
        snapshotId: input.snapshotId,
        ref: input.ref,
        action: input.action as WindowsUiaActionRequest["action"],
      };
      let plan: ReturnType<typeof prepareWindowsUiaAction>;
      try {
        plan = prepareWindowsUiaAction(snapshot, snapshot.window, request);
      } catch (cause) {
        return { status: "denied", reason: cause instanceof Error ? cause.message : "The selected control is not eligible for this action." };
      }
      const generation = uiaGeneration;
      const controller = new AbortController();
      activeUiaController?.abort();
      activeUiaController = controller;
      const started = Date.now();
      try {
        const result = await executeWindowsUiaAction(plan, {
          isAuthorized: () => uiaPermission.isAuthorized() && generation === uiaGeneration && !controller.signal.aborted,
          captureFreshSnapshot: async () => {
            const snapshotScript = await resolveWindowsUiaHelper();
            const powershell = await resolveWindowsPowerShell();
            if (!uiaPermission.isAuthorized() || generation !== uiaGeneration || controller.signal.aborted) throw new Error("Control permission was revoked.");
            await waitForWindowsForegroundHotkey(globalShortcut, controller.signal);
            if (!uiaPermission.isAuthorized() || generation !== uiaGeneration || controller.signal.aborted) throw new Error("Control permission was revoked.");
            const captureTimeout = setTimeout(() => controller.abort(), 15_000);
            let capture: Awaited<ReturnType<typeof runProcess>>;
            try {
              capture = await runProcess(powershell, [
                "-NoLogo", "-NoProfile", "-NonInteractive", "-File", snapshotScript, "-MaxNodes", "300", "-MaxDepth", "8",
              ], process.cwd(), controller.signal);
            } finally {
              clearTimeout(captureTimeout);
            }
            if (capture.exitCode !== 0) throw new Error("Fresh UIA snapshot failed.");
            return parseWindowsUiaSnapshot(capture.stdout, randomUUID());
          },
          confirmNative: async (approvedPlan) => {
            const operation = approvedPlan.action === "invoke" ? "activate" : approvedPlan.action === "toggle" ? "toggle" : "select";
            const controlName = approvedPlan.element.name || "(unnamed " + approvedPlan.element.role + ")";
            const detail = "Operation: " + operation + ". Control: " + controlName.slice(0, 180) + ". Role: " + approvedPlan.element.role + ". After approving, switch to the target application and press Ctrl+Shift+F12 within 45 seconds. The helper will then recheck the foreground window and control identity. This approval applies to this one action only.";
            const parentWindow = ctx.windows.focused();
            const confirmation = parentWindow
              ? await dialog.showMessageBox(parentWindow, { type: "warning", title: "Approve one Windows control action?", message: "Allow Wicked Code to " + operation + " this control?", detail, buttons: ["Allow this action", "Cancel"], defaultId: 1, cancelId: 1, noLink: true })
              : await dialog.showMessageBox({ type: "warning", title: "Approve one Windows control action?", message: "Allow Wicked Code to " + operation + " this control?", detail, buttons: ["Allow this action", "Cancel"], defaultId: 1, cancelId: 1, noLink: true });
            const approved = confirmation.response === 0;
            recordAction({ id: randomUUID(), timestamp: new Date().toISOString(), kind: "desktop", status: approved ? "completed" : "denied", title: (approved ? "Approved" : "Declined") + " one Windows UIA " + approvedPlan.action + " action", summary: "Role " + approvedPlan.element.role + "; control label omitted from journal.", approval: approved ? "approved" : "denied", risk: "sensitive" });
            if (!approved) return false;
            await waitForWindowsForegroundHotkey(globalShortcut, controller.signal);
            return true;
          },
          invokeHelper: async (helperArgs) => {
            if (!uiaPermission.isAuthorized() || generation !== uiaGeneration || controller.signal.aborted) throw new Error("Control permission was revoked before helper launch.");
            const actionScript = await resolveWindowsUiaHelper("windows-uia-action.ps1");
            const powershell = await resolveWindowsPowerShell();
            if (!uiaPermission.isAuthorized() || generation !== uiaGeneration || controller.signal.aborted) throw new Error("Control permission was revoked before helper launch.");
            const fileIndex = helperArgs.indexOf("-File");
            if (fileIndex < 0) throw new Error("Fixed helper arguments are malformed.");
            const args = [...helperArgs];
            args.splice(fileIndex + 1, 0, actionScript);
            const actionTimeout = setTimeout(() => controller.abort(), 15_000);
            try {
              const execution = await runProcess(powershell, args, process.cwd(), controller.signal);
              return { exitCode: execution.exitCode, stderr: execution.stderr.slice(0, 1_000) };
            } finally {
              clearTimeout(actionTimeout);
            }
          },
        });
        recordAction({ id: randomUUID(), timestamp: new Date().toISOString(), kind: "desktop", status: result.status, title: result.status === "completed" ? "Completed Windows UIA action" : "Windows UIA action denied", summary: "Action " + plan.action + " on role " + plan.element.role + "; control label and helper output omitted.", durationMs: Date.now() - started, approval: result.status === "completed" ? "approved" : "denied", risk: "sensitive" });
        return result;
      } finally {
        if (activeUiaController === controller) activeUiaController = undefined;
      }
    },
    ...taskHandlers,

    listFileRecovery: async () => {
      if (!workspace.value) return [];
      const root = await realpath(workspace.value);
      const recoveryRoot = join(root, ".wicked", "recovery");
      const directory = await realpath(recoveryRoot).catch(() => undefined);
      if (!directory || !within(root, directory)) return [];
      const entries = await readdir(directory, { withFileTypes: true });
      const snapshots: Array<{ id: string; path: string; beforeSha256: string; afterSha256: string; backupArtifactId: string; createdAt: string; byteLength: number }> = [];
      for (const entry of entries.filter((item) => item.isFile() && item.name.endsWith(".json")).slice(0, 100)) {
        try {
          const manifestPath = join(directory, entry.name);
          const info = await lstat(manifestPath);
          if (info.isSymbolicLink() || !info.isFile() || info.size > 16 * 1024) continue;
          const parsed = JSON.parse(await readFile(manifestPath, "utf8")) as Record<string, unknown>;
          if (typeof parsed.id !== "string" || !/^[a-f0-9-]{36}$/i.test(parsed.id) || entry.name !== parsed.id + ".json" ||
              typeof parsed.path !== "string" || typeof parsed.beforeSha256 !== "string" || !/^[a-f0-9]{64}$/i.test(parsed.beforeSha256) ||
              typeof parsed.afterSha256 !== "string" || !/^[a-f0-9]{64}$/i.test(parsed.afterSha256) ||
              typeof parsed.createdAt !== "string" || !Number.isFinite(Date.parse(parsed.createdAt)) || isFileRecoveryExpired(parsed.createdAt) ||
              typeof parsed.byteLength !== "number" || !Number.isSafeInteger(parsed.byteLength) || parsed.byteLength < 0 ||
              parsed.byteLength > 2 * 1024 * 1024 || parsed.backupArtifactId !== parsed.id) continue;
          validateWorkspaceRelativePath(parsed.path);
          const backup = join(directory, parsed.id + ".bak");
          const backupInfo = await lstat(backup);
          if (backupInfo.isSymbolicLink() || !backupInfo.isFile() || backupInfo.size !== parsed.byteLength) continue;
          const backupBytes = await readFile(backup);
          if (createHash("sha256").update(backupBytes).digest("hex") !== parsed.beforeSha256.toLowerCase()) continue;
          // Ignore crash leftovers unless the target reached the recorded after-version.
          const relativePath = validateWorkspaceRelativePath(parsed.path);
          const targetParent = await realpath(dirname(resolve(root, ...relativePath.split("/"))));
          if (!within(root, targetParent)) continue;
          const target = join(targetParent, basename(relativePath));
          const targetInfo = await lstat(target);
          if (targetInfo.isSymbolicLink() || !targetInfo.isFile() || await realpath(target) !== target) continue;
          const targetBytes = await readFile(target);
          if (createHash("sha256").update(targetBytes).digest("hex") !== parsed.afterSha256.toLowerCase()) continue;
          snapshots.push(parsed as typeof snapshots[number]);
        } catch { /* Ignore incomplete or malformed recovery records. */ }
      }
      return snapshots.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },
    pruneExpiredFileRecovery: async () => {
      if (!workspace.value) throw new Error("Choose a workspace first.");
      const root = await realpath(workspace.value);
      const recoveryDirectory = await realpath(join(root, ".wicked", "recovery")).catch(() => undefined);
      if (!recoveryDirectory || !within(root, recoveryDirectory)) return 0;
      const entries = await readdir(recoveryDirectory, { withFileTypes: true });
      const expired: string[] = [];
      for (const entry of entries) {
        if (!entry.isFile() || !/^[a-f0-9-]{36}\.json$/i.test(entry.name)) continue;
        try {
          const manifestPath = join(recoveryDirectory, entry.name);
          const info = await lstat(manifestPath);
          if (info.isSymbolicLink() || !info.isFile() || info.size > 16 * 1024) continue;
          const manifest = JSON.parse(await readFile(manifestPath, "utf8")) as Record<string, unknown>;
          if (manifest.id !== entry.name.slice(0, -5) || typeof manifest.createdAt !== "string" ||
              !isFileRecoveryExpired(manifest.createdAt) || manifest.backupArtifactId !== manifest.id) continue;
          validateWorkspaceRelativePath(String(manifest.path ?? ""));
          const backupPath = join(recoveryDirectory, manifest.id + ".bak");
          try {
            const backupInfo = await lstat(backupPath);
            if (backupInfo.isSymbolicLink() || !backupInfo.isFile()) continue;
          } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== "ENOENT") continue;
          }
          expired.push(String(manifest.id));
        } catch { /* Malformed and unsafe entries are never deleted automatically. */ }
      }
      if (expired.length === 0) return 0;
      const detail = expired.length + " expired recovery snapshot(s) older than 30 days will be permanently removed. Workspace files will not be changed. This cannot be undone.";
      const parentWindow = ctx.windows.focused();
      const confirmation = parentWindow
        ? await dialog.showMessageBox(parentWindow, { type: "warning", title: "Remove expired recovery snapshots?", message: "Permanently delete expired recovery backups?", detail, buttons: ["Delete expired backups", "Cancel"], defaultId: 1, cancelId: 1, noLink: true })
        : await dialog.showMessageBox({ type: "warning", title: "Remove expired recovery snapshots?", message: "Permanently delete expired recovery backups?", detail, buttons: ["Delete expired backups", "Cancel"], defaultId: 1, cancelId: 1, noLink: true });
      if (confirmation.response !== 0) return 0;
      let removed = 0;
      for (const id of expired) {
        const manifestPath = join(recoveryDirectory, id + ".json");
        const backupPath = join(recoveryDirectory, id + ".bak");
        try {
          const info = await lstat(manifestPath);
          if (info.isSymbolicLink() || !info.isFile() || info.size > 16 * 1024) continue;
          const manifest = JSON.parse(await readFile(manifestPath, "utf8")) as Record<string, unknown>;
          if (manifest.id !== id || typeof manifest.createdAt !== "string" || !isFileRecoveryExpired(manifest.createdAt)) continue;
          try {
            const backupInfo = await lstat(backupPath);
            if (backupInfo.isSymbolicLink() || !backupInfo.isFile()) continue;
            await unlink(backupPath);
          } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== "ENOENT") continue;
          }
          await unlink(manifestPath);
          removed += 1;
        } catch { /* Preserve entries that change or become unsafe after approval. */ }
      }
      if (removed > 0) recordAction({ id: randomUUID(), timestamp: new Date().toISOString(), kind: "file", status: "completed", title: "Pruned expired recovery snapshots", workspace: root, summary: "Permanently removed " + removed + " recovery snapshot(s) older than 30 days after approval.", approval: "approved", risk: "write" });
      return removed;
    },
    restoreFileRecovery: async (input, caller) => {
      if (!workspace.value) throw new Error("Choose a workspace first.");
      if (!/^[a-f0-9-]{36}$/i.test(input.id)) throw new Error("Invalid recovery snapshot ID.");
      const root = await realpath(workspace.value);
      const recoveryDirectory = await realpath(join(root, ".wicked", "recovery"));
      if (!within(root, recoveryDirectory)) throw new Error("Recovery directory escaped the selected workspace.");
      const manifestPath = join(recoveryDirectory, input.id + ".json");
      const manifestInfo = await lstat(manifestPath);
      if (manifestInfo.isSymbolicLink() || !manifestInfo.isFile() || manifestInfo.size > 16 * 1024) throw new Error("Recovery manifest is unavailable or unsafe.");
      const snapshot = JSON.parse(await readFile(manifestPath, "utf8")) as FileRecoverySnapshot;
      if (snapshot.id !== input.id || snapshot.backupArtifactId !== input.id) throw new Error("Recovery manifest identity check failed.");
      const relativePath = validateWorkspaceRelativePath(snapshot.path);
      const backupPath = join(recoveryDirectory, input.id + ".bak");
      const backupInfo = await lstat(backupPath);
      if (backupInfo.isSymbolicLink() || !backupInfo.isFile() || backupInfo.size > 2 * 1024 * 1024) throw new Error("Recovery backup is missing, oversized, or unsafe.");
      const backup = await readFile(backupPath);
      const backupHash = createHash("sha256").update(backup).digest("hex");
      const requested = resolve(root, ...relativePath.split("/"));
      const parent = await realpath(dirname(requested));
      if (!within(root, parent)) throw new Error("Restore target parent is outside the selected workspace.");
      const file = join(parent, basename(requested));
      const entry = await lstat(file);
      if (entry.isSymbolicLink() || !entry.isFile()) throw new Error("Restore only supports existing regular, non-symlink files.");
      const canonical = await realpath(file);
      if (canonical !== file || !within(root, canonical)) throw new Error("Restore target identity is unsafe.");
      const current = await readFile(canonical);
      const currentHash = createHash("sha256").update(current).digest("hex");
      const decision = authorizeFileRestore({ snapshot, currentSha256: currentHash, backupSha256: backupHash, backupByteLength: backup.byteLength });
      if (!decision.allowed || !decision.requiresApproval) throw new Error(decision.reason);
      if (caller.signal.aborted) throw new Error("Restore was cancelled.");
      const detail = [
        "File: " + relativePath,
        "Workspace: " + root,
        "Current revision: " + currentHash,
        "Restored revision: " + backupHash,
        "A backup of the current revision will be retained so this restore can itself be undone.",
      ].join("\n");
      const parentWindow = ctx.windows.focused();
      const confirmation = parentWindow
        ? await dialog.showMessageBox(parentWindow, { type: "warning", title: "Restore workspace file?", message: "Replace the current file with this verified recovery snapshot?", detail, buttons: ["Back up current and restore", "Cancel"], defaultId: 1, cancelId: 1, noLink: true })
        : await dialog.showMessageBox({ type: "warning", title: "Restore workspace file?", message: "Replace the current file with this verified recovery snapshot?", detail, buttons: ["Back up current and restore", "Cancel"], defaultId: 1, cancelId: 1, noLink: true });
      if (confirmation.response !== 0) throw new Error("User declined file restore.");
      if (caller.signal.aborted) throw new Error("Restore was cancelled.");
      const latestParent = await realpath(parent);
      const latestEntry = await lstat(file);
      if (latestParent !== parent || latestEntry.isSymbolicLink() || !latestEntry.isFile() || await realpath(file) !== file) throw new Error("Restore target changed after approval.");
      const latest = await readFile(file);
      if (createHash("sha256").update(latest).digest("hex") !== currentHash) throw new Error("File changed after approval; no restore was made.");
      const latestBackup = await readFile(backupPath);
      if (createHash("sha256").update(latestBackup).digest("hex") !== snapshot.beforeSha256) throw new Error("Recovery backup changed after approval; no restore was made.");
      const undoId = randomUUID();
      const undoBackupPath = join(recoveryDirectory, undoId + ".bak");
      const undoManifestPath = join(recoveryDirectory, undoId + ".json");
      const temporary = join(parent, "." + basename(file) + "." + randomUUID() + ".wicked-restore-tmp");
      try {
        await writeFile(undoBackupPath, current, { flag: "wx", mode: 0o600 });
        await writeFile(temporary, backup, { flag: "wx", mode: 0o600 });
        const restoredHash = createHash("sha256").update(backup).digest("hex");
        const undoManifest = { id: undoId, path: relative(root, file).split(sep).join("/"), beforeSha256: currentHash, afterSha256: restoredHash, backupArtifactId: undoId, createdAt: new Date().toISOString(), byteLength: current.byteLength };
        await writeFile(undoManifestPath, JSON.stringify(undoManifest), { encoding: "utf8", flag: "wx", mode: 0o600 });
        if (caller.signal.aborted) throw new Error("Restore was cancelled.");
        if (await realpath(parent) !== parent || await realpath(file) !== file ||
            createHash("sha256").update(await readFile(file)).digest("hex") !== currentHash) {
          throw new Error("Restore target changed during preparation; no restore was made.");
        }
        await rename(temporary, file);
      } finally {
        await unlink(temporary).catch(() => undefined);
      }
      recordAction({ id: randomUUID(), timestamp: new Date().toISOString(), kind: "file", status: "completed", title: "Restored workspace file", target: relative(root, file).split(sep).join("/"), workspace: root, summary: "Restored verified snapshot " + input.id + "; prior revision retained as recovery snapshot " + undoId + ".", approval: "approved", risk: "write" });
      return { path: relative(root, file).split(sep).join("/"), undoId, sha256: backupHash };
    },
    createTextFile: async (input, caller) => {
      if (!workspace.value) throw new Error("Choose a workspace first.");
      const relativePath = validateWorkspaceRelativePath(input.path);
      const contentBytes = Buffer.byteLength(input.content, "utf8");
      const decision = authorizeFileOperation({ kind: "create-file", path: relativePath, contentBytes }, ["workspace-write"]);
      if (!decision.allowed) throw new Error(decision.reason);
      const root = await realpath(workspace.value);
      const requested = resolve(root, ...relativePath.split("/"));
      const parent = await realpath(dirname(requested));
      if (!within(root, parent)) throw new Error("File parent directory is outside the selected workspace.");
      const target = join(parent, basename(requested));
      const parentInfo = await stat(parent);
      if (!parentInfo.isDirectory()) throw new Error("File parent must be an existing directory.");
      try {
        await lstat(target);
        throw new Error("File already exists. Opening and editing existing files is a separate, approval-gated operation.");
      } catch (error) {
        if (error instanceof Error && error.message.startsWith("File already exists.")) throw error;
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      }
      const details = [
        "Path: " + relativePath,
        "Workspace: " + root,
        "Bytes: " + contentBytes,
        "Operation: create a new UTF-8 text file; existing files will not be overwritten.",
      ].join("\n");
      const parentWindow = ctx.windows.focused();
      const confirmation = parentWindow
        ? await dialog.showMessageBox(parentWindow, { type: "warning", title: "Create workspace file?", message: "Wicked Code wants to create a new file.", detail: details, buttons: ["Create file", "Cancel"], defaultId: 1, cancelId: 1, noLink: true })
        : await dialog.showMessageBox({ type: "warning", title: "Create workspace file?", message: "Wicked Code wants to create a new file.", detail: details, buttons: ["Create file", "Cancel"], defaultId: 1, cancelId: 1, noLink: true });
      if (confirmation.response !== 0) throw new Error("User declined file creation.");
      if (caller.signal.aborted) throw new Error("File creation was cancelled.");
      const temporary = join(parent, "." + basename(requested) + "." + randomUUID() + ".wicked-tmp");
      try {
        await writeFile(temporary, input.content, { encoding: "utf8", flag: "wx", mode: 0o600 });
        await link(temporary, target);
      } finally {
        await unlink(temporary).catch(() => undefined);
      }
      recordAction({ id: randomUUID(), timestamp: new Date().toISOString(), kind: "file", status: "completed", title: "Created new text file", target: relativePath, workspace: root, summary: "Created " + contentBytes + " UTF-8 bytes after approval.", approval: "approved", risk: "write" });
      ctx.log.write("info", "Wicked Operator created workspace file", { relativePath, sizeBytes: contentBytes });
      return { path: relative(root, target).split(sep).join("/"), sizeBytes: contentBytes };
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
    readMediaPreview: async (input) => {
      if (!workspace.value) throw new Error("Choose a workspace first.");
      const requested = input.path.trim();
      if (!requested || requested.includes(String.fromCharCode(0)) || isAbsolute(requested) || requested.split(/[\\/]+/).some((part) => part === "..")) {
        throw new Error("Media preview accepts only a relative path inside the selected workspace.");
      }
      const root = await realpath(workspace.value);
      const file = await realpath(resolve(root, requested));
      if (!within(root, file)) throw new Error("Media preview file is outside the selected workspace.");
      const extension = file.slice(file.lastIndexOf(".")).toLowerCase();
      const mimeTypes: Record<string, string> = {
        ".mp4": "video/mp4", ".m4v": "video/mp4", ".webm": "video/webm", ".mov": "video/quicktime",
        ".mp3": "audio/mpeg", ".wav": "audio/wav", ".m4a": "audio/mp4", ".aac": "audio/aac",
        ".ogg": "audio/ogg", ".opus": "audio/ogg", ".flac": "audio/flac", ".png": "image/png",
      };
      const mimeType = mimeTypes[extension];
      if (!mimeType) throw new Error("Only supported audio, video, and PNG image files can be previewed.");
      const info = await stat(file);
      const maxPreviewBytes = 24 * 1024 * 1024;
      if (!info.isFile() || info.size <= 0 || info.size > maxPreviewBytes) {
        throw new Error("Local browser preview requires a non-empty media file of 24 MiB or less.");
      }
      const bytes = await readFile(file);
      if (bytes.byteLength !== info.size || bytes.byteLength > maxPreviewBytes) throw new Error("Media file changed during preview loading or exceeded the size limit.");
      ctx.log.write("info", "Local media preview loaded", { relativePath: relative(root, file), sizeBytes: bytes.byteLength, mimeType });
      return { dataUrl: "data:" + mimeType + ";base64," + bytes.toString("base64"), mimeType, sizeBytes: bytes.byteLength };
    },
    listInstalledModels: async () => {
      const directory = configuredModelDirectory();
      await mkdir(directory, { recursive: true });
      const root = await realpath(directory);
      const entries = await readdir(root, { withFileTypes: true });
      const records = await listInstallRecords(join(configuredOpenCodeConfigDirectory(), "state", "model-installs")).catch((error) => {
        ctx.log.write("warn", "Could not read installed model metadata", { error: error instanceof Error ? error.message : "Unknown error" });
        return [];
      });
      const displayNames = new Map(records.filter((record) => record.status === "installed").map((record) => [
        modelArtifactFilename(record.source, record.modelId, "gguf"),
        record.modelId,
      ]));
      const models = [];
      for (const entry of entries) {
        if (!entry.isFile() || !entry.name.toLowerCase().endsWith(".gguf")) continue;
        const path = await realpath(join(root, entry.name));
        if (!within(root, path)) continue;
        const info = await stat(path);
        if (!info.isFile() || info.size <= 0) continue;
        models.push({ id: entry.name, displayName: displayNames.get(entry.name) ?? entry.name, path, sizeBytes: info.size });
      }
      return models.sort((a, b) => a.id.localeCompare(b.id));
    },
    getLlamaServerState: async () => ({ ...llamaServerState }),
    startLlamaServer: async (input, caller) => {
      if (llamaServerProcess && isManagedProcessAlive(llamaServerProcess)) {
        throw new Error("A Wicked-managed llama.cpp server is already running. Stop it before starting another.");
      }
      const { modelId, port, contextSize, gpuLayers } = input;
      if (basename(modelId) !== modelId || !modelId.toLowerCase().endsWith(".gguf")) throw new Error("Select a GGUF file from the Wicked model directory.");
      const directory = configuredModelDirectory();
      await mkdir(directory, { recursive: true });
      const root = await realpath(directory);
      const modelPath = await realpath(join(root, modelId));
      if (!within(root, modelPath)) throw new Error("Model file escaped the Wicked model directory.");
      const modelInfo = await stat(modelPath);
      if (!modelInfo.isFile() || modelInfo.size <= 0) throw new Error("Selected model file is not a valid non-empty file.");
      const optionErrors = validateLlamaServerOptions({ modelPath, port, contextSize, gpuLayers });
      if (optionErrors.length) throw new Error(optionErrors.join(" "));
      const useVulkan = gpuLayers > 0 && hasBundledVulkanDevice();
      const effectiveGpuLayers = useVulkan ? gpuLayers : 0;
      const serverArgs = buildLlamaServerArgs({ modelPath, port, contextSize, gpuLayers: effectiveGpuLayers });
      const healthUrl = llamaServerHealthUrl(port);
      const existing = await fetch(healthUrl, { signal: AbortSignal.timeout(600) }).catch(() => undefined);
      if (existing) throw new Error("Port " + port + " already has a local service. Choose another port or stop that service.");
      const workspaceRoot = workspace.value ? await realpath(workspace.value) : root;
      let executable = await resolveBundledLlamaServer(workspaceRoot, useVulkan);
      if (within(root, executable)) throw new Error("llama-server executable cannot be loaded from the model directory.");
      const parent = ctx.windows.focused();
      const detail = [
        "Executable: " + executable,
        "Model: " + modelPath,
        "Size: " + modelInfo.size + " bytes",
        "Bind address: 127.0.0.1",
        "Port: " + port,
        "Context: " + contextSize,
        "GPU layers: " + effectiveGpuLayers + (effectiveGpuLayers === 0 ? " (CPU fallback)" : " (Vulkan)"),
        "This starts a local inference server and does not expose it to the network.",
      ].join("\n");
      const confirmation = parent
        ? await dialog.showMessageBox(parent, { type: "warning", title: "Start local llama.cpp server?", message: "Wicked Code will run llama-server with the selected GGUF model.", detail, buttons: ["Start server", "Cancel"], defaultId: 1, cancelId: 1, noLink: true })
        : await dialog.showMessageBox({ type: "warning", title: "Start local llama.cpp server?", message: "Wicked Code will run llama-server with the selected GGUF model.", detail, buttons: ["Start server", "Cancel"], defaultId: 1, cancelId: 1, noLink: true });
      if (confirmation.response !== 0) throw new Error("User declined to start llama.cpp.");
      if (caller.signal.aborted) throw new Error("Start request was cancelled.");
      const launchAndWait = async (selectedExecutable: string, selectedArgs: string[], initialLog = ""): Promise<ChildProcess> => {
        const child = spawn(selectedExecutable, selectedArgs, {
          cwd: root,
          env: envForTools(),
          shell: false,
          windowsHide: true,
          stdio: ["ignore", "pipe", "pipe"],
        });
        llamaServerProcess = child;
        llamaServerState = { running: false, port, modelId, executable: selectedExecutable, log: initialLog };
        child.stdout.on("data", appendLlamaLog);
        child.stderr.on("data", appendLlamaLog);
        child.on("error", (error) => {
          llamaServerState = { ...llamaServerState, running: false, log: (llamaServerState.log + "\nllama-server error: " + error.message).slice(-48_000) };
          if (llamaServerProcess === child) llamaServerProcess = undefined;
          provider.changed();
        });
        child.on("exit", (code, signal) => {
          llamaServerState = { ...llamaServerState, running: false, log: (llamaServerState.log + "\nllama-server exited: " + String(code ?? signal)).slice(-48_000) };
          if (llamaServerProcess === child) llamaServerProcess = undefined;
          provider.changed();
        });
        try {
          await new Promise<void>((resolvePromise, reject) => {
            child.once("spawn", () => resolvePromise());
            child.once("error", reject);
          });
          const deadline = Date.now() + 45_000;
          let ready = false;
          while (Date.now() < deadline && !caller.signal.aborted && isManagedProcessAlive(child)) {
            const response = await fetch(healthUrl, { signal: AbortSignal.timeout(1200) }).catch(() => undefined);
            if (response?.ok) { ready = true; break; }
            await new Promise((resolvePromise) => setTimeout(resolvePromise, 500));
          }
          if (ready) return child;
          const reason = caller.signal.aborted
            ? "Start request was cancelled."
            : "llama-server did not become healthy within 45 seconds.";
          let cleanupFailure: string | undefined;
          try {
            await terminateManagedProcess(child, { gracefulTimeoutMs: 3000, forceTimeoutMs: 5000 });
          } catch (error) {
            cleanupFailure = error instanceof Error ? error.message : String(error);
          }
          if (llamaServerProcess === child && !isManagedProcessAlive(child)) llamaServerProcess = undefined;
          llamaServerState = {
            ...llamaServerState,
            running: false,
            log: (llamaServerState.log + "\n" + reason +
              (cleanupFailure ? "\nProcess cleanup warning: " + cleanupFailure : "\nFailed startup process exited cleanly.")).slice(-48_000),
          };
          provider.changed();
          if (cleanupFailure) throw new Error(reason + " Wicked Code could not confirm process shutdown: " + cleanupFailure);
          throw new Error(reason);
        } catch (error) {
          if (llamaServerProcess === child && !isManagedProcessAlive(child)) llamaServerProcess = undefined;
          throw error;
        }
      };

      try {
        await launchAndWait(executable, serverArgs);
      } catch (error) {
        if (!useVulkan || caller.signal.aborted || llamaServerProcess !== undefined) throw error;
        const gpuFailure = error instanceof Error ? error.message : String(error);
        executable = await resolveBundledLlamaServer(workspaceRoot, false);
        if (within(root, executable)) throw new Error("llama-server executable cannot be loaded from the model directory.");
        const cpuArgs = buildLlamaServerArgs({ modelPath, port, contextSize, gpuLayers: 0 });
        const fallbackLog = "Vulkan startup failed; retrying with the bundled CPU runtime.\nGPU attempt: " + gpuFailure;
        await launchAndWait(executable, cpuArgs, fallbackLog);
      }
      llamaServerState = { ...llamaServerState, running: true };
      provider.changed();
      ctx.log.write("info", "Wicked local llama.cpp server started", { modelId, port, gpuLayers });
      return { ...llamaServerState };
    },
    stopLlamaServer: async () => {
      const child = llamaServerProcess;
      if (child && isManagedProcessAlive(child)) {
        // A successful kill() only means the signal was sent; it does not mean
        // the process exited. Keep the handle until exit is actually observed.
        await terminateManagedProcess(child, { gracefulTimeoutMs: 5000, forceTimeoutMs: 5000 });
      }
      if (llamaServerProcess === child) llamaServerProcess = undefined;
      llamaServerState = { ...llamaServerState, running: false, log: (llamaServerState.log + "\nStopped by Wicked Operator.").slice(-48_000) };
      provider.changed();
      ctx.log.write("info", "Wicked local llama.cpp server stopped", { port: llamaServerState.port });
      return { ...llamaServerState };
    },

    configureRecommendedBackgroundTeachers: async () => {
      assertTeachersCanStart();
      const current = await teacherPreferencesStore.load();
      if (current.enabled || current.teachers.length > 0 || current.evaluatorModelId) {
        throw new Error("Custom teacher settings already exist. Save or clear them before applying the recommended setup.");
      }
      const installedModels = await readdir(configuredModelDirectory()).catch((error) => {
        if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return [];
        throw error;
      });
      const recommended = createRecommendedBackgroundTeacherPreferences(installedModels);
      const saved = await teacherPreferencesStore.save(recommended);
      await rebuildTeacherService(saved);
      return JSON.stringify(saved);
    },
    getBackgroundTeacherPreferences: async () => JSON.stringify(await teacherPreferencesStore.load()),
    saveBackgroundTeacherPreferences: async (input) => {
      assertTeachersCanStart();
      let raw: unknown;
      try { raw = JSON.parse(input.serialized) as unknown; }
      catch { throw new Error("Background teacher settings must be valid JSON."); }
      const saved = await teacherPreferencesStore.save(raw);
      await rebuildTeacherService(saved);
      return JSON.stringify(saved);
    },
    getBackgroundTeacherStatus: async () => {
      const preferences = await teacherPreferencesStore.load();
      const status = backgroundTeacherService?.getStatus() ?? {
        enabled: preferences.enabled,
        configured: preferences.teachers.some((teacher) => teacher.enabled) && Boolean(preferences.evaluatorModelId),
        running: false,
        paused: preferences.paused,
        completed: 0,
        rejected: 0,
        lastRunAt: 0,
        ...(backgroundTeacherStartupError ? { lastError: backgroundTeacherStartupError } : {}),
        inference: { running: false, modelId: "", gpuLayers: 0 },
        teachers: [],
        lastResourceDecisions: [],
      };
      return JSON.stringify(status);
    },
    startBackgroundTeachers: async () => {
      assertTeachersCanStart();
      const current = await teacherPreferencesStore.load();
      const saved = await teacherPreferencesStore.save({ ...current, enabled: true, paused: false });
      await rebuildTeacherService(saved);
      return JSON.stringify(backgroundTeacherService?.getStatus() ?? { enabled: true, running: false });
    },
    pauseBackgroundTeachers: async () => {
      const current = await teacherPreferencesStore.load();
      const saved = await teacherPreferencesStore.save({ ...current, paused: true });
      if (backgroundTeacherService) backgroundTeacherService.pause();
      notifyTeacherStatus();
      return JSON.stringify(backgroundTeacherService?.getStatus() ?? { enabled: saved.enabled, running: false, paused: true });
    },
    resumeBackgroundTeachers: async () => {
      assertTeachersCanStart();
      const current = await teacherPreferencesStore.load();
      const saved = await teacherPreferencesStore.save({ ...current, paused: false, enabled: true });
      if (backgroundTeacherService) backgroundTeacherService.resume();
      else await rebuildTeacherService(saved);
      notifyTeacherStatus();
      return JSON.stringify(backgroundTeacherService?.getStatus() ?? { enabled: true, running: false, paused: false });
    },
    stopBackgroundTeachers: async () => {
      const current = await teacherPreferencesStore.load();
      await teacherPreferencesStore.save({ ...current, enabled: false, paused: false });
      backgroundTeacherStartupError = undefined;
      if (backgroundTeacherService) {
        await backgroundTeacherService.close();
        backgroundTeacherService = undefined;
      }
      notifyTeacherStatus();
      return JSON.stringify({
        enabled: false, configured: current.teachers.some((teacher) => teacher.enabled) && Boolean(current.evaluatorModelId),
        running: false, paused: false, completed: 0, rejected: 0, lastRunAt: 0,
        inference: { running: false, modelId: "", gpuLayers: 0 }, teachers: [], lastResourceDecisions: [],
      });
    },
    getStudentTrainingStatus: async () => studentTrainingStatusJson(),
    checkStudentTrainingReadiness: async () => {
      const service = await ensureStudentTrainingService();
      const restartTeachers = await stopBackgroundTeacherResourcesForStudentTraining();
      try {
        const readiness = await service.checkReadiness();
        const examples = await readStudentTrainingExamples();
        notifyStudentTrainingStatus();
        return JSON.stringify({
          readiness,
          lifecycle: service.getStatus(),
          examples: { available: examples.examples.length, rejected: examples.rejected, filePresent: examples.filePresent },
          inference: studentTrainingInference?.getStatus(),
        });
      } finally {
        await restartBackgroundTeachersAfterStudentTraining(restartTeachers);
      }
    },
    startStudentTraining: async () => {
      const service = await ensureStudentTrainingService();
      const examples = await readStudentTrainingExamples();
      if (examples.examples.length < 20) {
        throw new Error("Student training needs at least 20 approved synthetic teacher lessons. Current approved examples: " + examples.examples.length + ".");
      }
      const current = service.getStatus();
      if (current.phase !== "ready" || current.readiness?.ready !== true) {
        throw new Error("Run the student-training readiness check and resolve every hardware/runtime blocker before starting.");
      }
      const confirmationOptions = {
        type: "warning" as const,
        title: "Start local student-model training?",
        message: "Train the local student adapter using approved synthetic teacher lessons?",
        detail: "This is separate from the autonomous teacher loop. It uses only evaluator-approved synthetic lessons, runs locally, and changes the active model only if conversion, benchmark, and verification gates all pass. No chats, workspace files, or terminal output are collected. Training can use substantial RAM, VRAM, disk, and power. The worker runs as the current OS user and is not OS-sandboxed; only fixed local paths and shell-free arguments are used. Hardware checks and a run timeout are enforced, but there is no OS-level memory quota.",
        buttons: ["Start training", "Cancel"],
        defaultId: 1,
        cancelId: 1,
        noLink: true,
      };
      const parent = ctx.windows.focused();
      const confirmation = parent
        ? await dialog.showMessageBox(parent, confirmationOptions)
        : await dialog.showMessageBox(confirmationOptions);
      if (confirmation.response !== 0) {
        return JSON.stringify({ started: false, cancelled: true, lifecycle: service.getStatus() });
      }
      if (studentTrainingCompletionPromise) await studentTrainingCompletionPromise.catch(() => undefined);
      const restartTeachersAfterTraining = await stopBackgroundTeacherResourcesForStudentTraining();
      try {
        const freshReadiness = await service.checkReadiness();
        if (!freshReadiness.ready) {
          throw new Error("Student training became unavailable after releasing teacher resources: " +
            (freshReadiness.reason ?? freshReadiness.backend) + ".");
        }
      } catch (error) {
        await restartBackgroundTeachersAfterStudentTraining(restartTeachersAfterTraining);
        notifyStudentTrainingStatus();
        throw error;
      }
      const run = service.start(examples.examples, true);
      const completion = run.catch((error) => {
        ctx.log.write("warn", "Local student training did not complete", {
          error: error instanceof Error ? error.message : String(error),
        });
      }).then(async () => {
        await restartBackgroundTeachersAfterStudentTraining(restartTeachersAfterTraining);
        notifyStudentTrainingStatus();
        notifyTeacherStatus();
      });
      studentTrainingCompletionPromise = completion;
      void completion.then(() => {
        if (studentTrainingCompletionPromise === completion) studentTrainingCompletionPromise = undefined;
      }, () => {
        if (studentTrainingCompletionPromise === completion) studentTrainingCompletionPromise = undefined;
      });
      notifyStudentTrainingStatus();
      return JSON.stringify({
        started: true,
        lifecycle: service.getStatus(),
        examples: { available: examples.examples.length, rejected: examples.rejected, filePresent: examples.filePresent },
      });
    },
    cancelStudentTraining: async () => {
      if (!studentTrainingService) return false;
      const cancelled = await studentTrainingService.cancel();
      if (studentTrainingCompletionPromise) await studentTrainingCompletionPromise;
      notifyStudentTrainingStatus();
      return cancelled;
    },
  });

  notifyTeacherStatus = () => provider.changed();
  notifyStudentTrainingStatus = () => provider.changed();
  void (async () => {
    const preferences = await teacherPreferencesStore.load();
    if (preferences.enabled) {
      await rebuildTeacherService(preferences);
      ctx.log.write("info", "Opt-in background teachers restored from local settings", {
        teacherCount: preferences.teachers.filter((teacher) => teacher.enabled).length,
        paused: preferences.paused,
      });
    }
  })().catch((error) => {
    ctx.log.write("warn", "Background teacher startup was deferred", {
      error: error instanceof Error ? error.message : String(error),
    });
  });

  return async () => {
    // Revoke desktop-control permission before tearing down IPC or child processes.
    // This also clears the expiry timer, invalidates in-flight generations, and
    // aborts any foreground-hotkey wait or UIA helper still running.
    revokeWindowsUiaPermission();
    await taskProvider.close();
    studentTrainingClosing = true;
    if (studentTrainingServicePromise) {
      try { await studentTrainingServicePromise; } catch { /* Startup failure is already reported through the setup status. */ }
    }
    unsubscribeStudentTrainingStatus?.();
    if (studentTrainingService) {
      try { await studentTrainingService.close(); }
      catch (error) { ctx.log.write("error", "Unable to stop student training service during shutdown", { error: error instanceof Error ? error.message : String(error) }); }
      studentTrainingService = undefined;
    }
    if (studentTrainingCompletionPromise) {
      try { await studentTrainingCompletionPromise; } catch { /* Completion errors are logged by the run observer. */ }
    }
    if (studentTrainingInference) {
      try { await studentTrainingInference.close(); }
      catch (error) { ctx.log.write("error", "Unable to stop student inference server during shutdown", { error: error instanceof Error ? error.message : String(error) }); }
      studentTrainingInference = undefined;
    }
    if (backgroundTeacherService) {
      try { await backgroundTeacherService.close(); }
      catch (error) { ctx.log.write("error", "Unable to stop background teacher service during shutdown", { error: error instanceof Error ? error.message : String(error) }); }
      backgroundTeacherService = undefined;
    }
    if (llamaServerProcess && isManagedProcessAlive(llamaServerProcess)) {
      try {
        await terminateManagedProcess(llamaServerProcess, { gracefulTimeoutMs: 3000, forceTimeoutMs: 3000 });
      } catch (error) {
        ctx.log.write("error", "Unable to confirm llama-server process exit during shutdown", {
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
    if (llamaServerProcess && !isManagedProcessAlive(llamaServerProcess)) llamaServerProcess = undefined;
    provider.dispose();
  };
};
