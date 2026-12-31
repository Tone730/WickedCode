import { accessSync, constants, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join, win32 } from "node:path";
import { DEVELOPER_TOOL_CATALOG, type DeveloperTool } from "./tool-catalog";

export type ToolDetectionStatus = "available" | "missing" | "manual" | "detected";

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
  /** Blender version directories, injectable for deterministic tests. */
  blenderVersionRoots?: string[];
}

function discoverBlenderVersionRoots(platform: string): string[] {
  const home = homedir();
  const roots = platform === "win32"
    ? [process.env.APPDATA ? join(process.env.APPDATA, "Blender Foundation", "Blender") : ""]
    : platform === "darwin"
      ? [join(home, "Library", "Application Support", "Blender")]
      : platform === "linux"
        ? [join(home, ".config", "blender")]
        : [];
  const versions: string[] = [];
  for (const root of roots.filter(Boolean)) {
    try {
      for (const version of readdirSync(root)) versions.push(join(root, version));
    } catch {
      // A missing Blender preferences directory is a normal not-installed state.
    }
  }
  return versions;
}

function findSollumzAddonPath(
  roots: string[],
  joinPath: (...parts: string[]) => string,
  canAccess: (path: string, mode: number) => boolean,
): string | undefined {
  for (const root of roots) {
    for (const candidate of [
      joinPath(root, "scripts", "addons", "Sollumz", "__init__.py"),
      joinPath(root, "scripts", "addons", "sollumz", "__init__.py"),
      joinPath(root, "extensions", "user_default", "sollumz", "__init__.py"),
    ]) {
      try {
        if (canAccess(candidate, constants.F_OK)) return candidate;
      } catch {
        // Ignore inaccessible candidates and continue the read-only scan.
      }
    }
  }
  return undefined;
}

/** Checks PATH entries and known Blender add-on folders only. It never executes or installs software. */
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
  const blenderRoots = options.blenderVersionRoots ?? discoverBlenderVersionRoots(platform);
  const sollumzPath = findSollumzAddonPath(blenderRoots, joinPath, canAccess);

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
    if (tool.id === "sollumz") {
      return sollumzPath
        ? { id: tool.id, name: tool.name, category: tool.category, status: "detected", detectedCommand: sollumzPath, note: "Add-on files found in a Blender user directory. This does not prove the add-on is enabled, compatible, trusted, or working; review it in Blender before use." }
        : { id: tool.id, name: tool.name, category: tool.category, status: "manual", note: "No Sollumz files found in the standard Blender user add-on folders; custom Blender installations or extension repositories may require manual checking." };
    }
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
