export type CommandRisk = "read" | "write" | "build" | "network" | "destructive" | "privileged";
export type Approval = "none" | "per-command" | "blocked";
export type WickedAutonomyLevel = "paranoid" | "cautious" | "balanced" | "autonomous";
export type ToolApprovalOverride = "none" | "per-command";

export interface CommandRequest {
  executable: string;
  args: string[];
  cwd: string;
  workspaceRoot: string;
  /** Defaults to workspace-only. Unrestricted removes only the project-root boundary. */
  workspaceScope?: "workspace" | "unrestricted";
  purpose: string;
  /** Flexible mode permits unlisted developer tools only with host approval. */
  policyMode?: "guarded" | "flexible";
  /** Optional Ollie-inspired autonomy profile; hard blocks are never overridden. */
  autonomy?: WickedAutonomyLevel;
  /** Exact executable-name overrides; only eligible low-risk tools may be auto-approved. */
  toolApprovalOverrides?: Readonly<Record<string, ToolApprovalOverride>>;
}

export interface CommandDecision {
  allowed: boolean;
  risk: CommandRisk;
  approval: Approval;
  reason: string;
}

const READ_COMMANDS = new Set([
  "rg", "grep", "find", "ls", "dir", "cat", "type", "head", "tail", "wc", "file", "stat",
  "pwd", "where", "which", "apt-cache", "figlet", "toilet", "chafa", "viu",
]);
const NETWORK_COMMANDS = new Set([
  "dig", "drill", "host", "nslookup", "whois", "doggo", "kdig", "dnsx", "curl", "wget", "ping", "ping.exe", "tcpdump", "tshark", "theharvester", "sherlock", "yt-dlp",
  "traceroute", "tracert", "mtr", "iperf3", "speedtest", "subfinder", "amass", "grpcurl",
  "puredns", "shuffledns", "massdns", "dnsrecon", "dnsgen", "dnstwist", "fierce",
  "recon-ng", "photon", "gau", "waybackurls", "httpx", "naabu", "nmap", "nuclei",
  "asnmap", "pathping", "psping", "ethtool",
]);
const BUILD_COMMANDS = new Set([
  "bun", "node", "python", "python3", "pytest", "cargo", "rustc", "rustup",
  "go", "dotnet", "npm", "pnpm", "yarn", "cmake", "make", "ninja", "msbuild",
  "uv", "ruff", "mypy", "pyright", "black", "isort", "tox", "nox", "poetry", "pdm", "pip",
  "playwright", "mcp-inspector", "spectral", "buf", "postman", "bru", "vitest", "vite", "tsc", "eslint", "prettier", "biome", "oxlint",
  "stylelint", "lighthouse", "storybook", "astro", "next", "wrangler", "cypress", "deno", "biome", "electron", "handbrakecli", "exiftool", "yr", "capa", "diec", "binwalk", "r2", "radare2", "rizin", "frida", "frida-trace", "frida-ps", "drrun", "floss", "jadx", "apktool", "ilspycmd", "retdec-decompiler.py", "revng", "goresym", "ksc", "ascii-image-converter", "boxes", "auto-editor", "whisper", "gifsicle", "gifski", "realesrgan-ncnn-vulkan", "rembg",
  "ffmpeg", "ffprobe", "magick", "convert", "inkscape", "blender",
  "gimp", "krita", "kdenlive", "winget", "choco", "scoop", "apt", "apt-get", "dnf", "yum", "pacman", "brew",
]);
const PACKAGE_MANAGERS = new Set(["bun", "npm", "pnpm", "yarn", "winget", "choco", "scoop", "apt", "apt-get", "dnf", "yum", "pacman", "brew"]);
const WRITE_COMMANDS = new Set(["mkdir", "touch"]);
const BLOCKED_FILE_MUTATIONS = new Set(["cp", "copy", "mv", "move", "ren", "rename", "robocopy"]);
const BLOCKED_EXECUTABLES = new Set(["cmd", "cmd.exe", "powershell", "powershell.exe", "pwsh", "pwsh.exe", "sh", "bash", "zsh", "fish", "wsl", "wsl.exe", "sudo", "su", "runas", "reg", "reg.exe", "diskpart", "format.com", "shutdown", "taskkill", "sc", "sc.exe"]);
const SAFE_INSPECT_ARGS = new Set(["--version", "-version", "--help", "-h"]);
const GIT_READ = new Set(["status", "diff", "log", "show", "branch", "rev-parse", "ls-files", "remote", "tag", "stash"]);
const GIT_ALLOWED = new Set([...GIT_READ, "add", "commit", "checkout", "switch", "restore", "merge", "fetch", "pull", "push"]);
const GH_READ_COMMANDS = new Set([
  "auth status", "status", "repo view", "repo list",
  "pr view", "pr list", "pr status", "pr checks",
  "issue view", "issue list", "run list", "run view", "run watch",
  "release list", "release view", "workflow list", "workflow view",
  "search code", "search repos", "search issues", "search prs",
]);
const GH_WRITE_COMMANDS = new Set([
  "repo clone", "repo fork", "pr create", "pr edit", "pr merge", "pr review",
  "issue create", "issue edit", "issue comment", "issue close", "issue reopen",
  "run rerun", "workflow run", "release create", "release edit", "release upload", "gist create",
]);

