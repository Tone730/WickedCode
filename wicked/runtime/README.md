# Wicked Runtime foundation

This directory contains Wicked Code-owned runtime planning and model-management code. OpenCode remains the provider/inference foundation; Wicked Code adds hardware-aware planning and product-layer orchestration.

## Current modules

- `agent-behavior.ts`: validated user-editable response profiles for initiative, verbosity, style, and custom instructions. Preferences are explicitly lower-priority user configuration and cannot grant tools or override host/system policy.
- `agent-observation-store.ts`: host-storage-injected, namespaced per-session observation persistence with version validation, serialized writes, bounded sessions, duplicate-ID protection, and explicit delete/clear operations. Storage encryption and lifecycle remain host responsibilities.
- `agent-observation-prompts.ts`: provider-neutral Observer/Reflector prompt builders and bounded output parsing. Conversation excerpts are explicitly marked as untrusted data; prompts preserve user assertions, decisions, blockers, and test outcomes. The host still owns model calls, cancellation, and persistence.
- `agent-observations.ts`: Ollie-inspired observational-memory primitives for long-running sessions: validated observation records, priority-aware context budgeting, user-assertion preservation, background-buffer threshold planning, and safe historical-context formatting. Model execution and persistence remain host-injected; the helpers never call a model or silently discard user goals.
- `shared-learning.ts`: cross-harness community-learning contracts. Contributions require explicit community-knowledge consent, are screened for common secrets/contact details/local user paths, and cannot become release entries without independent approval, passing checks, a quality threshold, and verified evidence. It validates portable knowledge-release manifests but deliberately leaves transport, durable storage, GitHub publishing, and model training to separate host services.
- `shared-learning-store.ts`: a namespaced, serialized local moderation queue for validated community contributions, with duplicate protection, review-state transitions, defensive reads, explicit deletion/clear, and approved-only release-manifest generation. Storage encryption and remote synchronization remain host responsibilities.

- `comfyui.ts`: validates localhost/loopback ComfyUI origins and provides a timeout-bounded API client for system stats, node catalog, queue, and history. Workflow submission uses the documented `/prompt` payload and requires an explicit approval flag; redirects are rejected and requests stay on fixed local endpoints.
- `comfyui-workflow.ts`: imports bounded ComfyUI API-format JSON, validates node IDs and node structure, compares required node classes with live `/object_info` metadata, and reports recognized image/video/animated outputs before queue submission. Its safe editor exposes only existing prompt text and bounded width/height/steps/seed/CFG/denoise/batch-size values. A separate model selector editor matches exact node-type/input pairs against the current `/object_info` model catalog and permits only exact advertised choices; stale model values are flagged. Links, model paths, and unknown inputs cannot be edited as free-form values. UI-editor graph exports are rejected with a clear format message; inspection is read-only and submission is separately approval-gated.
- `comfyui-jobs.ts`: normalizes `/queue` and `/history` payloads into running/pending/completed/failed job states, extracts image/video/animated/audio outputs, and constructs encoded relative `/view` paths only after rejecting traversal and unsafe filenames.
- `comfyui-models.ts`: extracts bounded model selectors from ComfyUI `/object_info` metadata (checkpoints, LoRAs, VAEs, ControlNets, upscalers, embeddings, CLIP, and UNet). It only reads advertised combo choices; it does not download, install, or load models.
- `comfyui-workflow-library.ts`: validates and serializes versioned workflow preset bundles for cross-installation sharing. Imports enforce API-format workflow validation, unique safe IDs, a 50-preset cap, 5 MB per workflow, and a 20 MB bundle limit; merge operations skip ID collisions rather than overwriting local presets.

