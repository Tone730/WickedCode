import type { BinaryAuditFinding, BinaryFindingConfidence, BinaryFindingSeverity } from "./binary-audit";

export type BinaryScanner = "yara-x" | "capa";

export interface BinaryScannerImport {
  scanner: BinaryScanner;
  findings: BinaryAuditFinding[];
  warnings: string[];
}

function safeText(value: unknown, max = 500): string | undefined {
  if (typeof value !== "string" && typeof value !== "number") return undefined;
  const text = String(value).replace(/[\r\n\t]+/g, " ").trim();
  return text ? text.slice(0, max) : undefined;
}

function parseObject(source: string): Record<string, unknown> {
  if (typeof source !== "string" || source.length > 2_000_000) throw new Error("Scanner output must be valid JSON under 2 MB.");
  let parsed: unknown;
  try { parsed = JSON.parse(source); } catch { throw new Error("Scanner output must be valid JSON. Use YARA-X JSON output or capa --json output."); }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Scanner output must be a JSON object.");
  return parsed as Record<string, unknown>;
}

function severityFrom(value: unknown): BinaryFindingSeverity {
  const normalized = safeText(value, 32)?.toLowerCase();
  if (normalized === "critical") return "critical";
  if (normalized === "high") return "high";
  if (normalized === "moderate" || normalized === "medium") return "moderate";
  if (normalized === "low") return "low";
  return "info";
}

function confidenceFrom(value: unknown): BinaryFindingConfidence {
  const normalized = safeText(value, 32)?.toLowerCase();
  if (normalized === "high") return "high";
  if (normalized === "medium" || normalized === "med") return "medium";
  return "low";
}

function makeFinding(scanner: BinaryScanner, index: number, title: string, details: string[], severity: BinaryFindingSeverity, confidence: BinaryFindingConfidence, address?: string): BinaryAuditFinding {
  return {
    id: scanner.toUpperCase().replace(/[^A-Z0-9]+/g, "") + "-" + String(index + 1).padStart(3, "0"),
    title: title.slice(0, 180),
    severity,
    confidence,
    status: "needs-review",
    ...(address ? { address } : {}),
    description: scanner === "capa"
      ? "capa identified a capability rule match. Validate the matched features and execution context before treating this as malicious or vulnerable."
      : "YARA-X reported a rule match. A signature match is a triage lead, not proof of maliciousness; inspect the rule and matched bytes.",
    evidence: [...new Set([scanner + " JSON result", ...details.filter(Boolean)])].slice(0, 20),
    impact: "Potential relevance depends on the binary, rule quality, and surrounding code. No behavior was executed by this importer.",
    recommendation: "Review the source rule, matched offsets/features, and supporting disassembly; record analyst disposition and false-positive rationale.",
  };
}

/** Converts existing YARA-X or capa JSON output into conservative, review-only report findings. */
export function importBinaryScannerJson(scanner: BinaryScanner, source: string): BinaryScannerImport {
  if (scanner !== "yara-x" && scanner !== "capa") throw new Error("Unsupported binary scanner.");
  const root = parseObject(source);
  const findings: BinaryAuditFinding[] = [];
  const warnings: string[] = [];

  if (scanner === "yara-x") {
    const matches = Array.isArray(root.matches) ? root.matches : Array.isArray(root.results) ? root.results : undefined;
    if (!matches) throw new Error("YARA-X JSON must contain a matches or results array.");
    for (const item of matches.slice(0, 100)) {
      if (!item || typeof item !== "object") continue;
      const match = item as Record<string, unknown>;
      const rule = safeText(match.rule ?? match.identifier ?? match.name, 180);
      if (!rule) continue;
      const strings = Array.isArray(match.strings) ? match.strings.slice(0, 12).map((entry) => {
        if (!entry || typeof entry !== "object") return safeText(entry, 200);
        const value = entry as Record<string, unknown>;
        return [safeText(value.identifier ?? value.name, 100), safeText(value.offset ?? value.base, 80), safeText(value.data, 120)].filter(Boolean).join(" @ ");
      }).filter(Boolean) as string[] : [];
      const tags = Array.isArray(match.tags) ? match.tags.map((tag) => safeText(tag, 80)).filter(Boolean) as string[] : [];
      const meta = match.meta && typeof match.meta === "object" ? match.meta as Record<string, unknown> : {};
      findings.push(makeFinding("yara-x", findings.length, rule, [
        safeText(match.namespace) ? "Namespace: " + safeText(match.namespace) : "",
        safeText(match.file) ? "File: " + safeText(match.file) : "",
        ...tags.map((tag) => "Tag: " + tag),
        ...Object.entries(meta).slice(0, 8).map(([key, value]) => key + ": " + safeText(value, 160)),
        ...strings.map((value) => "String match: " + value),
      ], severityFrom(meta.severity), confidenceFrom(meta.confidence), safeText(match.offset ?? match.address, 80)));
    }
    if (matches.length > 100) warnings.push("Only the first 100 YARA-X matches were imported.");
  } else {
    const rules = root.rules;
    if (!rules || typeof rules !== "object" || Array.isArray(rules)) throw new Error("capa JSON must contain a rules object.");
    for (const [ruleId, raw] of Object.entries(rules as Record<string, unknown>).slice(0, 100)) {
      if (!raw || typeof raw !== "object") continue;
      const rule = raw as Record<string, unknown>;
      const meta = rule.meta && typeof rule.meta === "object" ? rule.meta as Record<string, unknown> : {};
      const title = safeText(meta.name ?? ruleId, 180) ?? ruleId;
      const matches = Array.isArray(rule.matches) ? rule.matches.slice(0, 12) : [];
      const evidence = matches.map((entry) => {
        if (!entry || typeof entry !== "object") return safeText(entry, 200);
        const value = entry as Record<string, unknown>;
        return [safeText(value.address, 80), safeText(value.description, 200), safeText(value.type, 80)].filter(Boolean).join(" · ");
      }).filter(Boolean) as string[];
      const attack = meta.attack && typeof meta.attack === "object" ? JSON.stringify(meta.attack).slice(0, 300) : safeText(meta.attack, 300);
      findings.push(makeFinding("capa", findings.length, title, [
        "Rule ID: " + ruleId,
        safeText(meta.namespace) ? "Namespace: " + safeText(meta.namespace) : "",
        safeText(meta.scope) ? "Scope: " + safeText(meta.scope) : "",
        attack ? "ATT&CK: " + attack : "",
        ...evidence.map((value) => "Matched feature: " + value),
      ], severityFrom(meta.severity), confidenceFrom(meta.confidence), safeText((matches[0] as Record<string, unknown> | undefined)?.address, 80)));
    }
    if (Object.keys(rules as object).length > 100) warnings.push("Only the first 100 capa rules were imported.");
  }
  if (!findings.length) warnings.push("No scanner matches were found or recognized. This is not a clean bill of health.");
  return { scanner, findings, warnings };
}