const SHELL_META = /[;|<>\x60\n\r]/;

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

function blocked(reason: string, risk: CommandRisk = "privileged"): CommandDecision {
  return { allowed: false, risk, approval: "blocked", reason };
}

const TOOL_AUTO_APPROVAL: Readonly<Record<WickedAutonomyLevel, ReadonlySet<string>>> = {
  paranoid: new Set(),
  cautious: new Set(["tsc", "eslint"]),
  balanced: new Set(["tsc", "eslint", "prettier", "biome", "oxlint", "stylelint", "ruff", "mypy", "pyright"]),
  autonomous: new Set(["tsc", "eslint", "prettier", "biome", "oxlint", "stylelint", "ruff", "mypy", "pyright", "vitest", "pytest"]),
};
const EXPLICIT_AUTO_APPROVAL_TOOLS = new Set([
  "tsc", "eslint", "prettier", "biome", "oxlint", "stylelint", "ruff", "mypy", "pyright", "vitest", "pytest",
]);

function approved(
  risk: "write" | "build" | "network",
  reason: string,
  request: CommandRequest,
): CommandDecision {
  const executable = basename(request.executable);
  const override = request.toolApprovalOverrides?.[executable];
  if (override === "per-command") return { allowed: true, risk, approval: "per-command", reason: reason + " A per-tool override requires confirmation." };
  if (override === "none" && risk === "build" && EXPLICIT_AUTO_APPROVAL_TOOLS.has(executable)) {
    return { allowed: true, risk, approval: "none", reason: reason + " Explicit per-tool auto-approval is enabled." };
  }
  if (request.autonomy && risk === "build" && TOOL_AUTO_APPROVAL[request.autonomy].has(executable)) {
    return { allowed: true, risk, approval: "none", reason: reason + " The " + request.autonomy + " profile auto-approves this reviewed build/check tool." };
  }
  return { allowed: true, risk, approval: "per-command", reason };
}

/**
 * Task-bound commands always receive one fresh main-process confirmation, even
 * when an autonomy profile would normally auto-approve that command. This lets
 * the task runner defer to the native handler without weakening task approval.
 */
export function requiresNativeCommandApproval(
  decision: CommandDecision,
  taskBound: boolean,
): boolean {
  return decision.allowed && decision.approval !== "blocked" &&
    (decision.approval === "per-command" || taskBound);
}