- `provider-health.ts`: in-memory provider cooldown bookkeeping for retryable rate-limit, server, network, and timeout failures. It honors bounded `Retry-After` values, applies exponential cooldowns, preserves configured candidate order, and resets on success. The request adapter must report real outcomes; this helper does not silently retry requests or claim live failure detection by itself.
- `profile.ts`: deterministic planning from explicit hardware and backend probe results.
- `probe.ts`: host/GPU and local Ollama/LM Studio discovery. Detected accelerator tooling is only a candidate until inference initialization succeeds.
- `memory.ts`: estimates model weights, KV cache, runtime overhead, and CPU/GPU memory split from supplied metadata.
- `tool-catalog.ts` and `tool-detection.ts`: curated developer/creative tool metadata and a non-executing PATH detector. The detector only checks executable presence; it does not install, execute, or verify versions.
- `model-catalog.ts`, `model-profiles.ts`, and `model-discovery.ts`: source-neutral model families, live Hugging Face search on a fixed official API host, concrete community-abliterated coder discovery leads, and specialized discovery profiles for Roblox/Luau, FiveM, Unity/Unreal/UEFN, game security, and community-abliterated models. No unverified fine-tune or download URL is treated as trusted; search results remain suggestions until their exact revision, license, quantization, and SHA-256 are verified.
- `recommendations.ts`: combines hardware planning and artifact metadata; unknown artifact metadata stays unknown.
- `discovery.ts`: read-only Ollama, LM Studio, llama.cpp, vLLM, Jan, KoboldCpp, and LocalAI model discovery through fixed loopback endpoints. The OpenAI-compatible servers expose inventory only; unknown tool/vision capabilities remain unknown. LocalAI is distinguished by its `/readyz` health endpoint before querying `/v1/models`; its default port overlaps llama.cpp, so custom ports are supported when both are installed.
- `game-mcp-catalog.ts`: verified official Roblox Studio, Unreal/UEFN, Unity editor MCP integration paths plus community FiveM options and their permission/security caveats.
- `game-workflows.ts`: project toolchains and file patterns for Roblox, FiveM, Unity, Unreal, Godot, CS2/Source 2 Workshop, Fortnite/UEFN, sports, racing, shooters, multiplayer, and defensive anti-cheat research.
- `file-intake.ts`: extension/MIME-based universal attachment classification; unknown binaries remain opaque, archives are quarantined, and extraction/size/path rules are explicit.
- `model-hub.ts`: provider-neutral Model Hub rows and filters for catalog families and discovered installs; unknown task/capability/readiness metadata remains unknown.
- `install-state.ts`: provider-neutral install state machine, progress tracking, retry handling, and strict descriptor validation.
- `download.ts`: streamed HTTPS artifact downloader with exact-host validation, redirect rejection, cancellation (including explicit response-reader cancellation on failures), size/SHA-256 verification, opaque filenames, and no-overwrite publication. Interrupted transfers currently restart rather than resume.
- `ollama-pull.ts`: native fixed-loopback Ollama `/api/pull` adapter with streamed status/progress parsing, bounded event buffering, and cancellation.
- `llama-server.ts`: validates absolute GGUF model paths and bounded launch settings, then builds loopback-only llama-server argv and a fixed health URL. It is a launch-configuration foundation only; it does not spawn, supervise, restart, or stop a process yet.
- `install-store.ts`: atomic, hashed-filename persistence for install records; IDs never become filesystem paths.
- `../agents/model-assignment.ts`: per-role primary/fallback model routing for specialized agents.
- `../agents/capability-routing.ts`: runtime capability checks for tool calling, vision, availability, and minimum context before choosing primary or fallback.
- `../agents/dispatch-plan.ts`: validates persisted assignments and produces a dispatch preflight plan with generation settings only after a compatible live model is selected.
- `../agents/model-hub-assignments.ts`: exposes all specialized agent roles to the Model Hub with primary/fallback selections, live readiness, and diagnostics; it never labels configured-but-unavailable models as ready.
- `../agents/model-hub-controller.ts`: desktop-host controller for reading, assigning, and clearing role models; serializes mutations, persists through the validated assignment store, and recalculates readiness from live capabilities.
- `../agents/assignment-store.ts`: atomically persists validated role assignments in the app data directory using a fixed filename, restrictive file permissions, and temporary-file replacement; model IDs never become paths.
- `../agents/opencode-routing.ts`: adapts assignments to OpenCode's pinned `experimental.model.resolve` contract, enforces same-provider routing, and applies explicit generation overrides.
- `../agents/opencode-inventory.ts`: projects OpenCode's live model list into Wicked provider inventory and capability resolvers; unknown metadata remains unknown, disabled models stay unavailable, and nonstandard provider IDs require explicit aliases.
- `../agents/opencode-model-hub.ts`: composes the inventory adapter and persistent Model Hub controller; the desktop host can refresh from `ctx.model.list()` and immediately recalculate role readiness without recreating the controller.
- `../agents/model-hub-view.ts`: creates a UI-ready projection with searchable/provider-filtered candidates, role cards, readiness counts, and explicit unknown/disabled capability labels.
- `../agents/model-hub-actions.ts`: prepares validated primary/fallback selection changes from the latest enabled inventory and preserves role generation settings.
- `../gui-plugin/`: OpenCode GUI SDK plugin that contributes the Model Hub and Wicked Operator UI. Its `operator-main.ts` provides a native Electron IPC bridge for workspace selection, arbitrary file attachment, file listing, and approved commands. Its Electron main-process bridge selects workspaces, attaches arbitrary file types as opaque originals, lists workspace files, and executes reviewed commands with native per-command approval, bounded output/time, and an audit log.
- `../agents/opencode-plugin/`: OpenCode server plugin for live session routing and the model-callable `wicked_operator` tool, which routes argv commands through OpenCode's native permission-aware bash tool; `assignment-rpc.ts` validates and persists Model Hub state in OpenCode plugin storage, and the route hooks read that state. Its RPC also exposes fixed-loopback local-runtime discovery and Ollama pull progress/cancellation. `agent-roles.ts` maps the pinned OpenCode built-ins plus the eight shipped Wicked profiles by exact ID; custom mappings can override defaults.
- `../plugin/agents/`: reviewer, debugger, tester, documentation, game-developer, roblox-luau, fivem, and game-security profiles, installed into the OpenCode global or project agent discovery directory.
- `../../scripts/install-windows.ps1` and `uninstall-windows.ps1`: install/remove the server + GUI plugin and Wicked profiles in the user's OpenCode config directory without rewriting existing settings.

