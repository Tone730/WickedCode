import { randomUUID } from "node:crypto";
import { mkdir, readFile, readdir, lstat, rename, unlink, writeFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { parseTaskTemplate, type TaskTemplate } from "./task-template";

const MAX_LIBRARY_ITEMS = 200;
const MAX_TEMPLATE_BYTES = 256 * 1024;
const ID_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/;

export interface TaskTemplateLibraryEntry {
  id: string;
  name: string;
  description: string;
  stepCount: number;
  updatedAt: string;
}

function validateId(id: string): string {
  if (typeof id !== "string" || !ID_PATTERN.test(id)) throw new Error("Task template library ID is invalid.");
  return id;
}

async function ensureLibraryDirectory(directory: string): Promise<string> {
  const root = resolve(directory);
  await mkdir(root, { recursive: true });
  const info = await lstat(root);
  if (!info.isDirectory() || info.isSymbolicLink()) throw new Error("Task template library must be a real directory, not a symbolic link.");
  return root;
}

async function readEntry(root: string, id: string): Promise<{ entry: TaskTemplateLibraryEntry; template: TaskTemplate }> {
  validateId(id);
  const file = join(root, id + ".json");
  const info = await lstat(file);
  if (!info.isFile() || info.isSymbolicLink() || info.size > MAX_TEMPLATE_BYTES) throw new Error("Task template library entry is not a bounded regular file.");
  const template = parseTaskTemplate(await readFile(file, "utf8"));
  return {
    template,
    entry: { id, name: template.name, description: template.description, stepCount: template.steps.length, updatedAt: info.mtime.toISOString() },
  };
}

export async function listTaskTemplates(directory: string): Promise<TaskTemplateLibraryEntry[]> {
  const root = await ensureLibraryDirectory(directory);
  const names = await readdir(root);
  const files = names.filter((name) => name.endsWith(".json"));
  if (files.length > MAX_LIBRARY_ITEMS) throw new Error("Task template library exceeds the 200-item limit.");
  const entries: TaskTemplateLibraryEntry[] = [];
  for (const name of files) {
    const id = name.slice(0, -5);
    if (!ID_PATTERN.test(id) || basename(name) !== name) continue;
    const { entry } = await readEntry(root, id);
    entries.push(entry);
  }
  return entries.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

export async function saveTaskTemplate(directory: string, id: string, serialized: string, replace = false): Promise<TaskTemplateLibraryEntry> {
  validateId(id);
  if (typeof serialized !== "string" || new TextEncoder().encode(serialized).byteLength > MAX_TEMPLATE_BYTES) throw new Error("Task template exceeds the 256 KiB limit.");
  const template = parseTaskTemplate(serialized);
  const root = await ensureLibraryDirectory(directory);
  const target = join(root, id + ".json");
  const exists = await lstat(target).then(() => true, (error: NodeJS.ErrnoException) => error.code === "ENOENT" ? false : Promise.reject(error));
  if (exists && !replace) throw new Error("A task template with this ID already exists.");
  if (exists) {
    const info = await lstat(target);
    if (!info.isFile() || info.isSymbolicLink()) throw new Error("Refusing to replace a non-regular task template entry.");
  }
  const temp = join(root, "." + id + "." + randomUUID() + ".tmp");
  try {
    await writeFile(temp, JSON.stringify(template, null, 2), { encoding: "utf8", flag: "wx", mode: 0o600 });
    const tempInfo = await lstat(temp);
    if (!tempInfo.isFile() || tempInfo.isSymbolicLink()) throw new Error("Temporary task template file failed validation.");
    await rename(temp, target);
  } catch (error) {
    await unlink(temp).catch(() => undefined);
    throw error;
  }
  return (await readEntry(root, id)).entry;
}

export async function readTaskTemplate(directory: string, id: string): Promise<TaskTemplate> {
  const root = await ensureLibraryDirectory(directory);
  return (await readEntry(root, validateId(id))).template;
}

export async function deleteTaskTemplate(directory: string, id: string): Promise<boolean> {
  const root = await ensureLibraryDirectory(directory);
  const file = join(root, validateId(id) + ".json");
  const info = await lstat(file).catch((error: NodeJS.ErrnoException) => error.code === "ENOENT" ? undefined : Promise.reject(error));
  if (!info) return false;
  if (!info.isFile() || info.isSymbolicLink()) throw new Error("Refusing to delete a non-regular task template entry.");
  await unlink(file);
  return true;
}
