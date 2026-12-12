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

const READ_COMMANDS = new Set(["git", "rg", "grep", "find", "ls", "dir", "cat", "type", "head", "tail", "wc", "file", "stat", "pwd", "where", "which"]);
const BUILD_COMMANDS = new Set(["bun", "node", "python", "python3", "pytest", "cargo", "go", "dotnet", "npm", "pnpm", "yarn", "cmake", "make", "ninja", "msbuild"]);
const SAFE_GIT_READ = new Set(["status", "diff", "log", "show", "branch", "rev-parse", "ls-files", "remote", "tag", "stash"]);
const BLOCKED_FILE_MUTATIONS = new Set(["cp", "copy", "mv", "move", "ren", "rename", "robocopy"]);
const SAFE_INSPECT_ARGS = new Set(["--version", "-version", "--help", "-h"]);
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

function absolutePath(value: string): boolean {
  return value.startsWith("/") || /^[a-z]:[\\/]/i.test(value) || /^\\\\/.test(value);
}

/** Conservative command gate. Execution uses argv arrays and never invokes a shell. */
export function evaluateCommand(request: CommandRequest): CommandDecision {
  const executable = basename(request.executable);
  if (!request.executable || !request.purpose.trim()) {
    return { allowed: false, risk: "privileged", approval: "blocked", reason: "Executable and a human-readable purpose are required." };
  }
  if (basename(request.executable) !== request.executable) {
    return { allowed: false, risk: "privileged", approval: "blocked", reason: "Use a reviewed executable name, not an arbitrary executable path." };
  }
  if (BLOCKED_EXECUTABLES.has(executable)) {
    return { allowed: false, risk: "privileged", approval: "blocked", reason: "Shell wrappers and privileged/system-control executables are not run by the built-in operator." };
  }
  if (executable === "git") {
    const subcommand = request.args[0]?.toLowerCase() ?? "";
    if (!SAFE_GIT_READ.has(subcommand) && !["add", "commit", "checkout", "switch", "restore", "merge", "rebase", "stash", "fetch", "pull", "push"].includes(subcommand)) {
      return { allowed: false, risk: "privileged", approval: "blocked", reason: "Git subcommand is not in the reviewed operator allowlist." };
    }
  }
  if (["npm", "pnpm", "yarn", "bun"].includes(executable)) {
    const subcommand = request.args[0]?.toLowerCase() ?? "";
    if (["exec", "x", "dlx", "dlx", "create", "link", "publish", "login", "logout", "config"].includes(subcommand)) {
      return { allowed: false, risk: "privileged", approval: "blocked", reason: "Package-manager command can execute unreviewed code or alter global credentials/configuration." };
    }
  }
  if (!inside(request.workspaceRoot, request.cwd)) {
    return { allowed: false, risk: "privileged", approval: "blocked", reason: "Working directory must remain inside the selected workspace." };
  }
  if (request.args.some((arg) => /(^|[\\/])\.\.([\\/]|$)/.test(arg))) {
    return { allowed: false, risk: "destructive", approval: "blocked", reason: "Parent-directory traversal in arguments is not permitted." };
  }
  const pathArguments = request.args.flatMap((arg) => {
    const equals = arg.startsWith("--") ? arg.indexOf("=") : -1;
    return equals > 0 ? [arg, arg.slice(equals + 1)] : [arg];
  });
  if (pathArguments.some((arg) => absolutePath(arg) && !inside(request.workspaceRoot, arg))) {
    return { allowed: false, risk: "privileged", approval: "blocked", reason: "Absolute file paths must remain inside the selected workspace." };
  }
  const all = request.args.join(" ");
  if (request.args.some((arg) => /[;&|<>`\n\r]/.test(arg))) {
    return { allowed: false, risk: "privileged", approval: "blocked", reason: "Command chaining, shell redirection, and command substitution are not accepted in argv." };
  }
  if (/(^|\s)(-rf|--recursive\s+--force|del\s+\/s|rm\s+-|Remove-Item|rmdir\s+\/s|git\s+clean\s+-[a-z]*f|push\s+--force|reset\s+--hard)(\s|$)/i.test(all)) {
    return { allowed: false, risk: "destructive", approval: "blocked", reason: "Destructive deletion or history-rewriting commands are blocked by default." };
  }
  if (/(^|\s)(--token|--password|--secret|--api-key)(=|\s)/i.test(all)) {
    return { allowed: false, risk: "privileged", approval: "blocked", reason: "Do not pass credentials on command lines; use a secret manager or provider connection." };
  }
  if (BLOCKED_FILE_MUTATIONS.has(executable)) {\n    return { allowed: false, risk: "destructive", approval: "blocked", reason: "Direct copy/move/rename commands are disabled until destination-path containment can be verified." };\n  }\n  if (BUILD_COMMANDS.has(executable)) {
    const subcommand = request.args[0]?.toLowerCase() ?? "";
    if (["-e", "--eval", "-c", "--command", "exec", "x", "dlx"].includes(subcommand)) {
      return { allowed: false, risk: "privileged", approval: "blocked", reason: "Inline code evaluation and arbitrary package-executor commands are blocked by the built-in operator." };
    }
    if (executable === "git" && !SAFE_GIT_READ.has(subcommand) && !["add", "commit", "checkout", "switch", "restore", "merge", "rebase", "stash", "fetch", "pull", "push"].includes(subcommand)) {
      return { allowed: false, risk: "privileged", approval: "blocked", reason: "Git subcommand is not in the reviewed operator allowlist." };
    }
    if (["node", "python", "python3"].includes(executable) && !SAFE_INSPECT_ARGS.has(subcommand)) {
      return { allowed: false, risk: "privileged", approval: "blocked", reason: "Direct script interpreters are disabled; use a reviewed project build or test script." };
    }
  }
  if (!READ_COMMANDS.has(executable) && !WRITE_COMMANDS.has(executable) && !BUILD_COMMANDS.has(executable)) {
    return { allowed: false, risk: "privileged", approval: "blocked", reason: "Executable is not in the reviewed command allowlist." };
  }
  if (/(^|\s)(publish|deploy|release|push|upload)(\s|$)/i.test(all)) {
    return { allowed: true, risk: "network", approval: "per-command", reason: "Publishing or remote changes require explicit per-command approval." };
  }
  if (BUILD_ARGS.test(all) || BUILD_COMMANDS.has(executable) || ["cargo", "go", "dotnet", "npm", "pnpm", "yarn", "cmake", "make", "ninja", "msbuild"].includes(executable)) {
    return { allowed: true, risk: "build", approval: "per-command", reason: "Build, test, install, or package commands require approval before execution." };
  }
  if ((WRITE_COMMANDS.has(executable) && !["rg", "grep", "find", "ls", "dir", "cat", "type", "head", "tail", "wc", "file", "stat", "pwd", "where", "which"].includes(executable)) ||
      (executable === "git" && !SAFE_GIT_READ.has(request.args[0]?.toLowerCase() ?? ""))) {
    return { allowed: true, risk: "write", approval: "per-command", reason: "This command can change workspace files and requires approval." };
  }
  return { allowed: true, risk: "read", approval: "none", reason: "Read-only command is within the selected workspace." };
}
