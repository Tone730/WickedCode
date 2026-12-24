import { createHash } from "node:crypto";
import { lstat, realpath } from "node:fs/promises";
import { createReadStream } from "node:fs";
import { isAbsolute, resolve } from "node:path";
import type { StudentTrainingExample } from "./student-training-pipeline";
import { DEFAULT_BACKGROUND_TEACHER_CURRICULUM } from "./background-teacher-curriculum";

export interface ApprovedTeacherTrainingExampleSourceResult {
  examples: StudentTrainingExample[];
  rejected: number;
  bytesRead: number;
  filePresent: boolean;
}

export interface ApprovedTeacherTrainingExampleSourceOptions {
  minimumQualityScore?: number;
  maximumExamples?: number;
}

const MAX_SOURCE_BYTES = 64 * 1024 * 1024;
const MAX_LINE_BYTES = 96 * 1024;
const MAX_EXAMPLES = 2_000;
const CURRICULUM_BY_ID = new Map(DEFAULT_BACKGROUND_TEACHER_CURRICULUM.map((topic) => [topic.id, topic] as const));
const CATEGORIES = new Set([
  "coding-solution", "debugging", "tooling", "documentation",
  "workflow", "model-evaluation", "general",
]);
const SECRET_PATTERNS = [
  /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/i,
  /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/,
  /\bsk-[A-Za-z0-9_-]{16,}\b/,
  /\b(?:api[_-]?key|private[_-]?key|access[_-]?token|password|passwd|client[_-]?secret)\s*[:=]\s*[^\s]{8,}/i,
  /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i,
  /(?:[A-Z]:\\Users\\|\/Users\/)[^\\/\s]+/i,
];

function safeLessonText(value: string): boolean {
  return value.trim().length > 0 && value.length <= 16_000 &&
    !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value) &&
    !SECRET_PATTERNS.some((pattern) => pattern.test(value));
}

function safeTitle(value: string): boolean {
  return safeLessonText(value) && !/[\u0000-\u001f\u007f]/.test(value);
}

function parseEntry(value: unknown): {
  id: string;
  category: string;
  title: string;
  content: string;
  qualityScore: number;
} | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const item = value as Record<string, unknown>;
  const topic = typeof item.topicId === "string" ? CURRICULUM_BY_ID.get(item.topicId) : undefined;
  if (!topic || typeof item.id !== "string" || !/^[a-z0-9][a-z0-9._-]{0,159}$/i.test(item.id) ||
      typeof item.teacherModelId !== "string" || !/^[a-z0-9][a-z0-9._-]{0,63}$/i.test(item.teacherModelId) ||
      typeof item.topicId !== "string" || !/^[a-z0-9][a-z0-9._-]{0,95}$/i.test(item.topicId) ||
      typeof item.category !== "string" || !CATEGORIES.has(item.category) || item.category !== topic.category ||
      typeof item.title !== "string" || item.title !== topic.title || item.title.length > 160 || !safeTitle(item.title) ||
      typeof item.content !== "string" || !safeLessonText(item.content) ||
      typeof item.qualityScore !== "number" || !Number.isFinite(item.qualityScore) ||
      item.qualityScore < 0 || item.qualityScore > 1 ||
      typeof item.createdAt !== "number" || !Number.isFinite(item.createdAt) || item.createdAt < 0) {
    return undefined;
  }
  return {
    id: item.id,
    category: item.category,
    title: item.title.trim(),
    content: item.content.trim(),
    qualityScore: item.qualityScore,
  };
}

/**
 * Reads only evaluator-approved synthetic lessons from the local teacher
 * knowledge JSONL. It never scans chats, workspace files, command output, or
 * arbitrary user-selected datasets. Every entry is revalidated before it is
 * converted into an explicitly synthetic student-training example.
 */
export async function loadApprovedTeacherTrainingExamples(
  sourcePath: string,
  options: ApprovedTeacherTrainingExampleSourceOptions = {},
): Promise<ApprovedTeacherTrainingExampleSourceResult> {
  if (typeof sourcePath !== "string" || !sourcePath.trim() || !isAbsolute(sourcePath) || sourcePath.includes("\0")) {
    throw new TypeError("Approved teacher knowledge path must be an absolute local path.");
  }
  const minimumQuality = options.minimumQualityScore ?? 0.85;
  const maximumExamples = options.maximumExamples ?? MAX_EXAMPLES;
  if (!Number.isFinite(minimumQuality) || minimumQuality < 0 || minimumQuality > 1) {
    throw new RangeError("Minimum teacher lesson quality must be between 0 and 1.");
  }
  if (!Number.isSafeInteger(maximumExamples) || maximumExamples < 1 || maximumExamples > MAX_EXAMPLES) {
    throw new RangeError("Maximum teacher training examples must be between 1 and 2000.");
  }

  const target = resolve(sourcePath);
  let canonical: string;
  try {
    const info = await lstat(target);
    if (info.isSymbolicLink() || !info.isFile()) throw new Error("Approved teacher knowledge must be a regular, non-symlink file.");
    canonical = await realpath(target);
    const canonicalInfo = await lstat(canonical);
    if (canonicalInfo.isSymbolicLink() || !canonicalInfo.isFile()) {
      throw new Error("Approved teacher knowledge resolved to an unsupported filesystem entry.");
    }
    if (canonicalInfo.size > MAX_SOURCE_BYTES) throw new Error("Approved teacher knowledge exceeds the 64 MiB safety limit.");
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
      return { examples: [], rejected: 0, bytesRead: 0, filePresent: false };
    }
    throw error;
  }

  const chunks: Buffer[] = [];
  let bytesRead = 0;
  for await (const chunk of createReadStream(canonical, { highWaterMark: 64 * 1024 })) {
    bytesRead += chunk.byteLength;
    if (bytesRead > MAX_SOURCE_BYTES) throw new Error("Approved teacher knowledge grew beyond the 64 MiB safety limit while reading.");
    chunks.push(Buffer.from(chunk));
  }
  const source = Buffer.concat(chunks).toString("utf8");
  const examples: StudentTrainingExample[] = [];
  const seenIds = new Set<string>();
  const seenContent = new Set<string>();
  let rejected = 0;

  for (const line of source.split(/\r?\n/)) {
    if (!line.trim()) continue;
    if (Buffer.byteLength(line, "utf8") > MAX_LINE_BYTES) { rejected++; continue; }
    let raw: unknown;
    try { raw = JSON.parse(line) as unknown; }
    catch { rejected++; continue; }
    const entry = parseEntry(raw);
    if (!entry || entry.qualityScore < minimumQuality || seenIds.has(entry.id)) {
      rejected++;
      continue;
    }
    const digest = createHash("sha256").update(entry.title + "\0" + entry.content).digest("hex");
    if (seenContent.has(digest)) { rejected++; continue; }
    seenIds.add(entry.id);
    seenContent.add(digest);
    examples.push({
      id: entry.id,
      prompt: "Write a clear, self-contained technical lesson about " + entry.title +
        " in the " + entry.category + " domain. Include practical guidance and avoid unsupported claims.",
      expected: entry.content,
      qualityScore: entry.qualityScore,
      source: "approved-synthetic",
    });
    if (examples.length >= maximumExamples) break;
  }

  return { examples, rejected, bytesRead, filePresent: true };
}
