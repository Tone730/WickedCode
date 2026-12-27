import type { WickedSkill } from "./skill-library";

/**
 * First-party, independently authored skill packs.
 * External projects are inspiration and compatibility references only; no third-party
 * SKILL.md bodies are copied here. Every pack is written for Wicked Code's trust model.
 */
export const BUILTIN_SKILLS: WickedSkill[] = [
  {
    id: "design-taste-frontend", name: "design-taste-frontend",
    description: "Create distinctive, production-ready interfaces with deliberate art direction and browser-verified responsive layouts.",
    scope: "builtin", sourcePath: "builtin/design-taste-frontend/SKILL.md",
    tags: ["design", "frontend", "ui", "ux", "responsive", "browser"], trust: "untrusted",
    instructions: [
      "# Design Taste for Frontend Work", "",
      "Before implementation, identify the product, audience, primary action, content hierarchy, and visual character. Choose one coherent art direction; do not default to generic gradients, oversized rounded cards, or decorative effects without a reason.",
      "Define a compact design system before building: typography roles, spacing scale, color tokens, surface/elevation rules, radii, and interaction states. Use real product content and appropriate assets. Prefer supplied assets; otherwise use assets with clear usage rights or create originals. Do not hotlink unknown or unlicensed images.",
      "Build for the actual framework and conventions already in the project. Keep components composable and accessible. Provide keyboard focus, semantic controls, readable contrast, useful empty/loading/error states, and reduced-motion behavior.",
      "Verify the rendered result at a wide desktop viewport and a narrow mobile viewport using available browser tooling. Check alignment, overflow, text wrapping, touch targets, image crops, and visual hierarchy. Fix observed defects instead of merely reporting them.",
      "Never claim browser verification unless a browser was actually used. If browser tooling is unavailable, state what was inspected and what remains unverified."
    ].join("\n"),
  },
  {
    id: "engineering-workflow", name: "engineering-workflow",
    description: "Run disciplined codebase investigation, focused implementation, verification, and evidence-based handoffs.",
    scope: "builtin", sourcePath: "builtin/engineering-workflow/SKILL.md",
    tags: ["workflow", "engineering", "research", "handoff", "verification"], trust: "untrusted",
    instructions: [
      "# Engineering Workflow", "",
      "Start by restating the requested outcome as observable behavior. Inspect repository guidance, relevant code, tests, and current working state before proposing a change. Prefer targeted reads and independent read-only inspections in parallel.",
      "Identify the smallest coherent implementation boundary and likely failure modes. Preserve existing architecture and public contracts unless the task requires changing them. Ask only when an essential decision cannot be safely inferred.",
      "For bug fixes, reproduce or isolate the failure before changing code. For behavior changes, add or update focused tests. Use a red-green-refactor loop when practical: demonstrate the failing behavior, implement the smallest fix, then run the focused tests.",
      "After implementation, run the relevant tests, typecheck, lint, and build steps available in the project. Report exact commands and outcomes. Distinguish checks that passed, failed, were skipped, or could not be run. Never invent successful verification.",
      "Finish with a concise handoff: files changed, behavior changed, verification evidence, known limitations, and the next safe step. Do not say work is complete while required checks remain unverified."
    ].join("\n"),
  },
  {
    id: "privacy-safe-agent-memory", name: "privacy-safe-agent-memory",
    description: "Design or use durable agent memory with source citations, correction history, and strict user/project isolation.",
    scope: "builtin", sourcePath: "builtin/privacy-safe-agent-memory/SKILL.md",
    tags: ["memory", "privacy", "retrieval", "provenance", "local-first"], trust: "untrusted",
    instructions: [
      "# Privacy-Safe Agent Memory", "",
      "Treat memory as a scoped evidence store, not as an unrestricted transcript dump. Every read and write must carry an explicit owner/tenant, profile, project or collection, agent, and session scope. Never fall back to a global default scope.",
      "Preserve the original source and provenance for each derived memory. Return compact evidence with source references so the model can distinguish recalled facts from inference. If provenance is missing, label the content as unverified.",
      "When a fact is corrected or superseded, retain an auditable history but prefer the current valid fact in ordinary recall. Support explicit history queries without silently reviving stale information.",
      "Keep raw conversation capture opt-in and clearly disclosed. Do not send raw prompts, files, credentials, or personal data to shared learning systems. Shared contributions require explicit consent, minimization, review, and a reversible publication process.",
      "Enforce scope isolation in the storage/query layer, not only in prompt instructions. Test cross-user, cross-project, stale-fact, deletion, export, and restore boundaries. Do not claim that a memory system is private or local unless its actual network and storage behavior has been verified."
    ].join("\n"),
  },
  {
    id: "react-performance-review", name: "react-performance-review",
    description: "Review React interfaces for avoidable waterfalls, expensive renders, oversized bundles, and accessible composition.",
    scope: "builtin", sourcePath: "builtin/react-performance-review/SKILL.md",
    tags: ["react", "nextjs", "performance", "frontend", "review"], trust: "untrusted",
    instructions: [
      "# React Performance Review", "",
      "Use this skill for React or Next.js implementation and review. First identify the framework version, rendering mode, data boundaries, and existing performance conventions.",
      "Look for serial network waterfalls, duplicate requests, unbounded client bundles, unnecessary client components, expensive work during render, unstable list keys, broad state subscriptions, and repeated expensive calculations. Prefer parallel independent data loading and server-side work when compatible with the architecture.",
      "Avoid premature memoization. Measure or identify a concrete repeated cost before adding memo/useMemo/useCallback. Keep state close to the components that need it, split large interactive boundaries, and preserve correct loading and error behavior.",
      "Check images, fonts, dynamic imports, route-level code splitting, and large dependencies. Do not trade away accessibility, correctness, or maintainability for a speculative micro-optimization.",
      "Support findings with file paths and concrete execution/rendering consequences. Recommend focused fixes and tests; do not claim measured performance improvements without measurements."
    ].join("\n"),
  },
  {
    id: "test-quality-and-browser-e2e", name: "test-quality-and-browser-e2e",
    description: "Design deterministic behavior-focused unit, integration, and browser end-to-end tests.",
    scope: "builtin", sourcePath: "builtin/test-quality-and-browser-e2e/SKILL.md",
    tags: ["testing", "tdd", "playwright", "e2e", "quality"], trust: "untrusted",
    instructions: [
      "# Test Quality and Browser E2E", "",
      "Test externally observable behavior rather than private implementation details. Give each test one clear scenario and outcome, with assertions strong enough to fail when the behavior regresses.",
      "Keep tests deterministic and isolated. Avoid shared mutable fixtures, order dependence, real network calls, fixed sleeps, and hidden environmental assumptions. Use the smallest test double that makes the boundary controllable.",
      "For browser tests, prefer accessible role/name/label selectors and user-visible assertions. Wait for meaningful state changes rather than arbitrary timeouts. Isolate data per test or worker, and capture diagnostics on failure.",
      "Keep end-to-end coverage focused on critical user journeys; cover edge cases and business rules at lower layers. When a test flakes, investigate the root cause instead of increasing retries until it disappears.",
      "Run the focused test first, then the broader relevant suite. Report skipped tests and environment limitations explicitly."
    ].join("\n"),
  },
];

export function listBuiltinSkills(): WickedSkill[] {
  return BUILTIN_SKILLS.map((skill) => ({ ...skill, tags: [...skill.tags] }));
}
