export type FilePermissionScope = "workspace-read" | "workspace-write" | "sensitive-files" | "bulk-delete";

export type FileOperationKind =
  | "list"
  | "read"
  | "preview"
  | "create-file"
  | "write-file"
  | "create-directory"
  | "copy"
  | "move"
  | "rename"
  | "delete";

export interface FileOperationRequest {
  kind: FileOperationKind;
  path: string;
  destination?: string;
  contentBytes?: number;
  itemCount?: number;
}

export interface FileOperationDecision {
  allowed: boolean;
  requiresApproval: boolean;
  risk: "read-only" | "write" | "destructive" | "sensitive";
  reason: string;
  warnings: string[];
}

const MAX_PATH_LENGTH = 4096;
const MAX_TEXT_BYTES = 2 * 1024 * 1024;
const MAX_BULK_ITEMS = 100;
const SECRET_NAME = /(^|[._-])(\.env(?:\..*)?|secrets?|credentials?|token|password|private)([._-]|$)|(^|\\)(id_rsa|id_ed25519)(\\|$)|\.(pem|key|p12|pfx)$/i;
const MUTATIONS = new Set<FileOperationKind>([
  "create-file", "write-file", "create-directory", "copy", "move", "rename", "delete",
]);

/**
 * Accept only workspace-relative paths. Reject traversal, drive/UNC paths, alternate
 * data streams, control characters, and ambiguous empty path components.
 */
export function validateWorkspaceRelativePath(value: string, allowWorkspaceRoot = false): string {
  if (typeof value !== "string" || value.length > MAX_PATH_LENGTH || value.includes("\0")) {
    throw new Error("File path is invalid or exceeds the 4096-character limit.");
  }
  const path = value.replace(/\\/g, "/");
  if ((path === "" || path === ".") && allowWorkspaceRoot) return ".";
  if (!path || path.startsWith("/") || /^[a-zA-Z]:/.test(path) || path.startsWith("//")) {
    throw new Error("File operations accept workspace-relative paths only.");
  }
  const parts = path.split("/");
  if (parts.some((part) => !part || part === "." || part === ".." || part.includes(":") || /[\u0000-\u001f\u007f]/.test(part))) {
    throw new Error("Path traversal, empty segments, control characters, and alternate data streams are not allowed.");
  }
  return parts.join("/");
}

export function isSensitiveWorkspacePath(path: string): boolean {
  return path.split(/[\\/]/).some((part) => SECRET_NAME.test(part));
}

/** Decide permissions before touching the filesystem; the host must still canonicalize paths. */
export function authorizeFileOperation(
  request: FileOperationRequest,
  scopes: readonly FilePermissionScope[],
): FileOperationDecision {
  const warnings: string[] = [];
  if (!["list", "read", "preview", "create-file", "write-file", "create-directory", "copy", "move", "rename", "delete"].includes(request.kind)) {
    return { allowed: false, requiresApproval: false, risk: "read-only", reason: "Unknown file operation.", warnings };
  }
  let path: string;
  let destination: string | undefined;
  try {
    path = validateWorkspaceRelativePath(request.path, request.kind === "list");
    if (request.destination !== undefined) destination = validateWorkspaceRelativePath(request.destination);
  } catch (error) {
    return {
      allowed: false,
      requiresApproval: false,
      risk: "read-only",
      reason: error instanceof Error ? error.message : "Invalid file path.",
      warnings,
    };
  }

  const mutation = MUTATIONS.has(request.kind);
  if (!scopes.includes(mutation ? "workspace-write" : "workspace-read")) {
    return {
      allowed: false,
      requiresApproval: false,
      risk: mutation ? "write" : "read-only",
      reason: mutation ? "Workspace write permission is required." : "Workspace read permission is required.",
      warnings,
    };
  }

  const sensitive = isSensitiveWorkspacePath(path) || (destination ? isSensitiveWorkspacePath(destination) : false);
  if (sensitive) {
    warnings.push("The path appears to contain secrets or private-key material.");
    if (!scopes.includes("sensitive-files")) {
      return {
        allowed: false,
        requiresApproval: false,
        risk: "sensitive",
        reason: "Sensitive-file access requires the separate, explicit sensitive-files permission.",
        warnings,
      };
    }
  }

  if (destination && !["copy", "move", "rename"].includes(request.kind)) {
    return { allowed: false, requiresApproval: false, risk: "write", reason: "This operation does not accept a destination path.", warnings };
  }
  if (["copy", "move", "rename"].includes(request.kind) && !destination) {
    return { allowed: false, requiresApproval: false, risk: "write", reason: "A destination path is required.", warnings };
  }
  if (destination && destination.toLocaleLowerCase("en-US") === path.toLocaleLowerCase("en-US")) {
    return { allowed: false, requiresApproval: false, risk: "write", reason: "Source and destination must be different paths.", warnings };
  }
  if (request.contentBytes !== undefined && (!Number.isSafeInteger(request.contentBytes) || request.contentBytes < 0 || request.contentBytes > MAX_TEXT_BYTES)) {
    return { allowed: false, requiresApproval: false, risk: "write", reason: "Text edits are limited to 2 MiB per operation.", warnings };
  }
  const itemCount = request.itemCount ?? 1;
  if (!Number.isSafeInteger(itemCount) || itemCount < 1 || itemCount > MAX_BULK_ITEMS) {
    return { allowed: false, requiresApproval: false, risk: "destructive", reason: "Bulk file operations are limited to 100 items.", warnings };
  }

  if (request.kind === "delete" && itemCount > 1 && !scopes.includes("bulk-delete")) {
    return { allowed: false, requiresApproval: false, risk: "destructive", reason: "Bulk deletion requires a separate bulk-delete permission.", warnings };
  }
  if (sensitive) warnings.push("Review the exact path and intended operation before approval.");
  if (mutation) warnings.push("The host must show the exact source, destination, and overwrite behavior before asking for approval.");

  return {
    allowed: true,
    requiresApproval: mutation || sensitive,
    risk: sensitive ? "sensitive" : request.kind === "delete" ? "destructive" : mutation ? "write" : "read-only",
    reason: mutation
      ? "Workspace mutation is permitted only after explicit user approval."
      : sensitive
        ? "Sensitive file access requires explicit approval."
        : "Read-only workspace operation is permitted.",
    warnings,
  };
}