## Configurable autonomy and Auto-JB-inspired customization

Ollie-inspired autonomy is available at the command-policy layer through `CommandRequest.autonomy`:

- `paranoid`: every build/write/network operation continues to require per-command approval.
- `cautious`: auto-approves only the reviewed TypeScript compiler and ESLint checks.
- `balanced`: additionally auto-approves reviewed formatting and static-analysis tools.
- `autonomous`: additionally auto-approves the reviewed Vitest and Pytest test runners.

Exact executable overrides can force a per-command prompt or opt an eligible tool into auto-approval. Overrides cannot turn a blocked command into an allowed one. Package installs, arbitrary package execution, writes, network operations, destructive operations, shell wrappers, credential-bearing arguments, and workspace escapes retain their existing approval or hard-block behavior. The default remains unchanged when no autonomy profile is supplied.

This is the safe, user-configurable counterpart to an Auto-JB-style toggle: it gives users control over how much interruption they want and which reviewed tools can run unattended, without installing a jailbreak prompt or overriding model/system instructions. The four autonomy levels are persisted by the server plugin and exposed in the Model Hub settings UI. The user-editable response behavior profile is currently a runtime foundation; its profile editor and persistence controls remain follow-up work.

## Wicked Operator safety contract

The desktop panel resolves the selected workspace and executable to real paths, refuses workspace escape, launches argv without a shell, filters inherited environment variables, caps output and duration, and uses a native approval dialog for builds, writes, installs, and network actions. The model-callable `wicked_operator` tool shares the command-risk policy and delegates to OpenCode's native bash tool so its normal permission prompts still apply. Shell wrappers, inline code evaluation, unknown executables, credential-bearing arguments, and destructive history/deletion commands are blocked.