/** Conservative command gate. Host adapters must also realpath the workspace and executable. */
export function evaluateCommand(request: CommandRequest): CommandDecision {
  const executable = basename(request.executable);
  if (!request.executable || !request.purpose.trim()) return blocked("Executable and a human-readable purpose are required.");
  if (/[\\/]/.test(request.executable)) return blocked("Use a reviewed executable name, not an arbitrary executable path.");
  if (BLOCKED_EXECUTABLES.has(executable)) return blocked("Shell wrappers and privileged/system-control executables are blocked.");
  const workspaceOnly = request.workspaceScope !== "unrestricted";
  if (workspaceOnly && !inside(request.workspaceRoot, request.cwd)) return blocked("Working directory must remain inside the selected workspace.");

  if (workspaceOnly && request.args.some((arg) => /(^|[\\/])\.\.([\\/]|$)/.test(arg))) {
    return blocked("Parent-directory traversal in arguments is not permitted.", "destructive");
  }
  if (request.args.some((arg) => SHELL_META.test(arg))) return blocked("Shell chaining, redirection, and command substitution are not accepted in argv.");
  const all = request.args.join(" ");
  if (/(^|\s)(--token|--password|--secret|--api-key)(=|\s)/i.test(all)) {
    return blocked("Do not pass credentials on command lines; use a secret manager or provider connection.");
  }
  const pathArguments = request.args.flatMap((arg) => {
    const equals = arg.startsWith("--") ? arg.indexOf("=") : -1;
    return equals > 0 ? [arg, arg.slice(equals + 1)] : [arg];
  });
  if (workspaceOnly && pathArguments.some((arg) => absolutePath(arg) && !inside(request.workspaceRoot, arg))) {
    return blocked("Absolute file paths must remain inside the selected workspace.");
  }
  if (executable === "amass" && request.args.some((arg) => ["-active", "-brute", "-w", "--brute"].includes(arg.toLowerCase()))) {
    return blocked("Active or brute-force Amass enumeration is disabled; use passive public-source mode only.", "network");
  }
  if (BLOCKED_FILE_MUTATIONS.has(executable)) {
    return blocked("Direct copy/move/rename commands are disabled until destination-path containment can be verified.", "destructive");
  }
  if (/(^|\s)(-rf|--recursive\s+--force|del\s+\/s|rm\s+-|Remove-Item|rmdir\s+\/s|push\s+--force|push\s+--force-with-lease)(\s|$)/i.test(all)) {
    return blocked("Destructive deletion or forced remote history changes are blocked by default.", "destructive");
  }

  if (executable === "gh") {
    const subcommand = request.args[0]?.toLowerCase() ?? "";
    const second = request.args[1]?.toLowerCase() ?? "";
    const action = second ? subcommand + " " + second : subcommand;
    if (subcommand === "version" || SAFE_INSPECT_ARGS.has(subcommand)) {
      return { allowed: true, risk: "read", approval: "none", reason: "GitHub CLI version/help inspection is read-only." };
    }
    if (subcommand === "auth") {
      if (second === "status") return { allowed: true, risk: "read", approval: "none", reason: "GitHub CLI authentication status is read-only." };
      return blocked("Interactive GitHub credential setup and token extraction are not available through the command runner; use the host-managed GitHub OAuth connection.");
    }
    if (["api", "secret", "variable", "ssh-key", "gpg-key", "extension"].includes(subcommand)) {
      return blocked("This GitHub CLI surface is too broad or credential-sensitive for the generic command runner; use a scoped MCP tool or an explicit reviewed integration.");
    }
    if (GH_READ_COMMANDS.has(action)) {
      return { allowed: true, risk: "read", approval: "none", reason: "This GitHub CLI operation is read-only." };
    }
    if (GH_WRITE_COMMANDS.has(action)) {
      return approved("network", "This GitHub CLI operation changes a remote repository, issue, pull request, release, or workflow and requires explicit native approval.", request);
    }
    return blocked("GitHub CLI subcommand is not in the reviewed Operator allowlist.");
  }

  if (executable === "git") {
    const subcommand = request.args[0]?.toLowerCase() ?? "";
    const remaining = request.args.slice(1);
    const second = remaining[0]?.toLowerCase() ?? "";
    if (!GIT_ALLOWED.has(subcommand)) return blocked("Git subcommand is not in the reviewed operator allowlist.");
    if (
      (subcommand === "commit" && remaining.includes("--amend")) ||
      (subcommand === "branch" && remaining.some((arg) => ["-d", "-D", "--delete"].includes(arg))) ||
      (subcommand === "tag" && remaining.includes("-d")) ||
      (subcommand === "stash" && ["drop", "clear"].includes(second))
    ) return blocked("This Git operation deletes references or rewrites history and is blocked.", "destructive");
    if (["push", "pull", "fetch"].includes(subcommand)) return approved("network", "Git network operations require explicit approval.", request);
    const mutates =
      ["add", "commit", "checkout", "switch", "restore", "merge"].includes(subcommand) ||
      (subcommand === "branch" && remaining.some((arg) => !arg.startsWith("-"))) ||
      (subcommand === "branch" && remaining.some((arg) => ["-m", "-M", "--move"].includes(arg))) ||
      (subcommand === "tag" && remaining.length > 0) ||
      (subcommand === "remote" && ["add", "remove", "rename", "set-url"].includes(second)) ||
      (subcommand === "stash" && ["push", "pop", "apply"].includes(second));
    if (mutates) return approved("write", "This Git operation changes repository state and requires approval.", request);
    return { allowed: true, risk: "read", approval: "none", reason: "Read-only Git inspection is within the selected workspace." };
  }

  if (PACKAGE_MANAGERS.has(executable)) {
    const subcommand = request.args[0]?.toLowerCase() ?? "";
    if (["login", "logout", "config", "-e", "--eval", "-c", "--command"].includes(subcommand)) {
      return blocked("Package-manager credential and configuration commands are not available through Wicked Operator.");
    }
    if (["exec", "x", "dlx", "create", "link", "publish"].includes(subcommand)) {
      if (request.policyMode === "flexible") {
        return subcommand === "publish"
          ? approved("network", "Developer mode: publishing sends project artifacts to an external registry and requires explicit native approval.", request)
          : approved("build", "Developer mode: package execution, project scaffolding, and linking require explicit native approval.", request);
      }
      return blocked("This package-manager operation is available in Developer mode and still requires explicit approval.");
    }
    if (SAFE_INSPECT_ARGS.has(subcommand)) return { allowed: true, risk: "read", approval: "none", reason: "Version/help inspection is read-only." };
    return approved("build", "Package manager scripts and installs require explicit approval.", request);
  }

  if (["node", "python", "python3"].includes(executable)) {
    const subcommand = request.args[0]?.toLowerCase() ?? "";
    if (SAFE_INSPECT_ARGS.has(subcommand)) return { allowed: true, risk: "read", approval: "none", reason: "Version/help inspection is read-only." };
    if (request.policyMode === "flexible") {
      const inlineExecutionFlags = new Set(["-e", "--eval", "-p", "--print", "-c", "--command", "-"]);
      if (inlineExecutionFlags.has(subcommand)) {
        return blocked("Inline or stdin-based interpreter execution is not accepted; run a project script file or module instead.");
      }
      if (subcommand === "-m" && request.args[1]) {
        return approved("build", "Developer mode: running a language module requires explicit native approval.", request);
      }
      if (subcommand && !subcommand.startsWith("-")) {
        return approved("build", "Developer mode: running a project script requires explicit native approval.", request);
      }
    }
    return blocked("Direct script interpreters require Developer mode; inline code and stdin execution remain unavailable.");
  }

  if (NETWORK_COMMANDS.has(executable)) return approved("network", "DNS, OSINT, ISP, and other network diagnostics require explicit approval and an authorized target.", request);
  if (BUILD_COMMANDS.has(executable)) return approved("build", "Build, test, install, media processing, and package commands require explicit approval.", request);

  if (WRITE_COMMANDS.has(executable)) {
    if (request.args.some((arg) => !arg.startsWith("-") && absolutePath(arg))) {
      return blocked("File creation paths must be relative to the selected workspace.", "destructive");
    }
    return approved("write", "This command can create or change workspace files and requires approval.", request);
  }

  if (READ_COMMANDS.has(executable)) return { allowed: true, risk: "read", approval: "none", reason: "Read-only command is within the selected workspace." };
  if (request.policyMode === "flexible") return approved("build", "Flexible mode: this unlisted executable requires explicit host approval before it can run.", request);
  return blocked("Executable is not in the reviewed command allowlist.");
}
