import { randomUUID } from "node:crypto";
import { mkdir, open, readFile, rename, unlink } from "node:fs/promises";
import { join, resolve } from "node:path";
import {
  parseAgentAssignments,
  serializeAgentAssignments,
} from "./assignment-config";
import type { AgentModelAssignments } from "./model-assignment";

const FILE_NAME = "agent-assignments.json";

/**
 * Persist the user's role-to-model preferences in the app data directory.
 * The file name is fixed (never derived from model IDs), writes are staged
 * in the same directory and atomically renamed, and all reads cross the
 * assignment JSON validation boundary.
 */
export async function saveAgentAssignments(
  directoryPath: string,
  assignments: AgentModelAssignments,
): Promise<void> {
  const serialized = serializeAgentAssignments(assignments);
  const directory = resolve(directoryPath);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const destination = join(directory, FILE_NAME);
  const temporary = join(directory, `.agent-assignments-${randomUUID()}.tmp`);
  let handle: Awaited<ReturnType<typeof open>> | undefined;

  try {
    handle = await open(temporary, "wx", 0o600);
    await handle.writeFile(serialized, "utf8");
    await handle.sync();
    await handle.close();
    handle = undefined;
    await rename(temporary, destination);
  } catch (error) {
    if (handle) await handle.close().catch(() => undefined);
    await unlink(temporary).catch(() => undefined);
    throw error;
  }
}

export async function loadAgentAssignments(
  directoryPath: string,
): Promise<AgentModelAssignments | undefined> {
  const path = join(resolve(directoryPath), FILE_NAME);
  let content: string;
  try {
    content = await readFile(path, "utf8");
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
      return undefined;
    }
    throw error;
  }

  const parsed = parseAgentAssignments(content);
  if (!parsed.ok || !parsed.assignments) {
    throw new Error(`Stored agent assignments are invalid: ${parsed.errors.join(" ")}`);
  }
  return parsed.assignments;
}
