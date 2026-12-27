export type PromptSectionKind =
  | "platform-safety"
  | "system-unattributed"
  | "provider-protocol"
  | "agent-role"
  | "project-instructions"
  | "run-context"
  | "user-request"
  | "tool-policy";

export type PromptSectionInput = {
  id: string;
  kind: PromptSectionKind;
  title: string;
  content: string;
  enabled?: boolean;
  sourcePath?: string;
};

export type PromptInspectionSection = {
  id: string;
  kind: PromptSectionKind;
  title: string;
  sourcePath?: string;
  trust: "application-controlled" | "provider-controlled" | "project-controlled" | "user-controlled" | "host-enforced" | "unattributed";
  includedInPrompt: boolean;
  excludedReason?: "disabled" | "empty" | "enforced-outside-prompt";
  characterCount: number;
  estimatedTokens: number;
  preview: string;
  redactedValues: number;
};

export type PromptInspection = {
  sections: PromptInspectionSection[];
  promptPreview: string;
  sectionCount: number;
  includedSectionCount: number;
  totalCharacters: number;
  includedCharacters: number;
  estimatedTokens: number;
  redactedValues: number;
  tokenEstimateNote: string;
};

const ORDER: readonly PromptSectionKind[] = [
  "platform-safety",
  "system-unattributed",
  "provider-protocol",
  "agent-role",
  "project-instructions",
  "run-context",
  "user-request",
  "tool-policy",
];

const MAX_SECTIONS = 64;
const MAX_SECTION_CHARS = 32_000;
const MAX_TOTAL_CHARS = 128_000;
const ID_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,95}$/;

function trustFor(kind: PromptSectionKind): PromptInspectionSection["trust"] {
  switch (kind) {
    case "platform-safety":
    case "agent-role":
      return "application-controlled";
    case "provider-protocol":
      return "provider-controlled";
    case "system-unattributed":
      return "unattributed";
    case "project-instructions":
      return "project-controlled";
    case "run-context":
    case "user-request":
      return "user-controlled";
    case "tool-policy":
      return "host-enforced";
  }
}

function redactPreview(value: string): { preview: string; redactedValues: number } {
  let preview = value;
  let redactedValues = 0;

  const replace = (pattern: RegExp, replacement: string) => {
    preview = preview.replace(pattern, (...args: unknown[]) => {
      redactedValues += 1;
      const matched = String(args[0]);
      if (replacement === "bearer") {
        const prefix = matched.match(/^Bearer\s+/i)?.[0] ?? "Bearer ";
        return `${prefix}[REDACTED]`;
      }
      if (replacement === "assignment") {
        const prefix = matched.match(/^([^:=]+\s*[:=]\s*)/)?.[0] ?? "";
        return `${prefix}[REDACTED]`;
      }
      return "[REDACTED]";
    });
  };

  // This is display-only redaction. The inspector never rewrites or dispatches the actual model prompt.
  replace(/\bBearer\s+[A-Za-z0-9._~+/-]{8,}/gi, "bearer");
  replace(/\b(?:api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|password|passwd|secret)\s*[:=]\s*["']?[^\s"'\x60,;]{8,}["']?/gi, "assignment");
  replace(/\bgh[pousr]_[A-Za-z0-9]{20,}\b/g, "token");
  replace(/\bAKIA[0-9A-Z]{16}\b/g, "token");
  replace(/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----[\s\S]*?-----END (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g, "private-key");

  return { preview, redactedValues };
}

/**
 * Builds a safe, inspectable preview of prompt assembly.
 *
 * The result contains redacted display text only; it is not a replacement for
 * the host's real prompt builder, provider protocol, or permission enforcement.
 * Tool policy is intentionally shown as host-enforced metadata, not prompt text.
 */
export function inspectPromptPipeline(input: readonly PromptSectionInput[], options: { preserveInputOrder?: boolean } = {}): PromptInspection {
  if (!Array.isArray(input) || input.length > MAX_SECTIONS) {
    throw new Error(`Prompt inspection accepts at most ${MAX_SECTIONS} sections.`);
  }

  const ids = new Set<string>();
  let totalCharacters = 0;
  const normalized = input.map((section, index) => {
    if (!section || typeof section !== "object") throw new Error("Prompt section must be an object.");
    if (typeof section.id !== "string" || !ID_PATTERN.test(section.id)) throw new Error("Prompt section ID is invalid.");
    if (ids.has(section.id)) throw new Error("Prompt section IDs must be unique.");
    ids.add(section.id);
    if (!ORDER.includes(section.kind)) throw new Error("Prompt section kind is unsupported.");
    if (typeof section.title !== "string" || !section.title.trim() || section.title.length > 120) {
      throw new Error("Prompt section title must be 1 to 120 characters.");
    }
    if (typeof section.content !== "string" || section.content.length > MAX_SECTION_CHARS) {
      throw new Error(`Prompt section content must not exceed ${MAX_SECTION_CHARS} characters.`);
    }
    totalCharacters += section.content.length;
    if (totalCharacters > MAX_TOTAL_CHARS) throw new Error(`Prompt inspection exceeds ${MAX_TOTAL_CHARS} characters.`);
    if (section.sourcePath !== undefined && (typeof section.sourcePath !== "string" || section.sourcePath.length > 512)) {
      throw new Error("Prompt source path is invalid.");
    }

    const { preview, redactedValues } = redactPreview(section.content);
    const enabled = section.enabled !== false;
    const includedInPrompt = enabled && section.kind !== "tool-policy" && Boolean(section.content.trim());
    const excludedReason = !enabled
      ? "disabled"
      : section.kind === "tool-policy"
        ? "enforced-outside-prompt"
        : !section.content.trim()
          ? "empty"
          : undefined;

    return {
      index,
      order: ORDER.indexOf(section.kind),
      result: {
        id: section.id,
        kind: section.kind,
        title: section.title.trim(),
        ...(section.sourcePath === undefined ? {} : { sourcePath: section.sourcePath }),
        trust: trustFor(section.kind),
        includedInPrompt,
        ...(excludedReason ? { excludedReason } : {}),
        characterCount: section.content.length,
        estimatedTokens: Math.ceil(section.content.length / 4),
        preview,
        redactedValues,
      } satisfies PromptInspectionSection,
    };
  });

  const sections = normalized
    .sort((a, b) => options.preserveInputOrder ? a.index - b.index : a.order - b.order || a.index - b.index)
    .map((entry) => entry.result);
  const included = sections.filter((section) => section.includedInPrompt);
  const includedCharacters = included.reduce((sum, section) => sum + section.characterCount, 0);

  return {
    sections,
    promptPreview: included.map((section) => section.preview).join("\n\n"),
    sectionCount: sections.length,
    includedSectionCount: included.length,
    totalCharacters,
    includedCharacters,
    estimatedTokens: Math.ceil(includedCharacters / 4),
    redactedValues: sections.reduce((sum, section) => sum + section.redactedValues, 0),
    tokenEstimateNote: "Approximate only (characters divided by four); actual token counts depend on the selected provider and tokenizer.",
  };
}