## llama.cpp server lifecycle

The Wicked Operator can start and stop a separately installed `llama-server` executable against a verified GGUF file in the configured model directory. It binds only to `127.0.0.1`, uses a user-approved process launch, and exposes context size and GPU-layer controls. The server binary is not yet bundled or downloaded by the installer: install a llama.cpp build appropriate to the machine's CPU/GPU and place `llama-server` on the system PATH. GPU acceleration is only available when that binary was built for a compatible backend and the driver can initialize it. A successful local health check does not prove CUDA/Vulkan/ROCm acceleration.

## Download safety contract

A download adapter must receive a resolved descriptor from a trusted provider/catalog, use HTTPS, enforce the configured exact-host allowlist, stream into a temporary artifact, support cancellation, verify a supplied SHA-256 and expected size, then atomically finalize. Never derive filesystem paths from model IDs. Ollama installs should use its native pull API; do not assume undocumented LM Studio download endpoints.

## Agent routing contract

Assignments are preferences, not proof of runtime readiness. Before dispatch, query live provider metadata and call the capability router. It selects the primary only when it is available and meets the role's tool, vision, and context requirements; otherwise it checks the configured fallback. If neither qualifies, the caller must report the diagnostics and avoid silently dispatching to an incompatible model.

## Important compatibility rule

GPU vendor is not proof of backend availability. The runtime detector must report which backends can actually initialize on the current driver/build. For example, an AMD Windows system is not automatically treated as ROCm-capable; Vulkan is selected only when the inference runtime confirms it.

The 12 GB VRAM / 16 GB RAM target receives conservative starter limits. These are planning limits, not promises that every model or quantization will fit.

## Developer tool manager contract

The Model Hub's **Scan installed tools** action calls `detectDeveloperTools()` in the server plugin. Detection checks only PATH directories using filesystem access checks; it does not invoke a command, install a package, or claim version compatibility. CLI entries without a command are marked manual, as are libraries and GUI applications that need a package-manager or application-specific probe. Missing from PATH is not proof that software is absent. Installation remains a separate future feature requiring explicit user selection, pinned trusted sources, platform-specific manifests, checksum/signature verification where available, and native approval before modifying the host.

## Next integration steps

1. Run the Windows installer against a real OpenCode config directory and confirm the desktop sidecar discovers the plugin and all eight custom agents.
2. Run a desktop integration test: open Model Hub, assign a primary/fallback, restart the app, and verify the saved assignment remains.
3. Run a live session test confirming each mapped agent selects the configured model when it is available and tool-capable.
5. Add a supported OS accessibility/Computer Use adapter with screenshot, UI tree, keyboard/mouse, visible control indicator, and emergency stop; the current Operator controls workspaces, files, commands, and editor MCP, not arbitrary global desktop input.
6. Add deeper document/media extraction adapters for PDFs, Office files, CAD/game assets, audio, and video while retaining opaque originals.
7. Design a provider-switching adapter for roles whose assigned model belongs to a different provider; the pinned `experimental.model.resolve` hook currently limits switching to the active provider.
5. Add provider catalog resolvers that supply trusted artifact descriptors and verified license/revision metadata.
6. Add LM Studio integration only against a documented, version-verified API; keep manual import as a fallback.
7. Add durable install-job history and verified provider-catalog artifact descriptors; the current Ollama pull is provider-native and LM Studio and llama.cpp discovery remain read-only; llama.cpp server currently uses its default loopback port and does not infer model capabilities.
8. Add Windows desktop smoke tests and packaging validation, including AMD and NVIDIA hardware-specific runtime checks.


## Reusable media presets

`wicked/runtime/media-presets.ts` provides four detached, editable starting points: YouTube Short, TikTok Story, Product Teaser, and Quick Tutorial. Presets define vertical export dimensions, duration, pacing, caption style, and optional narration/music/sound-effect stages. `customizeMediaPreset()` validates bounded overrides and always returns a fresh value. Presets are planning templates only; they do not call generation providers, render files, or publish content.


