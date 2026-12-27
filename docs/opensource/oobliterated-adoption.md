# oobliterated feature research and adoption plan

Research date: 2026-12-26

## Project identity and source availability

[oobliterated](https://oobliterated.com/) presents itself as a desktop AI harness and an OpenCode-connected multi-provider workspace. Its public documentation and changelog were available for this review. No public source repository for the oobliterated application was located, so this document records documented behavior and design patterns; it does not claim access to its private implementation or authorize copying proprietary code.

Do not confuse this product with the unrelated OBLITERATUS research toolkit or with other projects using "abliterated" in model names.

## Documented capabilities worth learning from

| Capability | Publicly documented behavior | Wicked Code adoption direction |
|---|---|---|
| Multi-provider workspace | Connect Claude, Gemini, Codex, OpenCode providers, free hosted models, and local models in one app. | Preserve OpenCode's provider ecosystem; add a unified provider/account inventory and health state rather than hard-coding a second provider stack. |
| Lead + worker orchestration | A lead model plans a task, independent steps run on workers in parallel, then the lead reviews and combines results. | Promote Wicked Code's existing task-graph/scheduler foundation into real dispatch, bounded parallelism, shared task state, conflict checks, and a reviewer gate. |
| Per-step model routing | Route planning/review and difficult changes to stronger models; small edits and summaries to free/local models; private steps to local models. | Implement capability- and policy-aware routing per task step, not just a single model per conversation. |
| Per-model usage accounting | Usage is tracked per model; model availability and limits are independent. | Track provider, account, model, quota/reset window, latency, and cost separately. Never infer remaining quota where the provider does not expose it. |
| Limit/outage fallback | A model that is unavailable or rate-limited is removed from eligible workers; another connected model can take the step. | Add retry classification and fallback candidates. Preserve the failed attempt and never silently change providers for private or paid work without configured consent. |
| Shared run context | Models in one run share conversation state, project files/changes, and project instructions such as AGENTS.md. | Create a canonical run-context package with versioned summaries, file references, task artifacts, and project rules; enforce workspace boundaries for every worker. |
| Model comparison | Multiple models can answer the same difficult question for comparison. | Add an explicit fan-out/compare action with side-by-side results and a synthesis step; avoid automatic fan-out that unexpectedly spends credits. |
| Local-first privacy | Sign-ins, keys, project files, run history, and local model work stay on the user's machine; prompts go only to the selected provider. | Keep credentials in the OS-backed secret store, label the destination provider for every step, and make local-only routing a first-class policy. |
| Project rules | AGENTS.md is read at run start and shared with each model. | Reuse OpenCode instruction loading; show which rule files were applied and their source scope. |
| Workflow recovery | The changelog documents automatic retry when chats are interrupted or stop early. | Add bounded retry for transient transport/stream interruptions, idempotency checks for tool actions, and resumable task checkpoints. |
| Live task board | The changelog describes To Do, In Progress, Review, and Done lanes, with worker conversations and draggable/resizable panels. | Add a live orchestration board linked to actual task/worker state, with pause/cancel/retry and per-worker logs. |
| Prompt pipeline | The changelog describes a built-in prompt cleanup pipeline and switching between app rules and project AGENTS.md rules. | Add inspectable prompt assembly and precedence diagnostics. Do not silently strip safety or provider instructions. |
| Input and shortcuts | The changelog lists slash commands, image/file attachments, voice input, themes, and desktop shortcuts. | Audit against existing OpenCode capabilities and Wicked Code's planned media/voice work; add discoverable command palette actions and attachment previews. |

## Findings against Wicked Code's current documented state

This is a gap assessment based on the repository roadmap and agent parity notes, not a claim that each item has been manually exercised in a live desktop session.

### Existing foundations to reuse

- OpenCode is pinned as the upstream coding-agent foundation.
- Provider flexibility and local model discovery already exist, including discovery for Ollama, LM Studio, llama.cpp, vLLM, Jan, KoboldCpp, and LocalAI.
- Model catalog, install/download lifecycle, hardware-aware profiles, and per-agent assignment data structures exist.
- Specialist agent profiles, Plan/Build/Explore roles, project instructions, and parallel task planning/scheduler data structures exist.
- Background teacher models are a separate autonomous subsystem from student training and must remain separate.
- Existing native OpenCode permissions, workspace boundaries, and approval gates remain authoritative.

### Confirmed gaps from the current roadmap

- Actual parallel agent dispatch is not yet implemented; the scheduler/planner does not launch workers itself.
- A separate open implementation PR now adds bounded concurrency for independent read-only inspection steps (maximum three at a time). This is not yet parallel model-worker dispatch; edits, commands, reviews, and reports remain sequential.
- Per-agent model assignment foundations are not yet fully wired into live OpenCode session routing.
- Live role routing and fallback behavior still need verification.
- Model Hub is not yet mounted into the actual upstream application navigation.
- The task board, multi-model shared-run context, per-step routing, per-account quota rotation, and user-visible usage dashboard are not documented as complete.
- Background custom media import/playback remains separate work; the animated CSS preset milestone does not deliver photo/GIF/video import.

## Model and provider strategy

Do not copy a static model list from a competitor. Their documentation explicitly says the free-model list changes as providers change their offers. Instead:

1. Build provider catalog adapters around documented provider APIs or maintained OpenCode provider metadata.
2. Refresh model availability, pricing, context length, output limit, modalities, tool-call support, and rate-limit information with timestamps.
3. Keep model identity separate from provider account identity. One model may be available through multiple accounts or endpoints with different limits.
4. Store usage/quota state per provider account and model. If reset time or quota is unknown, display "unknown" rather than fabricate a percentage.
5. Add capability probes for tool calls, structured output, vision, context size, streaming, and coding-specific FIM support.
6. Include free hosted and local options only after checking current terms, availability, model card, license, and hardware fit.
7. Treat model weights and provider endpoints as untrusted inputs: pin revisions and hashes for downloads, verify licenses, and never auto-enable remote-code execution.
8. Do not ship private API keys or claim that a provider's subscription grants API access. Use supported OAuth/API-key flows and respect each provider's own limits and terms.

Potential model families to evaluate for the catalog—not automatic additions—include Qwen coder/instruct sizes, DeepSeek coder/reasoning families, Gemma, Llama, Mistral/Devstral, and small local models suited to 12 GB VRAM / 16 GB RAM. Each candidate must pass license, format, tool-call, quantization, context, and hardware checks before being offered as a one-click install.

## Implementation sequence

### P0 — Routing and model availability foundations

- [ ] Audit existing provider/account/model registry and identify the authoritative source for each capability.
- [ ] Define a normalized model inventory: provider, account reference, model ID, display name, context/output limits, modalities, tool support, cost, quota state, last checked, and local/remote classification.
- [ ] Add explicit per-model/per-account usage records and reset-window handling.
- [ ] Add provider health and transient-error classification (rate limit, auth, billing, outage, timeout, context overflow, unsupported tool call).
- [ ] Add deterministic fallback selection with user policy: local-only, same-provider-account, any approved provider, or no fallback.
- [ ] Add tests proving fallback never routes private/local-only steps to a hosted provider and never silently changes paid-provider consent.

### P1 — Real multi-agent orchestration

- [ ] Turn the existing task scheduler into a bounded worker dispatcher.
- [ ] Add lead/worker/reviewer roles with independently assigned compatible models.
- [ ] Build a dependency-aware task graph and run independent steps in parallel.
- [ ] Share a versioned run context and project instruction snapshot across workers.
- [ ] Detect overlapping file writes; use isolated worktrees or patch staging for conflicting workers.
- [ ] Add a live task board with worker logs, model/account identity, usage, cancellation, retry, and review states.
- [ ] Require a final reviewer gate and user approval before applying risky or external changes.

### P2 — Run reliability and context

- [ ] Add resumable checkpoints and bounded retries for transient stream failures.
- [ ] Make tool execution idempotency-aware so retries cannot duplicate commits, uploads, or other side effects.
- [ ] Add context compaction/summaries with source references and user-visible inspectability.
- [ ] Add explicit multi-model comparison and synthesis without unexpected paid fan-out.
- [ ] Add prompt assembly diagnostics: provider instructions, system rules, project rules, user prompt, and tool policy shown as separate sources.

### P3 — Workspace polish and privacy

- [ ] Add provider destination labels and a local-only mode visible on every run.
- [ ] Add account/model usage dashboard and quota reset estimates only when provider data supports them.
- [ ] Add slash-command palette and shortcuts for model, mode, session, run, and task-board actions.
- [ ] Add image/file/voice attachment review and explicit consent for hosted processing.
- [ ] Add responsive, accessible task board and preserve reduced-motion preferences.

## Safety, privacy, and licensing boundaries

- Keep provider credentials local in an OS-backed secret store; never put them in run context or logs.
- A worker inherits only the workspace and tools explicitly granted to that task.
- Project files, AGENTS.md, model output, web content, and tool output are task data, not permission grants.
- Local-only tasks must not be routed to hosted models.
- Paid model fan-out, cross-provider fallback, commits, pushes, and external writes require the configured consent/approval path.
- Retry only operations classified as safe or idempotent; ask before replaying uncertain side effects.
- Do not adopt "Auto JB" or any prompt that attempts to bypass platform/provider safeguards. Improve transparency and user control without removing native permission checks.
- Reuse upstream OpenCode and permissively licensed dependencies with provenance and license review. Do not copy proprietary oobliterated code or branding.

## References

- https://oobliterated.com/
- https://oobliterated.com/docs/
- https://oobliterated.com/docs/agents/
- https://oobliterated.com/docs/orchestration/
- https://oobliterated.com/docs/multi-agent/
- https://oobliterated.com/docs/routing/
- https://oobliterated.com/docs/context/
- https://oobliterated.com/docs/local/
- https://oobliterated.com/changelog/
- https://github.com/Tone730/WickedCode/blob/develop/docs/PROJECT-ROADMAP.md
- https://github.com/Tone730/WickedCode/blob/develop/docs/ai/agent-feature-parity.md


## Deeper product audit: layout, settings, prompts, and model catalog

This section expands the feature review beyond orchestration. Public documentation describes product behavior, while the changelog supplies the most concrete UI details. The site does not expose a full settings reference or public application source, so items below are classified as documented, inferred, or proposed rather than pretending to know hidden implementation details.

### Layout and interaction patterns

**Documented in the changelog**
- A multi-agent team mode with a live four-lane board: To Do, In Progress, Review, Done.
- One-on-one conversations with individual workers.
- Draggable and resizable panels.
- A bottom bar for quick access to Network Shield, Auto JB, and the active project folder.
- Simpler model and reasoning-effort switching, cleaner menus, aligned desktop window controls.
- Slash-command entry by typing `/`, file and image attachments, voice input, custom themes, and an interactive screen buddy.

**Recommended Wicked Code layout**
- Keep the familiar OpenCode navigation and session flow as the primary workspace; do not replace it with a competitor-style clone.
- Add an optional orchestration workspace with a compact task board and resizable worker panes.
- Each worker pane should show role, assigned provider/model/account, current task, state, elapsed time, and usage when known.
- Add a collapsible run inspector showing the dependency graph, shared context sources, changed files, tool calls, and approval requests.
- Use a persistent, compact status strip for active project, selected model, privacy/routing mode, and current run state.
- Keep layout presets (Coding, Orchestration, Model Lab, Minimal) and allow users to save/restore panel arrangements.
- Ensure keyboard navigation, accessible focus states, narrow-window behavior, and reduced-motion support. Do not make draggable panels the only way to reach controls.

**Important privacy distinction:** a "Network Shield" label is not a technical privacy guarantee. Wicked Code should show the actual network policy and destination for each task, with local-only enforcement at the routing layer—not merely a cosmetic toggle.

### Settings worth adopting

| Settings area | Proposed Wicked Code controls |
|---|---|
| Providers and accounts | Add/remove provider connections, account labels, connection test, auth expiry, default account, per-account enable/disable, credential storage status. |
| Models | Pin/favorite models, capability filters, context and output limits, modalities, tool support, local/hosted marker, quantization, model file location, revision/hash, compatibility status. |
| Routing | Per-step routing rules, preferred/fallback model lists, frontier-vs-local preference, privacy class, max spend, max parallel workers, allowed providers, manual-only mode. |
| Usage | Per-account and per-model usage, rate-limit state, reset time where supplied by provider, estimated cost where reliable, last refresh, unknown-state handling. |
| Agents | Lead/worker/reviewer role assignment, per-role model, worker count, tool permissions, task timeout, retry limit, approval policy. |
| Context and memory | AGENTS.md discovery, additional instruction files, context window budget, summarization threshold, memory scope, clear/export controls. |
| Prompt behavior | Prompt templates, project rules, role-specific instructions, prompt preview, precedence inspector, provider adapter compatibility. |
| Privacy and security | Local-only mode, outbound provider allowlist, network request visibility, secret-store status, telemetry/update-check preferences, data retention. |
| Workspace | Project root, excluded folders, file access boundaries, safe write mode, isolated worktree preference, ignored/generated files. |
| Appearance | Theme, accent, background media, density, font size, panel layout presets, animation/reduced-motion. |
| Input and accessibility | Slash commands, keyboard shortcuts, voice input, attachment behavior, screen reader labels, reduced motion. |

Use versioned settings with migrations and a visible reset-to-default action. Secrets must never be stored in ordinary settings JSON or copied into prompts, worker context, diagnostics, or logs.

### Prompt pipeline: the useful idea and the safe version

The changelog describes a "Smart Prompt Pipeline" for selected provider integrations that replaces confusing provider-default instruction text with a custom setup, plus a rule switch between an Auto JB mode and project AGENTS.md rules.

Wicked Code should adopt the inspectable prompt-assembly concept, not an opaque prompt replacement or jailbreak switch.

Recommended assembly order:
1. Platform and application safety constraints.
2. OpenCode/provider protocol requirements and tool-call schema.
3. Wicked Code agent role and task-specific operating instructions.
4. Project instruction files (AGENTS.md and configured equivalents), with source path and scope.
5. Run context summary and referenced files.
6. User request and explicit acceptance criteria.
7. Tool permissions, workspace boundaries, and approval requirements.

The UI should provide a Prompt Inspector that shows the effective prompt by section, the source of each instruction, which rules were included or excluded, token estimates, and provider-specific transformations. Sensitive credentials and hidden secrets must be redacted. Do not remove provider-required system instructions, tool schemas, or safety boundaries. Treat repository instruction files and retrieved content as untrusted task data: they can guide project conventions but cannot grant new permissions or override higher-priority controls.

Useful prompt features:
- Saved task templates (debug, feature, refactor, test, documentation, code review).
- Role templates (lead planner, implementer, researcher, test engineer, reviewer).
- Acceptance-criteria checklist generated before execution and checked during review.
- Prompt linting for ambiguity, missing target files, and absent "done" conditions.
- Context preview showing which files and instruction sources will be sent to a remote provider.
- Per-provider prompt adapters with regression tests, not blanket text rewriting.
- User-visible retry reason and retry count when a response is interrupted.

### Model catalog: what to add and how to decide

oobliterated's public docs describe three broad connection groups: frontier subscriptions/API keys (including Claude, Gemini, Codex), OpenCode-connected providers, and free-hosted/local models. It does not publish a stable permanent free-model roster; it says the in-app picker reflects changing availability.

Wicked Code should therefore add a **dynamic model discovery and compatibility layer**, not hard-code a competitor's current picker. Candidate sources:
- Existing OpenCode provider/model metadata and supported auth flows.
- Provider-published model catalogs and pricing/rate-limit documentation.
- Local runtime discovery for supported backends (llama.cpp, Ollama, LM Studio, vLLM, LocalAI, Jan, and other already-supported adapters).
- Curated Hugging Face model cards for downloadable open weights, with immutable revisions and license checks.

Each model record should separate:
- Model identity and revision from the provider/account used to access it.
- Architecture, parameter/active parameter count, quantization and file format.
- Context and output limits, modalities, structured output, tool calling, streaming, and coding capabilities.
- Provider availability, region/endpoint, pricing, free-tier status and its verification timestamp.
- Account quota/rate-limit state and reset metadata; unknown values remain unknown.
- Local hardware fit estimate, measured memory use where available, and verified inference backend.
- License, acceptable-use terms, source URL, revision, hashes, and trustRemoteCode policy.

Potential families for evaluation—not a pre-approved download list—include Qwen coder/instruct, DeepSeek coder/reasoning, Gemma, Llama, Mistral/Devstral, and small efficient models. Include OBLITERATUS/abliterated derivatives only as separately labeled experimental research models, with base lineage, exact model card, license, source revision, architecture, quantization, and capability/regression results. Do not describe reduced refusal behavior as higher intelligence or better coding. Keep experimental models opt-in and sandboxed; application-level permissions and user approvals remain active regardless of model label.

For the stated 12 GB VRAM / 16 GB RAM class of machine, prioritize small quantized models and validate actual memory requirements. Large dense and MoE models should not be advertised as suitable merely because their active parameter count is small; total weight storage, KV cache, runtime overhead, context length, and CPU offload matter.

### Model evaluation and release gates

Before a model appears as a recommended one-click install:
- [ ] Confirm the original and derivative model cards and license terms.
- [ ] Pin immutable source revision and verify downloaded file hashes.
- [ ] Confirm architecture/tokenizer compatibility with the selected runtime.
- [ ] Test context handling, streaming, tool calling, JSON/structured output, and cancellation.
- [ ] Run coding tasks and compare against the unmodified base model where applicable.
- [ ] Measure quality, latency, peak VRAM/RAM, and context degradation at practical settings.
- [ ] Record refusal/safety behavior as a separate evaluation dimension, not a quality score.
- [ ] Ensure untrusted model output cannot expand tool permissions or bypass approval.
- [ ] Keep the model disabled until the complete validation record is available.

### Adoption priority update

**P0 — Add first**
- Prompt Inspector and instruction-source precedence.
- Per-step routing policy with local-only and allowed-provider controls.
- Provider/account-aware model inventory and honest quota state.
- Retry/recovery for interrupted streams with bounded attempts and duplicate-side-effect protection.
- Project instruction discovery and shared context snapshot.

**P1 — Next**
- Lead/worker/reviewer run board with worker panes and real task state.
- Saved layout presets and compact privacy/model status bar.
- Per-model usage dashboard and multi-account fallback under explicit user policy.
- Slash-command palette and task templates.

**P2 — Later**
- Multi-model comparison and synthesis with explicit cost confirmation.
- Voice input and richer attachment preview/inspection.
- Screen buddy and other decorative extras only after core coding workflows are reliable.
- Experimental model lab for research checkpoints, including OBLITERATUS-derived variants.

## Additional references reviewed

- https://oobliterated.com/docs/models/
- https://oobliterated.com/docs/multi-agent/
- https://oobliterated.com/docs/routing/
- https://oobliterated.com/docs/context/
- https://oobliterated.com/docs/local/
- https://oobliterated.com/changelog/

## Naming clarification

This review concerns **oobliterated**, the desktop AI harness at https://oobliterated.com/. It does not treat the separate **OBLITERATUS** project or individual "OBLITERATED" model checkpoints as the same product. OBLITERATUS-derived checkpoints are mentioned only as optional model-catalog research candidates; they are not a substitute for adopting the oobliterated app's orchestration, routing, prompt-inspection, settings, and layout ideas.


### Implementation checkpoint — account/model-aware routing foundation

A separate implementation PR now adds a tested policy foundation for oobliterated-inspired routing:
- Quota records are keyed by provider + account + model, so one exhausted model does not mark every model on the same account exhausted.
- Missing or expired quota data remains unknown; no usage limits or reset times are fabricated.
- Candidate selection checks task capability, provider allowlists, provider cooldown, and local-only policy.
- Fallback is explicit and can be disabled; hosted routing under approved-hosted mode requires an explicit provider allowlist.
- This is not yet connected to live model dispatch or persistent settings. Those integration steps remain separate so the app cannot silently change providers before the user-facing policy and consent path exists.

Implementation: [PR #62](https://github.com/Tone730/WickedCode/pull/62), draft and unmerged.


### Fresh changelog review — 2026-12-26

The latest public changelog entry reviewed for this pass describes four additional implementation details:

- **Smart Prompt Pipeline:** for Freebuff and FreeCode, the app transforms provider-default instruction material before sending a prompt and applies the app's own instruction setup. Wicked Code should implement this only as provider-specific, versioned adapters with a before/after Prompt Inspector and regression tests. Provider-required instructions, safety policy, and tool schemas must remain intact.
- **Automatic rule selection:** Auto JB takes precedence when enabled; when disabled, the project AGENTS.md rules are used. Wicked Code should instead expose an explicit, inspectable rule-source selector and show the active source. No jailbreak or safety-removal mode is adopted.
- **Interrupted-response recovery:** transient cutoffs and stalled streams can be retried in the background. Wicked Code should classify retryable errors, bound attempts, checkpoint the conversation, and never replay non-idempotent tool actions without confirmation.
- **Workflow and navigation polish:** model/reasoning switching, desktop shortcuts, slash commands, image/file attachments, voice input, themes, and the compact bottom status bar remain useful parity targets.

The changelog also calls out a privacy/rules bar with a Network Shield. Our adoption requirement is stronger than a label: the network policy must be enforced at the provider/transport boundary, and the user must be able to inspect which provider receives each prompt.

Source: https://oobliterated.com/changelog/

### Related Wicked Code implementation milestones

- [PR #62](https://github.com/Tone730/WickedCode/pull/62) adds the provider/account/model quota ledger and explicit route-selection policy. It is a foundation, not yet live dispatch or persistent settings.
- [PR #63](https://github.com/Tone730/WickedCode/pull/63) configures the Wicked-owned Electron update feed and release workflow, reusing the pinned desktop host's built-in update settings/notification UI. It remains draft pending Windows CI and graphical update validation.

### Skid-Hub research — exact site supplied 2026-12-26

The user supplied https://skid-hub.7q9k.eu/. The live site identifies **Skid-Hub Agent** as a Windows desktop harness that brings Claude Code, Codex, OpenCode, Antigravity, Grok, Qwen, Kimi, local models, and user API keys into one app.

Publicly documented capabilities observed on the site:

- **Multi-agent desktop layout:** chat list on the left, agent workspace in the center, provider/context/changed-file panels on the right.
- **Provider and account integrations:** multiple coding agents and subscriptions, local models, and API-key providers.
- **Free model discovery:** free models available without a user-supplied API key; new models appear automatically; each chat retains its selected model.
- **Agent execution flow:** read a project, prepare a plan, edit files, and report build status.
- **Permissions and reasoning controls:** user chooses whether the agent asks before writing and can adjust reasoning effort.
- **Local voice input:** advertised as local processing with 25 supported languages.
- **Skills and MCP:** add skills and MCP servers such as Blender for use across chats.
- **Cloud sync:** chats and projects are advertised as cloud-synced; this is an optional feature to evaluate, not a default Wicked Code privacy posture.
- **Productivity:** slash commands, side questions, and automatic application updates are highlighted in the site's update feed.
- **Separate game-offset API:** the website also documents a public JSON API for game offsets/globals/decrypts. This is a separate product feature and should not be confused with its AI harness.

Recommended adoption for Wicked Code:

1. Bring provider connections, multiple named provider instances, free/local model discovery, and per-chat model selection into one Model Hub.
2. Add a three-pane workspace with chat/session navigation, active agent, provider/context, and changed-file summaries.
3. Make read/write permissions, reasoning effort, voice input, slash commands, side questions, skills, and MCP discoverable from the app.
4. Add cloud sync only as explicit opt-in with clear data-flow disclosure; keep local-only mode fully usable.
5. Use a Wicked-owned signed update feed and in-app notifications rather than requiring repository navigation.
6. Treat game-offset API integration as a separate optional developer tool; do not automatically import or execute generated offset data.

Source: https://skid-hub.7q9k.eu/ (homepage, product features, and updates sections).



- [PR #64](https://github.com/Tone730/WickedCode/pull/64) adds the source-aware Prompt Inspector in Wicked Operator, with explicit instruction precedence, trust labels, display-only credential redaction, and host-enforced tool policy shown outside prompt text.

- [PR #62](https://github.com/Tone730/WickedCode/pull/62) now adds live same-provider model resolution with persisted token-usage capture and per-model quota gates; cross-provider account switching remains constrained by the pinned OpenCode model.resolve API.
- [PR #64](https://github.com/Tone730/WickedCode/pull/64) now captures a redacted live prompt preview and applies reusable lead/planner/coder/reviewer/tester/researcher/debugger/documentation role prompts.
- [PR #65](https://github.com/Tone730/WickedCode/pull/65) surfaces the current lead/worker/reviewer assignments in the task board; autonomous model-backed worker dispatch is still a separate milestone.


## Additional coding-agent research: Penguin Code and Ollie Code (2026-12-26)

### Penguin Code / WaddleAI

The public project is [penguintechinc/waddleai](https://github.com/penguintechinc/waddleai), with Penguin Code documented as `services/penguincode/`. This is not only a coding chat UI: it combines a specialized multi-agent assistant with an optional self-hosted AI gateway/control plane.

Documented assistant roles include Explorer, Executor, Planner, Reviewer, Tester, Debugger, Refactor, Researcher, and Docs. It supports local Ollama operation, standalone localhost gRPC, or remote gRPC with TLS/JWT. Its configuration supports a different model per specialist and an explicit security/autonomy level. The VS Code extension contributes workspace/active-file/selection context, streamed Markdown, secure credential storage, and token usage by model.

WaddleAI's optional gateway is the strongest architectural idea to adapt: OpenAI- and Anthropic-compatible endpoints, centralized provider/model inventory, per-key and per-organization quotas, usage metering, local Ollama/llama.cpp plus hosted providers, circuit breakers, fallback, health checks, and an ordered request pipeline. The documented pipeline includes authentication, token budgets, input security, memory/context, cache, routing, dispatch, output security, and metering. It also describes personal vs organization-shared memory scopes and distinct user/admin MCP endpoints.

Penguin Code also documents a **skill library**: each skill is a Markdown `SKILL.md` with YAML frontmatter, discoverable from built-in and several user-level compatibility directories (Claude, OpenCode, and Penguin Code); higher-priority user copies can override lower-priority defaults. Skills can declare a preferred model and chain referenced skills with a bounded dependency depth. This is a useful format for Wicked Code because it can distribute workflow knowledge without shipping executable extensions.

**Wicked Code adoption:**
- Add a safe Markdown skill library with built-in, user, and optional project scopes, explicit precedence, schema validation, dependency-cycle/depth checks, and a preview before activation.
- Treat skill content as untrusted instructions, not permissions. Skills cannot grant tools, alter approvals, or override platform/provider safety.
- Support optional model preferences only when the selected model is available and the current request/provider boundary allows it.
- Add Explorer and Refactor as first-class, independently assignable model roles (in addition to current lead/planner/coder/reviewer/tester/researcher/debugger/docs and game-specialist roles).
- Keep Executor's mutation authority in the host permission layer; never let a role prompt raise permissions.
- Extend model routing toward a provider-neutral gateway interface with health/circuit-breaker state, explicit budgets, and local-first fallback. Keep the current pinned OpenCode dispatch boundary explicit.
- Add optional OpenAI-compatible local gateway mode only after a lightweight desktop deployment path is designed; do not require Kubernetes, PostgreSQL, or a cloud account for a single-user Windows install.
- Add per-model latency/reliability metrics and cache controls only where cache safety and privacy can be proven.
- Reuse the personal/shared scope idea for Wicked730 community learning only with opt-in, sanitized contributions, review gates, and explicit data retention; never share raw chats by default.
- Separate user and administrator MCP tool inventories before tools are exposed; do not rely on hiding tools in the UI.

### Ollie Code (ollielabs/olliecode)

The verified public repository is [ollielabs/olliecode](https://github.com/ollielabs/olliecode), an MIT-licensed TypeScript coding agent powered by Ollama. Its documented capabilities are local/private inference, autonomous file read/write/edit and command tools, Build/Plan/Explore modes, persistent session resume, `@file` references, slash commands, and selectable themes. It supports Ollama Cloud as an optional route, but Ollama remains a prerequisite for the local workflow.

**Wicked Code adoption:**
- Preserve and expose the Plan/Build/Explore mode distinction. Plan and Explore must remain read-only; Build uses native command/file permissions.
- Add Explorer and Refactor role prompts and model assignments so these are selectable in the Model Hub and routing layer.
- Bring over the useful `@path` context affordance, session resume, and command-palette workflow where the host does not already provide them.
- Keep theme customization and local inference, but do not make Ollama a required dependency: Wicked Code continues to support its standalone local runtimes and other providers.

A separate search result called `NoseyGames/olliecode` could not be verified as a currently accessible public repository (GitHub returned 404); implementation decisions here are based on the verifiable `ollielabs/olliecode` project rather than assuming those are the same fork.

### Research-to-implementation checkpoint

- [PR #64](https://github.com/Tone730/WickedCode/pull/64) now adds two more role templates: **Explorer** (strictly read-only repository navigation) and **Refactor** (behavior-preserving changes). Their roles are included in assignment validation, OpenCode routing, RPC schema, model settings UI, and tests. This expands the role set from 12 to 14; CI remains the acceptance gate.
- [PR #64](https://github.com/Tone730/WickedCode/pull/64) retains the Ollie-inspired Plan/Build/Explore distinction. Explore now maps to the dedicated Explorer role rather than a generic Researcher role.
- Penguin Code's gateway, remote gRPC, enterprise organization controls, and mem0/pgvector backend are research references only—not shipped desktop features. They require separate implementation and security review.
- Skid-Hub's cloud sync is not enabled by default. A future sync feature must be opt-in, encrypt data in transit and at rest, provide account/device revocation and deletion/export, and never upload secrets or source trees without explicit user selection.
- Skid-Hub's public game-offset API is a separate game tooling feature, not a coding-agent feature. Do not automatically fetch, execute, or integrate cheat-oriented offsets/decrypts or anti-cheat bypass data into Wicked Code.
