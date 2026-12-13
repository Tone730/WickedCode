export type BinaryAuditTarget = "application" | "firmware" | "library" | "unknown";

export interface BinaryAuditInput {
  fileName: string;
  format?: string;
  architecture?: string;
  target?: BinaryAuditTarget;
  entryPoint?: string;
  imports?: string[];
}

export interface BinaryAuditTask {
  id: string;
  title: string;
  purpose: string;
  evidence: string[];
}

export interface BinaryAuditPlan {
  fileName: string;
  target: BinaryAuditTarget;
  summary: string;
  tasks: BinaryAuditTask[];
  reportSections: string[];
  authorizationNote: string;
}

const TARGETS = new Set<BinaryAuditTarget>(["application", "firmware", "library", "unknown"]);

export function createBinaryAuditPlan(input: BinaryAuditInput): BinaryAuditPlan {
  if (!input || typeof input.fileName !== "string" || !input.fileName.trim() || input.fileName.length > 260) throw new Error("A binary file name between 1 and 260 characters is required.");
  if (input.format !== undefined && (typeof input.format !== "string" || input.format.length > 80)) throw new Error("Binary format must be at most 80 characters.");
  if (input.architecture !== undefined && (typeof input.architecture !== "string" || input.architecture.length > 80)) throw new Error("Architecture must be at most 80 characters.");
  if (input.entryPoint !== undefined && (typeof input.entryPoint !== "string" || input.entryPoint.length > 80)) throw new Error("Entry point must be at most 80 characters.");
  const target = input.target ?? "unknown";
  if (!TARGETS.has(target)) throw new Error("Binary audit target is invalid.");
  const imports = (input.imports ?? []).filter((item) => typeof item === "string").slice(0, 200);
  const targetFocus = target === "firmware" ? "boot flow, update mechanisms, trust boundaries, and hardware-facing interfaces" : target === "library" ? "public API contracts, caller assumptions, and memory ownership" : target === "application" ? "input handling, privilege boundaries, persistence, and update paths" : "entry points, trust boundaries, and externally reachable behavior";
  const tasks: BinaryAuditTask[] = [
    { id: "metadata", title: "Record binary metadata", purpose: "Confirm file identity, format, architecture, image base, segments, and entry point before drawing conclusions.", evidence: ["IDA file metadata", "segment map", "entry-point address"] },
    { id: "imports-strings", title: "Review imports and strings", purpose: "Identify external dependencies, sensitive operations, protocols, file paths, and embedded configuration.", evidence: ["import list", "notable strings with addresses", "cross-references to selected imports"] },
    { id: "entry-flow", title: "Trace initialization and entry flow", purpose: "Map startup routines and the major control-flow paths from known entry points.", evidence: ["entry-point disassembly", "function call graph", "annotated initialization functions"] },
    { id: "api-contracts", title: "Inspect API and data contracts", purpose: "Review parameters, return values, bounds, ownership, and error handling around externally reachable functions.", evidence: ["decompiler excerpts", "function prototypes", "relevant callers and callees"] },
    { id: "risk-review", title: "Assess security-relevant behavior", purpose: "Prioritize " + targetFocus + "; document suspicious patterns as hypotheses until supported by cross-references and control/data-flow evidence.", evidence: ["function addresses", "supporting xrefs", "input-to-sensitive-operation trace", "alternative explanations"] },
    { id: "validation", title: "Validate and report findings", purpose: "Re-check each observation, distinguish confirmed defects from review leads, and record impact and remediation guidance.", evidence: ["reproducible static evidence", "confidence and impact rationale", "recommended fix and regression test"] },
  ];
  if (imports.length) tasks[1] = { ...tasks[1], purpose: tasks[1].purpose + " Initial import sample: " + imports.slice(0, 12).join(", ") + "." };
  const metadata = [input.format, input.architecture, input.entryPoint ? "entry " + input.entryPoint : undefined].filter(Boolean).join(" · ");
  return {
    fileName: input.fileName.trim(),
    target,
    summary: metadata ? "Static analysis plan for " + input.fileName.trim() + " (" + metadata + ")." : "Static analysis plan for " + input.fileName.trim() + ".",
    tasks,
    reportSections: ["Executive summary", "Scope and authorization", "Binary identity and environment", "Architecture and control-flow overview", "Imports, strings, and external interfaces", "Findings with addresses and supporting evidence", "Impact, confidence, and limitations", "Remediation and regression recommendations"],
    authorizationNote: "Use only binaries you own or are explicitly authorized to assess. This plan organizes static review; it does not execute the binary, exploit findings, bypass licensing, or modify the analyzed file.",
  };
}
