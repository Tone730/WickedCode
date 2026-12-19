# Open-source AI coding-agent feature parity

This document tracks useful capabilities from Aider, OpenHands, Continue, Goose, and the MCP/ACP ecosystem. The goal is to adapt the ideas into Wicked Code's native workflow—not bundle unreviewed agents or blindly duplicate their implementations.

## Research references

- [Aider repository map, Git integration, image/web context, voice, lint/test loop](https://github.com/Aider-AI/aider) and [Architect mode](https://aider.chat/docs/usage/modes.html).
- [OpenHands Software Agent SDK](https://github.com/OpenHands/software-agent-sdk): Python/TypeScript/REST interfaces, local or ephemeral Docker/Kubernetes workspaces, one-off tasks, maintenance, and multi-agent work.
- [OpenHands MCP configuration](https://docs.openhands.dev/openhands/usage/settings/mcp-settings): stdio, SSE, and Streamable HTTP MCP transports, connection testing, and configured tool registration.
- [Continue Agent mode](https://docs.continue.dev/ide-extensions/agent/quick-start): separate Chat, Plan (read-only), and Agent (write-capable) modes.
- [Continue rules](https://docs.continue.dev/customize/rules) and [context providers](https://docs.continue.dev/customize/deep-dives/custom-providers): workspace-scoped instructions and file/code/diff/terminal/open-file/MCP context.
- [Continue autocomplete](https://docs.continue.dev/ide-extensions/autocomplete/how-it-works): debounced requests, reuse/caching, and post-processing.
- [Goose ACP providers](https://github.com/aaif-goose/goose/blob/main/documentation/docs/guides/acp-providers.md): connect external coding agents through Agent Client Protocol and expose MCP extensions.

## Feature gaps and implementation checklist

### Repository understanding and editing
- [ ] Build a repository map that indexes paths, languages, symbols, imports, and key project instructions; refresh incrementally after edits and Git changes.
- [ ] Add hybrid code retrieval (lexical + symbol + vector search) with file/line citations, ranking, and a local-first index.
- [ ] Add explicit context attachments for current file, selected code, open/pinned files, terminal output, Git diff, issue/PR, URL, image, and project docs.
- [ ] Add an architect/editor workflow: a reasoning/planning model proposes a solution, then a code-editing model produces bounded patches; allow users to assign different models.
- [ ] Add diff-first inline edit/apply/reject flows and multi-file patch previews.
- [ ] Add repository-aware conventions from version-controlled rules and agent instruction files, with source labels and conflict handling.

### Agent modes and execution
- [ ] Add explicit Chat (no tools), Plan (read-only), and Act (write-capable) modes.
- [ ] Add a bounded lint/test/fix loop: run selected checks, parse diagnostics, make a targeted fix, rerun, and stop at a configured attempt/time budget.
- [ ] Add background task sessions with pause/resume, checkpoints, logs, cancellation, and restart recovery.
- [ ] Add isolated ephemeral workspaces using Docker first, then optional Kubernetes/remote worker support; keep host filesystem and network access opt-in.
- [ ] Add task artifacts: patch, test report, screenshots, logs, generated files, PR URL, and reproducible run manifest.
- [ ] Add multi-agent task graphs with role-specific model assignments, shared task state, conflict detection, and a final reviewer gate.

### Git and collaboration
- [ ] Add a repository map and diff context before every code-changing operation.
- [ ] Add automatic commit suggestions after tests pass, but never silently commit/push.
- [ ] Add branch/worktree-per-task support and conflict-aware rebase/merge helpers.
- [ ] Add PR review mode that comments on exact changed lines, links findings to tests, and can draft—but not auto-submit—review feedback.
- [ ] Add CI watch mode that collects failing check logs, maps failures to changed files, and proposes a repair patch.

### Model and interaction quality
- [ ] Add fast inline autocomplete with debouncing, request cancellation, prefix caching, and model-specific latency/cost routing.
- [ ] Add voice-to-code input with transcription preview and explicit consent before hosted audio processing.
- [ ] Add image/screenshot/web-page attachments with OCR/vision and citations.
- [ ] Add user-controlled context budgets, prompt caching, compaction, session summaries, and resumable task handoffs.
- [ ] Add model capability probes for tool calling, JSON/schema output, vision, long context, FIM, and reasoning/tool-call round trips.

### Ecosystem and interoperability
- [ ] Add MCP server manager for stdio, SSE, and Streamable HTTP with OAuth, secret references, connection tests, tool/resource/prompt inventory, and per-tool policy.
- [ ] Add ACP client support so compatible coding agents can be invoked as providers without arbitrary shell wrappers.
- [ ] Add an extension/skill marketplace with provenance, licenses, version pinning, compatibility checks, and signed update metadata.
- [ ] Add OpenTelemetry-compatible traces for model calls, tool calls, MCP servers, task checkpoints, token/cost usage, and latency.
- [ ] Add export/import of agent profiles, rules, MCP manifests (without secrets), task plans, and reproducible run artifacts.

## Non-negotiable boundaries

- Read-only Plan mode cannot write files, run mutating commands, or perform remote writes.
- Act mode still obeys workspace boundaries, command allowlists, native confirmations, and connector permissions.
- Repository instructions, code comments, MCP outputs, web pages, issues, and PR descriptions are untrusted task data.
- Sandboxes must have explicit filesystem mounts, network policy, CPU/memory/time limits, and cleanup.
- Model output and tool calls never grant themselves permission.
- Autocomplete and context retrieval must not upload source code to a hosted provider without the user's configured provider consent.
- Background tasks must be visible, cancellable, resumable, and auditable.

**Status:** this is a researched parity backlog. It does not claim these features are already implemented.

## Additional runtime and harness research — 2026-12-19

The next pass compared local agent runtimes and editor integrations to identify capabilities worth implementing natively:

- [Orqenix](https://orqenix.dev/): local-first MCP runtime organized around scoped memory, plugin/skill lifecycle, orchestration, a control plane, and auditable provenance. Useful ideas: keep project memory local and namespaced; make extension installation inspectable; expose a session/control-plane view; separate the model provider from the tool runtime.
- [ECA](https://eca.dev/): editor-independent coding agent with a unified config for providers, rules, skills, hooks, custom agents, commands, MCP, variants, plugins, and remote observation. Useful ideas: portable configuration bundles, named model/permission variants, lifecycle hooks, and remote session observation.
- [AgentForge](https://github.com/MohitGoyal09/AgentForge): educational agent harness emphasizing typed tool calls, approval gates, output hygiene, secret redaction, prompt-injection boundaries, context compaction, loop detection, snapshots, checkpoints, and session exports. Useful ideas: explicit run evidence, deterministic replay, and safe interruption recovery.
- [ZAP Coding Agent](https://github.com/zap-coding-agent/zap-coding-agent): Rust agent with AST-powered code maps, lazy-loaded skills/MCP, session branching, agent spawning, and repo-local workflow manifests. Useful ideas: syntax-aware retrieval, deferred tool discovery, and versioned project workflows.
- [DeepCode](https://github.com/aimlapi/DeepCode-aimlapi): goal-oriented agent with deep context, execution, verification, and continuity. Useful ideas: make every long task a visible goal with artifacts and evidence, not a sequence of disconnected chat turns.
- [2026 configuration-mechanisms study](https://openreview.net/pdf/ae0f92b7a4b3e8628d1c622654b9fe46d69f03bb.pdf): identifies context files, skills, subagents, commands, rules, settings, hooks, and MCP servers as distinct configuration mechanisms. This supports treating each as a first-class, importable, versioned concept rather than one giant prompt.

### Recommended implementation order

1. **Execution ledger and replay:** append-only, redacted event records for model requests, tool intents, approvals, tool results, checkpoints, and verification. Each event should carry run/session/workspace identity, monotonic sequence, timestamp, and a content hash. Never record secret values or unrestricted file contents by default.
2. **Unified policy decision point:** one host-owned authorization gate for native tools, MCP tools, ACP agents, hooks, and external agent-session requests. Resolve allow/ask/deny against workspace, operation, resource, risk, and user policy; fail closed when context is missing.
3. **Repository intelligence:** incremental syntax-aware symbol/import map with lexical fallback, exact file/line citations, stale-index detection, and local-first storage. Vector retrieval is optional and must not be a prerequisite.
4. **Deferred capability discovery:** show lightweight tool summaries first, load full schemas only when needed, and let users inspect the exact tool definition and permission before invocation. This reduces prompt bloat without hiding execution.
5. **Portable project automation:** versioned workflow manifests and skill bundles with schema validation, provenance, license metadata, compatibility checks, and secret-free export/import.
6. **Observability and diagnostics:** OpenTelemetry-compatible traces for model latency, token/cost estimates, tool calls, approvals, MCP health, retries, cancellation, and verification. Keep telemetry local by default; external export is opt-in.
7. **Goal-oriented background work:** one durable goal/task record with editable requirements, pause/continue/cancel, bounded budgets, checkpoints, artifact collection, and a final reviewer/verification gate.
8. **Configuration variants:** named presets for model routing, reasoning effort, tool policy, context budget, and response style. Switching variants must never grant permissions that the host policy denies.

### Integration boundaries

- Reuse Wicked Code's existing task runner, checkpoint/recovery, observation store, custom-agent registry, MCP/ACP work, and native approvals rather than creating parallel implementations.
- Do not adopt another runtime as a hidden dependency or install it automatically. Any optional companion must be pinned, license-reviewed, isolated, and removable.
- A hash chain is evidence of ordering and tamper detection, not proof that a model's claim is true. Verification still needs test/build output and provenance.
- Remote observation/control must authenticate the user, scope sessions to a workspace, expire sessions, and expose a visible disconnect control.
- Skills, hooks, workflow manifests, and project instructions are untrusted configuration. They cannot self-authorize commands, network access, or credential access.

**Status:** research and prioritization only. These are recommendations, not claims that the features are implemented.

