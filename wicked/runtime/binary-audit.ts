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
  recommendedTools: string[];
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
    { id: "metadata", title: "Record binary metadata", purpose: "Confirm file identity, format, architecture, image base, segments, and entry point before drawing conclusions.", evidence: ["IDA file metadata", "segment map", "entry-point address"], recommendedTools: ["idb_open", "server_health", "ida://idb/metadata", "ida://idb/segments", "ida://idb/entrypoints", "diec", "rabin2"] },
    { id: "imports-strings", title: "Review imports and strings", purpose: "Identify external dependencies, sensitive operations, protocols, file paths, and embedded configuration.", evidence: ["import list", "notable strings with addresses", "cross-references to selected imports"], recommendedTools: ["list_funcs", "find", "xrefs_to", "lookup_funcs", "strings", "capa", "yara-x"] },
    { id: "entry-flow", title: "Trace initialization and entry flow", purpose: "Map startup routines and the major control-flow paths from known entry points.", evidence: ["entry-point disassembly", "function call graph", "annotated initialization functions"], recommendedTools: ["lookup_funcs", "decompile", "disasm", "callees", "callgraph", "Ghidra decompiler", "radare2"] },
    { id: "api-contracts", title: "Inspect API and data contracts", purpose: "Review parameters, return values, bounds, ownership, and error handling around externally reachable functions.", evidence: ["decompiler excerpts", "function prototypes", "relevant callers and callees"], recommendedTools: ["decompile", "stack_frame", "infer_types", "set_type", "xrefs_to", "JADX (Android DEX/APK)"] },
    { id: "risk-review", title: "Assess security-relevant behavior", purpose: "Prioritize " + targetFocus + "; document suspicious patterns as hypotheses until supported by cross-references and control/data-flow evidence.", evidence: ["function addresses", "supporting xrefs", "input-to-sensitive-operation trace", "alternative explanations"], recommendedTools: ["analyze_funcs", "xrefs_to", "callees", "callgraph", "int_convert", "Frida (authorized runtime observation)"] },
    { id: "validation", title: "Validate and report findings", purpose: "Re-check each observation, distinguish confirmed defects from review leads, and record impact and remediation guidance.", evidence: ["reproducible static evidence", "confidence and impact rationale", "recommended fix and regression test"], recommendedTools: ["set_comments", "rename", "declare_type", "export_funcs", "idb_save"] },
  ];
  if (target === "firmware") tasks[0] = { ...tasks[0], recommendedTools: [...tasks[0].recommendedTools, "binwalk"] };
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


export type BinaryFindingSeverity = "info" | "low" | "moderate" | "high" | "critical";
export type BinaryFindingConfidence = "low" | "medium" | "high";
export type BinaryFindingStatus = "needs-review" | "confirmed" | "false-positive";

export interface BinaryAuditFinding {
  id: string;
  title: string;
  severity: BinaryFindingSeverity;
  confidence: BinaryFindingConfidence;
  status: BinaryFindingStatus;
  reviewRationale?: string;
  address?: string;
  description: string;
  evidence: string[];
  impact?: string;
  recommendation?: string;
}

export interface BinaryAuditReportInput {
  plan: BinaryAuditInput;
  findings: BinaryAuditFinding[];
}

function reportText(value: unknown, field: string, max: number, required = false): string {
  if (value === undefined && !required) return "";
  if (typeof value !== "string" || (required && !value.trim()) || value.length > max) {
    throw new Error(field + " must be " + (required ? "non-empty and " : "") + "at most " + max + " characters.");
  }
  return value.trim();
}

export interface ParsedBinaryAuditAgentResult {
  findings: BinaryAuditFinding[];
  report: string;
}

/**
 * Validates JSON returned by an analysis agent and creates a review-ready report.
 * Agent claims are never promoted to confirmed: only an explicit false-positive
 * disposition is retained; all other entries require human review.
 */