## Saved prompt library

`wicked/runtime/prompt-library.ts` provides bounded prompt-template collection primitives with categories for image, video, audio, voice, editing, and general prompts. It supports stable IDs, tags, favorites, category and text filtering, detached reads, updates, and deletion. The collection is intentionally storage-agnostic; persistent storage must be provided by the host application rather than hidden process memory.


## Generation history

`wicked/runtime/generation-history.ts` provides bounded, storage-agnostic history records for image, video, GIF, and audio jobs. Records include prompt, state, timestamps, provider/model metadata, workflow references, errors, and artifact references. It supports filtering, search, sorting, detached reads, updates, deletion, and clearing. The `generationRecordFromComfyUiJob` adapter converts normalized ComfyUI jobs with recognized outputs into history records. Since ComfyUI history does not expose a dependable creation timestamp or original prompt in this adapter, callers provide the observation timestamp and may provide the prompt. The host application remains responsible for durable storage, authorization, and safely resolving artifact URIs; embedded data and executable URIs are rejected.


## Local media production pipeline

`wicked/runtime/media-pipeline.ts` builds reviewable FFmpeg argv plans without executing them or publishing content. It supports vertical YouTube Shorts/TikTok renders, subtitle burn-in, GIF palette/render passes, selected clip batches, and audio masters mixed from voiceover, optional ducked music, and timed sound effects. `createMediaProductionPlan()` composes the audio mix as the first step and the vertical video render as the second, mapping the mixed master as replacement audio while retaining the video crop and optional caption burn-in. The audio and video durations must match and intermediate paths must be distinct. A host executor should present the plan for review, run steps in order, capture progress/errors, and require separate user confirmation before any publishing action.


The editable multitrack timeline in `media-project.ts` supports up to 16 independently editable video, audio, and caption tracks and 100 clips. Video and audio clips can carry bounded fade-in and fade-out durations; the render planner emits FFmpeg `fade` and `afade` filters while preserving timeline placement, source offsets, per-clip audio gain, and selectable full-length SRT subtitles. Fade durations must be non-negative and their sum cannot exceed the clip duration. The GUI exposes these controls and previews the generated command; it does not execute FFmpeg or play a live preview.


The timeline editor also renders a proportional visual overview of each video, audio, and caption track. A horizontal zoom control expands the overview up to four times its base width inside a scrollable viewport, preserving clip timing proportions while making short edits easier to inspect. The shared preview playhead is drawn across each track lane and follows the preview monitor's scrub position. Clip-start snapping can be enabled or disabled in the editor; when enabled, edited start times snap within a small threshold to a configurable time grid, the preview playhead, or another clip's start/end alignment while remaining inside the project duration. The grid interval and snap threshold are adjustable. Each clip also exposes 0.1-second and 1-second nudge controls in both directions, plus actions to align its start or end to the preview playhead; these actions use the same optional snapping behavior. Multiple clips can be selected across tracks, selected all at once, and moved as a group in 0.1-second or 1-second increments while preserving their relative spacing; group movement clamps at project boundaries. A selected group can align its earliest start or latest end to the preview playhead. Selected clips can also be removed together. A per-clip ripple-delete action removes that clip's time interval and shifts later clips on every track left by the same duration. It refuses to cut through any other clip, so overlapping edits must be split or moved before retrying. Source-slip controls adjust a clip's source offset in 0.1-second or 1-second increments without changing its timeline start or duration; negative source offsets are rejected. Video and audio clips can be split at their midpoint: the second segment advances the source offset to preserve continuity, while the original fade-in stays on the first segment and the original fade-out stays on the second. Caption sidecars are not split as media clips. The generated split ID is checked for collisions before the updated timeline is returned.


