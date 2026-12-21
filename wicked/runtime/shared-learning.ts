/**
 * Cross-harness community learning primitives.
 *
 * This module deliberately does not upload, publish, or train models. It validates
 * explicit opt-in contributions, detects common secret/PII patterns, and gates
 * conversion into shared knowledge on an independent review/evaluation decision.
 * Network transport, durable storage, reviewer identity, and GitHub publishing
 * remain host responsibilities.
 */

export type SharedLearningCategory =
  | "coding-solution"
  | "debugging"
  | "tooling"
  | "documentation"
  | "workflow"
  | "model-evaluation"
  | "general";

export type SharedLearningEvidenceKind = "test" | "source" | "reproduction";

export interface SharedLearningEvidence {
  kind: SharedLearningEvidenceKind;
  reference: string;
  verified: boolean;
}

export interface SharedLearningContribution {
  version: 1;
  id: string;
  origin: {
    harnessId: string;
    appVersion?: string;
  };
  category: SharedLearningCategory;
  title: string;
  content: string;
  submittedAt: number;
  consent: {
    granted: true;
    scope: "community-knowledge";
    grantedAt: number;
  };
  evidence?: SharedLearningEvidence[];
}

export type SharedLearningFinding =
  | "email-address"
  | "private-key"
  | "credential-assignment"
  | "github-token"
  | "openai-style-key"
  | "aws-access-key"
  | "slack-token"
  | "local-user-path";

export interface SharedLearningContentInspection {
  safeToQueue: boolean;
  findings: SharedLearningFinding[];
}

export interface SharedLearningEvaluation {
  decision: "approved" | "rejected" | "needs-review";
  qualityScore: number;
  checksPassed: boolean;
  reviewedAt: number;
  reasons: string[];
}

export interface SharedKnowledgeEntry {
  version: 1;
  id: string;
  category: SharedLearningCategory;
  title: string;
  content: string;
  sourceContributionId: string;
  createdAt: number;
  revision: 1;
  evidence: Array<{
    kind: SharedLearningEvidenceKind;
    reference: string;
  }>;
}

export interface SharedKnowledgeRelease {
  schemaVersion: 1;
  releaseId: string;
  createdAt: number;
  entries: SharedKnowledgeEntry[];
}

const CATEGORIES = new Set<SharedLearningCategory>([
  "coding-solution", "debugging", "tooling", "documentation",
  "workflow", "model-evaluation", "general",
]);
const EVIDENCE_KINDS = new Set<SharedLearningEvidenceKind>(["test", "source", "reproduction"]);
const MAX_TITLE = 240;
const MAX_CONTENT = 16_000;
const MAX_EVIDENCE = 20;
const MAX_RELEASE_ENTRIES = 1_000;

function nonEmptyText(value: unknown, max: number): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= max;
}

