import type { BackgroundTeacherModel, BackgroundTeacherTopic } from "./autonomous-teacher-daemon";

/**
 * Built-in synthetic curriculum. Topics are role-targeted so every installed
 * teacher continuously develops in its specialty without needing user prompts.
 */
export const DEFAULT_BACKGROUND_TEACHER_CURRICULUM: readonly BackgroundTeacherTopic[] = [
  { id: "code-testing-pyramid", category: "coding-solution", title: "Practical test strategy", roles: ["code"], prompt: "Write a self-contained lesson on unit, integration, and end-to-end testing. Explain test boundaries, deterministic fixtures, and when each layer is appropriate. Include a small language-neutral example." },
  { id: "code-refactoring-safely", category: "coding-solution", title: "Safe incremental refactoring", roles: ["code"], prompt: "Teach a repeatable process for refactoring legacy code safely, including characterization tests, small changes, review checkpoints, and rollback." },
  { id: "code-api-design", category: "coding-solution", title: "Reliable API design", roles: ["code"], prompt: "Teach robust API design covering validation, error contracts, pagination, idempotency, versioning, and compatibility." },
  { id: "code-typescript-quality", category: "coding-solution", title: "TypeScript reliability patterns", roles: ["code"], prompt: "Teach practical TypeScript patterns for discriminated unions, runtime validation, safe async code, and avoiding unsound assertions." },
  { id: "code-python-quality", category: "coding-solution", title: "Python maintainability", roles: ["code"], prompt: "Teach maintainable Python engineering: typing, packaging, exceptions, tests, resource management, and dependency pinning." },
  { id: "code-rust-quality", category: "coding-solution", title: "Rust reliability", roles: ["code"], prompt: "Teach ownership-aware Rust design, Result handling, error context, traits, testing, and safe concurrency." },
  { id: "code-secure-defaults", category: "tooling", title: "Secure software defaults", roles: ["code"], prompt: "Teach secure-by-default application engineering: input validation, least privilege, secrets handling, dependency hygiene, and safe process execution." },
  { id: "debug-reproduction", category: "debugging", title: "Reproducible debugging", roles: ["code", "reasoning"], prompt: "Teach how to reduce a bug to a minimal reproducible case, separate symptoms from causes, and preserve evidence while debugging." },
  { id: "debug-race-conditions", category: "debugging", title: "Race conditions and concurrency", roles: ["code", "reasoning"], prompt: "Teach common race conditions, how to detect them, and robust synchronization and cancellation patterns." },
  { id: "debug-performance", category: "debugging", title: "Performance diagnosis", roles: ["code", "reasoning"], prompt: "Teach measurement-first performance diagnosis, profiling, bottleneck isolation, and avoiding premature optimization." },
  { id: "reasoning-assumptions", category: "model-evaluation", title: "Explicit assumptions", roles: ["reasoning"], prompt: "Teach a disciplined method for identifying assumptions, distinguishing evidence from inference, and communicating uncertainty." },
  { id: "reasoning-verification", category: "model-evaluation", title: "Independent verification", roles: ["reasoning"], prompt: "Teach independent verification of technical claims using tests, source evidence, and counterexamples. Explain how to avoid confirmation bias." },
  { id: "reasoning-decomposition", category: "workflow", title: "Complex task decomposition", roles: ["reasoning"], prompt: "Teach how to decompose broad software tasks into bounded work packages with dependencies, acceptance criteria, and integration checkpoints." },
  { id: "reasoning-evaluation", category: "model-evaluation", title: "Model answer evaluation", roles: ["reasoning"], prompt: "Teach a rubric for evaluating model answers for correctness, completeness, relevance, evidence, and calibration using held-out examples." },
  { id: "vision-ocr", category: "general", title: "OCR and document understanding", roles: ["vision"], prompt: "Teach multimodal model limitations and reliable OCR/document understanding, including layout, tables, confidence, and verification. Do not claim to inspect an image in this text-only lesson." },
  { id: "vision-ui", category: "workflow", title: "Visual UI understanding", roles: ["vision"], prompt: "Teach methods for interpreting UI screenshots, layout hierarchy, visual states, accessibility cues, and uncertainty. Include verification before acting." },
  { id: "vision-visual-regression", category: "tooling", title: "Visual regression testing", roles: ["vision", "code"], prompt: "Teach screenshot-based visual regression testing, stable capture conditions, tolerances, masking dynamic regions, and human review." },
  { id: "general-documentation", category: "documentation", title: "Useful technical documentation", roles: ["general", "code"], prompt: "Teach how to write concise, accurate technical documentation with prerequisites, tested commands, examples, limitations, and maintenance ownership." },
  { id: "general-tooling", category: "tooling", title: "Developer tool integration", roles: ["general", "code"], prompt: "Teach how to integrate developer tools safely, including capability discovery, least privilege, process isolation, version pinning, and clear failure modes." },
  { id: "general-release", category: "workflow", title: "Reliable release engineering", roles: ["general", "code", "reasoning"], prompt: "Teach a release checklist covering reproducible builds, checksums, signatures, SBOMs, staged rollout, telemetry privacy, and rollback." },
  { id: "general-knowledge-quality", category: "model-evaluation", title: "Knowledge base quality", roles: ["general", "reasoning"], prompt: "Teach how to curate a knowledge base with provenance, deduplication, freshness, contradiction handling, review, and expiry." },
  { id: "general-communication", category: "documentation", title: "Clear technical communication", roles: ["general"], prompt: "Teach how to communicate technical decisions with concise summaries, trade-offs, evidence, and explicit unresolved risks." },
];

export function curriculumForTeacher(
  topics: readonly BackgroundTeacherTopic[],
  teacher: Pick<BackgroundTeacherModel, "role">,
): BackgroundTeacherTopic[] {
  return topics.filter((topic) => !topic.roles?.length || topic.roles.includes(teacher.role));
}
