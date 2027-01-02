# Wicked Code — Living Roadmap, Handoff Checklist & Known Issues

> Keep this document current as development continues. It is the durable handoff record if work moves to another chat, developer, or machine. Update the checkboxes, bugs, suggestions, and progress log whenever code changes.
>
> Last updated after native custom-agent permission evaluation and initial Venice, Abliterator, and Meta Muse provider registration. GitHub MCP OAuth and DeepSeek capability-profile foundations remain in scope. The provider now reuses the existing workspace-bound file/command handlers and native approvals; UI execution controls remain gated on broader lifecycle and Windows validation. Re-check live HEAD and CI before continuing. Work on develop; do not alter main without explicit approval.

## Meta Muse integration

- [x] Add Meta Model API provider capability profile and unit tests for documented Muse Wonder, Spark, Ember, Image, and Voice Transcribe models.
- [x] Add Muse Code CLI/session-protocol capability profile and research notes for its MCP client, skills, hooks, subagents, and workflows.
- [x] Register Meta Muse conversational Wonder/Spark/Ember models in the live OpenCode provider registry with native host-managed API-key credentials (paid-account entitlement and pricing verification pending).
- [ ] Refresh Muse model availability, account entitlements, and pricing dynamically; add image-generation and transcription routes.
- [ ] Implement the Muse Code SDK session adapter with workspace confinement, approval forwarding, and cancellation.
- [ ] Evaluate Muse Spark Open and Muse Glimmer artifacts for local AMD/NVIDIA inference and license compatibility.
- [ ] Add optional usemuse.me MCP design-canvas connector after host/account configuration.

## Checklist rules

- [ ] = not done or not yet verified.
- [x] = implemented in the repository. This does not automatically mean live-service or manual testing passed.
- Label verification precisely: unit tested, CI verified, Windows smoke tested, live service tested, or manual verification pending.
- Check items off only after implementation and relevant tests. Documentation alone does not complete a feature.
- Reopen items when regressions appear. Move obsolete tasks out instead of leaving duplicate TODOs.
- Add confirmed bugs with reproduction details; distinguish confirmed defects from missing features and unverified integrations.
- Keep secrets out of logs, use argv arrays (never shell-string concatenation), confine file access to approved workspaces, preserve approval gates, and never silently trigger paid cloud work.

## 1. Product direction and requirements

- [x] Wicked Code identity and repository established.
- [x] OpenCode-based foundation/submodule strategy documented.
- [x] Familiar coding-agent workflow plus cyberpunk/glass visual direction recorded.
- [x] Local-first, provider-flexible approach documented.
- [x] Hardware target recorded: Windows x64, 16 GB RAM, 12 GB VRAM, AMD and NVIDIA where supported.
- [ ] Finalize architecture diagram and package boundaries against the pinned upstream version.
- [ ] Define supported Windows versions, update policy, release channels, and rollback behavior.
- [ ] Publish feature matrix: stable, experimental, planned, unsupported.
- [ ] Define opt-in telemetry fields, retention, export, and deletion policy.
- [ ] Define accessibility targets: keyboard-only use, screen readers, contrast, reduced motion, scalable text.

## 2. Foundation, upstream, builds, and releases

- [x] OpenCode pinned as a Git submodule under upstream/opencode.
- [x] Wicked overlay/plugin packages and reproducible Bun build scripts exist.
- [x] CI builds plugin bundles and stages them through OpenCode's local-plugin discovery layout.
- [x] CI resolves both plugin entrypoints using the host resolver.
- [x] Windows installer PowerShell syntax is checked in CI.
- [ ] Validate clean clone and recursive submodule initialization.
- [ ] Run a clean reproducible build on Windows 10/11 x64.
- [ ] Manually test install, upgrade, rollback/downgrade, and uninstall.
- [ ] Verify installer preserves existing OpenCode settings and unrelated plugins.
- [ ] Add signed Windows installer and document certificate/renewal process.
- [ ] Add release pipeline, checksums, provenance, SBOM, and upgrade notes.
- [ ] Audit licenses of upstream and bundled dependencies before distribution.
- [ ] Establish upstream update cadence and documented conflict/rebase process.
- [ ] Add dependency pinning, vulnerability review, lockfile, and update policy.

## 3. Model Hub and local inference

Existing foundations:
- [x] Hardware probing and backend candidate detection.
- [x] Hardware-aware inference profiles and conservative low-memory planning.
- [x] Model-family catalog and artifact metadata assessment.
- [x] Read-only local discovery for Ollama, LM Studio, llama.cpp, vLLM, Jan, KoboldCpp, and LocalAI; LocalAI readiness is checked separately and supports a custom loopback port.
- [x] Provider-neutral install state, progress, retries, cancellation, and trusted HTTPS descriptors.
- [x] Streamed model downloads with size/SHA-256 verification, partial cleanup, and safe publication.
- [x] Ollama native pull progress/cancellation and persistent install records.
- [x] llama.cpp local server lifecycle controls and loopback health checks.
- [x] Per-agent model assignment data model and server persistence foundation.

Remaining:
- [ ] Mount Model Hub panel into actual upstream application navigation (current panel source is standalone/not mounted).
- [ ] Wire agent model assignments into live OpenCode session and agent routing.
- [ ] Add model catalog source adapters, freshness timestamps, and availability status.
- [ ] Add LM Studio-specific model installation/import.
- [ ] Add standalone llama.cpp binary acquisition/verification or guided install; executable is currently a separate prerequisite.
- [ ] Validate AMD acceleration on real supported hardware; record driver/backend versions.
- [ ] Validate NVIDIA CUDA acceleration on real supported hardware.
- [ ] Validate Vulkan and CPU fallback on representative Windows systems.
- [ ] Score model fit using context, quantization, architecture, RAM, VRAM, and task.
- [ ] Add pause/resume downloads across app restarts and disk-space preflight.
- [ ] Add safe model deletion with confirmation, active-model checks, and recovery.
- [ ] Display model license, source, revision, hash, and provenance on every install path.
- [ ] Add provider outage UX and redacted diagnostic export.
- [ ] Test concurrent downloads, cancellation races, corrupted artifacts, and low disk.
- [ ] Benchmark/tune 12 GB VRAM and 16 GB RAM profiles on real hardware.

## 4. Agents, orchestration, memory, autonomy

- [x] Specialist agent profiles and role-to-model assignment foundations.
- [x] Project instructions via AGENTS.md / WICKED.md.
- [x] Plan/Build/Explore modes and autonomy-profile metadata.
- [x] Parallel task planning/scheduler data model.
- [x] Agent loop-guard foundation.
- [ ] Verify live role routing and fallback behavior in OpenCode sessions.
- [ ] Implement actual parallel agent dispatch; current scheduler/planner does not launch workers itself.
- [ ] Integrate Observer/Reflector memory into the live agent loop.
- [ ] Add user-visible memory review, edit, retention, and project reset controls.
- [ ] Enforce per-tool autonomy preferences at policy boundary; UI metadata alone is not enforcement.
- [x] Add bounded local task-template library primitives: validated list/read/save/delete, explicit replacement, atomic writes, symlink rejection, traversal-safe IDs, 256 KiB documents, and 200-entry cap.
- [x] Connect list/load/save/delete and prepare-plan operations to Operator IPC and GUI controls; deletion requires native confirmation and saves never silently replace existing IDs.
- [x] Imported templates prepare a fresh pending task plan for the selected workspace, with new ID, reset results/status/approvals, and mandatory approval flags for edit/command steps. Preparation never executes steps.
- [x] Connect reviewed plans to the task execution engine with per-step approval gates; no automatic replay. Production provider composition is integration-tested; broader lifecycle/Windows coverage remains.
- [ ] Add task cancellation, pause/resume, retry, deadlines, and restart recovery.
- [x] Add a tested storage-agnostic append-only execution-ledger primitive with sequence numbers, SHA-256 hash chaining, integrity verification, bounded event fields, and pre-persistence credential redaction.
- [x] Connect OpenCode `execute.before` / `execute.after` hooks to record minimal started/succeeded/failed tool events. This is server-side capture only; it is not yet unified with the separate Operator GUI journal.
- [ ] Extend capture to file, approval, MCP, recovery, and other host lifecycle events; bridge server events into a verified user-visible audit timeline with safe export and retention controls.
- [ ] Add context-budget management and source-linked summarization.
- [ ] Require explicit checkpoints for destructive, network, install, and paid actions.
- [ ] Test multi-agent conflicts, duplicate edits, stale context, and concurrent workspace writes.

## 5. Wicked Operator and CLI tools

- [x] Typed Operator RPC boundary and workspace selection foundation.
- [x] Workspace-confined file access and safe attachment handling.
- [x] Add a tested workspace file-operation permission policy: relative-path validation, independent read/write/secret/bulk-delete scopes, approval requirements, 2 MiB text-write cap, and 100-item bulk cap. Policy only; filesystem CRUD host/GUI integration remains open.
- [x] Define computer-use permission/controller contract for screenshots, accessibility inspection, input control, external actions, independent revocation, sensitive-action confirmation, and emergency stop. No real OS adapter is claimed yet.
- [x] Add explicit-confirmation one-shot primary-display screenshot capture via Electron desktopCapturer, 8 MiB PNG cap, and local Operator preview; screenshot bytes are not automatically sent to models or persisted.
- [ ] Implement Windows desktop capture/session adapter with foreground-window targeting, multi-monitor/DPI handling, UI Automation, mouse/keyboard input, action history, and reliable emergency stop.
- [ ] Add visual model routing for full-resolution user-selected images and screen captures, OCR, PDF/document page rendering, and multi-image context with size/retention controls.
- [x] Connect workspace text-file read-only preview through Operator IPC/UI with workspace containment, symlink-target rejection, UTF-8 validation, secret-path policy, and 2 MiB cap.
- [x] Add approval-gated exclusive new UTF-8 file creation through main-process IPC; existing targets are never overwritten.
- [ ] Implement remaining workspace file CRUD (edit, copy, move, rename, delete, directory creation) with canonical-path checks, symlink/junction defenses, atomic writes, overwrite previews, and approval prompts.
- [x] Add a bounded, redacted Operator action journal with command/desktop/file/workflow/approval/system event types, filtering, text and event limits, and opaque artifact references. Unit tested and connected to local plugin storage plus a refreshable GUI timeline for command and text-file events; desktop and broader file-operation events remain open.
- [x] Add a compare-before-restore recovery policy with SHA-256 verification, conflict detection, 2 MiB and 30-day bounds, safe relative paths, and mandatory approval; policy tests only, not a connected restore service.
- [ ] Add recoverable file operations (trash/undo, snapshots or patch-based rollback) and a durable user-visible file/action audit log.
- [ ] Add browser automation adapter (Playwright/CDP) separately from OS-wide desktop control; include domain/session permissions and explicit confirmation for submissions/purchases/messages.
- [x] Allowlisted argv-only command policy; no shell wrappers.
- [x] Approval gates for writes, builds, and network operations.
- [x] Developer tool catalog supports CLI/application/library/MCP kinds.
- [x] CLI-only catalog filter in GUI.
- [x] Comfy CLI metadata and Windows setup guidance.
- [x] Reviewable Comfy CLI setup plan creates a project-local `.venv`, checks Python version first, and installs through that environment on Windows/macOS/Linux; automated plan tests added. The plan is not an executor and commands still require user approval.
- [x] Catalog tests cover ComfyUI, coding agents, API, and build tools.

Remaining:
- [x] Detect executable presence on PATH without executing discovered tools; Windows PATHEXT handling is covered by unit tests. This does not verify versions or prove runtime compatibility.
- [ ] Add version probing with per-tool fixed argv adapters, timeouts, output caps, and redaction; improve Windows app-alias/PATH diagnostics.
- [ ] Show installed, missing, outdated, incompatible, and unknown states accurately.
- [ ] Add platform-aware installation plans: PowerShell, winget, Scoop, pipx/uv, Cargo, npm, official installers.
- [ ] Require review before installation; show source, version, license, privileges, and changes.
- [x] Generate a Comfy CLI setup plan scoped to the explicitly selected project virtual environment; never target global Python.
- [ ] Add execution adapter for the reviewed Comfy CLI plan with explicit per-step approval, cancellation, timeout, bounded output, and environment validation.
- [ ] Validate Comfy CLI command syntax against a pinned release before invoking it.
- [ ] Add safe argv adapters for Git, GitHub CLI, Docker, ripgrep, jq/yq, HTTPie/Hurl, uv, Cargo, FFprobe, and Hugging Face CLI.
- [ ] Add tool-specific capabilities and permissions; do not create a generic unrestricted command switch.
- [ ] Add timeouts, cancellation, bounded stdout/stderr, redaction, process-tree termination, structured exit results.
- [ ] Test Windows quoting, spaces, Unicode, symlinks, junctions, UNC paths, traversal, and long paths.
- [ ] Verify downloaded executable signatures/hashes where supported.
- [ ] Add CLI diagnostics screen and copyable redacted troubleshooting report.
- [ ] Document optional tools and which product features work without them.

## 6. ComfyUI and creative generation

Existing foundations:
- [x] Loopback-only ComfyUI client with redirect/timeout controls.
- [x] Response body and workflow request byte limits.
- [x] API workflow validation; UI-format exports rejected.
- [x] Approval-gated workflow submission.
- [x] Queue/history/job tracking and safe output asset handling.
- [x] Bounded model catalog discovery from node metadata.
- [x] Model families include checkpoint, LoRA, VAE, ControlNet, upscale, embedding, CLIP, UNet, CLIP Vision, Style Model, IP-Adapter, Motion Model, Hypernetwork, and GLIGEN.
- [x] Workflow model-input caps and catalog UI rendering bounds.
- [x] Workflow preset library, import/export, prompt library, and generation-history foundations.
- [x] Job and optional CLI documentation.

Remaining:
- [ ] Run end-to-end smoke test against a real local ComfyUI instance on Windows.
- [ ] Verify server-version variants for object_info, queue, history, system_stats, and prompt endpoints.
- [x] Add workflow model diagnostics against the supplied live catalog: exact node/input match, currently advertised choices, stale selection warnings, and an explicit unknown state when no catalog is available. A stale choice is not claimed to be absent from disk.
- [x] Surface exact node/input model availability diagnostics in the workflow editor, including unknown state when no catalog is available. UI integration is implemented; live ComfyUI verification remains pending.
- [x] Distinguish a failed `/object_info` request from a successful catalog that does not advertise a workflow node class. A fetch failure now leaves node availability unknown and blocks submission; it does not label every class missing.
- [x] Give actionable guidance for unadvertised classes: check the exact class name, install/enable the matching extension, restart ComfyUI, and inspect again. The diagnostic explicitly allows for missing, disabled, renamed, or version-incompatible extensions rather than guessing which cause applies.
- [x] In the workflow editor, label these as classes not advertised by the catalog (not proof of absence) and explain catalog error versus not-yet-checked states. Follow-up UI wording commit `752ceb8`; CI run 50465709873 pending at last check.
- [x] Add a versioned ComfyUI workflow portability report: deduplicated node-class requirements, target-catalog comparison, exact catalog-backed model selections, conservative unknown/error states, preparation checklist, and bounded JSON export. Utility tests passed run 50466212552; GUI/catalog integration CI run 50493485518 is pending.
- [x] Fetch the installed-package inventory from the local ComfyUI-Manager /customnode/installed endpoint and compare it against required manifests in the workflow inspector. The adapter preserves unknown node classes, dependencies, and restart metadata when Manager does not publish them; inventory completeness remains false because packages installed outside Manager may not be represented.
- [ ] Verify Manager API compatibility across supported versions and test against a real local Windows ComfyUI installation.
- [x] Add pre-submit readiness report: live catalog required, unavailable node types and stale model selections block submission, output nodes counted, and warnings displayed.
- [x] Validate API-format connection tuple shape, referenced node existence, and output indexes when the catalog exposes output slots; show exact link issues in the editor and block submission.
- [x] Validate required inputs, primitive types, numeric ranges, and combo choices when the live object_info schema explicitly describes them; show exact issues and block submission.
- [x] Add a conservative resource-estimate API that compares explicit per-model VRAM/RAM metadata against safety-reserved hardware budgets; unknown/partial metadata never produces a false fit claim.
- [x] Add an explicit on-demand hardware probe to ComfyUI and display detected RAM/GPU, runtime candidates, and conservative capacity budgets in the editor; candidates are not treated as initialized backends.
- [x] Add persistent, editable per-model VRAM/RAM profiles (up to 200), bounded validation, duplicate-name upsert, delete, and integration with conservative workflow resource estimates. Values are explicitly user-supplied; no filename-based inference.
- [x] Add versioned, bounded JSON import/export for model resource profiles; validate before persistence and merge without overwriting existing local model names.
- [x] Improve AMD GPU identity/VRAM discovery using AMD SMI and ROCm SMI total-memory probes, with explicit byte/MB/GiB conversion and tests that distinguish total from used memory.
- [ ] Add curated trusted model metadata sources and live Windows/AMD/NVIDIA validation.
- [ ] Add safe custom-node install/update with source allowlist, license review, version pinning, and restart approval.
- [ ] Add model download manager with folder mapping, hash/size verification, duplicate detection.
- [ ] Add workflow gallery with tags, search, favorites, version history, provenance.
- [ ] Add image/video/GIF/audio/3D workflow examples and required node/model manifests.
- [ ] Add output gallery, previews, metadata, open-folder, and cleanup controls.
- [ ] Add generation progress, cancel/retry, and restart recovery.
- [ ] Add bounded batch generation and per-item status/cost estimates.
- [ ] Add Comfy CLI adapter only after command verification and approval-policy integration.
- [ ] Add ComfyUI Skill CLI adapter only after license, supply-chain, and behavior review.
- [ ] Test offline server, missing nodes, corrupt history, huge responses, and queue truncation.