/** Returns finding codes only; it never echoes matched secret or personal data. */
export function inspectSharedLearningContent(content: string): SharedLearningContentInspection {
  if (typeof content !== "string") throw new TypeError("Shared learning content must be text.");
  const findings: SharedLearningFinding[] = [];
  const checks: Array<[SharedLearningFinding, RegExp]> = [
    ["private-key", /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/i],
    ["github-token", /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/],
    ["openai-style-key", /\bsk-[A-Za-z0-9_-]{20,}\b/],
    ["aws-access-key", /\bAKIA[0-9A-Z]{16}\b/],
    ["slack-token", /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/],
    ["credential-assignment", /\b(?:api[_-]?key|private[_-]?key|access[_-]?token|password|passwd|client[_-]?secret)\s*[:=]\s*["']?[^\s"'<>]{12,}/i],
    ["email-address", /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i],
    ["local-user-path", /(?:[A-Z]:\\Users\\|\/Users\/)[^\\/\s]+/i],
  ];
  for (const [finding, pattern] of checks) {
    if (pattern.test(content)) findings.push(finding);
  }
  return { safeToQueue: findings.length === 0, findings };
}

export function validateSharedLearningContribution(
  value: unknown,
): SharedLearningContribution {
  if (!value || typeof value !== "object") {
    throw new Error("Shared learning contribution must be an object.");
  }
  const item = value as Record<string, unknown>;
  const origin = item.origin as Record<string, unknown> | undefined;
  const consent = item.consent as Record<string, unknown> | undefined;
  if (
    item.version !== 1 ||
    !nonEmptyText(item.id, 128) ||
    !origin || !nonEmptyText(origin.harnessId, 128) ||
    (origin.appVersion !== undefined && !nonEmptyText(origin.appVersion, 64)) ||
    !CATEGORIES.has(item.category as SharedLearningCategory) ||
    !nonEmptyText(item.title, MAX_TITLE) ||
    !nonEmptyText(item.content, MAX_CONTENT) ||
    typeof item.submittedAt !== "number" || !Number.isFinite(item.submittedAt) ||
    !consent || consent.granted !== true ||
    consent.scope !== "community-knowledge" ||
    typeof consent.grantedAt !== "number" || !Number.isFinite(consent.grantedAt)
  ) {
    throw new Error("Contribution is invalid or lacks explicit community-learning consent.");
  }
  const evidenceInput = item.evidence ?? [];
  if (!Array.isArray(evidenceInput) || evidenceInput.length > MAX_EVIDENCE) {
    throw new Error("Contribution evidence exceeds supported limits.");
  }
  const evidence = evidenceInput.map((entry) => {
    if (!entry || typeof entry !== "object") throw new Error("Evidence entry is invalid.");
    const candidate = entry as Record<string, unknown>;
    if (!EVIDENCE_KINDS.has(candidate.kind as SharedLearningEvidenceKind) ||
        !nonEmptyText(candidate.reference, 1_024) || typeof candidate.verified !== "boolean") {
      throw new Error("Evidence entry contains invalid fields.");
    }
    return {
      kind: candidate.kind as SharedLearningEvidenceKind,
      reference: candidate.reference,
      verified: candidate.verified,
    };
  });
  const inspection = inspectSharedLearningContent([item.title, item.content, ...evidence.map((entry) => entry.reference)].join("\n"));
  if (!inspection.safeToQueue) {
    throw new Error("Contribution contains data that must be removed before community review: " + inspection.findings.join(", "));
  }
  return {
    version: 1,
    id: item.id,
    origin: {
      harnessId: origin.harnessId,
      ...(typeof origin.appVersion === "string" ? { appVersion: origin.appVersion } : {}),
    },
    category: item.category as SharedLearningCategory,
    title: item.title.trim(),
    content: item.content.trim(),
    submittedAt: item.submittedAt,
    consent: { granted: true, scope: "community-knowledge", grantedAt: consent.grantedAt },
    ...(evidence.length ? { evidence } : {}),
  };
}

/**
 * Deterministic release gate. A human/independent reviewer must still make the
 * decision; a high score alone never approves a contribution.
 */
export function evaluateSharedLearningContribution(
  contribution: SharedLearningContribution,
  evaluation: SharedLearningEvaluation,
): SharedLearningEvaluation {
  const validated = validateSharedLearningContribution(contribution);
  if (!["approved", "rejected", "needs-review"].includes(evaluation.decision) ||
      typeof evaluation.checksPassed !== "boolean" ||
      !Number.isFinite(evaluation.qualityScore) ||
      evaluation.qualityScore < 0 || evaluation.qualityScore > 1 ||
      !Number.isFinite(evaluation.reviewedAt) ||
      !Array.isArray(evaluation.reasons) ||
      evaluation.reasons.some((reason) => typeof reason !== "string" || reason.length > 1_000)) {
    throw new Error("Shared learning evaluation contains invalid fields.");
  }
  const verifiedEvidence = (validated.evidence ?? []).filter((entry) => entry.verified).length;
  const reasons = [...evaluation.reasons];
  let decision = evaluation.decision;
  if (decision === "approved" && (!evaluation.checksPassed || evaluation.qualityScore < 0.8 || verifiedEvidence === 0)) {
    decision = "needs-review";
    reasons.push("Approval requires passing checks, a quality score of at least 0.8, and verified evidence.");
  }
  return {
    decision,
    qualityScore: evaluation.qualityScore,
    checksPassed: evaluation.checksPassed,
    reviewedAt: evaluation.reviewedAt,
    reasons,
  };
}

/** Convert only an approved contribution into a community knowledge entry. */
export function createSharedKnowledgeEntry(
  contribution: SharedLearningContribution,
  evaluation: SharedLearningEvaluation,
  entryId: string,
): SharedKnowledgeEntry {
  const validated = validateSharedLearningContribution(contribution);
  const reviewed = evaluateSharedLearningContribution(validated, evaluation);
  if (reviewed.decision !== "approved") {
    throw new Error("Only independently approved contributions can enter shared knowledge releases.");
  }
  if (!nonEmptyText(entryId, 128)) throw new Error("A stable knowledge entry ID is required.");
  return {
    version: 1,
    id: entryId,
    category: validated.category,
    title: validated.title,
    content: validated.content,
    sourceContributionId: validated.id,
    createdAt: reviewed.reviewedAt,
    revision: 1,
    evidence: (validated.evidence ?? [])
      .filter((item) => item.verified)
      .map(({ kind, reference }) => ({ kind, reference })),
  };
}

export function validateSharedKnowledgeRelease(value: unknown): SharedKnowledgeRelease {
  if (!value || typeof value !== "object") throw new Error("Knowledge release must be an object.");
  const item = value as Record<string, unknown>;
  if (item.schemaVersion !== 1 || !nonEmptyText(item.releaseId, 128) ||
      typeof item.createdAt !== "number" || !Number.isFinite(item.createdAt) ||
      !Array.isArray(item.entries) || item.entries.length > MAX_RELEASE_ENTRIES) {
    throw new Error("Knowledge release has an unsupported schema or invalid metadata.");
  }
  const ids = new Set<string>();
  const entries = item.entries.map((raw) => {
    if (!raw || typeof raw !== "object") throw new Error("Knowledge entry is invalid.");
    const entry = raw as Record<string, unknown>;
    if (entry.version !== 1 || !nonEmptyText(entry.id, 128) || ids.has(entry.id) ||
        !CATEGORIES.has(entry.category as SharedLearningCategory) ||
        !nonEmptyText(entry.title, MAX_TITLE) || !nonEmptyText(entry.content, MAX_CONTENT) ||
        !nonEmptyText(entry.sourceContributionId, 128) ||
        typeof entry.createdAt !== "number" || !Number.isFinite(entry.createdAt) ||
        entry.revision !== 1 || !Array.isArray(entry.evidence) || entry.evidence.length > MAX_EVIDENCE) {
      throw new Error("Knowledge entry contains invalid fields or a duplicate ID.");
    }
    ids.add(entry.id);
    const evidence = entry.evidence.map((rawEvidence) => {
      if (!rawEvidence || typeof rawEvidence !== "object") throw new Error("Knowledge evidence is invalid.");
      const proof = rawEvidence as Record<string, unknown>;
      if (!EVIDENCE_KINDS.has(proof.kind as SharedLearningEvidenceKind) ||
          !nonEmptyText(proof.reference, 1_024)) throw new Error("Knowledge evidence contains invalid fields.");
      return { kind: proof.kind as SharedLearningEvidenceKind, reference: proof.reference };
    });
    const inspection = inspectSharedLearningContent([entry.title, entry.content, ...evidence.map((proof) => proof.reference)].join("\n"));
    if (!inspection.safeToQueue) throw new Error("Knowledge entry contains data that cannot be published.");
    return {
      version: 1 as const,
      id: entry.id,
      category: entry.category as SharedLearningCategory,
      title: entry.title.trim(),
      content: entry.content.trim(),
      sourceContributionId: entry.sourceContributionId,
      createdAt: entry.createdAt,
      revision: 1 as const,
      evidence,
    };
  });
  return { schemaVersion: 1, releaseId: item.releaseId, createdAt: item.createdAt, entries };
}
