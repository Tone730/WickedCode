import { DEVELOPER_TOOL_CATALOG } from "./tool-catalog";

export type ToolHostPlatform = "win32" | "darwin" | "linux" | "unknown";
export interface SetupCommand {
  executable: string;
  args: string[];
  purpose: string;
  phase: "inspect" | "install";
}
export interface DeveloperToolSetupPlan {
  toolId: string;
  toolName: string;
  platform: ToolHostPlatform;
  status: "supported" | "manual";
  summary: string;
  commands: SetupCommand[];
  approvalRequired: true;
}

function comfyCliSetupCommands(platform: ToolHostPlatform): SetupCommand[] {
  const python = platform === "win32" ? "python" : "python3";
  const venvPython = platform === "win32" ? ".venv\\Scripts\\python.exe" : ".venv/bin/python";
  return [
    { executable: python, args: ["--version"], purpose: "Verify Python is installed and is version 3.10 or newer before changing the project.", phase: "inspect" },
    { executable: python, args: ["-m", "venv", ".venv"], purpose: "Create an isolated Comfy CLI environment inside the selected project; do not install into global Python.", phase: "install" },
    { executable: venvPython, args: ["-m", "pip", "install", "--upgrade", "pip"], purpose: "Update pip inside the project virtual environment.", phase: "install" },
    { executable: venvPython, args: ["-m", "pip", "install", "comfy-cli"], purpose: "Install Comfy CLI into the project virtual environment. Pin a reviewed version before reproducible team/CI use.", phase: "install" },
  ];
}

const PROJECT_DEPENDENCIES: Record<string, SetupCommand[]> = {
  playwright: [{ executable: "npm", args: ["install", "--save-dev", "@playwright/test"], purpose: "Add Playwright to this project.", phase: "install" }],
  "axe-core": [{ executable: "npm", args: ["install", "--save-dev", "axe-core", "@axe-core/playwright"], purpose: "Add accessibility testing dependencies to this project.", phase: "install" }],
  lighthouse: [{ executable: "npm", args: ["install", "--save-dev", "lighthouse"], purpose: "Add Lighthouse as a project-local dependency.", phase: "install" }],
  rustfmt: [{ executable: "rustup", args: ["component", "add", "rustfmt"], purpose: "Install the official rustfmt toolchain component.", phase: "install" }],
  clippy: [{ executable: "rustup", args: ["component", "add", "clippy"], purpose: "Install the official Clippy toolchain component.", phase: "install" }],
  "cargo-nextest": [{ executable: "cargo", args: ["install", "cargo-nextest", "--locked"], purpose: "Install cargo-nextest with its committed lockfile.", phase: "install" }],
  "cargo-audit": [{ executable: "cargo", args: ["install", "cargo-audit", "--locked"], purpose: "Install cargo-audit with its committed lockfile.", phase: "install" }],
  ruff: [{ executable: "uv", args: ["add", "--dev", "ruff"], purpose: "Add Ruff to the active Python project.", phase: "install" }],
  mypy: [{ executable: "uv", args: ["add", "--dev", "mypy"], purpose: "Add mypy to the active Python project.", phase: "install" }],
  pytest: [{ executable: "uv", args: ["add", "--dev", "pytest"], purpose: "Add pytest to the active Python project.", phase: "install" }],
};

const GAME_TOOL_VERSION_CHECKS: Record<string, { executable: string; args: string[]; note: string }> = {
  rojo: { executable: "rojo", args: ["--version"], note: "Rojo CLI version" },
  wally: { executable: "wally", args: ["--version"], note: "Wally CLI version" },
  lune: { executable: "lune", args: ["--version"], note: "Lune CLI version" },
  stylua: { executable: "stylua", args: ["--version"], note: "StyLua formatter version" },
  selene: { executable: "selene", args: ["--version"], note: "Selene linter version" },
  "luau-analyze": { executable: "luau-analyze", args: ["--version"], note: "Luau Analyzer version" },
  blender: { executable: "blender", args: ["--version"], note: "Blender version" },
};

