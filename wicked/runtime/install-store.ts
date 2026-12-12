import { createHash, randomUUID } from "node:crypto"
import { mkdir, open, readFile, readdir, rename, unlink } from "node:fs/promises"
import { join, resolve } from "node:path"
import type { InstallRecord, InstallStatus } from "./install-state"

const statuses = new Set<InstallStatus>([
  "queued", "downloading", "verifying", "installed", "failed", "cancelled",
])

function recordFileName(jobId: string): string {
  if (!/^[a-zA-Z0-9_-]{1,96}$/.test(jobId)) throw new Error("Invalid install job ID.")
  return createHash("sha256").update(jobId).digest("hex") + ".json"
}

function parseRecord(value: unknown): InstallRecord {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Install record is not a JSON object.")
  }
  const item = value as Record<string, unknown>
  if (
    typeof item.jobId !== "string" ||
    typeof item.source !== "string" ||
    typeof item.modelId !== "string" ||
    typeof item.status !== "string" ||
    !statuses.has(item.status as InstallStatus) ||
    !Number.isSafeInteger(item.bytesReceived) ||
    (item.bytesReceived as number) < 0 ||
    !Number.isFinite(item.createdAt) ||
    !Number.isFinite(item.updatedAt) ||
    !(item.progress === null || (typeof item.progress === "number" && Number.isFinite(item.progress) && item.progress >= 0 && item.progress <= 100))
  ) {
    throw new Error("Install record contains invalid fields.")
  }
  if (item.expectedBytes !== undefined && (!Number.isSafeInteger(item.expectedBytes) || (item.expectedBytes as number) <= 0)) {
    throw new Error("Install record has an invalid expected size.")
  }
  if (item.error !== undefined && typeof item.error !== "string") {
    throw new Error("Install record has an invalid error field.")
  }
  if (recordFileName(item.jobId) === "") throw new Error("Invalid install job ID.")
  return item as unknown as InstallRecord
}

/** Writes one record using a same-directory temporary file and atomic rename. */
export async function saveInstallRecord(directoryPath: string, record: InstallRecord): Promise<void> {
  parseRecord(record)
  const directory = resolve(directoryPath)
  await mkdir(directory, { recursive: true, mode: 0o700 })
  const destination = join(directory, recordFileName(record.jobId))
  const temporary = join(directory, "." + randomUUID() + ".tmp")
  let handle: Awaited<ReturnType<typeof open>> | undefined
  try {
    handle = await open(temporary, "wx", 0o600)
    await handle.writeFile(JSON.stringify(record), "utf8")
    await handle.sync()
    await handle.close()
    handle = undefined
    await rename(temporary, destination)
  } catch (error) {
    if (handle) await handle.close().catch(() => undefined)
    await unlink(temporary).catch(() => undefined)
    throw error
  }
}

export async function loadInstallRecord(
  directoryPath: string,
  jobId: string,
): Promise<InstallRecord | undefined> {
  const path = join(resolve(directoryPath), recordFileName(jobId))
  try {
    const content = await readFile(path, "utf8")
    const parsed: unknown = JSON.parse(content)
    const record = parseRecord(parsed)
    if (record.jobId !== jobId) throw new Error("Install record identity mismatch.")
    return record
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return undefined
    throw error
  }
}

export async function listInstallRecords(directoryPath: string): Promise<InstallRecord[]> {
  const directory = resolve(directoryPath)
  let names: string[]
  try {
    names = await readdir(directory)
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return []
    throw error
  }
  const records: InstallRecord[] = []
  for (const name of names) {
    if (!/^[a-f0-9]{64}\.json$/.test(name)) continue
    const content = await readFile(join(directory, name), "utf8")
    const record = parseRecord(JSON.parse(content) as unknown)
    if (recordFileName(record.jobId) !== name) throw new Error("Install record filename does not match its identity.")
    records.push(record)
  }
  return records.sort((a, b) => b.updatedAt - a.updatedAt)
}
