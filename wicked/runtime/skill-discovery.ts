import { parseSkillMarkdown, type SkillScope, type WickedSkill } from "./skill-library";

export interface SkillDiscoveryRoot {
  scope: SkillScope;
  /** Absolute directory path supplied by the host. */
  directory: string;
}

export interface SkillDiscoveryFileSystem {
  /**
   * Return SKILL.md paths relative to the supplied root directory.
   * Implementations must not follow symlinks outside the root and must cap
   * traversal depth and filesystem work.
   */
  listSkillFiles(rootDirectory: string, options: { maxFiles: number; maxDepth: number }): Promise<readonly string[]>;
  /**
   * Read a path relative to rootDirectory. Implementations MUST resolve
   * realpaths and reject symlink/path escapes before opening the file.
   */
  readFileWithinRoot(rootDirectory: string, relativePath: string): Promise<string>;
}

export interface SkillDiscoveryIssue {
  directory: string;
  path?: string;
  reason: string;
}

export interface SkillDiscoveryResult {
  skills: WickedSkill[];
  issues: SkillDiscoveryIssue[];
  scannedFiles: number;
}

export const DEFAULT_PROJECT_SKILL_DIRECTORIES = [
  ".wicked/skills",
  ".agents/skills",
  ".claude/skills",
  ".opencode/skills",
] as const;

const MAX_FILES_PER_ROOT = 200;
const MAX_TOTAL_FILES = 500;
const MAX_DEPTH = 6;
const MAX_PATH_LENGTH = 1024;

function safeRelativePath(value: unknown): string {
  if (typeof value !== "string" || !value || value.length > MAX_PATH_LENGTH) {
    throw new Error("Skill path is empty or too long.");
  }
  const normalized = value.replace(/\\/g, "/");
  if (
    normalized.startsWith("/") ||
    /^[a-zA-Z]:/.test(normalized) ||
    normalized.split("/").some((part) => !part || part === "." || part === "..")
  ) {
    throw new Error("Skill path must remain relative to its discovery root.");
  }
  return normalized;
}

/**
 * Discovers project/user SKILL.md documents through a host-provided, root-
 * constrained filesystem adapter. The parser treats all instructions as
 * untrusted content; discovered skills cannot grant tools or permissions.
 */
export async function discoverSkillsFromRoots(
  roots: readonly SkillDiscoveryRoot[],
  fileSystem: SkillDiscoveryFileSystem,
): Promise<SkillDiscoveryResult> {
  if (!Array.isArray(roots) || roots.length > 20) {
    throw new Error("Skill discovery accepts at most 20 roots.");
  }
  const skills: WickedSkill[] = [];
  const issues: SkillDiscoveryIssue[] = [];
  const seen = new Set<string>();
  let scannedFiles = 0;

  for (const root of roots) {
    if (
      !root ||
      typeof root.directory !== "string" ||
      !root.directory.trim() ||
      !["builtin", "user", "project"].includes(root.scope)
    ) {
      issues.push({ directory: String(root?.directory ?? ""), reason: "Invalid skill discovery root." });
      continue;
    }
    let paths: readonly string[];
    try {
      paths = await fileSystem.listSkillFiles(root.directory, {
        maxFiles: MAX_FILES_PER_ROOT,
        maxDepth: MAX_DEPTH,
      });
    } catch (error) {
      issues.push({ directory: root.directory, reason: error instanceof Error ? error.message : "Unable to list skill files." });
      continue;
    }
    if (!Array.isArray(paths)) {
      issues.push({ directory: root.directory, reason: "Filesystem adapter returned an invalid file list." });
      continue;
    }
    if (paths.length > MAX_FILES_PER_ROOT || scannedFiles + paths.length > MAX_TOTAL_FILES) {
      issues.push({ directory: root.directory, reason: "Skill discovery file limit exceeded; remaining roots were not scanned." });
      break;
    }

    for (const rawPath of paths) {
      scannedFiles++;
      let relativePath: string;
      try {
        relativePath = safeRelativePath(rawPath);
        if (!relativePath.split("/").at(-1)?.toLocaleLowerCase().endsWith("skill.md")) {
          throw new Error("Only SKILL.md documents are supported.");
        }
        const key = root.scope + ":" + relativePath.toLocaleLowerCase();
        if (seen.has(key)) throw new Error("Duplicate skill document path.");
        seen.add(key);
        const markdown = await fileSystem.readFileWithinRoot(root.directory, relativePath);
        const skill = parseSkillMarkdown(markdown, root.scope, relativePath);
        const identity = root.scope + ":" + skill.id;
        if (skills.some((item) => item.scope + ":" + item.id === identity)) {
          throw new Error("Duplicate skill ID in the same scope.");
        }
        skills.push(skill);
      } catch (error) {
        issues.push({
          directory: root.directory,
          ...(typeof rawPath === "string" ? { path: rawPath.slice(0, MAX_PATH_LENGTH) } : {}),
          reason: error instanceof Error ? error.message : "Unable to parse skill document.",
        });
      }
    }
  }

  return { skills, issues, scannedFiles };
}

/** Build conventional project roots without assuming a platform-specific path separator. */
export function projectSkillRoots(projectDirectory: string): SkillDiscoveryRoot[] {
  if (typeof projectDirectory !== "string" || !projectDirectory.trim()) {
    throw new Error("A project directory is required for skill discovery.");
  }
  const base = projectDirectory.replace(/[\\/]+$/, "");
  if (!base) throw new Error("Project directory is invalid.");
  return DEFAULT_PROJECT_SKILL_DIRECTORIES.map((directory) => ({
    scope: "project" as const,
    directory: base + "/" + directory,
  }));
}
