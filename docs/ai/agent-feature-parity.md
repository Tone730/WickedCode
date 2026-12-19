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
