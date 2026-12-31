export type FiveMManifestSeverity = "error" | "warning";

export interface FiveMManifestDiagnostic {
  severity: FiveMManifestSeverity;
  code: string;
  message: string;
  line?: number;
}

export interface FiveMManifestInspection {
  valid: boolean;
  directives: string[];
  diagnostics: FiveMManifestDiagnostic[];
}

/**
 * Performs a deliberately conservative, text-only inspection of an fxmanifest.lua.
 * It never evaluates Lua, resolves paths, reads referenced files, or starts FXServer.
 */
export function inspectFiveMResourceManifest(source: string): FiveMManifestInspection {
  const diagnostics: FiveMManifestDiagnostic[] = [];
  const directives: string[] = [];
  const occurrences = new Map<string, number[]>();
  const lines = source.replace(/^\uFEFF/, "").split(/\r?\n/);

  for (let index = 0; index < lines.length; index += 1) {
    // Strip Lua comments only when they are outside simple quoted strings.
    const line = lines[index];
    let quote: "'" | '"' | undefined;
    let commentAt = -1;
    for (let cursor = 0; cursor < line.length; cursor += 1) {
      const character = line[cursor];
      if (quote) {
        if (character === quote && line[cursor - 1] !== "\\") quote = undefined;
      } else if (character === "'" || character === '"') {
        quote = character;
      } else if (character === "-" && line[cursor + 1] === "-") {
        commentAt = cursor;
        break;
      }
    }
    const code = (commentAt >= 0 ? line.slice(0, commentAt) : line).trim();
    if (!code) continue;

    const match = code.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*(?=\s|\(|\{|$)/);
    if (!match) continue;
    const directive = match[1].toLowerCase();
    directives.push(directive);
    const linesForDirective = occurrences.get(directive) ?? [];
    linesForDirective.push(index + 1);
    occurrences.set(directive, linesForDirective);
  }

  for (const required of ["fx_version", "game"]) {
    const found = occurrences.get(required) ?? [];
    if (found.length === 0) {
      diagnostics.push({
        severity: "error",
        code: "missing-" + required.replace("_", "-"),
        message: "Required " + required + " directive was not found.",
      });
    } else if (found.length > 1) {
      diagnostics.push({
        severity: "error",
        code: "duplicate-" + required.replace("_", "-"),
        message: "The " + required + " directive appears more than once.",
        line: found[1],
      });
    }
  }

  if (!["client_script", "client_scripts", "server_script", "server_scripts", "shared_script", "shared_scripts"].some((key) => occurrences.has(key))) {
    diagnostics.push({
      severity: "warning",
      code: "no-script-directives",
      message: "No client, server, or shared script directive was detected; confirm this resource is intentionally asset-only.",
    });
  }

  if (source.trim().length === 0) {
    diagnostics.push({
      severity: "error",
      code: "empty-manifest",
      message: "The manifest is empty.",
    });
  }

  return {
    valid: !diagnostics.some((item) => item.severity === "error"),
    directives,
    diagnostics,
  };
}
