import { describe, expect, test } from "bun:test";
import {
  createSharedKnowledgeEntry,
  evaluateSharedLearningContribution,
  inspectSharedLearningContent,
  validateSharedKnowledgeRelease,
  validateSharedLearningContribution,
  type SharedLearningContribution,
} from "./shared-learning";

const contribution: SharedLearningContribution = {
  version: 1,
  id: "contribution-1",
  origin: { harnessId: "wicked-code", appVersion: "0.1.0" },
  category: "debugging",
  title: "Fix stale cache after configuration changes",
  content: "Invalidate the cached provider configuration after a successful settings update, then rebuild the provider list.",
  submittedAt: 100,
  consent: { granted: true, scope: "community-knowledge", grantedAt: 100 },
  evidence: [{ kind: "test", reference: "tests/provider-cache.test.ts", verified: true }],
};

describe("cross-harness shared learning", () => {
  test("requires explicit community-learning consent", () => {
    expect(() => validateSharedLearningContribution({
      ...contribution,
      consent: { granted: false, scope: "community-knowledge", grantedAt: 100 },
    })).toThrow("consent");
  });

  test("rejects common secrets and personal contact details before queueing", () => {
    expect(inspectSharedLearningContent("Contact admin@example.com")).toEqual({
      safeToQueue: false,
      findings: ["email-address"],
    });
    expect(inspectSharedLearningContent("token=ghp_123456789012345678901234567890")).toMatchObject({
      safeToQueue: false,
      findings: ["github-token"],
    });
    expect(() => validateSharedLearningContribution({
      ...contribution,
      content: "Use api_key=supersecretvalue123456789",
    })).toThrow("removed");
  });

  test("screens evidence references and malformed evaluation decisions", () => {
    expect(() => validateSharedLearningContribution({
      ...contribution,
      evidence: [{ kind: "source", reference: "C:\\\\Users\\\\private\\\\project.ts", verified: true }],
    })).toThrow("removed");
    expect(() => evaluateSharedLearningContribution(contribution, {
      decision: "approved",
      qualityScore: 0.9,
      checksPassed: "yes" as unknown as boolean,
      reviewedAt: 200,
      reasons: [],
    })).toThrow("invalid fields");
  });

  test("validates and defensively clones accepted contributions", () => {
    const accepted = validateSharedLearningContribution(contribution);
    expect(accepted).toEqual(contribution);
    expect(accepted).not.toBe(contribution);
    expect(accepted.origin).not.toBe(contribution.origin);
  });

  test("does not approve on score alone or without verified evidence", () => {
    const noEvidence = { ...contribution, evidence: [{ kind: "test" as const, reference: "test", verified: false }] };
    const result = evaluateSharedLearningContribution(noEvidence, {
      decision: "approved",
      qualityScore: 0.99,
      checksPassed: true,
      reviewedAt: 200,
      reasons: [],
    });
    expect(result.decision).toBe("needs-review");
  });

  test("requires independent approval, passing checks, score, and verified evidence", () => {
    const evaluation = {
      decision: "approved" as const,
      qualityScore: 0.95,
      checksPassed: true,
      reviewedAt: 200,
      reasons: ["Reproduced and regression-tested."],
    };
    const entry = createSharedKnowledgeEntry(contribution, evaluation, "knowledge-1");
    expect(entry).toMatchObject({
      id: "knowledge-1",
      sourceContributionId: "contribution-1",
      category: "debugging",
      revision: 1,
    });
    expect(entry.evidence).toEqual([{ kind: "test", reference: "tests/provider-cache.test.ts" }]);
    expect(() => createSharedKnowledgeEntry(contribution, {
      ...evaluation,
      checksPassed: false,
    }, "knowledge-2")).toThrow("Only independently approved");
  });

  test("validates release manifests and rejects duplicate or unsafe entries", () => {
    const entry = createSharedKnowledgeEntry(contribution, {
      decision: "approved",
      qualityScore: 0.9,
      checksPassed: true,
      reviewedAt: 200,
      reasons: [],
    }, "knowledge-1");
    const release = validateSharedKnowledgeRelease({
      schemaVersion: 1,
      releaseId: "community-2026-12-21.1",
      createdAt: 300,
      entries: [entry],
    });
    expect(release.entries).toHaveLength(1);
    expect(() => validateSharedKnowledgeRelease({
      ...release,
      entries: [entry, entry],
    })).toThrow("duplicate");
    expect(() => validateSharedKnowledgeRelease({
      ...release,
      entries: [{ ...entry, content: "private_key=secretvalue1234567890" }],
    })).toThrow("cannot be published");
  });
});
