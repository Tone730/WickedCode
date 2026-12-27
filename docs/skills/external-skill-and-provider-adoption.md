# External skill and provider adoption review

Reviewed: 2026-12-27

This is an adoption map, not a claim that upstream source files have been copied. Wicked Code's first-party built-ins are independently authored. Imported skill documents remain untrusted prompt guidance and never grant tools, permissions, network access, or approval.

## Reviewed requests

| Source | What it contributes | Wicked Code decision |
|---|---|---|
| [Fable Agent](https://github.com/vspcoderz/fable) | Modular agent operating rules, explicit modes, task decomposition, skill trigger registry, taste profile, verification discipline, and a catalog of TDD/review/debug/research/spec/handoff workflows. | Adopt the concepts in first-party `engineering-workflow` and `test-quality-and-browser-e2e` skills and the existing role/worker/task-plan systems. The repository metadata currently exposes no license, so do not copy its prompts, skill bodies, or code without license clarification. |
| [Taste Skill](https://www.tasteskill.dev/) / [Leonxlnx/taste-skill](https://github.com/Leonxlnx/taste-skill) | Art direction, design-system selection, curated imagery, responsive browser checks, and specialist brand/type/space/photography subskills. | Adopt a first-party `design-taste-frontend` baseline. Next candidates: brand-mark, typography, photographic direction, copywriting, and image-generation reference-board skills. Upstream repository is MIT; if source files are imported later, preserve its LICENSE and notices and pin a reviewed revision. |
| [CommandCodeAI/pi-commandcode-provider](https://github.com/CommandCodeAI/pi-commandcode-provider) | Official Pi provider; live model catalog and per-family API routing. | Provider integration, not a skill. Candidate optional Command Code provider using OpenCode's native provider/integration registry, dynamic catalog refresh, model-specific route selection, thinking-level/capability metadata, cost/quota reporting, and optional ZDR. Requires a Command Code API credential and an eligible paid/API plan; not keyless. |
| [Observert/pi-command-code](https://github.com/Observert/pi-command-code) | More feature-rich community provider implementation: live model capabilities, route-specific endpoints, cache/offline catalog, diagnostics, quota, rates, endpoint overrides, ZDR filtering. | Same Command Code provider family as the official repository, not a separate provider to install beside it. Use as a feature checklist and compare implementation/licensing before adapting. Avoid duplicate model IDs or competing auth stores. |
| [Severian](https://github.com/Sahil-SS9/Severian) | Local-first long-term memory, provenance-backed recall, tenant/profile/collection/agent/session scoping, corrections/history, hybrid search, background derivation, MCP tools, export/erase/audit. | Candidate optional memory backend through the existing MCP lifecycle. Require explicit tenant/profile binding, per-project/session scoping, consent for capture, source citations, correction/deletion support, and no cross-user recall. Do not bundle its Python/PostgreSQL stack into the desktop app by default. MIT license; retain notices if code is ever adapted. |

## Additional high-value skill sources

| Source | Candidate skills | Why it fits |
|---|---|---|
| [Anthropic Agent Skills](https://github.com/anthropics/skills) | frontend-design, webapp-testing, mcp-builder, skill-creator, document skills (PDF/DOCX/PPTX/XLSX), brand-guidelines, algorithmic-art | Broad skill patterns for software, creative work, MCP, and document workflows. Upstream states many skills are Apache-2.0; check each directory and THIRD_PARTY_NOTICES before importing. |
| [Vercel Agent Skills](https://github.com/vercel-labs/agent-skills) | react-best-practices, composition-patterns, react-native-skills, web-design-guidelines, writing-guidelines, vercel-optimize | Practical frontend performance, architecture, accessibility, and UI quality. Keep Vercel-specific deployment skills optional. |
| [danielteles/awesome-agent-skills](https://github.com/danielteles/awesome-agent-skills) | core-typescript, architecture-and-design, test-quality, e2e-testing, frontend-code-review, i18n | Model-agnostic TypeScript and frontend engineering coverage; good candidates for further license and duplication review. |

## First-party packs added

- `design-taste-frontend`: art direction, design tokens, accessible states, asset rights, desktop/mobile browser verification.
- `engineering-workflow`: codebase investigation, focused TDD, verification evidence, honest handoffs.
- `privacy-safe-agent-memory`: explicit scope, provenance, corrections, consent, and cross-tenant isolation.
- `react-performance-review`: waterfall/bundle/render review without speculative memoization.
- `test-quality-and-browser-e2e`: deterministic tests, accessible browser selectors, state-based waits, flake triage.

These are loaded as built-in skills and remain user-selectable through the active-skill controls. Their text is marked untrusted by the existing skill context boundary.

## Follow-up implementation order

1. Add a skill-source browser/import workflow that shows repository, revision, license, files, and permission/safety review before import; never run imported scripts automatically.
2. Add more first-party design and creative packs (typography, brand systems, image direction, video/media pipeline) with local tooling checks.
3. Implement Command Code as an optional provider adapter with live catalog cache, route-by-model, capabilities, rate/usage metadata, and explicit credential setup.
4. Add Severian as an optional, user-configured MCP memory backend. Reuse Wicked Code's existing MCP approval and lifecycle; require explicit tenant/profile configuration and verify isolation before enabling recall.
5. Add skill quality gates: frontmatter validation, size/depth limits, provenance/license records, dependency-cycle checks, prompt-injection review, and deterministic tests.

## Safety and licensing policy

- Never bulk-copy a repository without checking its license and required notices.
- Fable currently has no license declared in the repository metadata; treat its content as all-rights-reserved until clarified.
- Keep third-party skills isolated and attributed. Prefer original first-party guidance where licensing is unclear.
- Skills are untrusted instructions only. Tool access remains governed by the host's permission and approval systems.
- MCP servers require explicit trust, time-bounded connection approval, allowlisted tools, and revocation.
- External providers require explicit credentials and disclose billing, quota, data-retention, and model-routing behavior.

## Additional discovery sources reviewed

These are discovery indexes, not automatically trusted installation sources. Their listed skill repositories still need per-repository license, revision, script, and safety review.

| Index / collection | Useful coverage | Wicked Code follow-up |
|---|---|---|
| [MySkills.tools](https://www.myskills.tools/) | Broad skill directory spanning software development, video creation, image generation, game development, and workflow categories. | Use as a discovery feed candidate; pin individual upstream Git revisions and validate each package rather than trusting directory scan badges. |
| [awesome-agent-skills (uhub)](https://github.com/uhub/awesome-agent-skills) | Game-development packs for Godot, Unity, Unreal, Bevy, Phaser, three.js, Roblox and more. | Prioritize engine-specific packs after detecting the active game engine and version. |
| [Awesome Agent Skills (Sandy4321)](https://github.com/Sandy4321/awesome-agent-skills-july2026) | Official and community skills from OpenAI, Google, Stripe, Cloudflare, Netlify, Trail of Bits, Sentry, Expo, Hugging Face, and Figma. | Review official vendor skills first for APIs, deployment, image generation, docs, and CI. Confirm upstream path/license before import. |
| [awesome-skills](https://github.com/ningzimu/awesome-skills) | Meta-skill discovery, context engineering, media generation, design, spec-driven development, and skill conversion tools. | Consider a controlled "discover skill from docs/repo" workflow; never execute imported scripts by default. |
| [Awesome Creative Dev Tools](https://github.com/arenagroove/awesome-creative-dev-tools) | Creative coding, video/audio workstations, image/video generation, animation, and visual production. | Strong source for optional media workflows and local render tools; review external API costs and local dependencies. |
| [AgentMatter](https://www.agentmatter.net/skills) | Catalog with skill categories and resource metadata for development, testing, security, images, multimedia, and docs. | Potential discovery provider if it offers stable machine-readable metadata; do not scrape/install without validating terms and provenance. |

## Expanded first-party packs

The built-in library now also includes:
- `game-development-workflow`: engine/version detection, playable acceptance criteria, safe scene/project edits, runtime playtesting, profiling, and authorized security boundaries.
- `image-generation-art-direction`: asset briefs, visual consistency, reference handling, rights-conscious art direction, and output QA.
- `video-production-workflow`: storyboards, aspect ratio/export settings, captions, audio, non-destructive editing, and render review.
- `api-integration-engineering`: current provider documentation, schema validation, secrets, bounded retries, MCP trust, and integration tests.

These are first-party workflows, not copied upstream skill bodies. The service keeps all skill instructions marked untrusted.
