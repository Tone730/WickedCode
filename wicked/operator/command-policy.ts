export type CommandRisk = "read" | "write" | "build" | "network" | "destructive" | "privileged";
export type Approval = "none" | "per-command" | "blocked";

export interface CommandRequest {
  executable: string;
  args: string[];
  cwd: string;
  workspaceRoot: string;
  purpose: string;
}

export interface CommandDecision {
  allowed: boolean;
  risk: CommandRisk;
  approval: Approval;
  reason: string;
}

const READ_COMMANDS = new Set(["git", "rg", "grep", "find", "ls", "dir", "cat", "type", "head", "tail", "wc", "file", "stat", "pwd", "where", "which", "bun", "node", "python", "python3", "pytest", "cargo", "go", "dotnet", "npm", "pnpm", "yarn"]);
const WRITE_COMMANDS = new Set(["mkdir", "touch", "cp", "copy", "mv", "move", "ren", "rename", "bun", "node", "python", "python3", "pytest", "cargo", "go", "dotnet", "npm", "pnpm", "yarn", "cmake", "make", "ninja", "msbuild", "robocopy"]);
const BUILD_ARGS = /(^|\s)(build|compile|test|check|lint|format|install|restore|publish|pack)(\s|$)/i;
const BLOCKED_EXECUTABLES = new Set(["cmd", "cmd.exe", "powershell", "powershell.exe", "pwsh", "pwsh.exe", "sh", "bash", "zsh", "fish", "wsl", "wsl.exe", "sudo", "su", "runas", "reg", "reg.exe", "diskpart", "format.com", "shutdown", "taskkill", "sc", "sc.exe"]);

function normalized(value: string): string {
  return value.replace(/\\/g, "/").replace(/\/$/, "").toLowerCase();
}

function inside(root: string, path: string): boolean {
  const base = normalized(root);
  const target = normalized(path);
  return target === base || target.startsWith(base + "/");
}

function basename(value: string): string {
  return value.replace(/\\/g, "/").split("/").pop()?.toLowerCase() ?? "";
}

/** Conservative command gate. Execution uses argv arrays and never invokes a shell. */
export function evaluateCommand(request: CommandRequest): CommandDecision {
  const executable = basename(request.executable);
  if (!request.executable || !request.purpose.trim()) {
    return { allowed: false, risk: "privileged", approval: "blocked", reason: "Executable and a human-readable purpose are required." };
  }
  if (BLOCKED_EXECUTABLES.has(executable)) {
    return { allowed: false, risk: "privileged", approval: "blocked", reason: "Shell wrappers and privileged/system-control executables are not run by the built-in operator." };
  }
  if (!inside(request.workspaceRoot, request.cwd)) {
    return { allowed: false, risk: "privileged", approval: "blocked", reason: "Working directory must remain inside the selected workspace." };
  }
  if (request.args.some((arg) => /(^|[\\/])\.\.([\\/]|$)/.test(arg))) {
    return { allowed: false, risk: "destructive", approval: "blocked", reason: "Parent-directory traversal in arguments is not permitted." };
  }
  const all = request.args.join(" ");
  if (/(^|\s)(-rf|--recursive\s+--force|del\s+\/s|rm\s+-|Remove-Item|rmdir\s+\/s|git\s+clean\s+-[a-z]*f|push\s+--force|reset\s+--hard)(\s|$)/i.test(all)) {
    return { allowed: false, risk: "destructive", approval: "blocked", reason: "Destructive deletion or history-rewriting commands are blocked by default." };
  }
  if (/(^|\s)(--token|--password|--secret|--api-key)(=|\s)/i.test(all)) {
    return { allowed: false, risk: "privileged", approval: "blocked", reason: "Do not pass credentials on command lines; use a secret manager or provider connection." };
  }
  if (!READ_COMMANDS.has(executable) && !WRITE_COMMANDS.has(executable)) {
    return { allowed: false, risk: "privileged", approval: "blocked", reason: "Executable is not in the reviewed command allowlist." };
  }
  if (/(^|\s)(publish|deploy|release|push|upload)(\s|$)/i.test(all)) {
    return { allowed: true, risk: "network", approval: "per-command", reason: "Publishing or remote changes require explicit per-command approval." };
  }
  if (BUILD_ARGS.test(all) || ["cargo", "go", "dotnet", "npm", "pnpm", "yarn", "cmake", "make", "ninja", "msbuild"].includes(executable)) {
    return { allowed: true, risk: "build", approval: "per-command", reason: "Build, test, install, or package commands require approval before execution." };
  }
  if (WRITE_COMMANDS.has(executable) && !["git", "rg", "grep", "find", "ls", "dir", "cat", "type", "head", "tail", "wc", "file", "stat", "pwd", "where", "which"].includes(executable)) {
    return { allowed: true, risk: "write", approval: "per-command", reason: "This command can change workspace files and requires approval." };
  }
  return { allowed: true, risk: "read", approval: "none", reason: "Read-only command is within the selected workspace." };
}