export function parseBinaryAuditAgentResult(source: string, plan: BinaryAuditInput): ParsedBinaryAuditAgentResult {
  if (typeof source !== "string" || !source.trim() || source.length > 256_000) {
    throw new Error("Agent result must be non-empty JSON no larger than 256 KB.");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(source);
  } catch {
    throw new Error("Agent result must be valid JSON.");
  }
  if (!parsed || typeof parsed !== "object" || !Array.isArray((parsed as { findings?: unknown }).findings)) {
    throw new Error("Agent result must contain a findings array.");
  }
  const rawFindings = (parsed as { findings: unknown[] }).findings;
  if (rawFindings.length > 100) throw new Error("Agent result may contain at most 100 findings.");
  const findings = rawFindings.map((raw, index): BinaryAuditFinding => {
    if (!raw || typeof raw !== "object") throw new Error("Agent finding " + (index + 1) + " is invalid.");
    const item = raw as Record<string, unknown>;
    if (item.status !== undefined && !["needs-review", "confirmed", "false-positive"].includes(String(item.status))) {
      throw new Error("Agent finding status is invalid.");
    }
    return {
      id: item.id as string,
      title: item.title as string,
      severity: item.severity as BinaryFindingSeverity,
      confidence: item.confidence as BinaryFindingConfidence,
      status: item.status === "false-positive" ? "false-positive" : "needs-review",
      ...(item.reviewRationale !== undefined ? { reviewRationale: item.reviewRationale as string } : {}),
      ...(item.address !== undefined ? { address: item.address as string } : {}),
      description: item.description as string,
      evidence: item.evidence as string[],
      ...(item.impact !== undefined ? { impact: item.impact as string } : {}),
      ...(item.recommendation !== undefined ? { recommendation: item.recommendation as string } : {}),
    };
  });
  const report = createBinaryAuditReport({ plan, findings });
  return { findings, report };
}

export function createBinaryAuditReport(input: BinaryAuditReportInput): string {
  if (!input || !Array.isArray(input.findings) || input.findings.length > 100) {
    throw new Error("A report must contain at most 100 findings.");
  }
  const plan = createBinaryAuditPlan(input.plan);
  const ids = new Set<string>();
  const findings = input.findings.map((finding, index) => {
    if (!finding || typeof finding !== "object") throw new Error("Finding " + (index + 1) + " is invalid.");
    const id = reportText(finding.id, "Finding ID", 64, true);
    if (ids.has(id)) throw new Error("Finding IDs must be unique.");
    ids.add(id);
    const title = reportText(finding.title, "Finding title", 180, true);
    const description = reportText(finding.description, "Finding description", 4000, true);
    const reviewRationale = reportText(finding.reviewRationale, "Finding review rationale", 2000);
    const address = reportText(finding.address, "Finding address", 100);
    const impact = reportText(finding.impact, "Finding impact", 2000);
    const recommendation = reportText(finding.recommendation, "Finding recommendation", 2000);
    if (!["info", "low", "moderate", "high", "critical"].includes(finding.severity)) throw new Error("Finding severity is invalid.");
    if (!["low", "medium", "high"].includes(finding.confidence)) throw new Error("Finding confidence is invalid.");
    if (!["needs-review", "confirmed", "false-positive"].includes(finding.status)) throw new Error("Finding status is invalid.");
    if (!Array.isArray(finding.evidence) || finding.evidence.length < 1 || finding.evidence.length > 20) throw new Error("Each finding needs 1 to 20 evidence references.");
    const evidence = finding.evidence.map((item) => reportText(item, "Evidence reference", 500, true));
    return { id, title, description, address, impact, recommendation, severity: finding.severity, confidence: finding.confidence, status: finding.status, reviewRationale, evidence };
  });
  const count = (status: BinaryFindingStatus) => findings.filter((finding) => finding.status === status).length;
  const countSeverity = (severity: BinaryFindingSeverity) => findings.filter((finding) => finding.severity === severity).length;
  const lines = [
    "# Binary Analysis Report",
    "",
    "## Executive summary",
    "",
    "- **File:** " + plan.fileName,
    "- **Target:** " + plan.target,
    "- **Findings recorded:** " + findings.length,
    "- **Confirmed:** " + count("confirmed"),
    "- **Needs review:** " + count("needs-review"),
    "- **False positives:** " + count("false-positive"),
    "- **Review disposition:** " + (findings.length ? (count("confirmed") + count("false-positive")) + " of " + findings.length + " findings dispositioned" : "no findings"),
    "- **Severity distribution:** " + ((["critical", "high", "moderate", "low", "info"] as const).filter((severity) => countSeverity(severity) > 0).map((severity) => severity + " " + countSeverity(severity)).join(", ") || "none recorded"),
    "",
    "## Scope and authorization",
    "",
    plan.authorizationNote,
    "",
    "## Findings",
    "",
  ];
  if (!findings.length) lines.push("No findings have been recorded. This is not evidence that the binary is free of vulnerabilities.");
  for (const finding of findings) {
    lines.push("### " + finding.id + " — " + finding.title, "");
    lines.push("- **Severity:** " + finding.severity, "- **Confidence:** " + finding.confidence, "- **Status:** " + finding.status);
    if (finding.address) lines.push("- **Address:** " + finding.address);
    if (finding.reviewRationale) lines.push("- **Analyst review rationale:** " + finding.reviewRationale);
    lines.push("", finding.description, "", "**Evidence**", "");
    for (const item of finding.evidence) lines.push("- " + item);
    if (finding.impact) lines.push("", "**Potential impact**", "", finding.impact);
    if (finding.recommendation) lines.push("", "**Recommendation**", "", finding.recommendation);
    lines.push("");
  }
  lines.push("## Limitations", "", "This report reflects the supplied static-analysis observations only. Confirmed status is an analyst assertion, not independently verified by this report generator. Record exact addresses, cross-references, tool versions, and reproduction details where applicable.", "");
  return lines.join("\n");
}

