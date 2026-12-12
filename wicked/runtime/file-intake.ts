import { extname } from "node:path";

export type FileKind = "text" | "code" | "document" | "image" | "audio" | "video" | "archive" | "binary";
export type ExtractionMode = "text" | "document-parser" | "vision" | "transcription" | "metadata-only" | "quarantine";

export interface IncomingFile {
  name: string;
  mimeType?: string;
  sizeBytes: number;
  relativePath?: string;
}

export interface FileIntakeRecord {
  name: string;
  extension: string;
  mimeType: string;
  sizeBytes: number;
  kind: FileKind;
  extraction: ExtractionMode;
  accepted: boolean;
  warnings: string[];
}

const CODE = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".py", ".pyi", ".rs", ".go", ".c", ".h", ".cpp", ".hpp", ".cs", ".java", ".kt", ".swift", ".rb", ".php", ".lua", ".luau", ".sql", ".sh", ".ps1", ".bat", ".cmd", ".toml", ".ini", ".cfg", ".conf", ".yaml", ".yml", ".json", ".xml", ".html", ".css", ".scss", ".less", ".md", ".mdx", ".txt", ".csv", ".tsv", ".proto", ".graphql", ".verse", ".gd", ".gdscript", ".shader", ".glsl", ".hlsl", ".asm", ".s", ".cmake", ".makefile"]);
const TEXT = new Set([".txt", ".md", ".mdx", ".rst", ".log", ".csv", ".tsv", ".json", ".jsonc", ".yaml", ".yml", ".xml", ".html", ".css", ".toml", ".ini", ".cfg", ".conf", ".env.example"]);
const DOCUMENT = new Set([".pdf", ".doc", ".docx", ".odt", ".rtf", ".ppt", ".pptx", ".odp", ".xls", ".xlsx", ".ods"]);
const IMAGE = new Set([".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp", ".tif", ".tiff", ".svg", ".heic", ".avif"]);
const AUDIO = new Set([".mp3", ".wav", ".flac", ".m4a", ".aac", ".ogg", ".opus"]);
const VIDEO = new Set([".mp4", ".mov", ".mkv", ".webm", ".avi", ".m4v"]);
const ARCHIVE = new Set([".zip", ".7z", ".rar", ".tar", ".gz", ".tgz", ".bz2", ".xz"]);

const MAX_FILE_BYTES = 512 * 1024 * 1024;
const MAX_TEXT_BYTES = 32 * 1024 * 1024;

function safeName(value: string): boolean {
  return value.length > 0 && value.length <= 1024 &&
    !value.includes("\0") && !value.startsWith("/") &&
    !/^[a-zA-Z]:[\\/]/.test(value) &&
    !value.split(/[\\/]/).some((part) => part === "..");
}

/** Classifies every file type as accepted or safely quarantined; it never executes uploaded content. */
export function classifyIncomingFile(file: IncomingFile): FileIntakeRecord {
  const name = file.name.trim();
  const extension = extname(name).toLowerCase();
  const mimeType = (file.mimeType || "application/octet-stream").toLowerCase();
  const warnings: string[] = [];
  const accepted = safeName(name) && (file.relativePath === undefined || safeName(file.relativePath)) && Number.isSafeInteger(file.sizeBytes) && file.sizeBytes >= 0 && file.sizeBytes <= MAX_FILE_BYTES;
  if (!safeName(name) || (file.relativePath !== undefined && !safeName(file.relativePath))) warnings.push("Unsafe file name or path; reject path traversal and absolute paths.");
  if (!Number.isSafeInteger(file.sizeBytes) || file.sizeBytes < 0) warnings.push("Invalid file size.");
  if (file.sizeBytes > MAX_FILE_BYTES) warnings.push("File exceeds the 512 MiB per-file intake limit.");
  let kind: FileKind = "binary";
  if (CODE.has(extension)) kind = "code";
  else if (TEXT.has(extension) || mimeType.startsWith("text/") || ["application/json", "application/xml"].includes(mimeType)) kind = "text";
  else if (DOCUMENT.has(extension) || mimeType === "application/pdf") kind = "document";
  else if (IMAGE.has(extension) || mimeType.startsWith("image/")) kind = "image";
  else if (AUDIO.has(extension) || mimeType.startsWith("audio/")) kind = "audio";
  else if (VIDEO.has(extension) || mimeType.startsWith("video/")) kind = "video";
  else if (ARCHIVE.has(extension) || ["application/zip", "application/x-7z-compressed", "application/x-rar-compressed"].includes(mimeType)) kind = "archive";
  let extraction: ExtractionMode = "metadata-only";
  if (kind === "code" || kind === "text") extraction = "text";
  if (kind === "document") extraction = "document-parser";
  if (kind === "image") extraction = "vision";
  if (kind === "audio") extraction = "transcription";
  if (kind === "archive") {
    extraction = "quarantine";
    warnings.push("Archive contents require isolated, traversal-safe extraction and malware scanning before indexing.");
  }
  if (kind === "binary") warnings.push("Unknown binary accepted as an opaque attachment; no execution or parsing is attempted.");
  if ((kind === "code" || kind === "text") && file.sizeBytes > MAX_TEXT_BYTES) {
    extraction = "metadata-only";
    warnings.push("Text extraction is disabled above the 32 MiB indexing limit; original file remains attached.");
  }
  return { name, extension, mimeType, sizeBytes: file.sizeBytes, kind, extraction, accepted, warnings };
}
