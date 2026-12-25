/** Immutable identity expectations for the GGUF inference bases used by student training. */
export interface StudentBaseModelMetadata {
  architecture: string;
  name: string;
}

export interface StudentBaseModelIdentity {
  catalogId: string;
  architecture: string;
  /** Normalized, stable identifying fragment from GGUF general.name metadata. */
  nameIncludes: string;
}

const IDENTITIES: readonly StudentBaseModelIdentity[] = [
  {
    catalogId: "qwen2.5-coder-1.5b-instruct",
    architecture: "qwen2",
    nameIncludes: "qwen2.5-coder-1.5b",
  },
];

export function getStudentBaseModelIdentity(catalogId: string): StudentBaseModelIdentity {
  const identity = IDENTITIES.find((entry) => entry.catalogId === catalogId);
  if (!identity) throw new Error("No verified GGUF inference base is registered for this training checkpoint.");
  return { ...identity };
}

/** Fail closed when a GGUF file is valid but belongs to a different model family or variant. */
export function assertStudentBaseModelIdentity(
  metadata: StudentBaseModelMetadata,
  expected: StudentBaseModelIdentity,
): void {
  if (!metadata || typeof metadata.architecture !== "string" ||
      typeof metadata.name !== "string" ||
      metadata.architecture !== expected.architecture ||
      !metadata.name.toLowerCase().includes(expected.nameIncludes)) {
    throw new Error("GGUF inference base metadata does not match the selected training checkpoint identity.");
  }
}
