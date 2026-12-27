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
