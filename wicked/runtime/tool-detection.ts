import { accessSync, constants } from "node:fs";
import { join, win32 } from "node:path";
import { DEVELOPER_TOOL_CATALOG, type DeveloperTool } from "./tool-catalog";

export type ToolDetectionStatus = "available" | "missing" | "manual";

export interface ToolDetectionResult {
  id: string;
  name: string;
  category: DeveloperTool["category"];
  status: ToolDetectionStatus;
  detectedCommand?: string;
  note: string;
}

export interface ToolDetectionOptions {
  platform?: string;
  pathValue?: string;
  pathExt?: string;
  canAccess?: (path: string, mode: number) => boolean;
}

/** Checks PATH entries only. It never executes a discovered binary or installs software. */
export function detectDeveloperTools(options: ToolDetectionOptions = {}): ToolDetectionResult[] {
  const platform = options.platform ?? process.platform;
  const pathValue = options.pathValue ?? process.env.PATH ?? "";
  const extensions = platform === "win32"
    ? (options.pathExt ?? process.env.PATHEXT ?? ".EXE;.CMD;.BAT;.COM")
        .split(";").filter(Boolean)
    : [""];
  const canAccess = options.canAccess ?? ((path: string, mode: number) => {
    try { accessSync(path, mode); return true; } catch { return false; }
  });
  const mode = platform === "win32" ? constants.F_OK : constants.X_OK;
  const directories = pathValue.split(platform === "win32" ? ";" : ":").filter(Boolean);
  const joinPath = platform === "win32" ? win32.join : join;

  function resolveCommand(command: string): string | undefined {
    const candidates = platform === "win32" && !/\.[a-z0-9]+$/i.test(command)
      ? extensions.map((extension) => command + extension)
      : [command];
    for (const directory of directories) {
      for (const candidate of candidates) {
        const fullPath = joinPath(directory, candidate);
        if (canAccess(fullPath, mode)) return candidate;
      }
    }
    return undefined;
  }

  return DEVELOPER_TOOL_CATALOG.map((tool) => {
    const commandParts = tool.command?.trim().split(/\s+/).filter(Boolean) ?? [];
    const command = commandParts[0];
    if (!command) {
      return {
        id: tool.id, name: tool.name, category: tool.category, status: "manual",
        note: "Library or GUI application; verify through its project installer or application manager.",
      };
    }
    if (commandParts.length > 1) {
      return { id: tool.id, name: tool.name, category: tool.category, status: "manual", note: `The command requires subcommand verification (${tool.command}); only executable presence is checked automatically.` };
    }
    const platformCommands = tool.id === "traceroute" && platform === "win32" ? ["tracert"] : [command];
    const detected = platformCommands.map(resolveCommand).find(Boolean);
    return detected
      ? { id: tool.id, name: tool.name, category: tool.category, status: "available", detectedCommand: detected, note: "Executable found on PATH; version and runtime compatibility have not yet been verified." }
      : { id: tool.id, name: tool.name, category: tool.category, status: "missing", note: "Executable was not found on PATH. It may still be installed outside PATH." };
  });
}
