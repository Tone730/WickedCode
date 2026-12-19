# Meta Muse research and integration plan

**Scope note:** “Muse” can refer to more than one product. This page covers Meta's Muse family (Meta Model API and Muse Code). The separate usemuse.me visual design canvas is listed at the end and is not the same service.

## What is available

- **Meta Model API:** OpenAI-compatible Responses and Chat Completions at `https://api.meta.ai/v1`, plus Anthropic Messages at `https://api.meta.ai`. Bearer authentication uses `MODEL_API_KEY`.
- **Muse Wonder:** `muse-wonder-1.0`, 1M-token context, documented as preview. Intended for complex software engineering and long-running agent work.
- **Muse Spark:** `muse-spark-1.3`, `muse-spark-1.2`, and `muse-spark-1.1`; 1M-token context. Spark 1.3 documents 131,072 output tokens and multimodal text/image/PDF/video input on Responses.
- **Muse Ember:** `muse-ember-1.1` and `muse-ember-1.0`; efficient execution model family. Ember 1.1 documents up to 524,288 output tokens.
- **Muse Image:** `muse-image-1.0`, image generation and editing endpoints.
- **Muse Voice Transcribe:** `muse-voice-transcribe-1.0`, audio transcription.
- **Muse Code:** native coding agent for terminal and CI. It plans, edits, and runs commands with approvals and an OS sandbox. It supports Windows, macOS, and Linux. Windows currently lacks voice input and session messaging.
- **Open-weight paths:** Muse Spark Open is available as an open-weight release; Muse Glimmer is described as open-weight under Apache 2.0. These require separate artifact, hardware, runtime, and license validation before entering Wicked's local-model downloader.

## Features worth adapting into Wicked Code

1. Multi-agent orchestration with bounded child tasks and optional isolated Git worktrees.
2. Background observer agents for memory recall, skill recall, goal tracking, and verification. Observer output should remain advisory until reconciled by the main agent.
3. Reusable skills imported from Claude/Codex and project-scoped skill directories.
4. Lifecycle hooks for pre-tool approval, post-tool checks, failure handling, and notifications.
5. Repeatable staged workflows with monitoring and explicit cancellation.
6. Session rewind/branching and auditable subagent handoffs.
7. Model routing: Wonder for planning/reasoning, Spark for primary agent work, Ember for bounded high-volume sub-tasks.
8. Multimodal workflows: image/PDF/video understanding, image generation, and audio transcription.

## Integration options

### A. Native Model Hub provider (foundation added)

Use the official Meta Model API through OpenCode's OpenAI-compatible adapter. Prefer Responses API where video or server-managed state is needed; Chat Completions is the broad compatibility path. Anthropic-compatible clients can use Messages. Secrets must remain in the host credential manager, never in checked-in config. Fetch current model catalog, account entitlement, limits, and pricing before activation. Do not assume a model ID or preview is enabled for every account.

### B. Muse Code session bridge (profile added; adapter pending)

Meta documents a stable versioned session protocol:
- `muse serve` starts the protocol server.
- `muse schema` prints the protocol schema.
- `@muse-code/sdk` is the TypeScript SDK.
- `muse exec "<prompt>"` supports headless CI-style execution.

Build a dedicated adapter that starts only an explicitly installed binary, uses argument arrays (not shell concatenation), binds to the selected workspace, forwards cancellation, validates protocol messages, and routes file/command approvals through Wicked's host policy. Never assume Muse Code's sandbox replaces Wicked's own workspace policy. No installer or session is started by the profile.

### C. MCP

Muse Code is an **MCP client**: it can connect to external stdio or Streamable HTTP MCP servers. That means Wicked's existing MCP manager can reuse compatible server definitions when importing settings, with secrets translated to Wicked secret references. Meta's public documentation does not identify a first-party Meta Muse MCP server endpoint to add as a server. The session protocol/SDK is the documented way to drive Muse Code programmatically.

### D. Local model support

Research the Muse Spark Open and Muse Glimmer weight releases. Do not mark either as installable until exact checkpoint variants, license text, architecture, quantization formats, VRAM/RAM requirements, and inference-runtime compatibility are verified. The user's AMD 12 GB VRAM / 16 GB RAM target makes a direct full-precision 1M-context setup unrealistic without substantial optimization; evaluate quantized artifacts and bounded context, and verify actual memory use before recommending.

## Separate product: usemuse.me

A different product at `usemuse.me` is a visual design canvas with its own MCP server at `https://<your-muse-host>/api/mcp`. Its MCP supports listing projects, reading JSX/design-system source, creating/updating canvas designs, undo, and design-token import/export. It uses OAuth or an API key. This could be valuable for Wicked's NUI/GUI design workflow, but requires the user's Muse host/account and should be an optional design connector—not confused with Meta Model API.

## Implementation status

- [x] Meta Model API provider profile and documented model metadata.
- [x] Muse Code CLI/session-protocol capability profile.
- [ ] Wire provider profile into the live OpenCode Model Hub and secret manager.
- [ ] Add dynamic catalog, entitlement, and pricing refresh.
- [ ] Implement Muse Code SDK adapter with approval/cancellation bridge.
- [ ] Add import/export for Muse Code MCP, skills, and hooks.
- [ ] Evaluate Muse Spark Open and Muse Glimmer local artifacts.
- [ ] Add optional usemuse.me MCP design connector after host/account configuration.
- [ ] Add integration UI, connection health, and end-to-end tests.

## Official references

- https://dev.meta.ai/docs/overview
- https://dev.meta.ai/docs/coding-agents
- https://dev.meta.ai/docs/muse-code
- https://dev.meta.ai/docs/muse-code/extending
- https://usemuse.me/docs/mcp-server
- https://usemuse.me/docs/client-setup
