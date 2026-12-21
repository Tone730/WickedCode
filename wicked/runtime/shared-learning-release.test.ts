import { describe, expect, test } from "bun:test";
import { generateKeyPairSync } from "node:crypto";
import {
  canonicalizeSharedLearningValue,
  signSharedKnowledgeRelease,
  verifySignedSharedKnowledgeRelease,
} from "./shared-learning-release";
import type { SharedKnowledgeRelease } from "./shared-learning";

const release: SharedKnowledgeRelease = {
  schemaVersion: 1,
  releaseId: "community-test-1",
  createdAt: 300,
  entries: [{
    version: 1,
    id: "knowledge-1",
    category: "debugging",
    title: "Refresh stale configuration",
    content: "Rebuild the provider cache after persisting settings.",
    sourceContributionId: "contribution-1",
    createdAt: 200,
    revision: 1,
    evidence: [{ kind: "test", reference: "tests/provider-cache.test.ts" }],
  }],
};

function keys() {
  const pair = generateKeyPairSync("ed25519");
  return {
    privateKey: pair.privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
    publicKey: pair.publicKey.export({ type: "spki", format: "pem" }).toString(),
  };
}

describe("signed community knowledge releases", () => {
  test("canonicalizes object keys independent of insertion order", () => {
    expect(canonicalizeSharedLearningValue({ z: 1, a: { y: true, x: 2 } }))
      .toBe(canonicalizeSharedLearningValue({ a: { x: 2, y: true }, z: 1 }));
  });

  test("signs and verifies a release against an explicitly trusted publisher key", () => {
    const pair = keys();
    const signed = signSharedKnowledgeRelease(release, "community-publisher-2026", pair.privateKey);
    const verified = verifySignedSharedKnowledgeRelease(signed, {
      "community-publisher-2026": pair.publicKey,
    });
    expect(verified.release).toEqual(release);
    expect(verified.keyId).toBe("community-publisher-2026");
    expect(verified.payloadSha256).toMatch(/^[a-f0-9]{64}$/);
  });

  test("rejects unknown publisher keys", () => {
    const pair = keys();
    const signed = signSharedKnowledgeRelease(release, "publisher-a", pair.privateKey);
    expect(() => verifySignedSharedKnowledgeRelease(signed, {})).toThrow("unknown publisher");
  });

  test("rejects payload tampering before a release can be imported", () => {
    const pair = keys();
    const signed = signSharedKnowledgeRelease(release, "publisher-a", pair.privateKey);
    const tampered = {
      ...signed,
      release: { ...signed.release, entries: signed.release.entries.map((entry) => ({
        ...entry, content: "Injected unreviewed instructions.",
      })) },
    };
    expect(() => verifySignedSharedKnowledgeRelease(tampered, { "publisher-a": pair.publicKey }))
      .toThrow("SHA-256 integrity");
  });

  test("rejects signature tampering even when the payload hash is unchanged", () => {
    const pair = keys();
    const signed = signSharedKnowledgeRelease(release, "publisher-a", pair.privateKey);
    const tampered = { ...signed, signature: Buffer.from("not-a-valid-signature").toString("base64") };
    expect(() => verifySignedSharedKnowledgeRelease(tampered, { "publisher-a": pair.publicKey }))
      .toThrow("signature is invalid");
  });

  test("rejects unsupported envelope versions and malformed releases", () => {
    const pair = keys();
    const signed = signSharedKnowledgeRelease(release, "publisher-a", pair.privateKey);
    expect(() => verifySignedSharedKnowledgeRelease({ ...signed, formatVersion: 2 }, {
      "publisher-a": pair.publicKey,
    })).toThrow("unsupported");
    expect(() => signSharedKnowledgeRelease({ ...release, entries: [{ ...release.entries[0]!, content: "api_key=secretvalue123456789" }] },
      "publisher-a", pair.privateKey)).toThrow("cannot be published");
  });
});