const SYSTEM_PACKAGES: Record<string, { package: string; description: string }> = {
  dig: { package: "dnsutils (Debian/Ubuntu), bind-utils (Fedora)", description: "DNS query utility" },
  mtr: { package: "mtr", description: "Route and packet-loss diagnostics" },
  iperf3: { package: "iperf3", description: "Throughput testing utility" },
  ffmpeg: { package: "ffmpeg", description: "Audio/video processing tools" },
  imagemagick: { package: "imagemagick", description: "ImageMagick command-line tools" },
  figlet: { package: "figlet", description: "ASCII banner generator" },
  toilet: { package: "toilet", description: "Styled terminal text generator" },
  chafa: { package: "chafa", description: "Terminal image renderer" },
  blender: { package: "blender", description: "3D creation suite" },
  gimp: { package: "gimp", description: "Raster image editor" },
  krita: { package: "krita", description: "Digital painting application" },
  inkscape: { package: "inkscape", description: "Vector graphics editor" },
};

function systemPackageCommands(platform: ToolHostPlatform, packageName: string): SetupCommand[] {
  if (platform === "darwin") return [
    { executable: "brew", args: ["info", packageName], purpose: "Inspect the Homebrew formula and publisher before installation.", phase: "inspect" },
    { executable: "brew", args: ["install", packageName], purpose: "Install the reviewed Homebrew formula.", phase: "install" },
  ];
  if (platform === "linux") return [];
  if (platform === "win32") return [
    { executable: "winget", args: ["search", packageName], purpose: "Find the exact package ID and publisher in configured Windows package sources.", phase: "inspect" },
  ];
  return [];
}

/** Produces a reviewable plan only. This function never executes commands or changes the host. */
export function createDeveloperToolSetupPlan(toolId: string, platform = process.platform): DeveloperToolSetupPlan {
  const tool = DEVELOPER_TOOL_CATALOG.find((entry) => entry.id === toolId);
  if (!tool) throw new Error("Unknown developer tool.");
  const host: ToolHostPlatform = platform === "win32" || platform === "darwin" || platform === "linux" ? platform : "unknown";
  if (toolId === "comfy-cli") {
    if (host === "unknown") {
      return { toolId, toolName: tool.name, platform: host, status: "manual", summary: "Use Python 3.10+ and create a project-local virtual environment before installing Comfy CLI.", commands: [], approvalRequired: true };
    }
    return {
      toolId, toolName: tool.name, platform: host, status: "supported",
      summary: "Project-local Comfy CLI setup. Select the target project first; review Python 3.10+ and approve each virtual-environment/install step. No global Python packages are changed.",
      commands: comfyCliSetupCommands(host), approvalRequired: true,
    };
  }
  const projectCommands = PROJECT_DEPENDENCIES[toolId];
  if (projectCommands) {
    return {
      toolId, toolName: tool.name, platform: host, status: "supported",
      summary: "Project-local setup. Review the workspace and dependency changes before approving the install command.",
      commands: projectCommands, approvalRequired: true,
    };
  }
  const gameToolCheck = GAME_TOOL_VERSION_CHECKS[toolId];
  if (gameToolCheck) {
    return {
      toolId, toolName: tool.name, platform: host, status: host === "unknown" ? "manual" : "supported",
      summary: "Read-only version preflight for " + gameToolCheck.note + ". It does not install, update, or launch a project/server workflow; review the executable path and output before relying on compatibility.",
      commands: host === "unknown" ? [] : [{
        executable: gameToolCheck.executable,
        args: gameToolCheck.args,
        purpose: "Read the installed " + gameToolCheck.note + " without changing the system or project.",
        phase: "inspect",
      }],
      approvalRequired: true,
    };
  }
  const systemPackage = SYSTEM_PACKAGES[toolId];
  if (systemPackage && host !== "unknown") {
    const commands = systemPackageCommands(host, systemPackage.package);
    return {
      toolId, toolName: tool.name, platform: host, status: host === "darwin" ? "supported" : "manual",
      summary: host === "win32"
        ? `Search only: confirm the exact Winget package ID and publisher for ${systemPackage.description}; installation is intentionally not guessed.`
        : host === "linux"
          ? `Linux package names and managers vary by distribution. Check the official repository for ${systemPackage.package} using apt, dnf, pacman, or your distribution package manager; no generic install command is assumed.`
          : `Review the Homebrew formula metadata for ${systemPackage.package}. The install command must be explicitly approved.`,
      commands, approvalRequired: true,
    };
  }
  return {
    toolId, toolName: tool.name, platform: host, status: "manual",
    summary: tool.installHint + " Check the official publisher's installation instructions and verify package identity before installing.",
    commands: [], approvalRequired: true,
  };
}