Timeline editing now supports explicit split positions: enter an absolute timeline time inside a video or audio clip, then split. The two segments retain continuous source offsets and preserve only the original outer fades. Video clips also expose an optional transition-in duration. The render plan applies an alpha fade to the incoming clip so the preceding composite can show through; this is a basic dissolve-style transition, not a full transition library. The timeline still produces a command preview only; playback and execution remain separate workflows.


The timeline preview monitor resolves active clips at a selected playhead and positions their media elements at the matching source offsets. Browser preview is intentionally limited to absolute HTTP(S) media URLs without embedded credentials; local filesystem paths are not exposed directly to the renderer. Active video and audio elements can be started or paused together. This is an audition monitor, not a frame-accurate compositing engine; transitions and final mix should be verified in the approved local render.


The preview monitor now keeps its play state while the playhead advances. As clips become active at later timeline positions, newly mounted browser media elements seek to their source-relative offsets and join playback. This improves clip-boundary continuity for supported remote media, but browser scheduling is not frame-accurate and simultaneous media can drift; use the FFmpeg render for final synchronization.


Audio waveform support includes a bounded FFmpeg showwavespic extraction plan (PNG output, validated dimensions and RGB color) and a peak-normalization helper that reduces decoded peak data into a capped bar series. The editor lets the user select any audio clip and builds the extraction command from that clip's source offset and duration, so the image represents the selected source range rather than the entire file. After the user loads the generated PNG, it appears inside that clip's editor and in its proportional position and width on the audio timeline lane. The waveform remains a visual reference image, not sample-level editable peak data. The panel only previews the FFmpeg command; generating the image requires a separate approved FFmpeg execution.




Timeline clips now support validated clip-relative keyframe data for video opacity and audio gain. Keyframes are strictly time-ordered, capped at 100 per property, bounded to the clip duration, and constrained to opacity 0–1 or gain 0–2. The runtime provides linear interpolation with endpoint holding and an immutable helper to replace a clip's automation. Track-kind mismatches are rejected. This establishes the automation model and tested editing primitives; the current FFmpeg render planner and GUI do not yet consume or expose these keyframes.


## Project instruction files

The agent runtime includes a resolver and filesystem discovery adapter for workspace instruction files named `AGENTS.md` and `WICKED.md`. `discoverProjectInstructions(workspaceRoot, workingDirectory)` walks the directory chain from the workspace root to the active working directory, reads only those two filenames, canonicalizes paths, rejects working directories outside the workspace, and ignores instruction symlinks that resolve outside it. It supplies files from broadest to most-specific scope; the host can also call `resolveProjectInstructions` directly with its own adapter. The resolver rejects absolute paths, traversal segments, unsupported names, duplicate paths, more than 16 files, files over 8,000 characters, and combined content over 24,000 characters. It labels the resulting text as workspace guidance and explicitly prevents project files from overriding higher-priority system, developer, host, or safety requirements. This discovery and merge layer is tested. Injection into the live OpenCode prompt hook remains integration work.


## Parallel agent scheduling

Multi-agent dispatch plans can be converted into deterministic execution waves with `scheduleMultiAgentTasks`. The scheduler validates task IDs, role/stage values, dependency references, duplicate dependencies, cycles, and a bounded concurrency limit (1–8). Independent specialists can share a wave; review and validation tasks wait until their declared dependencies complete. This is a scheduling primitive, not an agent launcher: the host must still preflight model availability/capabilities and enforce native tool permissions before running each task.


## Agent loop detection

`AgentLoopGuard` tracks bounded fingerprints of tool name and arguments without retaining full tool outputs. It warns when an identical call repeats, stops persistent repetition, stops repeated identical error codes, and enforces a per-turn total call budget. Fingerprinting sorts object keys so equivalent argument objects match regardless of insertion order. Limits and history are bounded; callers can reset the guard between turns. The guard is a runtime primitive and must be wired into the live agent/tool execution loop by the host before it can interrupt real sessions.

## Custom specialist agents