### Blender and game-engine asset generation

- [x] Add a workspace-confined, approval-gated Blender CLI planner; planning never launches Blender or writes output files.
- [x] Add a procedural Blender generator for editable fictional props, chains, clothing, vehicle parts, and environment/map blockouts.
- [x] Add static urban/community venue blockouts: public parks, skate parks, recreation centers, aquatic centers, outdoor amphitheaters, an outdoor multi-sport complex, a campground with tent/RV sites and amenities, a marina with docks, moorings, boats, launch ramp, and harbor facilities, and an airport terminal with runway/taxiway/apron blockout, passenger concourse, boarding bridges, control tower, and cargo hangar.
- [x] Register each venue feature consistently in the TypeScript planner, Python generator allowlist/dependency checks, Operator request types, and regression tests.
- [ ] Run the generated scenes in supported Blender versions and inspect geometry, materials, scale, and export artifacts.
- [ ] Validate exports inside Roblox Studio, FiveM/GTA V toolchains, Unity, and Unreal; confirm collision, UV/material, LOD, and target-specific packaging requirements.
- [x] Generate editable collision bounding-box helpers and non-destructive Decimate LOD1/LOD2 blockouts.
- [x] Export base meshes, collision proxies, LOD1, and LOD2 as separate FBX/GLB interchange handoffs and list expected files in the approval plan; Blender exporter/runtime behavior and target-engine acceptance still require live validation.
- [ ] Add richer mesh topology, production UV/material authoring, reusable asset presets, and target-specific collision/LOD naming profiles.
- [ ] Add real Blender installation/version discovery and an approved generation/export execution flow.

## 7. Media editing and production

- [x] FFmpeg argument planning for exports, clips, GIFs, captions, audio mix, and batch jobs.
- [x] Timeline project model, autosave/recovery, revisions, templates, import/export foundations.
- [x] Waveform, keyframe, automation, gain, track ordering, snapping, ripple, source-slip foundations.
- [x] Smart Cut silence detection and Faster-Whisper integration.
- [x] Transcript editing, speaker profiles, TXT/VTT/SRT/ASS exports, persistent caption presets.
- [x] KLIPY search/favorites integration foundations.
- [ ] Run real Windows FFmpeg render tests for every export preset and inspect outputs with FFprobe.
- [ ] Add frame-accurate preview/render parity tests; browser preview is best-effort and may drift in A/V timing.
- [ ] Add persistent render queue, progress, cancellation, retry, crash recovery.
- [ ] Validate codecs, variable frame rate, rotation metadata, audio channel layouts.
- [ ] Add proxy media generation and relinking for large sources.
- [ ] Add loudness normalization, peak checks, and audio export presets.
- [ ] Add subtitle safe-area preview, font fallback, multilingual font checks.
- [ ] Add transition/effect render parity and timeline edge-case tests.
- [ ] Add project packaging/collect-media with missing-file report.
- [ ] Verify KLIPY production credentials, rate limits, attribution, and license metadata.
- [ ] Add authorized media-source workflow and copyright/terms reminders.

## 8. Reverse engineering and security analysis

- [x] Binary audit case library, findings, notes, import/export, archive validation.
- [x] Scanner correlation and normalized finding-import foundations.
- [x] YARA-X, capa, Detect It Easy, Binwalk command planning and output parsers.
- [x] Workspace confinement and approval-aware scanner execution foundations.
- [x] VirusTotal, MalwareBazaar, NVD lookup adapters/documentation foundations.
- [x] IDA Pro MCP integration documentation and Model Hub toggle.
- [x] Add a pinned REA MCP launch profile with absolute-workspace validation and Node.js engine-range preflight; tests are authored, CI verification pending.
- [ ] Validate scanners against benign fixtures and malformed files.
- [ ] Run scanner integrations on Windows and document external binary versions.
- [ ] Verify per-scanner timeout, memory/output limits, cancellation, process cleanup.
- [ ] Verify threat-intel secrets are never logged/exported; test provider errors and rate limits.
- [ ] Verify IDA Pro MCP compatibility with supported IDA/Hex-Rays versions and local endpoint binding.
- [ ] Build the REA MCP connection manager: approved install/launch, protocol handshake, tools/resources/prompts inventory, health state, cancellation, and shutdown.
- [ ] Add backup/diff-based REA skill installation and an Evidence viewer with source references, coverage, unknowns, and report export.
- [ ] Add isolated REA analysis workspaces with artifact hashes/provenance, resource budgets, and explicit approval for runtime instrumentation or patching.
- [ ] Review licenses/provenance for third-party IDA plugins and SourceForge artifacts before bundling.
- [ ] Add JSON/Markdown/PDF reports with evidence references and confidence limitations.
- [ ] Add regression corpus for duplicate findings, malformed paths, and archive bombs.

## 9. UI, themes, backgrounds, accessibility

- [x] Cyberpunk/glass visual direction documented.
- [x] Theme/background selector foundation exists.
- [ ] Mount all themes in actual desktop UI and verify contrast.
- [ ] Add user-imported static backgrounds with safe handling and reset.
- [ ] Add GIF/video backgrounds with size/duration limits and reduced-motion fallback.
- [ ] Add fit, position, opacity, blur, dim controls and per-workspace persistence.
- [ ] Add final logo/app icon assets after user supplies or approves artwork.
- [ ] Add responsive layouts and high-DPI scaling.
- [ ] Add keyboard navigation, focus indicators, screen-reader labels, reduced motion.
- [ ] Add visual regression tests for themes.
- [ ] Test long paths, large font settings, light/dark/high-contrast modes.

## 10. Tests, known gaps, and bugs

