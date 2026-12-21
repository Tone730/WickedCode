import {
  createHash,
  createPrivateKey,
  createPublicKey,
  sign as signBytes,
  timingSafeEqual,
  verify as verifyBytes,
} from "node:crypto";
import {
  validateSharedKnowledgeRelease,
  type SharedKnowledgeRelease,
} from "./shared-learning";

export interface SignedSharedKnowledgeRelease {
  formatVersion: 1;
  algorithm: "Ed25519";
  keyId: string;
  payloadSha256: string;
  signature: string;
  release: SharedKnowledgeRelease;
}

export interface VerifiedSharedKnowledgeRelease {
  release: SharedKnowledgeRelease;
  keyId: string;
  payloadSha256: string;
}

/** Canonical JSON prevents object-key order from changing signed bytes. */
export function canonicalizeSharedLearningValue(value: unknown): string {
  const visit = (item: unknown): unknown => {
    if (item === null || typeof item === "string" || typeof item === "boolean") return item;
    if (typeof item === "number") {
      if (!Number.isFinite(item)) throw new Error("Signed release contains a non-finite number.");
      return item;
    }
    if (Array.isArray(item)) return item.map(visit);
    if (!item || typeof item !== "object" || Object.getPrototypeOf(item) !== Object.prototype) {
      throw new Error("Signed release contains an unsupported value.");
    }
    const output: Record<string, unknown> = {};
    for (const key of Object.keys(item as Record<string, unknown>).sort()) {
      const child = (item as Record<string, unknown>)[key];
      if (child === undefined) throw new Error("Signed release contains an undefined value.");
      output[key] = visit(child);
    }
    return output;
  };
  return JSON.stringify(visit(value));
}

function digest(payload: string): string {
  return createHash("sha256").update(payload, "utf8").digest("hex");
}

/**
 * Sign a release using an offline publisher-held Ed25519 private key.
 * Private keys must never be shipped in the app or stored in a client installation.
 */
export function signSharedKnowledgeRelease(
  value: unknown,
  keyId: string,
  privateKeyPem: string,
): SignedSharedKnowledgeRelease {
  if (typeof keyId !== "string" || !keyId.trim() || keyId.length > 128) {
    throw new Error("A stable trusted publisher key ID is required.");
  }
  if (typeof privateKeyPem !== "string" || !privateKeyPem.includes("PRIVATE KEY")) {
    throw new Error("A publisher Ed25519 private key is required.");
  }
  const release = validateSharedKnowledgeRelease(value);
  const canonicalPayload = canonicalizeSharedLearningValue(release);
  const payloadSha256 = digest(canonicalPayload);
  const signature = signBytes(null, Buffer.from(canonicalPayload, "utf8"), createPrivateKey(privateKeyPem));
  return {
    formatVersion: 1,
    algorithm: "Ed25519",
    keyId,
    payloadSha256,
    signature: signature.toString("base64"),
    release,
  };
}

/** Verify publisher trust, payload integrity, schema, and Ed25519 signature before import. */
export function verifySignedSharedKnowledgeRelease(
  value: unknown,
  trustedPublisherKeys: Readonly<Record<string, string>>,
): VerifiedSharedKnowledgeRelease {
  if (!value || typeof value !== "object") throw new Error("Signed knowledge release must be an object.");
  const envelope = value as Record<string, unknown>;
  if (envelope.formatVersion !== 1 || envelope.algorithm !== "Ed25519" ||
      typeof envelope.keyId !== "string" || !envelope.keyId.trim() || envelope.keyId.length > 128 ||
      typeof envelope.payloadSha256 !== "string" || !/^[a-f0-9]{64}$/.test(envelope.payloadSha256) ||
      typeof envelope.signature !== "string" || envelope.signature.length > 2_048 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(envelope.signature)) {
    throw new Error("Signed knowledge release envelope is invalid or unsupported.");
  }
  const publicKeyPem = trustedPublisherKeys[envelope.keyId];
  if (typeof publicKeyPem !== "string" || !publicKeyPem.includes("PUBLIC KEY")) {
    throw new Error("Knowledge release was signed by an unknown publisher key.");
  }
  const release = validateSharedKnowledgeRelease(envelope.release);
  const canonicalPayload = canonicalizeSharedLearningValue(release);
  const actualDigest = digest(canonicalPayload);
  const expectedBytes = Buffer.from(envelope.payloadSha256, "hex");
  const actualBytes = Buffer.from(actualDigest, "hex");
  if (!timingSafeEqual(expectedBytes, actualBytes)) {
    throw new Error("Knowledge release SHA-256 integrity check failed.");
  }
  const signature = Buffer.from(envelope.signature, "base64");
  if (!signature.length || !verifyBytes(
    null,
    Buffer.from(canonicalPayload, "utf8"),
    createPublicKey(publicKeyPem),
    signature,
  )) {
    throw new Error("Knowledge release publisher signature is invalid.");
  }
  return { release, keyId: envelope.keyId, payloadSha256: actualDigest };
}