/**
 * Creates an agent-ready static-analysis brief. It deliberately asks the agent
 * to discover the MCP tools actually exposed by the connected server instead
 * of assuming a particular IDA/Ghidra plugin version or tool naming scheme.
 */
export function createBinaryAuditAgentBrief(input: BinaryAuditInput): string {
  const plan = createBinaryAuditPlan(input);
  const lines = [
    "# Wicked Code Binary Audit Task",
    "",
    "## Scope",
    "",
    "- Binary: " + plan.fileName,
    "- Target: " + plan.target,
    ...(input.format ? ["- Format: " + input.format] : []),
    ...(input.architecture ? ["- Architecture: " + input.architecture] : []),
    ...(input.entryPoint ? ["- Entry point: " + input.entryPoint] : []),
    "",
    "Perform an authorized, read-only static analysis. Do not execute the binary, modify it, patch it, or attempt exploitation. Do not assume a tool exists because it appears in a suggested list.",
    "",
    "## MCP discovery and operating procedure",
    "",
    "1. Inspect the currently connected MCP tool catalog and identify the actual IDA Pro or Ghidra tools available in this session. If neither server is connected, stop and report the missing prerequisite; do not fabricate results.",
    "2. Prefer read-only metadata, strings, imports, function listing, disassembly, decompilation, cross-reference, and call-graph tools. Check each tool's schema before calling it.",
    "3. Establish binary identity, architecture, image base, segments, entry points, and tool/server version. Record exact addresses and the basis for each observation.",
    "4. Trace relevant data and control flow from externally reachable inputs to sensitive operations. Inspect callers and callees and look for alternative explanations.",
    "5. Treat scanner matches and suspicious names as leads, not vulnerabilities. Do not label a defect confirmed without direct supporting evidence.",
    "6. Do not invoke write-capable reverse-engineering tools (rename, patch, comment, type mutation, save database) unless the user separately requests that specific change.",
    "",
    "## Audit work packages",
    "",
  ];
  for (const task of plan.tasks) {
    lines.push("### " + task.title, "", task.purpose, "", "**Evidence to collect**");
    for (const evidence of task.evidence) lines.push("- " + evidence);
    lines.push("");
  }
  lines.push(
    "## Required output",
    "",
    "Return a concise executive summary and a findings array. For every finding include: unique ID, title, severity (info/low/moderate/high/critical), confidence (low/medium/high), status (needs-review/confirmed/false-positive), exact address where available, description, one or more concrete evidence references, impact, recommendation, and review rationale.",
    "",
    "Evidence references must identify the exact address, function, cross-reference, tool result, or short code/disassembly excerpt. Separate observed facts from interpretation. If evidence is incomplete, mark needs-review and state what additional evidence is required. Do not invent addresses, tool outputs, or runtime behavior.",
    "",
    "## Report limitations",
    "",
    "No findings does not establish that the binary is safe. Confirmed is an analyst disposition and must be justified by evidence. Include the analysis limitations and any inaccessible or unresolved functions.",
    "",
    plan.authorizationNote,
  );
  return lines.join("\n");
}