- [x] Runtime unit-test workflow exists.
- [x] GUI SDK typecheck, plugin build/staging, and host-loader checks exist.
- [x] Windows installer syntax CI exists.
- [x] Windows x64 installer packaging, artifact/bootstrap verification, and packaged install/launch CI passed in run [53226220686](https://github.com/Tone730/WickedCode/actions/runs/53226220686); this is isolated-runner validation, not a physical target-PC acceptance test.
- [x] Workflow runs cancel superseded runs on the same branch and use explicit job timeouts.
- [x] README displays a live GitHub Actions status badge for the develop branch.
- [x] Latest ComfyUI resource-profile implementation passed unit tests, GUI SDK typecheck, plugin build/staging/host-loader validation, and Windows installer syntax (run 50462670604).
- [x] Latest CLI metadata, filter, and metadata-test CI runs completed successfully (runs 50460394302, 50460403369, 50460408833).

Still required:
- [ ] Windows desktop end-to-end smoke test: install, launch, settings, model discovery, command approvals, uninstall.
- [ ] Live integrations for Ollama, LM Studio, llama.cpp, and ComfyUI using opt-in local fixtures.
- [ ] End-to-end tests proving model assignments reach actual agent sessions.
- [ ] Security regression suite: traversal, symlink/junction escape, malicious filenames, command injection, secret redaction, redirects, oversized payloads.
- [ ] Fuzz/property tests for workflow JSON, model metadata, scanner output, import/export, persisted records.
- [ ] Performance tests for large catalogs/workflows, long transcripts, and large timelines.
- [ ] Crash/restart tests for downloads, renders, jobs, and project recovery.
- [ ] Coverage thresholds for security-critical parsers and policy modules.
- [ ] CI summary distinguishing automated checks from manual/live tests.

### Known gaps to track (not all are confirmed bugs)

- [ ] Model Hub panel source exists but is not mounted in upstream app navigation.
- [ ] Agent assignment persistence exists, but live session routing is not yet verified/integrated.
- [ ] Parallel task scheduler plans work but does not launch parallel agents.
- [ ] Computer-use controller is a permissioned contract only; no production Windows/macOS screen-capture, accessibility, mouse, or keyboard adapter is connected.
- [ ] Workspace file listing and attachments exist, but full file create/read/edit/copy/move/rename/delete operations and undo are not yet exposed through Operator UI/IPC.
- [ ] Image/audio/video/document intake classifies media and provides bounded previews; classification is not equivalent to full vision/OCR/document understanding.
- [ ] Autonomy preferences are metadata/UI only; host permissions remain authoritative.
- [ ] llama.cpp executable must currently be installed separately.
- [ ] AMD/NVIDIA acceleration has unit coverage, but real target-hardware acceleration is unverified.
- [ ] ComfyUI tests are mocked; live local-server compatibility is unverified.
- [ ] AMD VRAM parsing is covered by mocked AMD SMI/ROCm SMI output; real driver/tool output varies and must be validated on physical AMD hardware.
- [ ] Comfy CLI command names/options can drift; pin and validate before execution.
- [ ] Browser media preview may drift from final FFmpeg A/V output.
- [ ] Media pipeline planning exists, but full Windows render matrix is unverified.
- [ ] Physical Windows desktop smoke test is pending. CI now builds the Windows x64 installer and verifies packaged install/launch, but does not validate the user's target PC, settings/model routing, real AMD/NVIDIA acceleration, or full uninstall/recovery.
- [ ] External scanner binaries/credentials are not all available in CI.
- [ ] CLI catalog entries are discovery metadata, not proof of installation or execution adapters.

- [x] Expose the target catalog's full bounded node-class list through the GUI RPC so portability comparisons use actual `/object_info` class names, not a synthetic empty catalog.
- [x] Preserve full mismatch counts and the `needs-attention` status even when detailed node display is capped at 500; add regression coverage for a 501-class workflow.

### Confirmed bugs

No reproducible open bug is currently recorded. Do not label missing features or unverified integrations as bugs.

### Resolved bugs

- [x] BUG-COMFY-RESOURCE-PROFILE-STAGING — GUI typecheck could not resolve the new `comfyui-model-resources` module because the CI staging script did not copy it into the upstream GUI plugin runtime directory. Fixed by explicitly staging and asserting the module exists before typecheck (commits `c189407`, `598f2ca`); regression verified by successful run `50462670604`.

Bug template:
- [ ] BUG-XXX — title; severity; affected version/commit; OS/environment; reproduction steps; expected result; actual result; logs; owner/fix; regression test.

When a bug is fixed, keep the record with fixed commit and regression test, then move it to a resolved-bugs section or close the linked issue.

## 11. Suggested additions and improvements

- [ ] Project Doctor: one-click diagnostics for OS, dependencies, GPU/runtime, models, ports, permissions, disk, and safe repair suggestions.
- [ ] Portable project bundle: prompts, workflows, model references, tool versions, environment manifest; exclude secrets by default.
- [ ] Reproducible generation manifest: workflow hash, node versions, model hashes, seed, parameters, runtime versions.
- [ ] MCP/ACP connection manager: inspect servers, permissions, tools, health, logs, and per-project enablement.
- [ ] Signed plugin marketplace: manifests, source/license, permission declarations, pinned versions, rollback.
- [x] Workflow portability checker: compare required nodes/models with target ComfyUI and generate a reviewable preparation checklist and versioned JSON report. Safe installation remains a separate approval-gated task.
- [x] Portable ComfyUI handoff package: bundle API workflow JSON, required node classes, known model selections, and a target portability snapshot; validate package version, UTF-8 size, embedded workflow, and requirement consistency before loading into the editor. Import never submits or installs.
- [ ] Prompt/workflow diff and restore.
- [ ] Shared bounded local queue for model downloads, ComfyUI jobs, FFmpeg renders, and agent tasks.
- [ ] Resource monitor for VRAM/RAM/CPU/disk and job estimates.
- [ ] Usage/cost dashboard separating local compute, API usage, and Comfy Cloud costs.
- [ ] OS credential-store integration, scoped tokens, rotation guidance, redacted diagnostics.
- [ ] Accessibility/localization framework.
- [ ] Backup/restore with preview and selective restore.
- [ ] Extension SDK with documented contracts, sample extension, compatibility matrix, and test harness.

## 12. Handoff steps for another chat/developer

1. Read README.md, this roadmap, CONTRIBUTING.md, and docs/upstream-integration.md.
2. Check live branch/HEAD. Continue on develop; leave main untouched.
3. Inspect latest Actions runs and failure logs before editing.
4. Inspect current branch state/recent commits; do not assume the SHA in this document is still HEAD.
5. Choose the highest-priority unchecked task with dependencies satisfied.
6. Fetch current file contents and latest SHA before every edit; avoid overwriting concurrent changes.
7. Add/update tests with every behavior change.
8. Wait for CI and record run ID, URL, and exact outcomes.
9. Update this roadmap and README checklist in the same batch. Check off only what is implemented and verified.
10. Report commit SHA, files changed, checks passed/failed/pending, and remaining limitations.

## Progress log

- 2027-01-02 — Added the airport-terminal Blender blockout on draft PR #230: runway and threshold/centerline markings, parallel taxiway and connector, apron stands, glazed passenger concourse, five static boarding bridges, check-in counters, baggage carousel, control tower, cargo hangar, baggage-cart props, apron bollards, runway edge lights, and landscaping. Registered planner/Python/Operator allowlists, roads/terrain/building dependencies, feature cap, and accepted/rejected planner regression test. Geometry has not yet been run in Blender or imported into a target game.
- 2027-01-02 — Added explicit separate FBX/GLB export groups for base meshes, collision proxies, LOD1, and LOD2 on draft PR #229. The approval plan now lists each expected handoff and tests the paths; the generator records export groups and exporter warnings in its manifest. This prevents the existing collision/LOD blockouts from being omitted from interchange exports. Exporter availability and output quality remain unverified until run in Blender and inspected in target editors.

- 2027-01-02 — Added the marina Blender blockout on draft PR #228: harbor basin, quay and promenade, main dock and finger piers, mooring bollards/cleats, static small-boat silhouettes, harbor master office, maintenance shed, covered craft storage, boat ramp, service dock, decorative kiosk, trailer parking, breakwater, navigation buoys, benches, and lighting. Registered planner/generator/Operator feature, roads/terrain/building dependencies, and accepted/rejected planner regression test. CI pending; geometry has not yet been executed in Blender or imported into a target game.

- 2027-01-02 — Added the campground Blender blockout on draft PR #227: tent pads and A-frame tents, rental cabins, check-in/ranger lodge, restroom/shower building, RV pads and utility pedestals, gravel paths, lake surface, accessible fishing pier, inert stone fire rings, picnic tables, trail information, waste/recycling stations, and forest props. Registered planner/generator/Operator feature, required roads/terrain/building dependencies, and accepted/rejected planner regression test. CI pending; geometry has not yet been executed in Blender or imported into a target game.

- 2027-01-01 — Windows packaging milestone: run [53226220686](https://github.com/Tone730/WickedCode/actions/runs/53226220686) passed runtime tests, Python worker checks, installer syntax, Windows x64 installer build, installer artifact verification, desktop bootstrap-resource verification, packaged install/launch, and artifact upload. The installer artifact was uploaded as `wicked-code-windows-x64-installer` (about 2.95 GB). This is CI-runner validation; physical target-PC, model-routing, GPU-acceleration, and full uninstall tests remain open.
- 2027-01-01 — Added the outdoor multi-sport complex Blender blockout on draft PR #226: marked soccer field and goals, running track, two fenced tennis courts, outdoor basketball court, grandstand, changing facility, concessions, scoreboard, equipment storage, accessible promenade, parking, floodlights, and landscaping. Registered the feature and roads/terrain/building dependencies across planner, generator, Operator types, and regression tests. CI run [53228136047](https://github.com/Tone730/WickedCode/actions/runs/53228136047) started; Python generator syntax and worker safety job passed, while runtime/typecheck and Windows packaging jobs were still running at documentation update. Actual Blender scene execution and target-game import validation remain unverified.


- 2026-12-19 — Researched `Wing9897/opencode-infinity` and documented an integration plan. Added OpenCode Infinity plus expanded DNS, ISP, OSINT, and reverse-engineering tool catalog entries and regression assertions. Added `continuous-run-profile.ts` as a policy-only foundation for bounded rounds, duration/tokens/spend, retries, prompt rotation, and mandatory mutation approval. Expanded the Operator command policy so new network tools require per-command network approval and reverse-engineering CLIs require per-command approval. CI run [50538988921](https://github.com/Tone730/WickedCode/actions/runs/50538988921) passed: 862 tests across 127 files (3,407 assertions), OpenCode SDK type-check, plugin build/staging, artifact upload, and Windows installer syntax. Live orchestration/UI, managed scan workflows, and actual tool installation remain pending.
- 2026-12-19 — Added a pinned REA MCP launch-profile/preflight module (`rea-mcp-profile.ts`) and boundary tests. It validates the upstream Node.js engine range and absolute workspace paths, but intentionally does not install or launch REA; MCP manager, skill installer, and Evidence UI remain open. The prior CI run [50538528692](https://github.com/Tone730/WickedCode/actions/runs/50538528692) exposed a NUL-test fixture encoded as literal backslash-zero; corrected it in commit `09b5156`. Follow-up run [50538602098](https://github.com/Tone730/WickedCode/actions/runs/50538602098) passed: runtime tests, pinned OpenCode SDK type-check, plugin build/staging, artifact upload, and Windows installer syntax.
- 2026-12-19 — CLI catalog expanded and Comfy CLI setup metadata clarified; CLI-only GUI filter added; targeted CI runs 50460394302, 50460403369, 50460408833 completed successfully. This is catalog/discovery/UI work, not yet a real CLI installer or execution adapter.
- 2026-12-19 — Living roadmap and handoff checklist created. Existing foundations are separated from live integration and manual verification still required.
- 2026-12-19 — Added a platform-aware Comfy CLI setup plan that checks Python first, creates a project-local `.venv`, and installs Comfy CLI only through that environment. Added Windows and POSIX plan tests. CI runs 50460693763 and 50460703148 completed successfully.
- 2026-12-19 — Added ComfyUI workflow model availability reports. Reports identify exact node/input selections that are not in the supplied catalog, count available/stale selections, and report unknown when no catalog is available. Tests cover stale values and the no-catalog state. UI integration and real-server verification remain open.
- 2026-12-19 — Added a pre-generation readiness report and enforced it again in the server-side submission handler. A live catalog is required; unavailable node types and stale model selections block submission. Added connection tuple, target-node, and catalog-advertised output-index checks with editor diagnostics. Added schema-driven checks for required inputs, primitive types, numeric ranges, and combo choices where object_info supplies those definitions. Real ComfyUI integration and trusted per-model resource metadata remain open.

- 2026-12-19 — Connected ComfyUI resource planning to an explicit hardware-probe action. The editor now displays detected platform, system RAM, GPU identity/VRAM when available, runtime candidates, and safety-reserved capacity budgets. The probe is on-demand rather than run on every inspection; unknown per-model requirements remain unknown. Also declared readiness diagnostics in the strict RPC output schema so the UI contract matches the server response.

- 2026-12-19 — Audited the CI workflow after the ComfyUI hardware RPC integration. Confirmed run 50462164529 on commit 9422ee6 completed successfully: runtime tests and Windows installer syntax both passed. Added per-branch concurrency cancellation and bounded job timeouts to prevent stale overlapping runs and indefinitely stuck jobs. Added a live develop Actions badge to README. Workflow-hardening commit `c9a071e` passed run 50462399041.
- 2026-12-19 — Added persistent ComfyUI model resource profiles with validation, case-insensitive upsert, deletion, and resource-estimator integration. Added tests for normalization, invalid numbers, duplicates, immutability, and the 200-profile cap. First CI attempt found a real staging defect: the GUI typecheck sandbox did not copy the new runtime module. Fixed the staging workflow and added an explicit pre-typecheck file assertion. Run 50462670604 on commit 598f2ca passed runtime tests, GUI SDK typecheck, plugin bundle build, OpenCode config staging/host-loader validation, and Windows installer syntax. Resolved bug BUG-COMFY-RESOURCE-PROFILE-STAGING; real ComfyUI and physical GPU validation remain open.
- 2026-12-19 — Added versioned portable JSON import/export for ComfyUI model resource profiles, a 2 MB bundle limit, strict schema/value validation, and merge semantics that preserve local profiles on case-insensitive name collisions. Added round-trip, malformed/unsupported/oversized bundle, merge, and timestamp tests. Improved AMD hardware probing to read total VRAM from AMD SMI output and ROCm SMI `--showmeminfo vram`, converting MB/GB/bytes safely and not using the used-memory value. Tests exposed two issues (escaped line-break handling in a mock AMD name and checking empty input before bundle size); both were fixed. Final CI run 50463100895 on commit 77661f4 passed runtime tests, GUI SDK typecheck, plugin build, OpenCode staging/host-loader validation, and Windows installer syntax. Real AMD hardware and live ComfyUI checks remain open.

- 2026-12-19 — Improved ComfyUI preflight diagnostics: catalog request failure is now a distinct `error` state (unknown node availability), while a successful catalog that omits a class lists the exact class and gives safe recovery guidance. The server inspection RPC returns structural results and an explicit blocker instead of collapsing a catalog outage into a generic exception. Added regression tests for both states and extended the strict RPC/UI types. Initial CI run 50464685521 caught an outdated assertion expecting the old blocker wording; corrected the assertion. Latest CI run 50464770271 on commit 562509a is in progress; Windows installer syntax has passed, runtime tests are pending. Real custom-node dependency/version detection and live ComfyUI testing remain open.

- 2026-12-19 — Follow-up ComfyUI editor clarity pass: replaced the potentially misleading “Missing node types” label with “Node classes not advertised by the current catalog,” explicitly noting that this is not proof an extension is absent. Added separate UI explanations for a failed catalog request and a catalog that has not been checked. Commit 752ceb8; run 50465709873 is pending at the last status check (Windows installer syntax passed; runtime checkout still running). The preceding diagnostic implementation and tests passed run 50464770271.

- CI completion update — run 50465709873 completed successfully on code commit 752ceb82fda15f1e19f6307db8e80b4ab0484465. Runtime tests, GUI SDK typecheck, plugin bundle build, OpenCode staging/host-loader validation, and Windows installer syntax all passed. This verifies the editor wording and unknown/error-state presentation in the staged GUI build; it does not replace live ComfyUI or Windows hardware testing.

- 2026-12-19 — Added ComfyUI workflow portability analysis and regression tests. The report deduplicates node classes, compares node/model requirements with a target catalog, distinguishes unknown/error from unadvertised items, and exports a versioned JSON handoff checklist. Added the target catalog node-class list to the ComfyUI catalog RPC and integrated the report into the workflow inspector. Commits: `e7b927e` portability utility, `ea886f2` tests, `79dc752` initial UI, `2ddf1d4` catalog node-class exposure, `96f990e` corrected target catalog mapping, `de1192c` complete catalog class list, `c6f66dc` parser regression test. Utility/runtime test run `50466212552` passed; latest integration run `50493485518` was pending at documentation update. Real ComfyUI server, custom-node version/dependency detection, and physical GPU testing remain open.

- Follow-up — Corrected the UI integration to compare against the actual target `/object_info` node-class list, exposed that list in the catalog RPC contract, and added a regression test proving a missing class beyond the 500-item display cap still marks the report `needs-attention`. Latest integration run `50493602155` on code commit `9490f6d` is pending; utility-only CI run `50466212552` passed.


- 2026-12-19 — Added versioned ComfyUI workflow handoff packages with bounded UTF-8 size, strict version/metadata validation, embedded API-workflow validation, and requirement consistency checks. The package carries required node classes, known model selections, and a portability snapshot. GUI import validates and loads into the editor only; it does not submit to ComfyUI, install extensions, or overwrite saved presets. Package and report exports are invalidated when the workflow is edited or a preset is loaded, preventing stale handoff data. Added round-trip, unknown-catalog, malformed/unsupported/oversized, tamper, and metadata regression tests. Code commits: `bbf25cf` package utility, `5e1a05f` tests, `3754335` stricter metadata validation, `65ba4f5` GUI integration. CI run `50493926445` is pending; live ComfyUI and target-machine validation remain open.

- Follow-up — Cleared previously generated portability/package exports whenever workflow JSON, editable inputs, prompt updates, preset loads, or the editor clear action changes the underlying workflow. This prevents accidentally copying an outdated handoff package. Commit `0ca735c`; final CI verification is pending.

- CI correction — Run `50493990772` executed all 629 runtime tests successfully, then failed GUI typecheck because its staging step copied the renderer but omitted the newly imported `comfyui-portability.ts` and `comfyui-workflow-package.ts` modules. Added both copy operations to `.github/workflows/wicked-runtime-tests.yml` (`4db89b9`). Windows installer syntax passed. Rerun is required before declaring integration green.

- 2026-12-19 — Added `comfyui-extensions.ts`: strict bounded parsing for explicit extension manifests, unique IDs, HTTPS repository validation, declared node classes and Python dependencies, version mismatch checks, complete-vs-incomplete installed catalog semantics, and tri-state restart information. No ownership inference from node names, no automatic installs, and no guessed restart. Added six regression groups in `comfyui-extensions.test.ts`. Commits `318abcf` and `4122834`. Follow-up: wire a trustworthy ComfyUI Manager/extension metadata source into this normalized contract and surface diagnostics in the workflow inspector; live server testing remains open.

- 2026-12-19 — Integrated explicit custom-node extension diagnostics into the ComfyUI workflow inspector. Users can provide required and installed manifest JSON, mark whether the installed inventory is complete, and review declared node classes, Python dependencies, version differences, and restart metadata. Diagnostic-only; no installation or restart actions. Updated `.github/workflows/wicked-runtime-tests.yml` to stage the shared module for GUI typechecking. Live ComfyUI Manager inventory integration and hardware/server validation remain open. UI commit `a78b832`; CI staging commit `0140e4b`.

- 2026-12-19 — Added a ComfyUI-Manager installed-inventory adapter for the documented `/customnode/installed` keyed-object response and wired the inspector to accept that response directly (or the normalized manifest array). The official schema provides package metadata such as title/name/version; missing node-class, Python dependency, and restart details remain unknown rather than fabricated. Added adapter tests. Commits `fae08bc`, `74293c5`, `e16da49`. Source: Comfy-Org/ComfyUI-Manager OpenAPI schema for `/customnode/installed` and `NodePackageMetadata`.

- 2026-12-19 — Added the first workspace file-management permission policy and tests (`5fbb167`, `34eb457`). CI run [50495990672](https://github.com/Tone730/WickedCode/actions/runs/50495990672) exposed one test failure: the explicitly permitted workspace-root path `.` was rejected. Corrected root-list handling, rejected unknown runtime operation names and same-source/destination moves, renamed the extra sensitive-file scope to `sensitive-files`, and added regression cases (commits `2867f9e`, `587303d`, final correction `4084cd7`). Run `50495990672` is a failed historical run; the correction requires a new full CI run. The policy is still not a filesystem adapter: canonical-path/symlink/junction/TOCTOU enforcement and real CRUD/undo UI remain open.

### Additional Operator improvements to plan

- [ ] Add a transaction journal with before/after hashes and atomic writes; only claim undo when the original bytes are safely recoverable.
- [ ] Add a recycle-bin/trash adapter rather than permanent deletion by default; require explicit confirmation for permanent purge.
- [ ] Add file diff/preview, conflict detection, overwrite preview, and restore-from-snapshot.
- [ ] Add task recording/replay with redacted command arguments, action receipts, screenshots only when user-enabled, and a visible pause/stop control.
- [ ] Add desktop focus-loss detection and confirmation when the foreground window changes during an automation task.
- [ ] Add OCR/accessibility text extraction and screenshot-to-vision routing with clear distinction between observed text and model inference.
- [x] Add a read-only Operator diagnostics dashboard for OS, CPU, RAM, optional workspace disk capacity, GPU/VRAM, backend candidates, and bounded probe details. Unknown values remain unknown; no driver or tool installation is attempted.
- [ ] Add richer driver/runtime/PATH and installed-tool version diagnostics with fixed argv adapters, timeouts, output caps, and redaction.
- [ ] Add a plugin/MCP trust center: source/provenance, declared capabilities, permission scopes, local/network endpoints, secret handling, and per-server enable/disable.
- [ ] Add reusable workflow templates with inputs, preflight checks, step approvals, retries, cancellation, and verified postconditions.
- [ ] Add offline/local-first status and explicit cloud/provider cost disclosure before any metered remote work.


## 2026-12-19 — Operator expansion continuation

- [x] Confirmed CI run [50496212226](https://github.com/Tone730/WickedCode/actions/runs/50496212226) passed after workspace-root and permission-scope corrections.
- [x] Added bounded action journal module and regression tests: `wicked/operator/action-journal.ts`, `wicked/operator/action-journal.test.ts` (commits `debde2e`, `b94f9e9`).
- [x] Corrected stale sensitive-file permission denial text (commit `4e45db5`).
- [ ] Add durable journal storage, GUI event timeline, event export/deletion and configurable retention.
- [ ] Wire command execution, file operations, computer-use, and task runner into one journal with action correlation IDs.
- [ ] Add filesystem transaction/recovery adapter with canonical-path checks, symlink/junction defenses, atomic writes, conflict detection, and OS trash.
- [ ] Add a task recorder/replay format with versioned steps, input schemas, explicit permission manifests, checkpoints, and no replay of stale approvals.
- [ ] Add a system-diagnostics collector with fixed executable adapters, strict timeouts/output caps, and truthful unknown/unavailable states.
- [ ] Add a plugin/MCP trust center with per-server capabilities, endpoint/source visibility, credential isolation, and scoped permission grants.
- [ ] Add Windows Computer Use adapter and end-to-end manual test matrix; no OS-level control is claimed until tested on Windows.

- 2026-12-19 — Added `file-recovery.ts` and regression tests for hash-verified compare-before-restore decisions (commits `981f727`, `1870c5f`). This does not yet write files or provide undo UI; host integration must re-check the target immediately before atomic restore and protect backup artifacts.

- 2026-12-19 — Connected the first actual workspace text operations through Operator IPC and GUI: bounded UTF-8 read-only preview and approval-gated exclusive new-file creation. Commits `c377c3c`, `b2afc98`, `12ab2ab`. Existing files are deliberately not editable or overwritten yet. CI run [50496584969](https://github.com/Tone730/WickedCode/actions/runs/50496584969) was queued for the GUI/main-process changes; verify its complete runtime tests and GUI/server typechecks before marking this integration CI-verified. Path-based Node APIs still need additional Windows junction/symlink and TOCTOU testing before broader mutation support.

- 2026-12-19 — Connected action journal to local plugin storage and Operator GUI. It records redacted command outcomes and successful text-file read/create events; output streams and file contents are excluded. Added IPC history retrieval and recent-activity display. Commits `469697b`, `3fee5d8`, `1aa8838`, `1999215`. CI verification pending on the newest run.

- 2026-12-19 CI regression: run [50496610868](https://github.com/Tone730/WickedCode/actions/runs/50496610868) ran 662 tests successfully and found one action-journal redaction failure: the `.ssh/id_ed25519` path was not fully redacted. Corrected the sanitizer to redact `.ssh`, `id_rsa`, `id_ed25519`, private-key names, and common private-key/certificate extensions; added a regression assertion (commits `8bfca6d`, `430bfb5`). New full CI run [50496777972](https://github.com/Tone730/WickedCode/actions/runs/50496777972) queued; do not mark journal verification complete until this run passes.

- 2026-12-19 CI integration issue: run [50496786704](https://github.com/Tone730/WickedCode/actions/runs/50496786704) passed unit tests but failed GUI typecheck because the CI staging workspace copied only `command-policy.ts`, not the newly imported `file-management.ts` and `action-journal.ts`. Added both staging copies to `.github/workflows/wicked-runtime-tests.yml` (commit `06859d2`). Full CI run [50496878439](https://github.com/Tone730/WickedCode/actions/runs/50496878439) is verifying the correction.

- 2026-12-19 — Added user-approved primary-screen capture and local preview (commits `7b70e17`, `13eb21c`, `f3862d5`). It captures only on an explicit native prompt, returns a bounded PNG preview, and records metadata only. It is not continuous control and does not yet route screenshots into a vision model.

- 2026-12-19 — Hardened the computer-use action contract: finite/bounded pointer and scroll coordinates, bounded typed text, recognized key names, HTTP(S)-only URL opening, validated app/action targets, and blocks for secure-attention/workstation-lock chords. Regression tests added (commits `c1eaee9`, `a46a640`, `6ed1c05`, `cc0a97b`). The controller remains a permission/validation layer; no OS mouse/keyboard adapter is connected yet.

- 2026-12-19 — Tightened file-operation path handling to resolve and operate against the canonical parent directory rather than reusing the original possibly symlinked parent path (commit `193abca`). Documented desktop action validation and blocked sensitive system key chords (commit `982b76c`). Full CI run after these latest changes is pending.

- 2026-12-19 — Added system diagnostics through Operator IPC and UI using OS APIs, workspace statfs, and the existing fixed-argument hardware probe. Displays CPU/RAM/disk/GPU/backend candidates and per-probe status. Commits `3e7c4aa`, `2d1699e`, `6eb6cdf`, `9b14629`. New CI verification pending.

- 2026-12-19 CI correction: run [50497390979](https://github.com/Tone730/WickedCode/actions/runs/50497390979) passed unit tests but GUI typecheck found the new hardware probe/profile modules were not staged, plus readonly RPC arrays needed cloning before Solid state assignment. Added both module copies and cloned diagnostics arrays (commits `9ee9966`, `b3b37c7`). Also tightened journal redaction for secret filenames at the start of a path and added a regression test (commits `68dc449`, `389e656`). New CI verification pending.

- 2026-12-19 — Full CI run [50497515992](https://github.com/Tone730/WickedCode/actions/runs/50497515992) passed: 667 tests, 0 failures, GUI typecheck, plugin bundle build/staging/host-loader checks, and Windows installer syntax. This run includes the screen preview, system diagnostics, bounded desktop action validation, text-file read/create, recovery policy, and action journal changes through commit `389e656`. Subsequent docs-only updates do not change that tested code.

- 2026-12-19 — Added Operator action history JSON export and native-confirmation clear controls through IPC and GUI (commits `ea5aa66`, `58a8de8`, `4e679dc`, `7eb4e4d`). Export remains redacted and bounded; clear affects only the local Operator journal.

- 2026-12-19 — Added versioned portable task-template export/import with 256 KiB/100-step bounds, dependency graph validation/cycle detection, no embedded workspace paths or results, and approval reset on import (commits `56ba1d6`, `4575f3a`). Template library UI and task-runner replay wiring remain open.

- 2026-12-19 — Full CI run [50497820117](https://github.com/Tone730/WickedCode/actions/runs/50497820117) passed after task-template integration: 672 tests, 0 failures; GUI typecheck, plugin bundle build/staging/host-loader checks, and Windows installer syntax all passed. Tested code through commit `b09f654`.

- 2026-12-19 — Added existing-file text editing to the Operator panel and IPC. Save requires native approval, matching SHA-256 revision, a recovery copy under `.wicked/recovery`, and a temporary-file replacement. Rejects symlinks, binary/invalid UTF-8 and oversized files. Regression policy tests added; CI pending. Commits `eeee1b3`, `57325cf`, `7eebd27`, `bd9a095`.

- Follow-up hardening: revalidate the canonical parent and regular-file identity after approval and immediately before atomic replacement to detect path/link substitution during the save flow (commit `0645283`). Windows handle-based reparse-point protections remain an open integration requirement.

- CI correction: run [50498294270](https://github.com/Tone730/WickedCode/actions/runs/50498294270) passed unit tests but GUI typecheck rejected a journal status not in the shared event union (`recovery-saved`). Changed the recovery-copy event to the supported `completed` status (commit `849431e`). Re-run pending.

- 2026-12-19 — CI run [50498416553](https://github.com/Tone730/WickedCode/actions/runs/50498416553) fully passed: 673 tests, zero failures, GUI typecheck, plugin build/staging and Windows installer syntax. Added recovery JSON manifests and a verified snapshot browser to the Operator panel (`e6fb3e5`, `21eb106`, `5dfe84c`, `6e0d932`). Restore/undo is deliberately still unchecked; hash-verified restore, explicit approval and retention remain open.

- Follow-on recovery work: added native-approval restore controls using the compare-before-restore policy, rechecking current and backup hashes after approval, and retaining the replaced revision as a new undo snapshot (`25e3eb2`, `6ee0a5a`, `976fb4d`). CI verification pending; Windows handle/reparse-point hardening and end-to-end restore tests remain open.

- CI correction: run [50499760725](https://github.com/Tone730/WickedCode/actions/runs/50499760725) passed 673 unit tests but GUI typecheck failed because the workflow staging script omitted `wicked/operator/file-recovery.ts`. Added that module to the staging list (`4334629`); rerun pending. Windows installer syntax passed.

- 2026-12-19 — Recovery restore and reversible undo are implemented in the Operator panel. Snapshots require backup hash/size integrity, current-file hash match, a 30-day validity window, and native approval; the pre-restore file is retained as an undo snapshot. Recovery manifests are now persisted before replacement and the browser hides incomplete crash leftovers unless the target reached the recorded post-edit hash. Full CI passed: [50501805991](https://github.com/Tone730/WickedCode/actions/runs/50501805991), 673 tests / 0 failures / 2557 assertions; GUI typecheck, plugin build/staging, and Windows installer syntax all passed. Tested code SHA: `a16f2d913cb8d89a625b9b586bc6372926ed42df`.
- [ ] Add explicit retention cleanup controls for expired/orphaned recovery artifacts; do not auto-delete user recovery data without approval.
- [ ] Add Windows handle-based reparse-point/ACL protections and host-level interrupted-write/restore integration tests.

- [x] Add 30-day recovery retention policy and explicit native-confirmation cleanup for expired recovery backups/manifests. Malformed entries and symlinks are skipped; workspace source files are never touched by cleanup. Expiry boundary tests added. CI pending for cleanup UI/IPC batch.

- Recovery retention cleanup verification: [CI 50501979511](https://github.com/Tone730/WickedCode/actions/runs/50501979511) passed on code SHA `aac6693ba69957176323f84e175fd725b0eb3c31`: 674 tests, 0 failures, 2561 assertions; GUI typecheck, plugin build/staging, and Windows installer syntax passed. Later commits `0819190` and `ca13cc5` only updated documentation/checklists.


- 2026-12-19 — Added multi-display screen preview to Wicked Operator. The panel enumerates up to 16 currently connected displays, marks the primary display, lets the user choose a target, revalidates that display immediately before capture, and requires a native confirmation naming the selected display and resolution. Captures remain bounded PNG previews (8 MiB) held in the local panel; no screenshot is persisted or automatically routed to a model. Code commits: `820eb24`, `9b64e93`, `c33a492`. Full CI run [50502430215](https://github.com/Tone730/WickedCode/actions/runs/50502430215) was queued at documentation time; do not call this batch CI-verified until it completes. Manual testing with multiple physical Windows monitors remains required.
- [x] Add a display selector and native-confirmation capture path for any currently connected display (implementation committed; CI and real multi-monitor Windows verification pending).
- [x] Add screenshot-to-vision handoff to a selected OpenCode session, with a second native confirmation, remote-provider warning, PNG validation, and an 8 MiB cap (CI verified in run 50503711738; live provider/session verification remains pending).
- [ ] Integrate the new read-only PowerShell/.NET UI Automation snapshot helper into the Windows main-process host and expose a consent-gated IPC method; it is currently a standalone helper plus a tested JSON protocol.


- 2026-12-19 — Hardened multi-display capture selection with a shared, unit-tested policy. An explicit display ID must still exist in the current OS display snapshot; stale IDs fail closed rather than silently falling back to another monitor. Calls without an explicit selection use the primary display, then the first available display. Added five regression cases and staged the shared policy in the GUI typecheck job. Commits: `9e5ddaf`, `f38f911`, `2841fff`, `9c43315`. Final integration run [50502544763](https://github.com/Tone730/WickedCode/actions/runs/50502544763) was pending at the time of this entry. Physical Windows multi-monitor testing is still outstanding.


- CI verification complete — [run 50502544763](https://github.com/Tone730/WickedCode/actions/runs/50502544763) passed on tested code SHA `9c43315b876fc094876d7ab71c8d267492d3301a`: 679 tests passed across 98 files, 0 failures; GUI SDK typecheck, plugin bundle build, staged OpenCode host-loader validation, installable plugin artifact upload, and Windows installer syntax all passed. This verifies the multi-display IPC/UI integration and shared display-selection policy at build/test level. It does not replace physical Windows multi-monitor testing or verify screenshot-to-model vision delivery. Documentation-only commits followed; current `develop` head is tracked separately from the tested code SHA.


## 14. Desktop accessibility and screenshot-to-vision progress

- [x] Add a bounded accessibility-snapshot normalizer: maximum 500 nodes, depth 12, bounded labels/text, validated rectangles, and explicit truncation metadata.
- [x] Omit value/text from controls marked as password fields; do not expose native runtime IDs as durable identifiers.
- [x] Scope element references to a single snapshot and reject stale snapshot IDs, disabled controls, and offscreen controls.
- [x] Add foreground-window identity comparison using both window handle and process ID; adapter must revalidate before acting.
- [x] Revoke controller permissions before invoking the emergency-stop host hook, so a rejected/hung stop hook cannot leave the policy controller authorized; regression tests cover rejection.
- [x] Add screenshot-to-vision attachment builder and selected-session prompt handoff with a second native confirmation and an 8 MiB PNG limit. CI and end-to-end verification for this latest code are pending.
- [x] Connect the snapshot normalizer to a real Windows UI Automation reader through the packaged, read-only PowerShell/.NET helper and consent-gated host IPC.
- [x] Revalidate the foreground window immediately before each supported UIA action and abort on focus changes.
- [x] Add the pure policy layer for bounded Invoke/Toggle/SelectionItem action plans, role allowlists, snapshot-local refs, HWND/PID checks, and mandatory confirmation metadata.
- [x] Implement actual Invoke/Toggle/SelectionItem execution with fresh foreground/element revalidation and per-action native approval; ValuePattern writes remain disabled.
- [ ] Add OCR fallback only when UIA/MSAA provides insufficient text, with explicit screenshot consent and redaction controls.
- [x] Add a persistent, user-visible emergency-stop control that revokes permission and aborts pending hotkey waits/helper processes.
- [ ] Test emergency-stop behavior during live UIA operations on Windows 10/11.
- [ ] Add Windows interactive-session tests for focus changes, password fields, stale references, multi-monitor/DPI geometry, and locked/UAC/secure-desktop behavior.
- [x] Select and package the built-in PowerShell/.NET UIA helper; no third-party native binding was added. Continue reviewing Windows runtime behavior before enabling actions.

### Desktop adapter research notes

- A no-native-module approach is attractive for the Windows-first app: a small, fixed-purpose PowerShell/.NET helper can use Windows UI Automation without adding an npm native addon. The desk-mcp project documents this general architecture and an explicit dry-run / allowlist approach. Treat it as research, not a dependency or copied implementation.
- win-auto offers TypeScript bindings backed by Rust/N-API, but adds native binary packaging and build complexity.
- @simular-ai/simulang-js offers prebuilt Windows bindings and accessibility/input primitives, but its runtime/API and licensing still need a deeper review before adoption.
- Do not add any of these packages until a Windows CI build, license review, supply-chain review, and real interactive desktop smoke test are planned.

### Current verification blockers

- CI run 50503711738 succeeded on code head 8c0b270731de6b525e403f6065b907e1c0f57097: 692 tests passed, 0 failed; GUI plugin typecheck, server typecheck, plugin build, OpenCode host-loader staging, artifact upload, and Windows installer syntax all passed. The unsupported `primary` button variant was corrected to `neutral`; a combined foreground-window/snapshot action gate was added and tested. Artifact: https://github.com/Tone730/WickedCode/actions/runs/50503711738/artifacts/17315504574.
- Earlier run 50502940372 still has Windows installer job 155830093022 marked in progress without step results. A new concurrency group was introduced to isolate fresh CI runs from that stale run.
- Last fully green baseline is run 50502544763 at commit 9c43315b876fc094876d7ab71c8d267492d3301a; it predates the vision handoff and new accessibility snapshot files.
- Do not describe the latest changes as CI-verified until a new run completes successfully.


### Read-only Windows UIA helper — implementation progress

- [x] Add a fixed-purpose PowerShell/.NET helper that reads the foreground HWND, process ID, title, and bounded Windows UI Automation Control View tree.
- [x] Bound helper traversal to at most 300 nodes and depth 8; return explicit truncation metadata. The TypeScript protocol parser remains capable of accepting its broader schema limits, but the shipped PowerShell helper uses the stricter 300/8 limits.
- [x] Include role/name/automation ID/class, enabled/offscreen/focused/password flags, and finite bounding rectangles only.
- [x] Do not read ValuePattern or TextPattern contents and do not inject mouse/keyboard input in this first adapter slice.
- [x] Add a versioned JSON response parser with a 2 MiB response cap, strict identity checks, geometry validation, and the shared password-redaction normalizer.
- [x] Add parser regression tests for malformed JSON, protocol version, oversized payloads, invalid process identity, geometry, depth/node caps, truncation, and password redaction.
- [x] Add the PowerShell helper to the Windows CI syntax-parse step and stage the TypeScript protocol into the pinned OpenCode GUI typecheck workspace.
- [x] Package the helper script beside the installable plugin and resolve it from the configured OpenCode plugin directory or project-local `.opencode` directory.
- [x] Add a native, user-visible consent prompt and IPC method for on-demand accessibility snapshots; keep snapshots out of persistent logs by default.
- [x] Revalidate HWND + PID immediately before every supported action; abort if focus changes or the target window disappears.
- [x] Add UIA InvokePattern, TogglePattern, and SelectionItemPattern actions with fresh-snapshot references and per-action approval policy.
- [ ] Keep ValuePattern writes and mouse/keyboard injection disabled pending a separate permission design, threat review, and Windows interactive tests.
- [ ] Add Windows interactive-session integration tests for desktop lock, UAC secure desktop, elevated process boundaries, focus changes, Electron Chromium accessibility, DPI scaling, and multi-monitor coordinates.

### Current verification blockers (updated 2026-12-19)

- New CI run [50507789403](https://github.com/Tone730/WickedCode/actions/runs/50507789403) is testing code head `868aecfaba74c3c3008123b7c2d5cd39bd0283e2`. The Windows PowerShell syntax job passed, including parsing `windows-uia-snapshot.ps1`; unit tests passed; GUI SDK typecheck is still in progress at last check.
- The helper is packaged and launched by the host after native consent; source/build/typecheck/PowerShell syntax are CI-verified. It has not yet been exercised against a real Windows desktop, so UIA runtime compatibility remains unverified.
- The new green run supersedes prior baselines for the UIA host integration and packaging.
- Screenshot-to-vision live provider/session testing and physical Windows UIA testing remain outstanding.


### UI Automation action-policy foundation — 2026-12-19

- [x] Add a pure, tested action-plan policy for snapshot-local UIA InvokePattern, TogglePattern, and SelectionItemPattern requests.
- [x] Restrict each operation to a narrow, explicit control-role allowlist; reject disabled/offscreen controls, stale refs, changed foreground HWND/PID, malformed selectors, and potentially sensitive labels.
- [x] Include the snapshot timestamp, foreground identity, bounded preorder index, and element fingerprint in the action plan so a future Windows helper can re-resolve and verify the target instead of trusting a stale runtime element.
- [x] Require a native confirmation flag in every generated plan; this module does not execute actions or grant permission.
- [x] Implement the fixed-purpose PowerShell action helper: re-resolve the foreground HWND/PID and bounded preorder element, compare role/name/AutomationId/class fingerprint, reject password/sensitive/disabled/offscreen controls, and re-check focus immediately before Invoke/Toggle/Select. Source and packaging added; Windows runtime testing remains open.
- [x] Wire the helper through the main-process gate with a fresh snapshot, per-action native confirmation, cancellation/emergency-stop checks, and strict argument construction.
- [ ] Add interactive Windows 10/11 tests for provider pattern availability, focus changes, duplicate/recycled elements, locked desktop, UAC, elevation boundaries, DPI and multiple displays.
- [ ] Keep ValuePattern writes disabled until a separate sensitive-field policy and explicit value-entry consent flow are reviewed.


### Guarded Windows UIA action helper — 2026-12-19

- [x] Add `windows-uia-action.ps1` with a fixed ValidateSet of `invoke`, `toggle`, and `select`; no shell snippets, script text, arbitrary paths, or free-form commands are accepted.
- [x] Resolve the current foreground HWND/PID and require an exact match with the action plan.
- [x] Re-traverse the bounded Control View tree and require the planned preorder index plus exact role/name/AutomationId/class fingerprint.
- [x] Reject disabled, offscreen, password-marked, sensitive-label, and role/pattern mismatches; re-check HWND/PID immediately before calling the UIA pattern.
- [x] Package the helper and include it in Windows PowerShell syntax validation.
- [ ] Add the main-process IPC/action path: take a fresh snapshot, construct the fixed helper arguments, show a native confirmation describing the exact control/action, and cancel if emergency stop is active.
- [ ] Add an emergency-stop control that revokes action authorization before attempting cancellation.
- [ ] Add real Windows interactive tests for Invoke/Toggle/Select provider support, focus races, recycled elements, locked/UAC desktop, and elevation boundaries.
- [ ] Keep ValuePattern writes and mouse/keyboard injection disabled until separately reviewed and tested.

**Important boundary:** this helper is not yet called by Operator UI or IPC. Its packaging and syntax are validated separately from execution. Do not mark desktop actions enabled until the native confirmation and emergency-stop gate is complete and live Windows testing succeeds.


### Fixed Windows UIA helper argument boundary — 2026-12-19

- [x] Add `windows-uia-action-args.ts` to convert a typed, approval-required plan into the helper's fixed parameter list.
- [x] Validate action allowlists, role/action compatibility, HWND format, positive PID, bounded preorder index, fingerprint lengths, snapshot ID/time, and mandatory native-confirmation metadata.
- [x] Pass all helper values as individual process argv entries. The helper executable and script path remain host-resolved; no shell, script body, or arbitrary command is accepted.
- [x] Add regression tests for exact argument order, inert shell metacharacters, invalid identities, role mismatch, oversized fingerprint and malformed metadata.
- [x] Stage the module into the GUI typecheck workspace.
- [x] Wire this boundary into the fresh-snapshot main-process executor with exact per-action native approval and a user-visible emergency-stop revocation path.
- [ ] Run interactive Windows tests for actual provider patterns, focus races, and desktop security boundaries.



### Fresh-snapshot UIA executor and stop-race hardening — 2026-12-19

- [x] Add a fresh-snapshot executor that rejects reused snapshot IDs, older capture timestamps, changed HWND/PID, changed control fingerprints, disabled/offscreen controls, and sensitive labels.
- [x] Require a native confirmation callback for each action and re-check the live authorization grant after the dialog closes and immediately before invoking the helper callback.
- [x] Keep helper invocation behind an injected host boundary; executable and script path resolution remain outside model/user-controlled action data.
- [x] Add regression tests for stale/changed windows, changed controls, disabled targets, missing permission, helper failure, and revocation while the native dialog is open.
- [x] Fix a controller race: emergency stop/stop/revoke now invalidates in-flight permission requests and sensitive-action confirmations; late permission responses cannot restore authorization and late confirmations cannot reach the OS adapter.
- [x] Add race-condition tests for pending native confirmation and late permission prompts.
- [x] Stage the executor and computer-use controller in the GUI SDK typecheck workspace.
- [x] Wire the executor into the Windows main-process host and IPC; freshly capture UIA, show an OS-native dialog naming the exact operation/control, re-check the live authorization generation, and spawn the fixed helper with `shell: false`.
- [x] Add a persistent emergency-stop control that revokes authorization before cancelling any in-flight helper process.
- [ ] Add Windows interactive tests for UIA pattern support, focus changes, duplicate/recycled elements, UAC/locked desktop, and elevation boundaries.
- [ ] Keep ValuePattern writes and mouse/keyboard injection disabled until separately reviewed and tested.

**Historical checkpoint:** the pure executor was initially completed before host integration. The subsequent Operator integration below supersedes the pending items in this checkpoint; guarded Invoke/Toggle/Select actions are now exposed through Operator IPC and UI. Physical Windows behavior remains unverified.


### Operator Windows UIA control integration — 2026-12-19

- [x] Add temporary session-level input-control consent through a native OS dialog.
- [x] Add local control selection from the latest UIA snapshot and restrict available operations by UIA role.
- [x] Keep snapshot identity and selected control resolution in the main process; renderer sends only snapshot ID, element ref, and one allowlisted action.
- [x] Capture a new accessibility tree immediately before action; reject expired/reused snapshots, changed foreground HWND/PID, changed fingerprint, disabled/offscreen controls, and sensitive labels.
- [x] Show a native per-action confirmation with the operation and selected control name.
- [x] Invoke only the packaged fixed PowerShell helper using a host-resolved executable/script path, fixed argv, and `shell: false`.
- [x] Add persistent Operator Emergency stop; revoke permission and abort any active helper process before returning.
- [x] Prevent late session-permission dialogs from re-enabling control after emergency stop.
- [x] Verify runtime tests, GUI SDK typecheck, plugin packaging, host-loader staging, and Windows PowerShell syntax in [CI run 50518425913](https://github.com/Tone730/WickedCode/actions/runs/50518425913): 724 tests across 105 files, 0 failures; artifact `wicked-code-plugin` uploaded.
- [ ] Run physical Windows tests for UIA provider support, focus changes, duplicate/recycled controls, UAC/locked desktop, and elevation boundaries.
- [ ] Add a more discoverable live control refresh/action status view once real Windows behavior is validated.
- [ ] Keep ValuePattern writes and mouse/keyboard injection disabled pending separate review.

**Status:** guarded UIA execution is wired through Operator IPC and the local control picker. CI passed in run [50518425913](https://github.com/Tone730/WickedCode/actions/runs/50518425913) with 724 tests across 105 files, GUI/server typechecks, plugin build/staging, artifact upload, and Windows PowerShell syntax validation. Real Windows desktop behavior is not yet verified.


### Foreground-safe UIA hotkey workflow — 2026-12-19

- [x] Replace click-to-capture foreground inspection with a one-shot global `Ctrl+Shift+F12` hotkey after native read-consent. The user can switch to the target app and capture it without focusing Operator.
- [x] Require a hotkey refresh of the same target app before each control action.
- [x] After native action confirmation, require a second hotkey press to restore target focus before invoking the helper. Helper-side HWND/PID and fingerprint checks remain mandatory.
- [x] Add bounded 45-second hotkey waits and 15-second snapshot/action process timeouts; emergency stop aborts pending hotkey waits and child processes.
- [x] Fix and test NUL-byte rejection in helper argument construction.
- [ ] Physically test globalShortcut behavior, foreground identity, and helper execution on Windows 10/11; confirm shortcut conflicts and multi-monitor behavior.


### UIA traversal parity and timestamp hardening — 2026-12-19

- [x] Match action-helper Control View traversal to snapshot collection bounds: depth 8, maximum 300 nodes (indices 0–299).
- [x] Reject future-dated snapshot metadata beyond a five-second clock-skew allowance.
- [x] Add a regression test for implausibly future-dated snapshots.
- [ ] Verify full CI and physically test duplicate controls, deep trees, focus changes, and recycled elements on Windows.


### Latest verified UIA integration state — 2026-12-19

- [x] Confirm CI run [50518425913](https://github.com/Tone730/WickedCode/actions/runs/50518425913) passed on tested code SHA `e64803e57aeda84ece539e79b30effbb452417b8`.
- [x] 724 tests passed across 105 files; GUI SDK typecheck and server typecheck passed; both plugin bundles built; OpenCode host-loader staging/evaluation passed; installable plugin artifact uploaded.
- [x] Windows installer and both UIA PowerShell helper syntax checks passed.
- [ ] Run physical Windows 10/11 tests for UIA provider support, focus/hotkey behavior, duplicate/recycled elements, multi-monitor/DPI, UAC/secure desktop, and elevation boundaries.
- [ ] Verify screenshot-to-vision delivery against a real selected OpenCode session/provider.
- [ ] Keep ValuePattern writes, mouse/keyboard injection, and unrestricted command entry disabled pending separate security review.


## Latest Operator desktop-control progress — 2026-12-19

### Temporary UI Automation permission lifetime

- [x] Replace indefinite session permission with an in-memory five-minute grant after explicit native confirmation.
- [x] Gate every UIA operation against the live expiry timestamp and generation, not renderer state.
- [x] On expiry, increment the generation, revoke permission, clear the last accessibility snapshot, abort any pending foreground-hotkey wait, and terminate an active helper through its abort signal.
- [x] Re-grant starts a fresh five-minute interval; Emergency stop invalidates any earlier pending grant/action.
- [x] Add deterministic unit tests for grant, exact expiry boundary, re-grant, explicit revoke, and invalid duration limits.
- [x] Update the Operator panel confirmation text and README/handoff notes.
- [x] Verify on CI run [50519097950](https://github.com/Tone730/WickedCode/actions/runs/50519097950): 732 tests across 107 files, 0 failures; GUI SDK and server typechecks, plugin build, OpenCode host-loader staging, artifact upload, Windows installer syntax, and UIA PowerShell syntax passed.
- [ ] Test automatic expiry while waiting for the global hotkey and while the UIA helper is running on physical Windows 10/11.
- [ ] Verify app shutdown/reload cleanup of the temporary permission timer and pending helper process on Windows.
- [ ] Add a visible countdown/remaining-time indicator to the Operator panel if it can be kept synchronized without polling or stale UI state.

**Security boundary:** this is a bounded permission for the existing Invoke/Toggle/Select accessibility actions only. It does not enable ValuePattern writes, arbitrary text entry, mouse/keyboard injection, or unrestricted desktop control. CI does not establish live Windows behavior.


- 2026-12-19 — Connected the portable task-template library to Operator IPC/UI: browse, load, save, confirmed delete, and prepare a fresh pending plan for review. Added fresh task/workspace assignment and reset of statuses/results/approvals; edit/command approval flags are forced. No steps execute. Execution-engine integration and physical Windows filesystem/reparse-point tests remain open.


## Saved task plan history and review UI — 2026-12-19

- [x] Add local persistent task-plan storage with ID validation, bounded size/count, atomic writes, and symlink rejection.
- [x] Preserve completed results across restart and reset interrupted steps to pending.
- [x] Clear all saved approval flags on load; fresh approvals are required for edits, commands, and other approval-required steps.
- [x] Add runner checkpoint callbacks at state transitions to support durable progress persistence.
- [x] Expose list/read/delete task-plan operations over Operator IPC.
- [x] Persist plans when created from portable templates.
- [x] Add Saved task plans UI with progress/status summary, refresh, load-for-review, and native-confirmed deletion.
- [x] Verify task-store and runner checkpoint tests plus GUI/server typechecks and packaging in [CI run 50521204840](https://github.com/Tone730/WickedCode/actions/runs/50521204840) for commit `b05ce8071f297393f448d68a3c2cdcc988a5c72e` (the subsequent UI commit is awaiting its own CI result).
- [x] Wire a trusted host adapter into the live main-process provider using existing command-policy and file-management handlers; never execute arbitrary shell strings or bypass their native approvals.
- [ ] Add explicit start/resume/pause/retry/cancel controls after the host adapter is safe and covered by integration tests.
- [ ] Test persistence failures, app shutdown during command execution, subprocess tree termination, and restart recovery on Windows.
- [ ] Physically verify filesystem reparse-point/ACL behavior and interrupted file recovery on supported Windows versions.

**Current boundary:** the live provider composes the task service with existing workspace-bound Operator handlers, host-owned step approval, and handler-owned native edit/command confirmations. The UI remains review-only: listing or loading a plan is never permission to execute it. Start/Cancel controls stay hidden pending broader cancellation, restart-recovery, and Windows integration coverage.


## Typed task operation contracts — 2026-12-19

- [x] Define discriminated operation payloads for workspace/file inspection, review/report prompts, compare-before-write edits, and executable-plus-argv commands.
- [x] Reject kind/payload mismatches, unknown fields, unsafe relative paths, absolute/traversal paths, NUL bytes, oversized edit content, malformed SHA-256 preconditions, oversized argv, and invalid executable identifiers.
- [x] Validate review/report input references against existing task-step IDs.
- [x] Validate operation payloads whenever a task plan is saved, loaded, or passed to the runner; persisted operation objects are not trusted just because they are JSON.
- [x] Keep the payload contract declarative: validation performs no filesystem or process operations, and does not grant approval.
- [ ] Connect inspect/review/report payloads only to bounded read-only workspace/model operations.
- [ ] Connect edit payloads to existing file-management authorization, expected-hash checks, backup/recovery, and native per-step confirmation.
- [ ] Connect command payloads to executable resolution, `evaluateCommand`, native approval, argv-only `spawn`, timeout/output limits, and process-tree cancellation.
- [ ] Add integration tests proving payload validation cannot bypass command/file policy and that approval is re-requested after restart.
- [ ] Do not expose Start/Resume UI until all supported operation kinds have a trusted host adapter and lifecycle tests.

**Current boundary:** the operation schema is now part of TaskStep validation and persistent-plan validation. Existing task templates intentionally do not serialize operation payloads; imported templates remain declarative and require a separately reviewed operation binding. No task-plan host adapter or task execution controls are enabled by this change.


- [x] Harden the runner to refuse any step without a validated typed operation payload; template-only plans now fail closed before approval or host execution.
- [x] Require review/report input steps to be explicit dependencies, so the runner cannot request a summary before its source steps complete.
- [ ] Verify the new runner guard and dependency checks in the latest full CI run.


- [x] Tighten task operation payload budgets: aggregate command argv is capped at 16 KiB, review/report input IDs must be unique, and edit precondition hashes use canonical lowercase SHA-256.


### Task operation cancellation race hardening — 2026-12-19

- [x] Re-check cancellation after workspace and file inspection host calls so a result arriving after cancellation is not reported as a completed inspection step.
- [x] Re-check cancellation after command dispatch before accepting a successful exit status; the existing main-process command handler remains responsible for terminating the child process through its AbortSignal.
- [x] Ensure host results that serialize to JavaScript `undefined` still produce a defined task-result string rather than leaking an undefined return value.
- [x] Add regression tests for cancellation during inspection, cancellation racing with a successful command response, and undefined host results.
- [ ] Connect the dispatcher to the existing main-process IPC handlers using the IPC caller context, without duplicating or bypassing native approvals.
- [ ] Add lifecycle integration tests for cancellation during native approval, command termination, file replacement/recovery, and app restart.
- [ ] Keep Start/Resume/Pause/Cancel controls withheld until the trusted adapter and lifecycle tests are complete.

**Boundary:** this change hardens the pure typed dispatcher and its tests. It does not yet connect saved plans to live execution or expose task execution controls.


### Trusted Operator task-host adapter — 2026-12-19

- [x] Add a narrow adapter from typed task operations to the existing main-process Operator handler signatures.
- [x] Forward the task AbortSignal as the IPC caller signal so the existing file-edit confirmation and command process cancellation logic can observe cancellation.
- [x] Preserve the existing handler boundaries for workspace path validation, file hash preconditions, recovery backups, command policy, native approval, and action journaling; the adapter does not execute filesystem or process operations itself.
- [x] Add adapter tests for input mapping, signal propagation, and fallback to the original IPC caller signal.
- [ ] Wire the adapter into the main-process provider with a lifecycle-owned AbortController and persisted plan checkpoints.
- [ ] Add integration coverage for native approval cancellation, command child-process termination, and file recovery after interrupted execution.
- [ ] Keep execution controls hidden until the provider wiring and integration coverage are complete.


### Operator task-host cancellation composition — 2026-12-19

- [x] Compose the task-runner AbortSignal with the original IPC caller signal rather than replacing it; either cancellation source now reaches the existing file and command handlers.
- [x] Add regression coverage for both caller-abort and task-abort propagation through the adapter.
- [ ] Verify adapter and integration tests in the latest full CI run.
- [ ] Wire the adapter into the provider using the actual handler object and a lifecycle-owned task controller before enabling execution controls.

**Boundary:** this hardens cancellation composition only. It does not connect task plans to live execution or expose Start/Resume/Pause/Cancel controls.


### Single-run task execution controller — 2026-12-19

- [x] Add a lifecycle controller that owns one in-process task run and rejects overlapping starts.
- [x] Add explicit cancellation that aborts the runner signal and waits for the active host operation to settle before releasing the controller.
- [x] Compose an external IPC caller signal with the controller-owned cancellation signal.
- [x] Release controller state and listeners in a `finally` path after completion, failure, or cancellation.
- [x] Add tests for normal completion, duplicate-start rejection, active-step cancellation, external caller cancellation, and controller cleanup.
- [x] Stage the controller in the pinned OpenCode GUI SDK typecheck workflow.
- [ ] Connect the controller to Operator IPC with an actual caller-scoped lifetime and task-plan checkpoint callback.
- [ ] Add native per-step approval orchestration and map typed operations through the existing file/command handlers; review/report steps remain unavailable until model-session wiring exists.
- [ ] Add shutdown handling and integration tests for approval-dialog cancellation, child-process termination, recovery backup consistency, and restart resume.
- [ ] Keep task execution controls hidden until the full provider integration is tested.

**Boundary:** this is an in-process lifecycle primitive, not yet a user-facing execution feature. It does not persist plans by itself, grant approvals, or make review/report operations executable.

- [x] Extend the runner approval callback with the controller AbortSignal so an in-flight host-owned approval flow can observe cancellation; add a regression test proving cancellation prevents the step from executing.


### Latest task-runner cancellation verification — 2026-12-19

- [x] Extend `TaskRunnerHost.requestApproval` with the task `AbortSignal`, allowing a host-owned approval prompt to observe task cancellation.
- [x] Add a regression test proving cancellation during approval returns a cancelled task and never invokes the step executor.
- [x] Verify the updated `develop` commit in [CI run 50526284402](https://github.com/Tone730/WickedCode/actions/runs/50526284402); the run completed successfully.
- [ ] Connect `createTaskExecutionController`, `createOperatorTaskHost`, and `createTaskOperationExecutor` to the actual Operator provider using caller-scoped lifecycle ownership and persisted checkpoints.
- [ ] Design cancellable native per-step approval without weakening the existing file-write and command native confirmations.
- [ ] Add provider-level tests for caller disconnect, approval cancellation, command child-process termination, file recovery, and app shutdown/restart.
- [ ] Keep execution controls disabled until supported operation kinds have a complete trusted provider path. Review/report operations still require model-session integration.

**Verified boundary:** CI success confirms automated tests, typechecks, packaging, and configured PowerShell syntax checks only. It does not establish physical Windows desktop behavior or live provider execution. The saved-plan UI remains review-only.


### Typed Operator runner-host composition — 2026-12-19

- [x] Add `createOperatorTaskRunnerHost` to compose the typed operation executor with the existing Operator IPC-handler adapter.
- [x] Keep fresh approval injected as a host-owned callback; the composition layer does not grant approval, run shell strings, or bypass file/command handler policy.
- [x] Add focused tests for inspection mapping, approval delegation/cancellation-signal forwarding, compare-before-write input forwarding, and argv command delegation.
- [x] Add the new composition module to the pinned OpenCode GUI SDK typecheck staging list.
- [ ] Verify the new tests and typecheck in GitHub Actions for the latest commit; no run was visible immediately after the push.
- [ ] Connect the composition factory to the live Operator provider with a caller-scoped controller, durable checkpoints, and an approval flow that can be dismissed/cancelled safely.
- [ ] Keep saved-plan execution controls disabled until provider-level cancellation, restart, and recovery integration tests pass.

**Boundary:** this factory is an integration seam only. It is not called by the provider yet, and it does not make saved task plans executable from the UI.


### Cancellation-safe native approval wrapper — 2026-12-19

- [x] Add `requestTaskStepApproval` to race host-owned approval prompts against the task AbortSignal.
- [x] Return denial immediately when cancellation arrives while a prompt is pending; ignore a late positive dialog response so it cannot grant a cancelled step.
- [x] Add tests for pre-cancelled signals, cancellation during a pending prompt, active positive approval, and prompt errors.
- [x] Add the helper to the GUI SDK typecheck staging list.
- [x] Apply the wrapper in `createOperatorTaskRunnerHost` so its injected approval callback cannot return a late grant after cancellation; add a composition regression test for late positive responses.
- [ ] Connect the composition factory and wrapped approval callback to the live Operator provider and verify that cancellation never dispatches a step.
- [ ] Confirm how the supported Electron dialog lifecycle behaves on app shutdown and whether a pending dialog can be dismissed without closing unrelated windows.
- [ ] Add provider integration tests for late approval responses and caller disconnect.

**Boundary:** cancellation can stop the task from accepting a late approval, but the wrapper cannot close an already-open native dialog by itself. The wrapper is used by the task-host composition factory, but that factory is not yet connected to the live provider or execution UI.


- [x] Add a task-host composition regression test proving a late positive approval response is ignored after task cancellation.


### Persistent task plan execution service — 2026-12-19

- [x] Add a provider-lifetime service abstraction that loads a saved plan from the validated store and builds a caller-bound `TaskRunnerHost`.
- [x] Route execution through the existing single-run controller so concurrent starts are rejected and caller cancellation is forwarded.
- [x] Persist every runner checkpoint with the existing atomic task-plan store; completion, failure, pause, and cancellation state survive app restarts.
- [x] Validate that each stored plan's embedded ID exactly matches its filename and passes the same safe-ID policy; reject mismatched identities during both read and list. Regression tests cover direct reads and listing.

- [x] Add tests for successful execution and persisted results, caller cancellation and persisted cancelled state, and missing plan rejection.
- [x] Add the service module to GUI SDK typecheck staging.
- [ ] Instantiate the service in `operator-main.ts` with real provider method delegates and a native approval callback.
- [ ] Add start/cancel IPC methods and UI only after verifying caller lifecycle, approval cancellation, and shutdown cleanup at provider level.
- [ ] Add integration tests for concurrent callers, app shutdown during a step, and restart recovery of interrupted commands and edits.

**Boundary:** the service is a tested orchestration component, not yet wired into the live Operator provider. It does not expose task execution through IPC and does not change the review-only UI.

Additional service regression coverage now verifies that overlapping starts are rejected without disturbing the active run, and that explicit cancellation aborts the active step and persists the cancelled plan state.

The task-plan service now passes an isolated copy of the loaded plan into host construction. This gives the eventual provider adapter the exact workspace/plan context needed for a fail-closed workspace match, without allowing host setup to mutate the plan that will be executed or persisted. Regression coverage verifies this isolation.


### Workspace-bound task host guard — 2026-12-19

- [x] Add a wrapper that checks the canonical selected workspace before approval and task dispatch.
- [x] Re-check the workspace after an approval prompt so a late approval cannot authorize a task after the user switches projects.
- [x] Reject task results if the selected workspace changes while the host operation is in flight.
- [x] Add regression tests for matching, missing, changed, and cancelled workspace contexts; stage the module in GUI SDK typecheck.
- [ ] Refactor the live Operator file/command handlers to bind every operation to the task plan's immutable workspace root; a selection check alone is defense-in-depth, not an atomic filesystem boundary.
- [ ] Wire this guard into the provider-owned task-plan service only after the handler refactor and duplicate-native-approval design are complete.
- [x] Require the saved plan workspace and runner execution context to match the expected canonical root; reject empty expected roots. Added unit coverage for mismatched plan and execution context.
- [ ] Keep the workspace guard as defense-in-depth; refactor live Operator file/command handlers to receive and enforce an immutable workspace root before any I/O or process launch.


**Boundary:** the guard is a tested composition layer, not live task execution. Saved plans remain review-only and the existing native file/command approval policies remain authoritative.


### Native command approval pause semantics — 2026-12-19

- [x] Distinguish an explicit host response of `approval-required` from a command execution failure.
- [x] Pause the task and persist the affected step as `waiting-approval` rather than marking the plan failed when the existing native command dialog is declined.
- [x] Clear that step's approval flag so a resumed attempt must pass fresh approval again.
- [x] Preserve ordinary command failures as failed steps and keep dependent steps blocked.
- [x] Add regression tests for pause-vs-failure behavior and stage the shared typed error in CI.
- [ ] Apply the same typed approval-required outcome to native file-edit decline without changing the existing file-edit confirmation policy.
- [ ] Verify resume behavior through provider-owned task service and real Electron approval dialogs; execution controls remain disabled until integration is complete.

**Boundary:** this fixes task-runner state semantics for an explicit command-handler response. It does not enable task execution or bypass the existing native command confirmation.


### Native file-edit approval pause semantics — 2026-12-19

- [x] Use the same typed approval-required signal when the existing native file-edit confirmation is declined.
- [x] Let the task runner pause the edit step and persist it as `waiting-approval` instead of incorrectly reporting a write failure.
- [x] Preserve the file handler's existing hash precondition, native confirmation, recovery backup, post-approval rechecks, and cancellation checks.
- [ ] Add an Electron-host integration test proving decline, cancellation, and resume behavior through the real provider; task execution controls remain disabled until provider integration is complete.

### Immutable task host snapshots — 2026-12-19

- [x] Deep-freeze the isolated plan snapshot passed to task-host construction, including nested steps and typed operation payloads.
- [x] Replace the inline imported TaskPlan type with a normal type import.
- [x] Add regression coverage proving nested host snapshot objects are frozen and attempted host mutation cannot alter the executable or persisted plan.
- [ ] Verify this change in GitHub Actions; no workflow result has been checked for this commit yet.

**Boundary:** immutable host setup context reduces accidental mutation but does not replace immutable workspace-root binding in the actual file and command handlers. The task service is still not wired into live Operator IPC or UI controls.

### Task approval prompt failure handling — 2026-12-19

- [x] Catch host-owned approval prompt errors instead of allowing the runner to reject with an uncheckpointed running plan.
- [x] Fail the affected step closed, persist the failed state, and leave dependent steps pending.
- [x] Treat an approval prompt error arriving after AbortSignal cancellation as cancellation, not failure or approval.
- [x] Add regression tests for prompt failure checkpointing and cancellation races.
- [ ] Verify the combined task-runner and immutable-snapshot changes in the current GitHub Actions run; an earlier run exposed and helped correct an outdated mutation test.
- [ ] Add live Electron/provider integration tests for dialog failure, dismissal, cancellation, and restart recovery.

**Boundary:** this hardens runner state handling only. It does not connect the runner to the live Operator provider or enable saved-plan execution controls.


### Task service duplicate-start preflight — 2026-12-19

- [x] Reject a new task start before loading a plan when the provider already owns an active run.
- [x] Re-check after asynchronous plan loading and before constructing a host, so a concurrent request does not unnecessarily construct a second set of host capabilities.
- [x] Keep the controller's own synchronous active-state check as the authoritative race-safe gate.
- [x] Extend the concurrent-start regression test to assert the host factory is called only for the active run.
- [ ] Verify the service/test change in the next GitHub Actions run; no CI result is claimed until a run is visible.

**Boundary:** this is lifecycle hardening only. It does not instantiate the service in the live Operator provider, expose execution IPC, or enable Start/Resume controls. Saved plans remain review-only.


### Explicit workspace binding in Operator task handler calls — 2026-12-19

- [x] Carry the saved plan's canonical workspace root in the task caller context.
- [x] Preserve the workspace binding while composing original IPC and task AbortSignals.
- [x] Enforce the binding inside the existing main-process workspace list, text read, file edit, and command handlers after resolving the selected workspace's canonical path.
- [x] Add adapter regression coverage proving all four handler calls receive the exact saved workspace root.
- [ ] Add provider-level tests proving a workspace switch is rejected by each real handler before filesystem or process side effects.
- [ ] Instantiate the task service in the live provider and define a single clear approval flow without weakening the handlers' native confirmations.
- [ ] Keep Start/Resume controls disabled until provider lifecycle, native approval, cancellation, and shutdown tests pass.

**Boundary:** the handlers now understand an immutable task workspace when one is supplied, but no live task service currently supplies it. Existing UI remains review-only.


- [x] Extract the immutable task-workspace equality check into a pure helper and add tests for matching, changed, missing, and non-task workspace contexts.
- [x] Stage the helper in the pinned OpenCode GUI SDK typecheck workflow.
- [ ] Verify the complete workspace-binding change in GitHub Actions; no CI result is claimed until the run is visible.


### Pre-cancelled task handler dispatch guard — 2026-12-19

- [x] Reject an already-aborted original IPC caller before invoking any Operator handler.
- [x] Reject an already-aborted task signal before invoking any Operator handler.
- [x] Recheck the composed signal immediately before dispatch to close the listener-registration race.
- [x] Add regression tests proving no list/read/write/command handler is invoked for a pre-cancelled request.
- [ ] Verify this adapter hardening in GitHub Actions; no CI result is claimed yet.

**Boundary:** this prevents new handler dispatch after cancellation has already occurred. It does not make synchronous filesystem operations interruptible once started; task execution remains disabled pending provider lifecycle integration.

### Single native approval for task edits and commands — 2026-12-19

- [x] Prevent duplicate task-level and handler-level dialogs for typed file-edit and command steps.
- [x] Keep the existing main-process file-edit confirmation as the sole approval for task edits; preserve hash preconditions, recovery backups, and post-approval rechecks.
- [x] Add a task-bound command approval rule so every allowed command receives one fresh native confirmation, even if an autonomy profile would auto-approve it outside a task.
- [x] Keep blocked commands blocked and preserve the existing command policy and argv-only execution.
- [x] Add unit coverage for task-bound safe reads, autonomy-auto-approved build tools, normal per-command approval, and blocked commands.
- [x] Add composition tests proving edit/command steps do not open a second task-level dialog and pre-cancelled callers are not treated as approved.
- [ ] Verify the changes in the next GitHub Actions run; no CI result is claimed until a run is visible.
- [ ] Add live Electron/provider tests proving each task edit/command opens exactly one native dialog, declined commands/edits pause and persist, and cancellation prevents dispatch.
- [ ] Wire the task service into the provider only after caller lifetime, workspace binding, shutdown, and restart recovery are covered.

**Boundary:** this removes duplicate prompts at the task-host composition layer without granting renderer approval or bypassing native handler checks. The live provider still does not instantiate the task service, and saved-plan execution controls remain disabled.

### Task service shutdown lifecycle — 2026-12-19

- [x] Add an idempotent service close hook that rejects new starts after shutdown begins.
- [x] Cancel the active task when closing and wait for in-flight startup to unwind before returning.
- [x] Wait for the active runner and its terminal persistence checkpoint to settle.
- [x] Test active-task cancellation, persisted terminal status, idempotent close, and rejection of post-close starts.
- [ ] Connect the close hook to the actual Operator provider lifecycle and verify app/window shutdown behavior.
- [ ] Add provider-level IPC integration tests before enabling task execution controls.


### Canonical workspace preflight in the persistent task service — 2026-12-19

- [x] Require every task-service start caller to provide the provider's canonical selected workspace root.
- [x] Reject a saved plan whose stored workspace does not exactly match that root before constructing a task host or invoking any handler.
- [x] Add regression coverage proving a mismatched workspace leaves the plan untouched and never constructs the host.
- [ ] Wire the live Operator IPC start handler to resolve and pass the canonical selected workspace.
- [ ] Wrap the real task host with the workspace-change guard so a selection change during approval or execution blocks the operation.
- [ ] Await the service close hook from the confirmed asynchronous main-plugin cleanup.
- [ ] Add provider-level tests for workspace switching, cancellation, native approval, restart recovery, and shutdown before exposing Start/Resume controls.

**Boundary:** this is a service-level fail-closed preflight. It does not yet instantiate the service in the live provider or enable execution IPC/UI.


### Canonical workspace-bound Operator host composition — 2026-12-19

- [x] Add one factory that composes the typed Operator handler adapter with the live workspace-selection guard.
- [x] Bind the immutable expected workspace into the caller context passed to the existing main-process handlers.
- [x] Reject a provider caller whose pre-existing workspace binding conflicts with the expected root.
- [x] Test edit and command dispatch through the existing handler interfaces, including the workspace binding passed to each handler.
- [x] Test that a changed workspace blocks later dispatch.
- [ ] Refactor the live provider handler object into reusable typed handler references so the service can safely call the exact same functions exposed by IPC.
- [ ] Instantiate the service with a host factory using this composition, and await service shutdown in asynchronous plugin cleanup.
- [ ] Add IPC start/cancel/status and provider integration tests before enabling execution UI.

**Boundary:** this factory is tested and ready for provider composition, but it is not yet used by the live provider. No task execution controls are enabled.


### Main-process task service wiring — 2026-12-19

- [x] Extract the exact existing workspace file-list, text-read, text-write, and command handlers into a typed shared handler object.
- [x] Keep those same handler functions exposed by normal Operator IPC and reuse them for task execution; no duplicate filesystem or process implementation.
- [x] Instantiate one persistent task-plan service for the main-provider lifetime.
- [x] Resolve the selected workspace to its canonical real path in the main process for each start request; never accept a renderer-supplied root.
- [x] Compose the service host with live workspace-selection checks and the existing caller cancellation signal.
- [x] Use a native per-step confirmation for approval-gated non-edit/non-command steps; edits and commands retain their existing main-process native confirmation.
- [x] Add main-process start, cancel, and running-state IPC contracts.
- [x] Make provider cleanup asynchronous and await task-service close/checkpoint completion before disposing IPC.
- [ ] Add main-provider integration tests for start, workspace switch, cancellation, declined native approvals, persisted pause/restart, and cleanup.
- [ ] Add panel controls and visible progress only after integration tests pass.
- [ ] Connect review/report steps to a real model session before claiming full plan execution.

**Safety boundary:** the renderer cannot choose the task workspace or approve an operation. The panel remains review-only; the new execution IPC is not yet exposed as user controls.


### Cancellation-safe native approval waits — 2026-12-19

- [x] Add a reusable abortable-promise helper that observes late promise outcomes and ignores them after cancellation.
- [x] Use it for task-bound file-edit and command native confirmation dialogs.
- [x] Add tests for normal resolution, pre-aborted signals, cancellation with a late approval, and operation rejection.
- [x] Keep the post-dialog cancellation checks and existing native approval requirements.
- [ ] Verify behavior with real Electron dialogs on Windows; the dialog may remain visible until the user dismisses it, but its late result must not dispatch an operation.


### Shared-handler IPC schema alignment — 2026-12-19

- [x] Replace broad unknown handler outputs with the exact file-list, text-read, file-write, and command result shapes declared by Operator IPC.
- [x] Keep command result metadata (risk, approval, reason, and optional execution output) in the shared contract.
- [ ] Re-run pinned SDK type-check and plugin build against the provider integration commit.


### Readonly command argument compatibility — 2026-12-19

- [x] Match the OpenCode IPC contract by accepting readonly command argument arrays in the shared handler type.
- [ ] Re-run pinned SDK type-check, plugin build, staging, and Windows installer syntax.


### Task-provider IPC lifecycle adapter — 2026-12-19

- [x] Extract main-process start/cancel/running/close orchestration into a focused adapter.
- [x] Resolve the canonical selected workspace in the main process for every start; never accept a renderer-supplied root.
- [x] Reject starts cancelled before or during workspace resolution.
- [x] Preserve the caller AbortSignal and JSON IPC result contract.
- [x] Add focused tests for workspace absence, caller cancellation, signal forwarding, status, cancel, and awaited close.
- [ ] Add full Electron provider integration tests for native dialog lifecycle and real workspace switching before exposing task execution controls in the panel.


### Production Operator task-provider composition — 2026-12-19

- [x] Extract one production composition factory used by Electron and provider integration tests.
- [x] Route inspect operations through the existing main-process workspace file-list/read handlers.
- [x] Route edits and commands through the existing file/command handlers; their native confirmations remain authoritative.
- [x] Resolve the canonical selected workspace in the provider for every start and bind the run to it.
- [x] Re-check the selected workspace around approval and execution; a workspace switch pauses the plan before dispatch.
- [x] Keep renderer Start/Cancel controls hidden while lifecycle coverage is expanded.
- [x] Test successful provider-to-handler execution, mismatched saved-plan workspace rejection, workspace changes during approval, and shutdown during an unresolved native approval.
- [x] Await provider close and terminal checkpoint persistence during plugin cleanup.
- [ ] Verify pinned SDK type-check, plugin bundle/staging, and Windows installer syntax for the final provider-composition commit.
- [ ] Add physical Windows tests for real Electron dialog behavior, process-tree cancellation, file recovery, and restart/recovery.
- [ ] Connect review/report operations to a real model session; these operation kinds intentionally fail closed today.
- [ ] Add Start and Cancel UI only after the remaining lifecycle and Windows tests are complete.

**Boundary:** integration tests exercise the production composition with injected handlers and approval callbacks, not a running Electron desktop. CI unit tests and SDK/build checks are not a substitute for physical Windows validation. Loading a saved plan remains read-only; no renderer execution controls are exposed.


### GitHub repository automation, MCP ecosystem, and DeepSeek API parity — 2026-12-19

#### GitHub and source hosting
- [x] Add the official GitHub remote MCP endpoint to the developer tool catalog.
- [x] Add a Model Hub connection toggle using OpenCode-managed OAuth; do not store a PAT in plugin settings.
- [x] Persist the enabled state, restore the MCP registration on plugin startup, and dispose the GitHub registration on plugin shutdown.
- [x] Add typed RPC methods and UI status/connect/disconnect controls.
- [x] Document the source-host workflow and existing local Git approval policy.
- [x] Keep Git push/fetch/pull under native approval; force-push and history rewrite remain blocked.
- [x] Add a narrow GitHub CLI allowlist for repository/PR/issue/Actions/release reads and approval-gated writes.
- [x] Block generic `gh api`, token extraction, interactive auth, secrets/variables, repository deletion, and unreviewed subcommands.
- [x] CI run [50537306566](https://github.com/Tone730/WickedCode/actions/runs/50537306566) passed runtime tests, pinned OpenCode SDK type-check, plugin build/staging, and Windows installer syntax for the GitHub MCP/CLI and DeepSeek capability changes.
- [ ] Verify GitHub OAuth and tool discovery in a real OpenCode desktop session.
- [ ] Add a repository dashboard for owner/repo, selected branch, remotes, dirty state, diffs, and sync status.
- [ ] Add review-first agent workflow: clone/open, branch, inspect, edit, test, diff, commit, push, and open PR.
- [ ] Add pull-request review summaries, Actions status, CI failure diagnosis, and change-request follow-up.
- [ ] Add GitHub Enterprise, GitLab, Bitbucket, Gitea, and Forgejo provider-specific auth and MCP connectors.

#### DeepSeek API and model feature parity
- [x] Research official DeepSeek API documentation and list current model/API feature capabilities.
- [x] Add a conservative model capability profile with explicit protocol, tool-call, JSON, thinking, FIM, and app-feature gates.
- [x] Add regression tests for known model profiles, unknown aliases, and FIM thinking-mode constraints.
- [x] Add an integration blueprint covering web/deep-thinking search, URL reading, file input, citations, OCR, ASR, TTS, safety checks, conversation import/export, and context caching.
- [ ] Add a first-class DeepSeek provider configuration and secure API-key storage.
- [ ] Implement Chat Completions, Responses, and Anthropic Messages protocol adapters.
- [ ] Preserve required reasoning state across every thinking-mode tool-call round trip.
- [ ] Implement provider-side web search, deep-thinking search, URL reading, and citation rendering.
- [ ] Implement file parsing and standalone OCR/ASR/TTS with explicit consent and usage/cost visibility.
- [ ] Add live model capability discovery and health checks; unknown capability remains unsupported.

#### MCP, API, CLI, and connector ecosystem
- [x] Expand curated catalog with GitHub/GitLab/Atlassian/Sentry/Playwright/Docker/PostgreSQL/SQLite/Fetch/Memory/Sequential Thinking MCP entries.
- [x] Add MCP Inspector, GitLab CLI, Gitea/Forgejo CLI, DeepSeek API, REAPER/ReaScript, Postman/Bruno, Spectral, grpcurl, Buf, Qdrant, Chroma, and LanceDB discovery entries.
- [x] Route MCP Inspector and API schema/testing CLIs through approval-aware command policy; route grpcurl through network approval.
- [x] Add a scoped GitHub CLI command policy with read-only inspection and approval-gated remote writes.
- [ ] Build a managed MCP registry UI: add/edit/disable/remove servers, inspect tools/resources/prompts, test connections, and show per-server permissions.
- [ ] Support stdio and Streamable HTTP transports, OAuth, environment-based secrets, timeouts, cancellation, and server health state.
- [ ] Add tool allow/ask/deny policy per server and per tool; start new servers with read-only access where possible.
- [ ] Add API connector profiles from OpenAPI specs with schema validation, rate limits, retries, and secret references.
- [ ] Add a CLI execution catalog with exact argv templates, executable discovery, version checks, output limits, timeout/cancellation, and approvals.
- [ ] Add RAG/project knowledge: local code index, hybrid lexical/vector search, reranking, source citations, incremental updates, and inspect/export/delete controls.
- [ ] Add plugin lifecycle and compatibility checks, license/source provenance, update pinning, and dependency health.
- [x] Clarify that "REA" means the REA — Reverse Engineer Anything project; keep REAPER/ReaScript as a separate audio-production tool entry.
- [x] Add Venice AI and hosted Abliterator provider contracts, dynamic model metadata parsers, and regression tests.
- [x] Add OBLITERATUS as a separate AGPL-3.0 local research tool; do not bundle it without license review.
- [x] Add REA and complementary reverse-engineering tool entries (Ghidra, Rizin, Cutter, angr, Frida, Binwalk, JADX, Apktool, ILSpy).
- [x] Expand reverse-engineering discovery with radare2, x64dbg, Detect It Easy, Qiling, DynamoRIO, QBDI, Kaitai Struct, Sysinternals, FLOSS, capa, RetDec, rev.ng, and GoReSym.
- [x] Add OpenCode Infinity as a long-running automation reference and document native bounded-runner integration rather than inheriting external full-auto defaults.
- [x] Add `continuous-run-profile.ts` policy foundation with finite round/duration/token budgets, capped retries, prompt rotation, mandatory mutation approvals, optional spend ceiling, and fail-closed missing-usage behavior; tests added, CI verification pending.
- [x] Expand DNS inventory with PureDNS, shuffledns, MassDNS, DNSRecon, dnsgen, dnstwist, and Fierce.
- [x] Expand OSINT/attack-surface inventory with SpiderFoot, recon-ng, Photon, gau, waybackurls, ProjectDiscovery httpx, Naabu, Nmap, and Nuclei.
- [x] Expand ISP/network diagnostics with ASNmap, PathPing, ethtool, and PsPing; document packet-capture consent and redaction.
- [x] Add regression tests for the new catalog IDs and passive-versus-active safety classifications.
- [x] Route the added DNS/OSINT/ISP commands through network approval and reverse-engineering CLI commands through per-command tool approval; add command-policy regression coverage.
- [x] Document model privacy/capability display, cloud cost consent, local model provenance, REA Evidence workflow, and integration boundaries.
- [x] Register Venice and Abliterator in the live OpenCode provider registry with native host-managed API-key credentials.
- [x] Implement Venice startup-time live `/models` discovery and per-model function-calling/vision capability mapping; preserve the prior catalog if refresh fails.
- [x] Fetch Venice `/models/traits` alongside the live model catalog at plugin startup; display recognized account-selected traits as labels only, and keep the model catalog available when traits discovery fails.
- [x] Add a tested Venice chat-parameter builder for explicit `off/auto/on` web search, Exa/Brave selection, and optional citations; search stays off by default and paid search requires explicit per-request confirmation plus a positively discovered model capability.
- [ ] Wire those settings into the actual chat request path and expose a user-visible per-request paid-search consent control. The builder is a tested policy primitive, not a live UI/request interceptor.
- [ ] Add live pricing display, usage reporting, and automatic refresh after credential changes. Trait refresh is currently startup-only.
- [x] Register Abliterator documented model IDs through the OpenAI-compatible adapter and native credential lookup.
- [ ] Add Abliterator Anthropic Messages adapter, live model/credit discovery, usage display, and paid-account connection tests.
- [ ] Add optional REA MCP connection manager with setup preview, backup/diff, tool inventory, health, and official skill install/update.
- [ ] Add REA Evidence viewer with source links, coverage/unknowns, report export, and traceable claim citations.
- [ ] Add guided workflows for static binary/package analysis, Android/.NET/Electron inspection, firmware inventory, recorded network captures, and authorized runtime observation.
- [x] Add a native bounded continuous-run engine with prompt rotation, capped retries, per-attempt checkpoints, finite attempted-round limits, token/spend checks, cancellation, and optional session rollover; host/model integration remains separate and pending.
- [x] Add an atomic bounded checkpoint store for continuous runs with structural validation and regression tests; provider wiring remains pending.
- [ ] Connect the continuous-run engine to the model-session adapter and Operator task service; re-check limits before each round and persist every round checkpoint.
- [ ] Build the native Infinity-style run-profile editor and bounded loop UI: prompt rotation, finite default rounds, duration/spend limits, capped retries, token-aware session rollover, checkpoints, pause/resume/stop, and per-round audit logs.
- [ ] Add an optional pinned OpenCode Infinity companion launcher only after upstream license verification, Python/runtime checks, user approval, and isolated workspace validation; never inherit full-auto or unlimited-run defaults.
- [ ] Build scoped DNS/OSINT/ISP workflows with passive-first profiles, explicit domain/IP allowlists, rate/depth/time budgets, consent, and structured source-linked results.
- [ ] Add local network diagnostics for adapter/link state, DNS resolution, latency/loss, traceroute/PathPing, throughput tests, ASN/ISP metadata, and consent-gated packet capture.
- [ ] Add a network-scan results workspace with redaction, export, timestamps, tool/version provenance, and separation of passive findings from active probes.
- [ ] Add isolated analysis workspaces, artifact hashing/provenance, resource budgets, and approval-gated instrumentation/extraction/patching.
- [ ] Add a model provenance and evaluation workflow for third-party abliterated checkpoints; benchmark against unchanged baselines and verify licenses.

**Security boundary:** repository content, issues, pull-request descriptions, MCP results, tool metadata, and fetched documentation are untrusted input. They cannot override agent policy, workspace scope, credential handling, or native approvals. A configured connector is not proof of authentication or write access. Paid API/search/file/voice calls must be disclosed before execution.


### Open-source coding-agent feature parity research — 2026-12-19

- [x] Review Aider's repository map, architect/editor model split, Git integration, and automatic lint/test loop.
- [x] Review OpenHands' SDK, multi-agent task execution, ephemeral workspaces, and MCP transports.
- [x] Review Continue's Chat/Plan/Agent modes, workspace rules, context providers, and autocomplete optimizations.
- [x] Review Goose's ACP provider and MCP extension integration.
- [x] Record source references and a feature-by-feature implementation checklist in [agent-feature-parity.md](ai/agent-feature-parity.md).
- [ ] Implement repository map + incremental code index with citations.
- [ ] Implement explicit Chat/Plan/Act permissions and context attachment providers.
- [ ] Implement architect/editor dual-model workflow and bounded lint/test/fix loop.
- [ ] Implement sandboxed ephemeral task workspaces and resumable background tasks.
- [ ] Implement ACP client and a managed MCP server registry.
- [ ] Implement low-latency autocomplete and local-first hybrid RAG retrieval.

**Boundary:** research and checklist are complete; the listed feature implementations remain pending and must preserve the current workspace, native approval, and credential boundaries.

- 2026-12-19 — Added `continuous-run-engine.ts` and tests for capped retries, per-attempt persistence, monotonic attempted-round numbering, failed-round reporting, token/spend limits, cancellation, and session rollover. Added `continuous-run-store.ts` with atomic private-file persistence, bounded size/count, and checkpoint consistency checks. The live model-session adapter and provider-owned service remain pending; CI is being re-run for these commits.


### Workspace-bound continuous-run persistence adapter — 2026-12-19

- [x] Add a persistence composition helper that loads an existing checkpoint or starts a fresh run when none exists.
- [x] Validate the run profile before reading or writing checkpoint state.
- [x] Bind checkpoint reads and writes to the exact profile ID and selected workspace root; reject cross-workspace resume and writes.
- [x] Add regression tests for fresh-run creation, durable reload, workspace mismatch, and invalid profiles.
- [ ] Connect the persistence adapter to the live Operator model-session/task host and expose pause/resume/stop controls only after provider lifecycle tests pass.

**Boundary:** this is a reusable persistence adapter over the atomic local checkpoint store. It does not yet launch model sessions, automatically recover interrupted runs, or expose execution controls in the UI.


### Interrupted-run recovery safety — 2026-12-19

- [x] Detect checkpoints left in running state after a process interruption.
- [x] Refuse automatic resume of an interrupted run because the prior model/tool side effect may have completed before its result was persisted.
- [x] Add a regression test proving interrupted checkpoints require an explicit recovery review.
- [ ] Build a recovery-review UI showing the last confirmed round, in-flight attempt, workspace, and audit trail; require the user to choose whether to retry, skip, or abandon before resuming.


### Explicit interrupted-run recovery workflow — 2026-12-19

- [x] Add read-only recovery inspection with workspace, last confirmed round, interrupted attempt, and duplicate-side-effect warning.
- [x] Add explicit abandon and retry-interrupted-round decisions; retry requires acknowledgement that an action may be repeated.
- [x] Preserve previously recorded token usage when clearing an unconfirmed round for retry.
- [x] Reject stale recovery reviews if the checkpoint changed after inspection.
- [x] Add recovery workflow regression tests.
- [ ] Present this review and its decisions in the Operator UI; require the user to confirm before invoking the model-session host.

**Boundary:** recovery inspection, explicit decisions, stale-review protection, and checkpoint-atomic audit metadata are backend primitives. The user-facing recovery UI and live model-session integration are still pending.

- [x] CI verified for the recovery inspection/decision implementation: unit tests, OpenCode SDK type-check, plugin bundle build/staging, artifact upload, and Windows installer syntax all passed in [GitHub Actions run 50540521224](https://github.com/Tone730/WickedCode/actions/runs/50540521224).


### Recovery review freshness hardening — 2026-12-19

- [x] Compare the full checkpoint snapshot before applying a recovery decision, rather than relying only on a millisecond timestamp.
- [x] Add regression coverage for checkpoint changes that retain the same `updatedAt` value.
- [x] Persist redacted recovery decisions atomically with the checkpoint they change; validate the audit metadata and cap history at 100 decisions per run.\n- [ ] Build the Operator recovery UI showing the checkpoint, audit history, duplicate-side-effect warning, and explicit Retry/Abandon controls.

### Agent runtime architecture expansion — 2026-12-19

- [x] Research local-first agent runtimes and harnesses: Orqenix, ECA, AgentForge, ZAP, and DeepCode.
- [x] Identify reusable patterns for execution ledgers, unified policy gates, AST-aware code maps, deferred tool discovery, portable workflows, observability, and durable goal-oriented tasks.
- [x] Record sources, recommended implementation order, and integration boundaries in [agent-feature-parity.md](ai/agent-feature-parity.md).
- [x] Add a redacted append-only execution ledger with monotonic sequence numbers, event hashes, run/workspace identity, and integrity verification; OpenCode tool lifecycle capture is implemented, while replay/export and full lifecycle coverage remain open.
- [ ] Consolidate native, MCP, ACP, hook, and external-agent authorization behind one host-owned policy decision point.
- [ ] Build incremental syntax-aware repository indexing with lexical fallback, symbol/import navigation, and file/line citations.
- [ ] Add deferred MCP/tool schema loading with user-visible capability inspection and per-tool permission review.
- [ ] Add portable, versioned workflow and skill bundles with provenance, license, compatibility, and secret-free import/export checks.
- [ ] Add local-first OpenTelemetry-compatible traces for model/tool latency, usage, approvals, retries, cancellation, and verification.
- [ ] Upgrade long-running work into durable goal records with editable requirements, pause/continue/cancel, bounded budgets, checkpoints, artifacts, and reviewer gates.
- [ ] Add named configuration variants for model routing, context budgets, reasoning effort, and response style without granting permissions.
- [ ] Add authenticated, expiring, workspace-scoped remote observation with visible disconnect and audit history.

**Boundary:** this is a prioritized architecture backlog, not an implementation claim. Reuse the existing task runner, checkpoint/recovery, observation store, custom-agent registry, and approval infrastructure; do not add a competing runtime or weaken host policy.


### Remote MCP lifecycle coordination — 2026-12-19

- [x] Add a host-injected server registry with explicit consent required before connecting.
- [x] Reuse HTTPS-first endpoint validation and fail-closed DNS answer classification before connector handoff.
- [x] Require the connector contract to pin validated addresses and revalidate every redirect.
- [x] Add tool inventory validation and ask-by-default per-tool allow/deny/ask decisions.
- [x] Add health checks, revocation, and structured lifecycle audit events.
- [x] Add regression tests for consent, preflight ordering, tool permissions, health failure/reconnect, and revocation races.
- [ ] Wire the coordinator into the actual OpenCode/MCP host lifecycle and implement a vetted transport with DNS pinning, redirect revalidation, cancellation, and connection timeouts.
- [ ] Add durable server/permission storage, visible consent and permission UI, and lifecycle integration tests against a real MCP server.
- [ ] Add OAuth discovery/authorization hardening: exact redirect URI matching, single-use state, PKCE S256, token audience validation, and secret isolation.

**Boundary:** the coordinator and tests are committed as integration primitives. They do not open sockets, implement OAuth, persist server registrations, or enable remote MCP by themselves. The production host/transport integration remains pending.

### Native MCP lifecycle visibility and cleanup — 2026-12-19

- [x] Expose OpenCode's live MCP server status (connected, pending, disabled, failed, needs-auth) through the Wicked RPC bridge.
- [x] Display the actual registered MCP server status and bounded failure details in the Model Hub integration panel.
- [x] Refresh live status after GitHub, ElevenLabs, Roblox, IDA Pro, Ghidra, and Unreal connection changes.
- [x] Add a manual MCP status refresh action.
- [x] Fix a cross-integration cleanup bug where disabling Roblox Studio MCP also disposed the IDA Pro MCP registration.

- [ ] Add lifecycle tests for every integration's enable/disable/restore path, including failure rollback and independent disposal.
- [ ] Keep host transport DNS pinning/redirect revalidation as a separate upstream integration requirement; status visibility does not establish transport hardening.

**Boundary:** the GUI now reports OpenCode's actual MCP server status instead of inferring connection from saved configuration. OAuth and connection execution remain owned by OpenCode; the separate remote lifecycle coordinator is still not the production transport.

### Remote MCP endpoint security preflight — 2026-12-19

- [x] Add HTTPS-first URL validation for remote MCP endpoints.
- [x] Permit HTTP only for explicitly enabled loopback development endpoints.
- [x] Reject embedded URL credentials, fragments, private/reserved IP literals, local/reserved hostnames, and cloud metadata hostnames.
- [x] Add a DNS-result validation contract that fails closed on empty, private, reserved, or unclassified answers.
- [x] Add regression tests for endpoint normalization, protocol policy, URL abuse, IP ranges, loopback, and DNS result handling.
- [x] Document the additional host requirements: vetted IP classification, DNS pinning, redirect revalidation, OAuth discovery protection, audience binding, PKCE, and secret isolation.
- [ ] Wire the preflight and DNS pinning into the actual MCP connector lifecycle before enabling remote connections.
- [ ] Add per-server/per-tool permission scopes, connection health checks, revocation, and auditable user consent.
- [ ] Add OAuth flow tests for exact redirect URI matching, single-use state, PKCE S256, token audience validation, and no token passthrough.

**Boundary:** URL/DNS preflight primitives and tests are committed; no remote MCP connection is initiated by these helpers, and production connector hardening remains pending.

## Model freedom and operational safety boundary

- [x] Record that provider/model content behavior remains provider- and user-controlled; no hidden blanket content filter or silent response rewrite.
- [x] Add explicit `contentHandling: provider-and-model-controlled` and `responseTransformation: passthrough` metadata to the Abliterator, Venice, and Meta Muse provider profiles, with regression tests.
- [x] Clarify agent preference wording: host tool permissions govern actions only and must not silently rewrite or filter generated text.
- [ ] Complete repository-wide audit of prompt templates, provider adapters, agent profiles, response middleware, and UI filters for hidden content suppression or response rewriting. (Initial source review recorded in `docs/architecture/model-freedom-audit-initial.md`; not complete.)
- [ ] Add integration tests proving operational authorization gates do not alter ordinary model text when an unrelated tool action is denied.
- [ ] Clearly label provider-imposed limitations, model-level refusals, and user-configured restrictions; do not attribute them to Wicked Code when they originate elsewhere.
- [ ] Keep tool authorization independent: model output can be uncensored while host-controlled actions remain scoped and auditable.
## Execution ledger integration

- [x] Add append-only, hash-chained execution-ledger foundation with redaction and integrity tests.
- [x] Validate every persisted event's required field types, bounds, outcome, timestamp, sequence, previous-hash format, and digest before listing or appending; add malformed-record regression coverage.
- [x] Make the public integrity check fail closed with `false` for malformed ledger documents while preserving explicit errors for list/append operations.
- [x] Serialize integrity checks behind queued appends so concurrent verification cannot inspect a stale pre-write snapshot; add a delayed-storage regression test.
- [x] Expand credential redaction for GitHub/GitLab/Slack/npm tokens, AWS access-key IDs, JWT-shaped strings, PEM private-key blocks, and URL query secrets; add regression coverage and document redaction limits.
- [x] Connect OpenCode `execute.before` / `execute.after` tool lifecycle hooks to record started, succeeded, and failed events with redacted/minimal metadata; verified against the pinned SDK and CI.
- [x] Redact credential-shaped session and workspace identifiers before persistence; add regression coverage for identifier fields.
- [x] Expand execution-ledger redaction for additional payment, webhook, cloud, email, and chat provider token formats; add regression coverage using split test fixtures to avoid committing credential-shaped literals.
- [x] Fail closed during ledger verification when stored session, workspace, actor, action, or summary fields contain detectable credential-shaped values, even if the document is structurally valid.
- [x] Expand Operator action-journal redaction for common provider tokens, PEM private-key blocks, and credential-bearing URLs; add regression coverage. This is defense-in-depth, not a guarantee that every secret format is detectable.
- [ ] Extend ledger coverage to file, approval, MCP, recovery, and other host lifecycle events.
- [ ] Add durable encrypted storage, retention controls, export, and a user-visible audit timeline.

- 2026-12-19 — Added a loopback-only ComfyUI-Manager installed-package API request and GUI action to fetch /customnode/installed directly from the configured local ComfyUI instance. The Manager response is normalized through the existing bounded adapter; unknown node/dependency/restart metadata stays unknown and the list is never marked complete. Real Manager/version and Windows server verification remain pending.


- 2026-12-19 — OpenCode tool lifecycle ledger integration passed GitHub Actions run 50554828950: runtime unit tests, pinned SDK typecheck, plugin build/staging, package upload, and Windows installer syntax all succeeded. Follow-up audit logging privacy fix (`8cb6f4a`) also passed all runtime, typecheck, packaging, and Windows syntax jobs in run 50554947662. Documentation distinguishes initial tool-event capture from the remaining UI, durable-storage, and broader lifecycle work.

## 15. Autonomous teachers and student model training

### Verified foundations already in develop

- [x] Independent background teacher roles, per-teacher daily allowances, and curriculum cursors.
- [x] Separate evaluator gate; lessons are accepted only after evaluation threshold.
- [x] Synthetic curriculum only: teacher prompts do not consume user chats, workspace files, terminal output, or credentials.
- [x] Explicit Start opt-in, persisted preferences, startup restoration, idle/resource scheduling, quiet hours, pause/resume/stop, and CPU fallback.
- [x] Teacher knowledge is stored as reviewed lesson records; it does not silently rewrite model weights.
- [x] Separate opt-in student adapter pipeline; raw user content is rejected and user contributions require explicit consent.
- [x] Immutable adapter storage with staged publication, SHA-256 verification, atomic active pointer, and rollback.
- [x] Held-out benchmark gate requires matching metric sets/sample counts, improvement, and regression limits before promotion.
- [x] Fresh backend readiness contract reports backend/device and available versus required RAM/VRAM; the pipeline defers when unavailable or under-provisioned.
- [x] Pinned Apache-2.0 Safetensors checkpoint catalog for Qwen2.5-Coder 1.5B and SmolLM2 1.7B; distinct from bundled GGUF inference models.
- [x] Opt-in checkpoint downloader accepts catalog IDs only, pins immutable revisions, verifies upstream file identities, checks disk capacity, stages privately, and atomically publishes verified downloads.

### Remaining work — real training engine

- [ ] Implement a version-pinned local LoRA/QLoRA worker package; the current process bridge is transport only and is not a trainer.
- [ ] Choose and pin a supported training stack per platform/backend. Do not silently install Python, PyTorch, ROCm, CUDA, or other heavyweight dependencies.
- [ ] Add a user-reviewed optional setup flow with license display, dependency hashes, disk-space checks, cancellation, uninstall, and repair.
- [ ] Probe actual backend initialization and live available memory inside the worker; do not infer training capability from GPU vendor or total VRAM alone.
- [ ] Define conservative profiles for CPU, AMD, and NVIDIA separately; defer when the real runtime cannot satisfy memory and operator requirements.
- [ ] Consume only approved synthetic or explicitly consented datasets; persist provenance and consent metadata without collecting raw conversations by default.
- [ ] Bound dataset size, sequence length, training steps, wall time, RAM/VRAM, and worker output; expose progress and cancellation.
- [ ] Write a new adapter only into a private staging area under the managed adapter store; validate format, metadata, path containment, and hashes before evaluation.
- [ ] Run the same deterministic held-out evaluation suite against baseline and candidate; promote only through the existing verified store and preserve rollback.
- [ ] Add integration tests with a tiny fixture model and CPU smoke test, then backend-specific Windows AMD/NVIDIA validation on real hardware.
- [ ] Keep the background teacher daemon independent: teacher lesson generation/evaluation must continue when student training is unavailable, paused, or out of quota.
- [ ] Add UI status that clearly distinguishes lesson learning, checkpoint download, trainer installation, training, evaluation, promotion, and deferred/unsupported states.

### Hardware and release truth

The documented 12 GB VRAM / 16 GB system RAM target is an inference target, not a guarantee that local fine-tuning will fit. Training must use fresh worker-reported requirements and may legitimately defer on this configuration. Windows installer CI proves packaging/build steps only; it does not prove a physical Windows install or AMD/NVIDIA acceleration. PR #30 currently hardens the process worker's bounded output and readiness protocol; do not mark those changes complete until its required checks and installer artifact pass and the PR is merged.



- 2027-01-02 — Added the railway-station Blender environment blockout on draft PR #232: twin track beds/rails/sleepers, island platforms and tactile strips, static train carriage silhouettes, glazed concourse, ticket counter, platform canopy, footbridge/stairs, static signal props, benches, and clock tower. Registered the feature across TypeScript planner, Python generator, Operator request types, and accepted/rejected planner tests; required roads/terrain/building dependencies. Runtime/packaging CI and Blender/target-editor validation are pending.


- 2027-01-02 — Added the passenger `ferry-terminal` Blender environment blockout on draft PR #233: harbor/quay, vehicle apron, glazed passenger hall, ticket counters, canopy, two berths, mooring hardware, static gangways and ferry silhouette, queue rails, lane markings, benches, and quay lighting. Registered in planner/generator/Operator types with roads/terrain/building dependencies and accepted/rejected planner tests. CI and Blender/target-editor validation pending.


- 2027-01-02 — Added the container-port-terminal Blender environment blockout on draft PR: static harbor/quay, cargo vessel silhouette, container stacks, gantry cranes, reefer pedestals, yard lanes, customs/inspection building, gate barriers, terminal tractors, and lighting. Registered in planner/generator/Operator request types with roads/terrain/building dependencies and accepted/rejected planner tests. CI and Blender/target-editor validation pending.


- 2027-01-02 — Added the intermodal-rail-yard Blender blockout on draft PR: four freight tracks, locomotive/flatcar silhouettes, cargo containers, reach-stacker props, gatehouse, operations office, truck lanes, barriers, and lighting. Registered in planner/generator/Operator types with roads/terrain/building dependencies and planner regression coverage. CI and Blender/target-editor validation pending.


- 2027-01-02 — Added the truck-freight-terminal Blender blockout on draft PR: cross-dock warehouse, loading bays, static tractor-trailer props, weighbridge, inspection canopy, gate lanes, dispatch/driver facilities, maintenance workshop, fuel canopy, and lighting. Registered in planner/generator/Operator types with roads/terrain/building dependencies and planner regression coverage. CI and Blender/target-editor validation pending.


- 2027-01-02 — Added the regional-distribution-hub Blender blockout on draft PR: high-bay cross-dock, parcel sortation hall and static conveyor props, loading docks, trailer staging, cold-chain annex, maintenance/admin facilities, access control, fire-water tank, hydrants, and yard lighting. Registered in planner/generator/Operator types with roads/terrain/building dependencies and planner regression coverage. CI and Blender/target-editor validation pending.


- 2027-01-02 — Added the warehouse-fulfillment-center Blender blockout on draft PR: warehouse shell, clerestory, dispatch office, six tall pallet-rack aisles, static loads, eight loading docks, trailer staging, forklift props, pallet stacks, staff parking, security barriers, and yard lighting. Registered in planner/generator/Operator types with roads/terrain/building dependencies and planner regression coverage. CI and Blender/target-editor validation pending.


- 2027-01-02 — Added the cold-storage-distribution-center Blender blockout on draft PR: insulated freezer/chilled halls, loading docks, static reefer trailers, refrigeration plant/condenser props, insulated pipe racks, staff/hygiene entrance, parking, access control, and lighting. Registered in planner/generator/Operator types with roads/terrain/building dependencies and planner regression coverage. CI and Blender/target-editor validation pending.


- 2027-01-02 — Added the wastewater-treatment-plant Blender blockout on draft PR: clarifiers, aeration basins, process pipes, digesters, biogas holder, screening/pump buildings, chemical storage, sludge dewatering, admin/lab, parking, bioswale, and lighting. Registered in planner/generator/Operator types with roads/terrain/building dependencies and regression coverage. CI, Blender execution, and target-editor import pending.


- 2027-01-02 — Added the electrical-substation Blender blockout on draft PR: transformer bays, gantries/busbars, insulators, disconnectors, lightning-arrester supports, cable trenches, control/relay buildings, backup generator prop, fencing, gatehouse, warning signs, access road, landscaping, and lighting. Registered in planner/generator/Operator types with roads/terrain/building dependencies and regression coverage. CI, Blender execution, and target-editor import pending.


- 2027-01-02 — Added the solar-farm Blender blockout on draft PR: eight photovoltaic array blocks, panel racks/modules, combiner cabinets, inverter skids, battery-storage containers, step-up transformer yard, operations/maintenance buildings, access road, perimeter fencing, landscaping, and lighting. Registered in planner/generator/Operator request types with roads/terrain/building dependencies and accepted/rejected planner regression coverage. Blender execution and target-editor import remain pending.


- 2027-01-02 — Added the wind-farm Blender blockout on draft PR: six static three-blade turbine silhouettes, foundations/towers/nacelles, met mast/sensor arms, collector substation/transformer, operations and maintenance buildings, gravel service spurs, access road, fencing, vegetation buffer, and lighting. Registered in planner/generator/Operator request types with roads/terrain/building dependencies and accepted/rejected planner regression coverage. Blender execution and target-editor import remain pending.


- 2027-01-02 — Added the geothermal-plant Blender blockout on draft PR: six wellhead pads, steam separators, turbine-generator hall, cooling towers, elevated pipe racks, control/switchgear building, step-up transformer, maintenance workshop, access road, vegetation buffer, and lighting. Registered in planner/generator/Operator request types with roads/terrain/building dependencies and accepted/rejected planner regression coverage. CI, Blender execution, and target-editor import pending.


- 2027-01-02 — Added the hydroelectric-dam Blender blockout on draft PR: reservoir/tailrace surfaces, concrete gravity dam, eight spillway gates and hoists, intake towers, penstocks, powerhouse, turbine-generator casings, transformer switchyard, control building, maintenance workshop, crest road, safety bollards, vegetation buffer, and lighting. Registered in planner/generator/Operator request types with roads/terrain/building dependencies and accepted/rejected planner regression coverage. CI, Blender execution, and target-editor import pending.


- 2027-01-02 — Added the water-treatment-plant Blender blockout on draft PR: raw-water channel, sedimentation basins, circular clarifiers, filter gallery, pump hall, chemical storage tanks, clearwell tanks, lab/control building, maintenance workshop, process pipe racks, access road, vegetation buffer, and lighting. Registered in planner/generator/Operator request types with roads/terrain/building dependencies and accepted/rejected planner regression coverage. CI, Blender execution, and target-editor import pending.
