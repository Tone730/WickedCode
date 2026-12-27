import { realpath, readdir, stat, readFile } from "node:fs/promises";
import { isAbsolute, relative, resolve, sep } from "node:path";
import type { SkillDiscoveryFileSystem } from "./skill-discovery";

const MAX_DOCUMENT_BYTES = 256 * 1024;

function containedPath(root: string, candidate: string): boolean {
  const rel = relative(root, candidate);
  return rel === "" || (rel !== ".." && !rel.startsWith(".." + sep) && !isAbsolute(rel));
}

function safeRelativePath(value: string): string {
  if (!value || value.length > 1024 || isAbsolute(value) || /^[a-zA-Z]:/.test(value)) {
    throw new Error("Skill path must be a bounded relative path.");
  }
  const normalized = value.replace(/[\\\\]/g, "/");
  if (normalized.split("/").some((part) => !part || part === "." || part === "..")) {
    throw new Error("Skill path contains an unsafe path segment.");
  }
  return normalized;
}

/**
 * Node filesystem adapter for project/user SKILL.md discovery.
 * Symlinks are never traversed; every directory and file is realpath-checked
 * against its configured root before it is accessed.
 */
export function createNodeSkillDiscoveryFileSystem(): SkillDiscoveryFileSystem {
  return {
    async listSkillFiles(rootDirectory, options) {
      if (!Number.isSafeInteger(options.maxFiles) || options.maxFiles < 1 ||
          !Number.isSafeInteger(options.maxDepth) || options.maxDepth < 0) {
        throw new Error("Skill discovery limits must be positive safe integers.");
      }
      const root = await realpath(resolve(rootDirectory));
      const rootInfo = await stat(root);
      if (!rootInfo.isDirectory()) throw new Error("Skill discovery root is not a directory.");

      const files: string[] = [];
      const walk = async (directory: string, depth: number): Promise<void> => {
        if (depth > options.maxDepth || files.length >= options.maxFiles) return;
        const actualDirectory = await realpath(directory);
        if (!containedPath(root, actualDirectory)) throw new Error("Skill directory escaped its configured root.");
        const entries = await readdir(actualDirectory, { withFileTypes: true });
        for (const entry of entries) {
          if (files.length >= options.maxFiles) break;
          // Never follow symlinked files or directories.
          if (entry.isSymbolicLink()) continue;
          const absolute = resolve(actualDirectory, entry.name);
          if (entry.isDirectory()) {
            if (depth < options.maxDepth) await walk(absolute, depth + 1);
          } else if (entry.isFile() && entry.name.toLocaleLowerCase() === "skill.md") {
            const actualFile = await realpath(absolute);
            if (containedPath(root, actualFile)) {
              files.push(relative(root, actualFile).split(sep).join("/"));
            }
          }
        }
      };

      await walk(root, 0);
      return files;
    },

    async readFileWithinRoot(rootDirectory, relativePath) {
      const safePath = safeRelativePath(relativePath);
      const root = await realpath(resolve(rootDirectory));
      const candidate = resolve(root, safePath);
      if (!containedPath(root, candidate)) throw new Error("Skill file path escaped its configured root.");
      const actualFile = await realpath(candidate);
      if (!containedPath(root, actualFile)) throw new Error("Skill file symlink escaped its configured root.");
      const info = await stat(actualFile);
      if (!info.isFile()) throw new Error("Skill document is not a regular file.");
      if (info.size > MAX_DOCUMENT_BYTES) throw new Error("Skill document exceeds the 256 KiB limit.");
      return readFile(actualFile, "utf8");
    },
  };
}