`validateCustomAgentProfile` validates user-defined specialist profiles with a stable name, description, primary/subagent mode, optional model preference, temperature, bounded iteration budget, prompt, and per-tool permission rules. Permission resolution defaults to `ask`, disabled profiles resolve to `deny`, and resource-specific rules can narrow access. These profiles are declarative configuration only: they do not grant tools or override the host's native permission engine. User-authored prompts must be treated as lower-priority project/user instructions.


The custom-agent registry provides storage-agnostic list/get/save/remove/disable operations for up to 100 validated profiles. It supports primary, subagent, and shared availability modes, filters disabled agents by default, sorts names deterministically, and returns defensive copies so callers cannot mutate registry state indirectly. Durable persistence and the agent-picker UI remain host integration work.


## Meta Muse and Muse Code

- `venice-provider.ts`: Venice API profile, defensive live `/models` and `/models/traits` parsers, per-model privacy/capability/pricing metadata, and uncensored-model flag detection. The plugin currently uses live `/models` discovery at startup; traits, price display, web-search controls, and live paid-account verification remain pending.
- `abliterator-provider.ts`: OpenAI/Anthropic endpoint metadata, documented hosted model snapshot, prepaid-metered usage notes, and response passthrough contract. The live plugin currently registers the OpenAI-compatible adapter only; Anthropic Messages and credit reporting remain pending.
- `meta-muse-provider.ts`: Meta Model API endpoints, supported API surfaces, model-family profiles, modalities, and secret-reference requirements. The plugin now registers conversational Wonder/Spark/Ember entries through OpenAI-compatible chat/Responses routes; paid-account entitlement, pricing, image, and transcription verification remain pending.
- `muse-code-integration.ts`: capability profile for the external `muse` CLI, headless mode, `muse serve` session protocol, and `@muse-code/sdk`. It does not install or launch Muse Code.
- See [Meta Muse integration research](../../docs/developer/meta-muse-integration.md) for API, MCP, multi-agent, skills, hooks, local-model, and separate usemuse.me design connector analysis.


## Tamper-evident execution ledger

`execution-ledger.ts` provides a storage-agnostic, append-only event ledger for agent and Operator activity. Each bounded event records a session/workspace identity, actor, action, outcome, timestamp, sequence number, previous-event hash, and SHA-256 digest. Concurrent appends are serialized; reads verify the complete chain and fail closed on tampering or malformed history. Common API-key, bearer-token, password/secret assignments, GitHub/GitLab/Slack/npm tokens, AWS access-key IDs, JWT-shaped values, PEM private-key blocks, and credential-bearing URL/query parameters are redacted before persistence. Redaction is defense in depth, not a guarantee that arbitrary secrets in free-form summaries can always be recognized; callers must never pass raw prompts, tool arguments, outputs, or credentials. The event schema intentionally excludes prompts, raw tool arguments, model output, command output, and credentials.

The OpenCode server plugin now connects this ledger to the pinned tool lifecycle: `execute.before` records a `started` event and `execute.after` records `succeeded` or `failed` from the host-reported result. The adapter stores only session ID, agent, tool name, a SHA-256 workspace identifier, and a fixed summary; it deliberately omits prompts, arguments, outputs, and error details. Audit-write failures are best-effort and do not interrupt tool execution. This is an initial tool-event integration, not a complete Operator timeline: file, approval, MCP, recovery, and other lifecycle events are not yet connected, and the UI does not yet display ledger history. The host must provide encrypted durable storage, access control, retention/export/deletion policy, and atomic writes. Hash chaining detects accidental or unauthorized edits to stored history, but does not provide authenticity against an attacker who can rewrite the entire store and recompute hashes; stronger tamper resistance requires a host-held signing key or remote append-only sink.


## Remote MCP lifecycle coordinator

`remote-mcp-lifecycle.ts` adds a host-injected coordinator for remote MCP registration, explicit consent, HTTPS/loopback endpoint preflight, DNS answer classification, pinned-address connector handoff, redirect-revalidation requirements, tool inventory validation, ask-by-default per-tool permissions, health checks, revocation, and audit events. Its connector interface deliberately requires the host transport to pin validated addresses and revalidate every redirect; this module does not itself implement a network transport, DNS pinning, OAuth, durable storage, or a UI. A host must wire it into the actual MCP server lifecycle and provide a vetted connector before remote connections can be enabled. Regression tests cover consent, validation-before-connect, permission decisions, health failure, and revocation.


