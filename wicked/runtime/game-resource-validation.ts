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

/** Removes Lua comments without evaluating or executing any manifest content. */
function stripLuaComments(source: string): string {
  let output = "";
  let quote: "'" | '"' | undefined;
  let longCommentClose: string | undefined;

  for (let cursor = 0; cursor < source.length; cursor += 1) {
    if (longCommentClose) {
      if (source.startsWith(longCommentClose, cursor)) {
        output += " ".repeat(longCommentClose.length);
        cursor += longCommentClose.length - 1;
        longCommentClose = undefined;
      } else {
        output += source[cursor] === "\n" ? "\n" : " ";
      }
      continue;
    }

    const character = source[cursor];
    if (quote) {
      output += character;
      if (character === quote && source[cursor - 1] !== "\\") quote = undefined;
      continue;
    }
    if (character === "'" || character === '"') {
      quote = character;
      output += character;
      continue;
    }
    if (character === "-" && source[cursor + 1] === "-") {
      const longOpen = source.slice(cursor + 2).match(/^\[(=*)\[/);
      if (longOpen) {
        const equals = longOpen[1];
        longCommentClose = "]" + equals + "]";
        const consumed = 2 + longOpen[0].length;
        output += " ".repeat(consumed);
        cursor += consumed - 1;
      } else {
        while (cursor < source.length && source[cursor] !== "\n") {
          output += " ";
          cursor += 1;
        }
        if (cursor < source.length) output += "\n";
      }
      continue;
    }
    output += character;
  }
  return output;
}

/**
 * Performs a deliberately conservative, text-only inspection of an fxmanifest.lua.
 * It never evaluates Lua, resolves paths, reads referenced files, or starts FXServer.
 */
export function inspectFiveMResourceManifest(source: string): FiveMManifestInspection {
  const diagnostics: FiveMManifestDiagnostic[] = [];
  const directives: string[] = [];
  const occurrences = new Map<string, number[]>();
  const uncommentedSource = stripLuaComments(source.replace(/^\uFEFF/, ""));
  const lines = uncommentedSource.split(/\r?\n/);

  for (let index = 0; index < lines.length; index += 1) {
    const code = lines[index].trim();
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

  const gameLine = lines.find((line) => /^game\\s+/.test(line.trim()));
  if (gameLine) {
    const gameValue = gameLine.trim().match(/^game\\s+['"]([^'"]+)['"]/i)?.[1].toLowerCase();
    if (!gameValue) {
      diagnostics.push({
        severity: "error",
        code: "invalid-game-value",
        message: "The game directive must use a quoted literal such as 'gta5' or 'rdr3'. Dynamic Lua expressions are not evaluated by this inspector.",
        line: lines.findIndex((line) => /^game\\s+/.test(line.trim())) + 1,
      });
    } else if (gameValue !== "gta5" && gameValue !== "rdr3") {
      diagnostics.push({
        severity: "warning",
        code: "unrecognized-game-value",
        message: "The game directive value '" + gameValue + "' is not one of the commonly supported values gta5 or rdr3; verify the target runtime.",
        line: lines.indexOf(gameLine) + 1,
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

  if (uncommentedSource.trim().length === 0) {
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
