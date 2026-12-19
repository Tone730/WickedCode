import { describe, expect, test } from "bun:test";
import { authorizeFileOperation, isSensitiveWorkspacePath, validateWorkspaceRelativePath } from "./file-management";

describe("workspace file-management policy", () => {
  test("normalizes safe workspace-relative paths", () => {
    expect(validateWorkspaceRelativePath("src\\components\\App.tsx")).toBe("src/components/App.tsx");
    expect(validateWorkspaceRelativePath(".", true)).toBe(".");
    expect(validateWorkspaceRelativePath("", true)).toBe(".");
  });

  test.each(["../outside.txt", "src/../../outside", "/etc/passwd", "C:\\Windows\\win.ini", "\\\\server\\share", "file.txt:stream", "src//file.ts", "src/./file.ts"])(
    "rejects unsafe path %s",
    (path) => expect(() => validateWorkspaceRelativePath(path)).toThrow(),
  );

  test("requires read scope for inspection and write scope plus approval for mutations", () => {
    expect(authorizeFileOperation({ kind: "read", path: "README.md" }, []).allowed).toBe(false);
    expect(authorizeFileOperation({ kind: "read", path: "README.md" }, ["workspace-read"])).toMatchObject({
      allowed: true, requiresApproval: false, risk: "read-only",
    });
    expect(authorizeFileOperation({ kind: "write-file", path: "README.md", contentBytes: 20 }, ["workspace-write"])).toMatchObject({
      allowed: true, requiresApproval: true, risk: "write",
    });
  });

  test("requires explicit approval for existing-file edits and enforces the 2 MiB limit", () => {
    expect(authorizeFileOperation({ kind: "write-file", path: "src/app.ts", contentBytes: 128 }, ["workspace-write"])).toMatchObject({
      allowed: true, requiresApproval: true, risk: "write",
    });
    expect(authorizeFileOperation({ kind: "write-file", path: "src/app.ts", contentBytes: 2 * 1024 * 1024 + 1 }, ["workspace-write"]).allowed).toBe(false);
  });

  test("requires separate permission for secret-like files", () => {
    expect(isSensitiveWorkspacePath("config/.env.production")).toBe(true);
    expect(isSensitiveWorkspacePath("keys/id_ed25519")).toBe(true);
    expect(isSensitiveWorkspacePath("keys/id_rsa")).toBe(true);
    expect(isSensitiveWorkspacePath("certs/client.pem")).toBe(true);
    expect(authorizeFileOperation({ kind: "read", path: ".env" }, ["workspace-read"]).allowed).toBe(false);
    expect(authorizeFileOperation({ kind: "read", path: ".env" }, ["workspace-read", "sensitive-files"])).toMatchObject({
      allowed: true, requiresApproval: true, risk: "sensitive",
    });
  });

  test("rejects unknown operation names and same-path moves", () => {
    expect(authorizeFileOperation({ kind: "execute" as never, path: "a.txt" }, ["workspace-read"]).allowed).toBe(false);
    expect(authorizeFileOperation({ kind: "move", path: "a.txt", destination: "A.TXT" }, ["workspace-write"]).allowed).toBe(false);
  });

  test("requires a destination for move/copy and rejects destinations on read operations", () => {
    expect(authorizeFileOperation({ kind: "move", path: "a.txt" }, ["workspace-write"]).allowed).toBe(false);
    expect(authorizeFileOperation({ kind: "copy", path: "a.txt", destination: "b.txt" }, ["workspace-write"])).toMatchObject({
      allowed: true, requiresApproval: true,
    });
    expect(authorizeFileOperation({ kind: "read", path: "a.txt", destination: "b.txt" }, ["workspace-read"]).allowed).toBe(false);
  });

  test("bounds text writes and bulk operations", () => {
    expect(authorizeFileOperation({ kind: "write-file", path: "a.txt", contentBytes: 3 * 1024 * 1024 }, ["workspace-write"]).allowed).toBe(false);
    expect(authorizeFileOperation({ kind: "delete", path: "a.txt", itemCount: 101 }, ["workspace-write", "bulk-delete"]).allowed).toBe(false);
    expect(authorizeFileOperation({ kind: "delete", path: "a.txt", itemCount: 2 }, ["workspace-write"]).allowed).toBe(false);
    expect(authorizeFileOperation({ kind: "delete", path: "a.txt", itemCount: 2 }, ["workspace-write", "bulk-delete"])).toMatchObject({
      allowed: true, requiresApproval: true, risk: "destructive",
    });
  });
});