## Blender game-asset composition

The bundled `blender_asset_generator.py` accepts a reviewed JSON asset spec and builds editable Blender blockouts from an allowlisted primitive vocabulary: `cube`, `cylinder`, `sphere`, `torus`, `cone`, `plane`, `capsule`, and `icosphere`. Components can set bounded names, positions, rotations, material indices, and primitive-specific dimensions. Capsules are useful for stylized limbs, soft props, and wearable forms; low-subdivision icospheres are useful for foliage, rocks, and organic placeholder shapes. Icosphere subdivision is limited to 1–4 and component arrays are capped at 256 entries.

These primitives are editable graybox building blocks, not automatic production-quality topology. Artists still need to refine silhouettes, topology, UVs, texture sets, scale, collisions, LODs, rigging, and target-specific import settings. Weapon-shaped outputs remain fictional, non-functional props. Blender execution is approval-gated through the Operator host; the generator never executes spec-supplied Python.

Custom composition components also accept a boolean `smooth` option for per-part smooth shading. Curved primitives default to smooth shading; flat shapes default to flat shading. Cube components accept a bounded `bevel` width, defaulting to a small bevel based on the part dimensions. These controls are intentionally simple and bounded so an AI-generated asset spec can add readable edge treatment without embedding Blender Python.

### Named Blender assemblies

Each custom composition component may set an `assembly` label (1–48 characters; letters, numbers, spaces, dots, underscores, and hyphens). Parts sharing a label are organized into a dedicated Blender collection named `Wicked Assembly - <label>`, and each object receives a `wicked_assembly` custom property. Components without a label go into the `Main` assembly. This keeps a multi-part prop, wearable, vehicle blockout, or modular environment organized and independently selectable in Blender. Assembly labels are metadata and do not imply automatic rigging, joining, or game-engine prefab generation.

Chain blockouts support optional `segments` (2–64), `linkRadius`, `linkThickness`, and `spacing` (each positive and at most 0.5; thickness must be smaller than radius). The Operator starter-spec flow preserves these optional chain settings. Links are smooth-shaded, alternating torus rings for a readable first-pass chain silhouette; refine link proportions, closures, UVs, and target-specific scale in Blender before shipping.

Clothing blockouts accept optional `torsoWidth`, `torsoDepth`, `torsoHeight`, `sleeveLength`, and `sleeveDepth` dimensions. Each must be finite and between 0.1 and 3.0 Blender units; defaults produce a simple wearable torso with sleeves and cuffs. The Operator starter-spec flow carries these values into the asset JSON, and the task planner validates them before presenting the Blender command for approval. This remains a proportioned graybox—not a finished garment, cloth simulation, fitted avatar mesh, or rigged clothing item.

Accessory blockouts support `accessoryType` values `bag`, `backpack`, `mask`, `shoe`, and `cap`, with optional `accessoryWidth`, `accessoryHeight`, and `accessoryDepth` dimensions (0.1–2.5 Blender units). Backpacks include a main body, pocket, flap, and separate shoulder straps; masks include a shell, front panel, and side straps; shoes include an upper, sole, and toe panel; caps include a smooth crown, brim, and front patch. These are editable graybox assemblies, not final sculpted, rigged, or avatar-fitted assets.

Clothing blockouts accept `clothingStyle` values `shirt`, `hoodie`, `jacket`, and `vest`. Hoodies add a separate hood and drawstrings; jackets use two front panels and a center zipper strip; vests omit sleeves; hoodie, jacket, and vest styles add separate lower front pocket pieces. The existing torso and sleeve dimensions remain configurable. These remain editable graybox garments rather than finished cloth, UV-unwrapped, rigged, or avatar-fitted clothing.
