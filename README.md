# Wicked Code

[![Wicked Code runtime tests](https://github.com/Tone730/WickedCode/actions/workflows/wicked-runtime-tests.yml/badge.svg?branch=develop)](https://github.com/Tone730/WickedCode/actions/workflows/wicked-runtime-tests.yml?query=branch%3Adevelop)

Wicked Code is a local-first AI development workspace built on the OpenCode ecosystem. It aims to combine a familiar coding-agent workflow with a polished cyberpunk glass interface, a flexible model hub, and reliable Windows-native local inference.

 > Status: OpenCode is pinned as a Git submodule. CI verifies the Wicked overlay, builds/stages the plugin bundles, and resolves both plugin entrypoints. CI also built the Windows x64 installer and passed packaged install/launch verification (run 53226220686); physical target-PC testing of settings, model routing, AMD/NVIDIA acceleration, and uninstall remains pending.

## Project principles

- **Preserve upstream foundations:** build on the OpenCode TypeScript/Bun architecture rather than copying an unrelated application.
- **Local-first, provider-flexible:** support local inference and remote APIs through explicit provider adapters.
- **Hardware-aware:** optimize defaults for Windows, 16 GB system RAM, and a 12 GB GPU; support both AMD and NVIDIA where the selected runtime/build supports them.
- **Transparent model management:** show model source, license, quantization, memory requirements, capabilities, and runtime compatibility.
- **Secure by default:** keep secrets out of logs and source control; isolate tool execution; require explicit user approval for consequential actions. Safety settings may be configurable, but core security boundaries must not be silently disabled.
- **Keep the familiar workflow:** retain the productive OpenCode interaction model while modernizing the visual design.

## Planned capabilities

1. OpenCode-based desktop and coding-agent experience.
2. Model Hub with provider discovery, local model discovery, and model-to-task assignment.
3. Local GGUF inference through llama.cpp, with backend selection for supported AMD and NVIDIA hardware.
4. OpenAI-compatible and Anthropic-compatible provider adapters, including compatible local servers.
5. Hardware-aware install and inference profiles, including conservative 12 GB VRAM / 16 GB RAM presets.
6. Specialized agents, project-scoped memory, task orchestration, and an approval-aware Autopilot.
7. Windows packaging and repeatable build/test automation.

## Initial hardware target

- OS: Windows 10/11 x64 first; ARM64 support evaluated separately.
- GPU: AMD and NVIDIA support paths; actual acceleration depends on driver, backend, and model build.
- VRAM: 12 GB.
- System RAM: 16 GB.
- Model format: GGUF for llama.cpp-based local inference; additional formats only when a supported runtime is integrated.

The application must detect available hardware and recommend settings rather than assuming every model fits in VRAM. Context size, batch size, KV-cache precision, and GPU offload should be tunable, with safe conservative defaults.

## Current Wicked Code-owned implementation

- `wicked/runtime/profile.ts` — hardware-aware local inference planning using confirmed runtime backend probes.
- `wicked/runtime/profile.test.ts` — tests for NVIDIA CUDA, AMD Vulkan, CPU fallback, and low-memory defaults.
- `wicked/runtime/probe.ts` — cross-platform hardware and local-server discovery; accelerator backends remain untrusted candidates until runtime initialization succeeds.
- `wicked/runtime/probe.test.ts` — tests for NVIDIA VRAM parsing, AMD tooling discovery, and safe CPU fallback.
- `wicked/runtime/probing.md` — documents probe guarantees and limitations.
- `wicked/runtime/memory.ts` — estimates model weights, KV cache, runtime overhead, and CPU/GPU memory split from supplied metadata.
- `wicked/runtime/memory.test.ts` — deterministic memory-estimation tests, including unknown-metadata behavior.
- `wicked/runtime/model-catalog.ts` — source-neutral local model-family catalog for coding, reasoning, and general tasks.
- `wicked/runtime/recommendations.ts` — combines the hardware planner, model catalog, and artifact metadata to assess local model readiness.
- `wicked/runtime/recommendations.test.ts` — tests unknown-by-default recommendations and concrete artifact assessment.
- `wicked/runtime/discovery.ts` — discovers installed Ollama, LM Studio, llama.cpp, vLLM, Jan, KoboldCpp, and LocalAI models through fixed loopback API endpoints; normalizes model IDs, file sizes, quantization, context metadata, and loaded state.
- `wicked/runtime/discovery.test.ts` — covers both response formats, malformed entries, offline servers, and loopback-only endpoint selection.
- `wicked/runtime/install-state.ts` — validates trusted HTTPS model descriptors and tracks queued, downloading, verifying, installed, failed, and cancelled states with progress and retry rules.
- `wicked/runtime/install-state.test.ts` — tests host allowlisting, progress, retries, and complete-artifact verification.
- `wicked/runtime/download.ts` — streams resolved HTTPS model artifacts into opaque, non-overwriting storage paths and verifies expected size and SHA-256 before publication.
- `wicked/runtime/download.test.ts` — tests download integrity, cancellation, partial-file cleanup, and overwrite prevention.
- `wicked/runtime/ollama-pull.ts` — provider-native Ollama model pull over its fixed local API, including progress events and cancellation.
- `wicked/runtime/ollama-pull.test.ts` — tests request shape, streamed progress, invalid model IDs, and failure handling.
- `wicked/runtime/install-store.ts` — atomically persists install records under opaque hashed filenames.
- `wicked/runtime/install-store.test.ts` — tests record updates, listing, missing records, and corrupt data.
- `wicked/agents/model-assignment.ts` — per-agent primary/fallback model configuration for planner, coder, reviewer, debugger, researcher, tester, and other roles.
- `wicked/agents/model-hub-panel.tsx` and `.css` — standalone SolidJS Model Hub panel source and host adapter (not yet mounted in the upstream app).
- `wicked/gui-plugin/` — OpenCode GUI SDK plugin that contributes **Wicked Model Hub** and **Wicked Operator** Settings pages, reads provider inventory, discovers local Ollama/LM Studio/llama.cpp server models, offers user-initiated Ollama pulls, installs public Hugging Face GGUF artifacts only after revision/size/SHA-256 verification, and configures separate Roblox Studio and loopback-only Unreal/UEFN MCP integrations. Assignment changes and Operator IPC use typed contracts; server plugin storage is authoritative.
- `wicked/plugin/agents/` — game-development specialist profiles for Roblox Creator Studio, FiveM/RedM, Blender, GTA V mod tooling (OpenIV/CodeWalker/Sollumz), and cross-engine asset pipelines. These profiles guide workflows; external desktop tools and community addons remain separately installed and are not silently bundled.
- `wicked/runtime/blender-game-asset-pipeline.ts`, `wicked/runtime/blender_asset_generator.py`, and `wicked/runtime/blender-game-asset-pipeline.test.ts` — approval-gated Blender CLI plans plus editable procedural geometry for props, chains, clothing, vehicle parts, and map/venue blockouts. The venue catalog now includes public parks, skate parks, recreation centers, aquatic centers, amphitheaters, a multi-sport complex with soccer, track, tennis, and basketball areas, a campground with tent pads, cabins, RV pads, lodge, restrooms, lake, and accessible pier, and a marina with slips, finger piers, static boat props, harbor office, launch ramp, and breakwater. The new airport terminal blockout includes a runway, taxiway, apron, passenger concourse, boarding bridges, check-in/baggage props, control tower, cargo hangar, and static ground-support equipment. The generator writes separate base, collision-proxy, LOD1, and LOD2 FBX/GLB handoffs when Blender exporters succeed; these still require target-editor inspection. CI syntax/tests are automated; actual Blender rendering and Roblox/FiveM/Unity/Unreal import validation remain separate tasks.
- `wicked/gui-plugin/operator-main.ts`, `operator-panel.tsx`, and `operator-ipc.ts` — desktop-side workspace selection, safe file attachment, workspace listing, and approval-gated command execution plus local GGUF llama.cpp server controls for Wicked Operator. The llama.cpp executable must currently be installed separately; Wicked Code manages its model selection, loopback-only launch, context size, GPU layers, health check, logs, and stop lifecycle.
- `wicked/operator/command-policy.ts` — allowlisted argv-only command policy with workspace path confinement, no shell wrappers, credential argument blocking, and per-command approvals for writes/builds/network operations.
- `wicked/agents/opencode-plugin/assignment-rpc.ts` and tests — server-authoritative assignment persistence, validation, and defensive snapshots.
- `wicked/gui-plugin/rpc-contract.ts` — typed GUI-to-server RPC boundary for live assignment reads/writes.
- `wicked/agents/model-assignment.test.ts` — tests role-specific routing, fallback selection, broad OpenCode provider IDs, and validation.
- `wicked/plugin/` — installable server + `gui-experimental` bundle package, reproducible Bun build, and eight custom agent profiles.
- `wicked/agents/opencode-plugin/agent-roles.ts` — exact default mapping for the pinned OpenCode built-ins plus the bundled Wicked profiles; custom mappings can extend or override it.
- `scripts/check-windows-prerequisites.ps1` — verifies Git, the exact pinned OpenCode submodule revision, and Bun before installation; reports optional FFmpeg/FFprobe/llama-server dependencies without treating them as install blockers.
- `scripts/install-windows.ps1` / `scripts/uninstall-windows.ps1` — install and remove the plugin and profiles in the user's OpenCode config directory without rewriting existing settings.
- `.github/workflows/wicked-runtime-tests.yml` — runs Wicked unit tests, GUI SDK typecheck, plugin build/staging/host evaluation, Windows installer syntax checks, and a Windows x64 packaging job that verifies the installer/bootstrap resources, installs and launches the packaged app in CI, then uploads the installer artifact.
- `wicked/runtime/README.md` — runtime and model-management integration contract.
- `docs/windows-smoke-test.md` — reproducible manual validation matrix for Windows install, plugin discovery, model routing, AMD/NVIDIA/CPU inference, Operator permissions, and uninstall recovery.

These files are a product overlay beside the pinned upstream submodule. The Model Hub GUI-to-server assignment bridge, server-side persistence, default agent-role mapping, specialist agents, local-plugin installer, Ollama/LM Studio/llama.cpp discovery, Hugging Face model search, Ollama pull UI, verified GGUF downloads, local llama.cpp server lifecycle controls, universal opaque file attachments, and the native Wicked Operator command/file/screen/accessibility workflows are implemented at the code-integration level. CI builds the bundles and validates them through OpenCode's actual plugin entrypoint resolver. Remaining work includes physical Windows desktop testing, deeper document/media parsing, and end-to-end session routing verification; CI does not claim those have been run.

## Repository layout (target)

- `packages/` — shared application and agent packages
- `apps/` — desktop and web entry points
- `docs/` — architecture, model compatibility, security, and release notes
- `scripts/` — development, validation, and packaging automation

The exact layout will follow the upstream OpenCode revision selected for the initial integration.

## Development sequence

- [x] Establish the Wicked Code project identity and repository.
- [x] Record architecture, hardware, provider, and security requirements.
- [x] Pin the OpenCode upstream foundation as a Git submodule (`upstream/opencode`).
- [ ] Validate the imported source and establish the first reproducible Windows build.
- [ ] Establish clean branding/theme boundaries without forking core behavior unnecessarily.
- [ ] Add model-provider interfaces and local runtime discovery.
- [ ] Add hardware detection and AMD/NVIDIA backend selection.
- [x] Add a source-neutral model-family catalog and hardware-aware memory assessment (not yet wired into the UI or download flow).
- [x] Add read-only local model discovery for Ollama and LM Studio.
- [x] Add provider-neutral install state, progress, retry, and trusted-descriptor validation.
- [x] Add verified HTTPS artifact downloading with cancellation, integrity checks, and safe file publication.
- [x] Add native Ollama pull progress/cancellation and persistent install-record storage (provider catalog resolution and LM Studio-specific install support remain pending).
- [x] Add per-agent primary/fallback model assignment configuration (not yet wired into the upstream agent UI/session runtime).
- [ ] Add approval-aware orchestration and project memory.
- [ ] Add Windows build, smoke tests, and release workflow.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for the current development expectations. Architecture decisions belong in `docs/`. See [upstream integration](docs/upstream-integration.md) for submodule setup and update policy.


## Living development checklist and handoff

**The detailed, continuously maintained checklist is [docs/PROJECT-ROADMAP.md](docs/PROJECT-ROADMAP.md).** It is the project's source of truth for remaining implementation, bugs, testing gaps, suggested improvements, and handoff instructions. Read it before starting work in another chat or on another machine.

Portable task templates now have validated local storage, Operator IPC, and UI controls to list, load, save, delete with native confirmation, and prepare a fresh pending plan for review. Task execution integration remains outstanding; imported plans never run automatically. The checklist is deliberately detailed and separates implemented foundations from features that still need live integration or manual verification. A checked box means code exists; it does not imply a real Windows device or external service has been tested unless the checklist says so.

### Current top-level status

- [x] OpenCode submodule foundation, Wicked plugin overlay, and CI build/staging/entrypoint validation, with a live GitHub Actions status badge for `develop`.
- [x] Hardware probing, model metadata, safe model download foundations, Ollama/LM Studio discovery, and llama.cpp server controls.
- [x] Add on-demand ComfyUI hardware probing and show conservative RAM/VRAM planning budgets in the workflow editor; unknown per-model requirements are not guessed.
- [x] Add persistent editable ComfyUI per-model VRAM/RAM profiles with validation and resource-estimator integration.
- [x] Add validated, versioned JSON import/export for model resource profiles without overwriting existing local profiles.
- [x] Improve AMD GPU VRAM probing through AMD SMI/ROCm SMI total-memory output, with unit conversion and regression tests.
- [x] Wicked Operator workspace/file/argv policy foundations and approval gates.
- [x] Reusable task-template library in Operator: local list/load/save/delete, native delete confirmation, and fresh pending-plan preview with approvals reset; execution integration remains open.
- [x] ComfyUI local client, workflow validation, approval-gated submission, bounded model catalog, jobs/history, workflow library, and model availability diagnostic foundations.
- [x] Media timeline, Smart Cut/transcription, caption/speaker profiles, and KLIPY integration foundations.
- [x] Binary audit/scanner integration foundations and IDA Pro MCP documentation.
- [x] CLI tool catalog, CLI-only filter, PATH-only executable detection, reviewable setup plans, and project-local Comfy CLI virtual-environment plan.
- [ ] Version-aware CLI diagnostics and actual approved CLI execution adapters.
- [ ] Mount Model Hub into the upstream app and verify live agent model routing.
- [ ] Implement actual parallel agent dispatch and live memory/autonomy enforcement.
- [x] Add PATH-only CLI executable discovery and reviewable platform setup plans, including project-isolated Comfy CLI setup.
- [ ] Add version-aware CLI probing and approved per-tool execution adapters with cancellation, timeouts, and output limits.
- [ ] Complete real Windows desktop install/launch/uninstall smoke tests.
- [ ] Validate AMD/NVIDIA local inference on real hardware.
- [x] Surface model availability reports in the workflow editor, including per-node stale/advertised status and unknown state without a catalog.
- [x] Distinguish a failed `/object_info` request from node classes absent in a successfully loaded catalog; provide targeted custom-node recovery guidance. Verified by CI run 50464770271.
- [x] Add a versioned ComfyUI workflow portability report with deduplicated required node classes, catalog-backed model selection checks, unknown/error states, a preparation checklist, and JSON export. GUI integration is implemented; latest CI run `50493602155` is pending.
- [x] Add a versioned ComfyUI workflow handoff package containing API workflow JSON, required node classes, known model selections, and a portability snapshot. Import validates metadata and loads into the editor only; it does not submit workflows, install extensions, or overwrite saved presets. GUI integration is implemented, including invalidation of stale exports when the workflow changes. CI caught a missing staging step for the two new runtime modules in the GUI typecheck workspace; the workflow copy list has been corrected in `4db89b9`, and rerun verification is pending.
- [x] Clarify in the workflow editor that unadvertised node classes are not proof an extension is absent; display explicit explanations for catalog error and unchecked states. Verified by CI run 50465709873.
- [x] Expose target ComfyUI node class names to the GUI catalog RPC and preserve mismatch counts when long reports cap displayed details. Regression coverage added for workflows exceeding the display cap.
- [ ] Add custom-node dependency/version detection and run end-to-end workflows against a real local server.
- [ ] Run full Windows FFmpeg render and media preview parity tests.
- [ ] Complete security regression, fuzz, crash/recovery, and live integration testing.

### Known high-priority gaps

1. **Model Hub and session routing:** panel source and assignment persistence exist, but the panel is not mounted in the upstream UI and live session routing remains to be integrated/verified.
2. **CLI execution:** PATH-only executable detection and reviewable setup plans exist; Comfy CLI has a project-local virtual-environment plan. Version probing, robust PATH/Windows alias diagnostics, and actual approved argv execution adapters remain to be implemented.
3. **ComfyUI live readiness:** model-selection diagnostics and on-demand hardware budgets are now visible in the workflow editor, but tests remain mocked. A real Windows ComfyUI smoke test, custom-node compatibility checks, curated trusted model metadata sources and real Windows/live-server testing remain. AMD VRAM parsing is mocked in CI and still needs validation on physical AMD hardware.
4. **Agent autonomy:** autonomy preferences are currently metadata/UI only; host permission enforcement remains authoritative. Do not describe per-tool autonomy as enforced until implemented.
5. **Media output:** timeline and FFmpeg plans exist, but real render tests and preview-vs-render synchronization validation remain.
6. **Hardware:** AMD/NVIDIA paths have unit coverage but need validation on physical target hardware.
7. **Windows release readiness:** CI validates plugin build/staging and installer syntax, not a complete desktop install/use/uninstall cycle.

Latest fully green integration run currently recorded: [50465709873](https://github.com/Tone730/WickedCode/actions/runs/50465709873). A later run [50495990672](https://github.com/Tone730/WickedCode/actions/runs/50495990672) passed Windows installer syntax but failed one newly added file-policy test because workspace-root `.` was rejected. The code was corrected in `2867f9e` and regression coverage expanded in `587303d`; a new full CI run is required before declaring the file-management policy green.

No reproducible open bug is currently confirmed in the roadmap. Unverified integrations and unfinished features are tracked separately rather than mislabeled as bugs. When a defect is reproduced, add exact steps, expected/actual behavior, environment, logs, severity, fix commit, and regression test to the roadmap.

**Maintenance rule:** whenever development advances, update the roadmap checkboxes, known issues, suggestions, and progress log. Remove obsolete TODOs, reopen regressions, and record the exact commit and CI result. Keep this README summary synchronized with the detailed roadmap.

- [x] Add a bounded, explicit ComfyUI custom-node extension metadata parser and diagnostic engine. It only associates node classes when manifests explicitly declare them, distinguishes confirmed absence from incomplete discovery, reports declared Python dependencies and version mismatches, and treats restart state as unknown unless supplied. Runtime tests added; live ComfyUI Manager metadata adapter and UI integration remain open.

- [x] Add a ComfyUI workflow-inspector panel for comparing required and installed extension manifest JSON, showing explicit node-class/Python dependency declarations, version mismatches, incomplete discovery, and restart metadata. The panel is diagnostic-only; it does not install, update, enable, or restart extensions. The CI workflow stages the shared diagnostic module for GUI typechecking. A live ComfyUI Manager inventory adapter remains open.

- [x] Normalize the documented ComfyUI-Manager `/customnode/installed` inventory format for the extension diagnostics panel. The adapter preserves only metadata actually returned (package ID/name/version); node classes, Python dependencies, and restart state remain absent unless explicitly supplied. Regression tests cover real Manager-style keyed records and malformed inventory shapes.


### Wicked Operator — current file-management and desktop-control status

- [x] Add workspace-relative path validation and a permission decision policy for file listing, reading, preview, create/edit, copy/move/rename, and delete; require explicit approval for mutations.
- [x] Add independent sensitive-file and bulk-delete permissions, text-write and bulk-operation limits, unknown-operation rejection, and same-path move rejection.
- [ ] Connect the policy to a real main-process filesystem adapter with canonical-path checks, symlink/junction defenses, atomic writes, and TOCTOU protection.
- [ ] Add file browser CRUD UI, diff/overwrite previews, trash/undo, snapshots, and recovery.
- [ ] Implement real Windows screen capture, UI Automation, mouse/keyboard control, action timeline, and emergency stop; the existing computer-use controller is only the permission contract.
- [ ] Add bounded OCR and vision-model routing for screenshots, photos, diagrams, and rendered document pages.
- [ ] Add system diagnostics, plugin/MCP trust center, reusable workflows, and task recording/replay.

See [`docs/PROJECT-ROADMAP.md`](docs/PROJECT-ROADMAP.md) for the detailed handoff checklist, bugs, and progress log.


### Operator action journal foundation

- [x] Add a bounded, redacted action-journal data layer for command, desktop, file, workflow, approval, and system events.
- [x] Add filtering, retention caps, text redaction, and opaque artifact references; raw screenshots, command output, environment variables, and file contents are excluded.
- [ ] Connect the journal to durable app-data storage and a user-visible timeline with export, retention, and deletion controls.
- [ ] Connect real desktop, filesystem, and task-runner adapters; the journal itself does not perform those operations.

The latest confirmed green baseline before this addition is [CI run 50496212226](https://github.com/Tone730/WickedCode/actions/runs/50496212226). New journal commits require their own CI verification.

- [x] Add compare-before-restore recovery policy with SHA-256 integrity checks, conflict detection, bounded backup size/age, and mandatory approval (unit-tested policy; no live filesystem restore adapter yet).

- [x] Connect Operator GUI to read-only UTF-8 text-file preview (2 MiB cap) and approval-gated exclusive new-file creation; existing files cannot be overwritten by this feature.
- [ ] Add existing-file editing with verified backups, file diffs, copy/move/rename/delete, trash/undo, and durable recovery.

- [x] Persist a bounded, redacted Operator action journal in local plugin storage and display recent command/file actions in the GUI; command output and file contents are excluded.
- [ ] Add history export/clear/retention controls and connect future desktop-control events.

- [x] Add one-shot primary-screen capture after native user confirmation, with local PNG preview and 8 MiB cap; screenshots are not automatically persisted or sent to a model.
- [ ] Add continuous/session screen capture, UI Automation, mouse/keyboard control, and explicit screenshot-to-vision model handoff.

- [x] Validate computer-use action payloads with bounded coordinates, scroll deltas, text length, recognized key names, HTTP(S)-only URLs, and blocks for secure-attention/workstation-lock key chords (unit tested controller contract; OS input adapter remains pending).

- [x] Resolve workspace text-file operations against canonical parent directories before preview/create; this reduces intermediate-symlink path substitution risk. Remaining filesystem TOCTOU and Windows reparse-point tests are still required.

- [x] Add a read-only Operator system diagnostics dashboard for OS, CPU, RAM, workspace disk, GPU/VRAM, and inference backend probes; unavailable values remain unknown.
- [ ] Expand diagnostics to installed tool versions, driver details, PATH issues, and downloadable redacted reports.

- [x] Harden action-history redaction for secret-like path segments including standalone `.env` names, SSH keys, and private-key/certificate extensions; regression tests added.

- [ ] Complete CI verification of the new system diagnostics dashboard and hardware-probe staging after the latest typecheck correction.

- [x] Verify Operator expansion through full CI run [50497515992](https://github.com/Tone730/WickedCode/actions/runs/50497515992): 667 tests passed, 0 failed; GUI typecheck, plugin build/staging, host-loader checks, and Windows installer syntax passed (code through `389e656`).

- [x] Add user controls to export sanitized Operator history as versioned JSON and clear local history after native confirmation.

- [x] Add portable, versioned task-template export/import with dependency-cycle validation and mandatory approval reset; workspace paths and previous execution results are excluded.
- [ ] Add template library UI, saved templates, reusable workflow launch, and task-runner replay integration.

- [x] Verify latest task-template and Operator-history changes with [CI run 50497820117](https://github.com/Tone730/WickedCode/actions/runs/50497820117): 672 tests passed, 0 failed; GUI typecheck, plugin build/staging/host-loader checks, and Windows installer syntax passed (code through `b09f654`).

- [x] Add approval-gated existing-file text editing with SHA-256 conflict detection, automatic `.wicked/recovery` backup, and temporary-file replacement (2 MiB UTF-8 limit).
- [ ] Finish recovery browser/restore/undo UI and add Windows reparse-point, ACL, and hostile concurrent filesystem integration tests.

- [ ] Re-run full CI after correcting the recovery-journal event status identified by typecheck in run [50498294270](https://github.com/Tone730/WickedCode/actions/runs/50498294270). The 673 unit tests passed; GUI typecheck found and prompted the `849431e` correction.

- [x] Persist recovery metadata manifests and show verified backup snapshots in the Operator panel.
- [ ] Implement explicit approval-gated restore/undo with full backup hash verification, target identity checks, atomic compare-before-restore and recovery retention controls.

- [ ] Verify native-approval recovery restore with SHA-256 conflict/integrity checks and reversible undo in full CI; implementation is committed, verification is running.
- [ ] Add Windows handle-based reparse-point protection and end-to-end filesystem restore/undo tests; verify recovery retention and cleanup behavior.

- [x] Add recovery snapshot browser and approval-gated compare-before-restore with reversible undo snapshots and 30-day expiry enforcement.
- [x] Persist backup manifests before file replacement and hide incomplete crash-leftover snapshots unless the target hash matches the recorded after-version.
- [ ] Add explicit, approval-gated cleanup for expired/orphaned recovery artifacts and Windows handle-based filesystem hardening.
- Latest verified recovery build: [CI 50501805991](https://github.com/Tone730/WickedCode/actions/runs/50501805991) — 673 tests passed, 0 failed, 2557 assertions; GUI typecheck, plugin build/staging and Windows installer syntax passed. Tested SHA: `a16f2d913cb8d89a625b9b586bc6372926ed42df`.

- [x] Add explicit 30-day recovery cleanup with native confirmation; malformed records and symlinks are skipped, and workspace source files are not modified by cleanup.
- [x] Verify cleanup UI/IPC and recovery expiry boundary tests in full CI: [50501979511](https://github.com/Tone730/WickedCode/actions/runs/50501979511), 674 tests passed, 0 failures, 2561 assertions; GUI typecheck, plugin build/staging and Windows installer syntax passed.

- Latest verified recovery-retention code SHA: `aac6693ba69957176323f84e175fd725b0eb3c31` (subsequent README/roadmap commits are documentation-only).


- [x] Extend the Operator screen preview to enumerate connected displays and capture a user-selected display after native confirmation; preview remains local and is not sent to AI automatically (commits `820eb24`, `9b64e93`, `c33a492`; CI run [50502430215](https://github.com/Tone730/WickedCode/actions/runs/50502430215) pending at this update).
- [ ] Verify multi-monitor capture on real Windows hardware and add a screenshot-to-vision handoff; the current implementation is preview-only.
- [x] Implement and package the read-only Windows UI Automation snapshot adapter behind native consent.
- [x] Implement guarded Invoke/Toggle/Select UIA actions through Operator IPC, fresh-snapshot checks, native per-action approval, foreground-safe hotkey capture, and Emergency stop.
- [ ] Complete physical Windows UIA provider, foreground-focus, UAC/locked-desktop, and multi-monitor testing; keep ValuePattern and mouse/keyboard injection disabled pending separate review.


- [x] Add a tested display-selection policy: explicit stale monitor IDs are rejected, and an unselected capture defaults to the primary display (five regression cases; CI run [50502544763](https://github.com/Tone730/WickedCode/actions/runs/50502544763) pending).


- [x] Verify multi-display Operator capture and stale-display rejection in full CI: [50502544763](https://github.com/Tone730/WickedCode/actions/runs/50502544763) — 679 tests across 98 files, 0 failures; GUI typecheck, plugin bundle build, staged host-loader validation, artifact upload, and Windows installer syntax passed (tested code SHA `9c43315b876fc094876d7ab71c8d267492d3301a`).


## Current development handoff

The detailed, continuously maintained checklist is in [docs/PROJECT-ROADMAP.md](docs/PROJECT-ROADMAP.md). The current Operator implementation notes and known limitations are in [wicked/operator/README.md](wicked/operator/README.md).

Recent additions on develop:
- Screenshot-to-vision handoff with a selected OpenCode session, second native confirmation, remote-provider warning, PNG validation, and an 8 MiB limit. CI passed in run [50503711738](https://github.com/Tone730/WickedCode/actions/runs/50503711738); live session/provider verification is still pending.
- A bounded accessibility snapshot policy plus a read-only PowerShell/.NET Windows UIA helper, strict JSON parser, plugin packaging, native consent, IPC, and a local-only Operator panel view.
- Guarded Invoke/Toggle/Select actions are now wired into the main process and panel with temporary permission, native per-action approval, fresh foreground snapshots, fixed helper arguments, cancellation, and Emergency stop. `Ctrl+Shift+F12` lets the user switch to the target app without Operator stealing focus.

**Verification status:** latest UIA integration CI run [50518425913](https://github.com/Tone730/WickedCode/actions/runs/50519097950) passed: 732 tests across 107 files; GUI/server typechecks, plugin build, OpenCode host-loader staging, artifact upload, and Windows PowerShell syntax all passed. Real Windows desktop-control and live provider/session tests remain outstanding. See the roadmap for exact handoff details.


- [x] Add tested UIA action-plan policy for Invoke, Toggle, and SelectionItem requests with role allowlists, snapshot-local references, HWND/PID checks, sensitive-label rejection, and mandatory native-confirmation metadata.
- [ ] Implement the Windows action helper and main-process execution gate; action plans are not OS actions and do not yet activate controls.
- [ ] Add a persistent emergency-stop control and Windows interactive-session verification before enabling actions.


### Windows UIA action-helper handoff — 2026-12-19

- [x] Add a fixed-purpose PowerShell helper for InvokePattern, TogglePattern, and SelectionItemPattern with a narrow action allowlist.
- [x] Require the captured HWND/PID and bounded preorder index; re-resolve the target in the current Control View tree and compare role, name, AutomationId, and class fingerprint.
- [x] Re-check foreground HWND/PID immediately before invoking the UIA pattern; reject disabled, offscreen, password-marked, sensitive-label, unsupported-role, and changed-fingerprint targets.
- [x] Add the helper to plugin packaging and Windows PowerShell syntax validation.
- [ ] Connect the helper to the main-process action gate with a fresh snapshot, per-action native approval, and emergency-stop cancellation before any UI can invoke it.
- [ ] Add helper protocol/behavior tests on interactive Windows 10/11 desktops. CI syntax parsing alone does not prove provider pattern support or runtime behavior.
- [ ] Keep ValuePattern writes and mouse/keyboard injection disabled pending separate permission and safety reviews.

**Current status:** the action helper is implemented and packaged, but intentionally not exposed as an executable Operator action. The existing action-plan policy remains planning-only until the native approval and emergency-stop path is wired and tested.


- [x] Add a strict TypeScript argument builder for the fixed Windows UIA helper. It accepts only the typed Invoke/Toggle/Select plan, validates HWND/PID, preorder bounds, role/action pairing, fingerprint lengths, snapshot metadata, and native-confirmation requirement; values are passed as individual argv entries (never shell text).
- [x] Add regression tests for exact argv construction, shell metacharacters preserved as inert arguments, invalid identities, invalid role/action pairs, oversized fingerprints, and invalid snapshot metadata.
- [x] Stage the argument-builder module in GUI SDK typecheck. The builder is a tested boundary only; execution remains intentionally unwired until the host confirmation and emergency-stop path is complete.



### UIA execution-gate and emergency-stop hardening — 2026-12-19

- [x] Add a fail-closed TypeScript UIA executor that requires a distinct fresh snapshot, same foreground HWND/PID, and exact role/name/AutomationId/class fingerprint match before confirmation.
- [x] Reject disabled, offscreen, sensitive-label, stale-timestamp, and invalid action targets in the executor.
- [x] Require native per-action confirmation and re-check live input-control authorization after the dialog returns; do not invoke the helper if permission was revoked while approval was pending.
- [x] Add executor regression tests for changed windows/controls, stale snapshots, disabled targets, denied permission, helper failure, and emergency-stop during confirmation.
- [x] Harden the shared computer-use controller so stop/emergency-stop invalidates pending permission prompts and confirmations; late grants/approvals cannot reactivate or execute actions.
- [x] Add race-condition regression tests and stage the executor/controller modules in the GUI SDK typecheck workspace.
- [ ] Wire the tested executor into main-process IPC using a host-resolved PowerShell executable/helper path and `spawn(..., { shell: false })`; add a persistent emergency-stop UI control.
- [ ] Run Windows interactive-session tests for real Invoke/Toggle/Select provider behavior, focus changes, UAC/locked desktop, and elevated-process boundaries.

**Current boundary:** the fresh-snapshot executor and controller race protections are implemented as tested TypeScript policy/orchestration modules. The main process still does not expose UIA control actions, and no physical Windows desktop action test has been performed. ValuePattern writes and mouse/keyboard injection remain disabled.


### Windows Operator control integration — 2026-12-19

- [x] Add main-process-only temporary Windows UIA input-control permission with native session-level consent.
- [x] Add a local Operator control picker for eligible controls from the latest accessibility snapshot; model-facing arbitrary selectors are not accepted.
- [x] Add Invoke, Toggle, and Select actions only for reviewed UIA control roles.
- [x] Require a new local accessibility snapshot immediately before each action, then compare HWND/PID and exact control fingerprint.
- [x] Require a native OS confirmation naming the specific operation and control for every action.
- [x] Resolve the packaged PowerShell helper and Windows PowerShell from trusted host paths; pass fixed arguments as argv with shell execution disabled.
- [x] Add an always-visible Operator Emergency stop action that revokes temporary permission, invalidates pending approvals, and aborts an active helper process.
- [x] Keep the snapshot selection in the main process; the UI submits only snapshot-local ref/action, not arbitrary HWNDs, paths, executables, or commands.
- [ ] Complete CI verification for the main-process/IPC/UI integration and address any typecheck or packaging regressions.
- [ ] Perform physical Windows desktop tests against real UIA providers, including focus changes, stale/recycled controls, UAC/locked desktop, and elevated-process boundaries.
- [ ] Add richer live control refresh and action result details after Windows testing.
- [ ] Keep ValuePattern writes and mouse/keyboard injection disabled until separately reviewed.

**Current boundary:** the Operator UI and main-process IPC now contain the guarded Invoke/Toggle/Select path. This is not yet validated against a physical Windows desktop. No arbitrary keyboard, mouse, text/value writes, shell commands, or external actions are enabled by this UIA path.


### Foreground-safe Windows UIA capture — 2026-12-19

- [x] Add a temporary global `Ctrl+Shift+F12` capture hotkey so the user can switch to the target application after the native read-consent dialog and capture its foreground accessibility tree without the Operator panel stealing focus.
- [x] Use the same hotkey to refresh the target tree immediately before a planned control action.
- [x] After native per-action approval, require the user to switch back to the target application and press the hotkey again before the helper is launched; the helper still independently verifies foreground HWND/PID and element fingerprint.
- [x] Time-bound hotkey waits (45 seconds), snapshot helper execution (15 seconds), and action helper execution (15 seconds); emergency stop cancels pending waits and active child processes.
- [x] Correct UIA argument validation to reject actual NUL bytes, with a regression test.
- [ ] Validate the global shortcut registration and real focus-preservation behavior on supported Windows desktop configurations.


### UIA tree-index parity hardening — 2026-12-19

- [x] Align the action helper's preorder traversal with the snapshot helper's exact depth limit (8) and maximum node count (300). This prevents deeper descendants from shifting the helper's preorder index relative to the approved snapshot.
- [x] Reject fresh-snapshot timestamps more than five seconds in the future; add a regression test.
- [ ] Run CI on the latest branch head and complete Windows 10/11 interactive validation.


### Saved task plan history and Operator UI — 2026-12-19

- [x] Add Operator IPC to list, load, and delete saved task plans.
- [x] Automatically persist a fresh pending task plan when preparing a portable template.
- [x] Add a Saved task plans panel with status, completed-step count, refresh, load-for-review, and native-confirmed deletion.
- [x] Loading a plan remains read-only; no task step is executed or resumed by loading it.
- [x] Clear approvals on restart and reset interrupted in-flight steps to pending; completed results remain available for review.
- [x] Wire the runner into the live main-process Operator provider; inspect/edit/command operations route through the existing workspace-bound handlers, with host-owned per-step approval and handler-owned native confirmations for edits/commands. Review/report remain blocked until a model-session adapter exists.
- [ ] Add explicit Start and Cancel controls only after broader provider lifecycle, cancellation, restart-recovery, and Windows integration tests pass. Pause/resume/retry remain separate follow-up work.
- [ ] Add end-to-end tests for host approval decline, process cancellation, file recovery, app shutdown, and restart while a step is in flight.
- [ ] Run physical Windows validation for filesystem reparse points, ACL behavior, interrupted writes/restores, and process-tree termination.

**Current boundary:** the task service is connected to the live main-process Operator provider through a production composition factory. It resolves the canonical selected workspace, binds each run to that workspace, reuses existing file/command handlers and native approvals, and persists checkpoints. The panel remains review-only: loading a plan does not run it, and Start/Cancel controls remain hidden pending broader lifecycle and Windows validation.


### Typed task operation contracts

- [x] Add strict discriminated payload validation for inspect, review, report, edit, and command steps.
- [x] Require workspace-relative paths, bounded content/argv, exact operation fields, and expected SHA-256 for edit payloads.
- [x] Validate review/report input step references.
- [x] Keep validation separate from execution; this does not enable plan execution or grant approvals.
- [x] Connect operation payloads to the trusted host adapter and existing file/command policy through the live Operator provider.
- [ ] Add host integration and Windows cancellation/recovery tests before exposing execution controls.

**Important:** saved plans remain review-only in the UI until the provider lifecycle has broader integration coverage and execution controls are deliberately exposed. Imported templates do not carry operation payloads or approvals.


- [x] Bound aggregate command arguments to 16 KiB, reject duplicate review/report input IDs, and require canonical lowercase SHA-256 edit preconditions.


The task execution foundation now includes typed operation dispatch, existing Operator file/command handler adapters, a single-run cancellation controller, cancellation-aware approvals, and a live main-process provider composition. The production composition is covered by integration tests for successful dispatch, workspace changes during approval, mismatched saved-plan workspaces, and shutdown while a native approval is pending. Review/report operations remain intentionally blocked until connected to a model session. CI run [50536529208](https://github.com/Tone730/WickedCode/actions/runs/50536529208) passed unit tests, pinned OpenCode SDK type-check, plugin build/staging, and Windows installer syntax. Start/Cancel controls remain intentionally hidden pending broader lifecycle and physical Windows tests.


The task runner now has a small composition adapter (`wicked/operator/operator-task-runner-host.ts`) that connects typed task dispatch to the existing Operator handler adapter while keeping native approval as an injected host responsibility. This composition is now used by the live main-process provider; saved plans remain review-only in the UI until broader lifecycle and Windows tests pass.


Task approval now has a reusable cancellation-safe wrapper (`wicked/operator/task-step-approval.ts`): it returns a denial immediately on task cancellation and ignores any late response from a still-open native prompt. The native prompt itself may remain visible if the host dialog API cannot dismiss it; execution must still re-check the same abort signal before dispatch. The production provider composition supplies the native approval callback and is covered by the provider integration tests.


A provider-lifetime orchestration service now exists in `wicked/operator/task-plan-service.ts`. It loads saved plans, creates a caller-bound task host, routes execution through the single-run controller, and persists every runner checkpoint. The service is independently tested; it is not yet instantiated by `operator-main.ts` or exposed as execution IPC, so the saved-plan UI remains review-only.

Additional service regression coverage now verifies that overlapping starts are rejected without disturbing the active run, and that explicit cancellation aborts the active step and persists the cancelled plan state.

The task-plan service now passes an isolated copy of the loaded plan into host construction. This gives the eventual provider adapter the exact workspace/plan context needed for a fail-closed workspace match, without allowing host setup to mutate the plan that will be executed or persisted. Regression coverage verifies this isolation.

Task-host setup now receives a deeply frozen snapshot of the saved plan, including nested steps and typed operation payloads. This prevents adapter initialization from accidentally changing the plan that the runner will execute or persist. Regression coverage checks the frozen nested objects and verifies the saved plan remains unchanged. This is defense against accidental mutation, not a substitute for binding filesystem and process handlers to the plan's immutable workspace root. Saved-plan execution remains disabled in the UI pending live-provider integration and lifecycle tests.

The task runner now also handles host approval-dialog failures explicitly: it fails the affected step closed and checkpoints that result instead of leaving a plan ambiguously running. If cancellation races with a prompt error, cancellation wins and no step is dispatched. These cases have regression tests; the latest combined CI run is still pending. The saved-plan panel remains review-only until live-provider integration and Electron lifecycle tests are complete.


The workspace-bound task host now verifies both sides of the binding: the saved plan's workspace and the runner execution context must exactly match the provider's expected canonical workspace, and the currently selected workspace is rechecked before approval, after approval, before execution, and after execution. Empty expected roots fail at construction. Regression tests cover mismatched plan/context values. This remains defense in depth: the eventual live adapter must still bind each filesystem and process operation to an immutable root. No execution IPC or Start/Resume controls have been enabled.


Latest task-service hardening: duplicate starts now fail before plan loading when a run is already active, and the active state is rechecked after plan loading before a second host is constructed. The controller still performs the authoritative start lock. This is unit-test coverage only; live Operator provider wiring and execution controls remain pending.


Task workspace binding is now carried as an explicit optional `workspaceRoot` on the Operator task caller context. The adapter preserves that value while composing caller/task cancellation signals. The existing main-process list/read/write/command handlers compare the canonical selected root against the task's saved root before touching files or launching a process. This is a handler-level guard; it does not yet wire the task service into the live provider or enable execution controls.


The task workspace comparison is isolated in a small pure helper with regression tests for exact match, changed root, missing selected root, and ordinary non-task calls. CI stages this helper into the pinned OpenCode GUI SDK typecheck alongside the Operator adapter.


The Operator task adapter now fails before dispatch if either the original IPC caller or task signal is already aborted, and rechecks the composed signal immediately before invoking a handler. Regression coverage verifies pre-cancelled requests cannot start list/read/write/command work. In-flight handler cancellation still depends on each handler's own signal handling.

### Task approval boundary — 2026-12-19

Task-bound file edits and commands use one main-process-owned native confirmation rather than stacking a task-level prompt on top of the existing file/command dialog. The task runner delegates those two step kinds to their trusted handlers; the handlers still enforce workspace binding, file hash checks and recovery backups, command policy, and fresh native confirmation. Task-bound commands are always confirmed in the main process, including commands that a non-task autonomy profile might otherwise auto-approve. Other step kinds continue to use the task-level approval callback. This is an integration seam only: saved-plan execution remains disabled until the provider service, IPC lifecycle, cancellation, and restart tests are complete.

### Task service shutdown lifecycle — 2026-12-19

The persistent task-plan service now exposes an idempotent close lifecycle. Closing prevents new starts, aborts the active run, waits for any in-flight plan load/start to finish unwinding, and then waits for the task runner's terminal checkpoint to settle. This is groundwork for provider teardown; the live Operator provider does not yet instantiate the service or call this hook.


A provider-integration prerequisite is now enforced by the task service itself: every start request must supply the provider's canonical selected workspace, and the saved plan's workspace must match it exactly before a host is constructed. This closes the gap where a future IPC caller could accidentally start a saved plan against a different currently selected workspace. The live provider still needs to canonicalize and pass the selected root, wrap the host in the workspace-change guard, and await service shutdown in its cleanup; execution remains review-only until that wiring and its integration tests are complete.


The Operator task-host composition now has one canonical workspace-bound factory. It binds the immutable plan workspace into the existing main-process handler calls, wraps approval and execution with live workspace-selection checks, and rejects a mismatched provider caller before constructing capabilities. Regression tests exercise both edit and command dispatch through the existing handler interfaces and verify a later workspace switch blocks subsequent work. This is still an integration-ready adapter; the live provider has not yet instantiated the task service or exposed execution IPC.


### Persistent task execution is now connected to the main Operator provider

The main-process provider now owns a persistent task-plan service. Start requests resolve the currently selected workspace to its canonical real path in the main process (the renderer cannot supply or override it), then the service verifies that the saved plan is bound to exactly that root. The provider composes the service with the workspace-bound task host and the same protected list/read/write/command handlers exposed through Operator IPC. Inspection and other approval-gated steps use a fresh native confirmation; edits and commands continue to use their existing native confirmations and command policy. The asynchronous provider cleanup revokes desktop-control permission, awaits task-service cancellation/checkpoint persistence, and only then disposes IPC.

Execution IPC is available internally, but the saved-plan panel remains review-only until UI-level start/cancel/status handling and provider lifecycle tests are complete. Review/report model steps remain unsupported by the local operation executor until a real model-session adapter is connected.


Task cancellation now also races native file-edit and command confirmation waits against the task's AbortSignal. Electron's native dialog itself may remain visible until dismissed, but a late approval is ignored and no edit or command is dispatched after cancellation. This prevents provider shutdown from waiting indefinitely on those task-owned dialog promises.


The shared Operator task-handler interface now mirrors the concrete IPC output schemas for file listing, text reads, file writes, and command results. This keeps the task adapter strongly typed all the way through the provider and prevents a loose unknown return type from masking drift between the task host and the public IPC contract.


A follow-up SDK type-check identified one remaining variance mismatch: OpenCode supplies command arguments as a readonly array. The shared handler now accepts readonly arguments, preserving the SDK's immutable contract while the main-process runner still copies arguments before process execution.


### Task-provider IPC lifecycle adapter — 2026-12-19

The main-process task-plan provider now uses a small, separately tested adapter for start/cancel/status/close. It resolves the selected workspace in the main process for every start, checks cancellation before and after workspace resolution, forwards the caller signal, serializes the runner result for IPC, and delegates shutdown to the provider-owned service. This isolates the IPC lifecycle boundary without exposing workspace selection or task capabilities to the renderer.


## GitHub, source hosting, and external tools

Wicked Code now includes a GitHub MCP connection in the Model Hub. It registers GitHub's official hosted MCP server (`https://api.githubcopilot.com/mcp/`) through OpenCode-managed OAuth, without asking users to paste a personal access token into chat or storing a PAT in plugin settings. The server can expose repository, file, branch, commit, issue, pull-request, review, release, and Actions tools according to the account's granted permissions.

Local Git is also supported through the Operator's existing approval-aware command policy: inspect, branch, stage, commit, fetch, pull, and push operations use argv-based commands; remote writes require native approval, and force-push/history-rewrite operations are blocked. A narrow `gh` CLI allowlist adds repository, PR, issue, Actions, and release reads plus approval-gated selected writes; generic `gh api`, token extraction, secrets, and unreviewed commands are blocked. The next milestone is a dedicated repository workspace view and review-first branch/edit/test/commit/PR workflow. OAuth configuration alone is not proof of a completed login or successful write access.

See [GitHub integration and source-hosting workflow](docs/developer/github-integration.md).

## DeepSeek API feature roadmap

The tool catalog now lists DeepSeek as an optional API provider, and `wicked/runtime/deepseek-api-profile.ts` defines conservative model-specific capability hints for `deepseek-flash` and `deepseek-v4-pro`. The profile covers supported API protocols, tool calls, JSON output, thinking modes, beta FIM gating, and the documented Flash app-feature set. It is metadata and test coverage—not a connected provider yet.

The planned integration includes web/deep-thinking search, citations, URL reading, file parsing, structured output, OCR, ASR, TTS, conversation import/export, and provider safety checks, all behind model capability gates and user-visible cost/data controls. See [DeepSeek API integration blueprint](docs/ai/deepseek-integration.md).


## AI coding-agent feature roadmap

We are also tracking proven capabilities from Aider, OpenHands, Continue, and Goose: repository maps and hybrid RAG, architect/editor model routing, Chat/Plan/Act modes, context providers, bounded test/fix loops, sandboxed task workspaces, background task recovery, autocomplete, voice/image context, and ACP/MCP interoperability. The researched checklist is in [agent feature parity](docs/ai/agent-feature-parity.md).

## Long-running automation, network intelligence, and reverse engineering

The developer-tool catalog now includes [OpenCode Infinity](https://github.com/Wing9897/opencode-infinity) as a reference for long-running coding-agent loops, plus expanded DNS, ISP diagnostics, OSINT, and reverse-engineering tools. The native bounded-run foundation now includes `wicked/operator/continuous-run-profile.ts` for finite round, duration, token, retry, and optional spend limits, plus `wicked/operator/continuous-run-engine.ts` for prompt rotation, capped retries, per-attempt checkpoints, token/spend enforcement, cancellation, and session rollover through a host adapter. This engine does not itself connect to a model provider or execute tools; the Operator model-session adapter, durable checkpoint store, pause/resume UI, and run-profile editor remain outstanding. The goal is to bring its useful ideas—prompt rotation, retries, timeouts, session rollover, hot-reloaded profiles, live status, and resumable rounds—into Wicked Code's native Operator runner, not to bypass the existing workspace and approval protections by launching an unlimited external loop.

DNS/OSINT/network entries distinguish passive lookups from active crawls, port scans, packet capture, and vulnerability checks. Active operations must have explicit target scope, rate/time limits, and approval. Reverse-engineering additions include radare2, x64dbg, Detect It Easy, Qiling, DynamoRIO, QBDI, Kaitai Struct, Sysinternals, FLOSS, capa, RetDec, rev.ng, and GoReSym. Catalog entries are discovery metadata, not proof of installation or integration. See [OpenCode Infinity and network intelligence blueprint](docs/developer/opencode-infinity-and-network-intelligence.md).


## Venice, Abliterated models, and REA reverse engineering

The developer catalog now includes **Venice AI**, **Abliterator**, **OBLITERATUS**, and **REA — Reverse Engineer Anything** as separate integrations. Venice uses an OpenAI-compatible API with live model/trait discovery and per-model privacy/capability metadata. Abliterator provides a separate OpenAI/Anthropic-compatible hosted API for abliterated DeepSeek and Kimi models. OBLITERATUS is a separate AGPL-3.0 local research toolkit; it is not the hosted API and is not bundled into Wicked Code.

The initial provider contracts and parsers are in `wicked/runtime/venice-provider.ts` and `wicked/runtime/abliterator-provider.ts`, with tests. These are provider foundations, not yet live Model Hub adapters or completed cloud inference.

The REA project is the MIT-licensed [morluto/rea](https://github.com/morluto/rea) agent toolchain. It provides local MCP/CLI and skill workflows for evidence-led reverse engineering of native binaries, Electron/JavaScript apps, .NET, Android, firmware, web apps, and recorded runtime/network behavior. Wicked Code's catalog now includes REA and complementary Ghidra, Rizin, Cutter, angr, Frida, Binwalk, JADX, Apktool, and ILSpy tools. The pinned REA launch preflight now lives in `wicked/runtime/rea-mcp-profile.ts`: it validates the `rea-agents@7.1.0` argv, absolute workspace path, and upstream Node.js engine range. It does not install or launch the MCP server; connection management, skill backup/diff installation, and the Evidence viewer remain planned. See the [Venice, Abliterator, and REA integration blueprint](docs/ai/venice-abliterator-rea.md).

The separate REAPER/ReaScript entry remains in the catalog for audio production; it was not what the user meant by REA.


## Meta Muse integrations

Wicked Code now includes a tested Meta Model API profile and a Muse Code session-protocol capability profile. These are foundations, not yet live-connected integrations. See [Meta Muse integration research](docs/developer/meta-muse-integration.md) for supported model families, API surfaces, MCP behavior, and next steps.


### Blender railway station environment blockout

The Blender map generator supports an approval-gated `railway-station` blockout with twin tracks, sleepers, island platforms, tactile warning strips, a static three-car train silhouette, glazed concourse, ticket counter, platform canopy, pedestrian footbridge, stairs, signal props, benches, and clock tower. It is editable static geometry only: train movement, signalling, schedules, and passenger simulation are not implemented. Blender execution and target-game import still require validation.


### Blender passenger ferry terminal blockout

The Blender map generator supports an approval-gated `ferry-terminal` environment with harbor water, quay and vehicle apron, glazed passenger hall, ticket counters, canopy, two boarding berths, mooring bollards, fenders, static boarding gangways, a static double-ended passenger ferry silhouette, queue rails, vehicle lane markings, benches, and quay lighting. It is editable static geometry only: vessel propulsion, navigation, boarding operations, and passenger simulation are not implemented.


### Blender container port terminal blockout

The Blender map generator supports an approval-gated `container-port-terminal` blockout with a harbor basin, quay wall, static cargo vessel and deck containers, two fixed gantry cranes, stacked yard containers, reefer power pedestals, marked traffic lanes, customs inspection building, vehicle inspection canopy, gate barriers, static terminal tractors, and yard lighting. It is editable static geometry only: cranes, vehicles, vessel, cargo handling, port logistics, and customs operations are not functional. Blender execution and target-game import still require validation.


### Blender intermodal rail yard blockout

The Blender map generator supports an approval-gated `intermodal-rail-yard` blockout with four parallel freight tracks, ballast beds, steel rails and sleepers, a static diesel locomotive and container flatcars, cargo containers, reach-stacker silhouettes, yard stacks, gatehouse, operations office, truck inspection lanes, barriers, and yard lighting. Geometry is static and editable; trains, wheels, reach stackers, loading operations, and freight logistics are not functional. Blender execution and target-game import still require validation.


### Blender truck freight terminal blockout

The Blender map generator supports an approval-gated `truck-freight-terminal` blockout with a cross-dock warehouse, numbered loading doors, dock shelters and levelers, staged tractor-trailer silhouettes, marked truck bays, weighbridge and approaches, inspection canopy, gate lanes and barriers, dispatch office, driver amenities, maintenance workshop, fuel canopy and dispensers, and yard lighting. Geometry is static and editable; vehicle movement, weighing, fueling, dispatch, loading, and freight operations are not functional. Blender execution and target-game import still require validation.


### Blender regional distribution hub blockout

The Blender map generator supports an approval-gated `regional-distribution-hub` blockout with a high-bay cross-dock, parcel sortation hall, static conveyor trunks and diverter chutes, parcel cages/cartons, ten loading docks, staged trailers, a temperature-controlled annex, fleet maintenance bay, administration office, staff parking, access gates, fire-water tank, hydrants, and yard lighting. All vehicles, conveyors, and handling props are static; sorting, parcel movement, fleet operations, and cold-chain controls are not functional. Blender execution and target-game import still require validation.


### Blender warehouse fulfillment center blockout

The Blender map generator supports an approval-gated `warehouse-fulfillment-center` blockout with a large warehouse shell, clerestory glazing, dispatch office, six tall pallet-rack aisles with static loads, eight dock doors and shelters, staged trailers, static forklift props, pallet stacks, staff parking, security barriers, and yard lighting. All handling equipment and vehicles are static; inventory management, forklift movement, loading, and warehouse operations are not functional. Blender execution and target-game import still require validation.


### Blender cold storage distribution center blockout

The Blender map generator supports an approval-gated `cold-storage-distribution-center` blockout with insulated freezer and chilled halls, nine insulated loading docks, staged refrigerated trailers and reefer units, a refrigeration plant, condenser housings/fans, insulated pipe racks, service tank, staff entrance and hygiene transition canopy, staff parking, access gates, and yard lighting. Refrigeration, temperature monitoring, trailer operation, and logistics are not functional. Blender execution and target-game import still require validation.


### Blender wastewater treatment plant blockout

The Blender map generator supports an approval-gated `wastewater-treatment-plant` campus with primary clarifiers and scraper bridges, aeration basins, inlet channels, overhead process pipes, anaerobic digesters, biogas holder, screening building, pump house, chemical storage tanks and bunds, sludge dewatering canopy/building, administration laboratory, parking, bioswale, and yard lighting. All process equipment is static scenery; water treatment, pumps, chemical dosing, and biogas systems are not functional.


### Blender electrical substation blockout

The Blender map generator supports an approval-gated `electrical-substation` blockout with transformer bays, bunded pads, conservator tanks and radiator banks, porcelain bushings, gantry frames, busbars, insulator stacks, disconnect-switch frames, lightning-arrester supports, cable-trench covers, control and relay buildings, backup-generator enclosure, perimeter fencing, gatehouse, high-voltage warning signs, access road, landscaped buffer, and yard lighting. All electrical equipment is static scenery; power generation, switching, transmission, and electrical simulation are not functional.


### Blender solar farm blockout

The Blender map generator supports an approval-gated `solar-farm` site with eight repeated photovoltaic array blocks, elevated rack supports, panel modules, combiner cabinets, inverter skids, battery-storage containers, step-up transformer pads and radiator banks, operations/control building, maintenance workshop, access road, perimeter fencing, landscape buffer, and lighting. All generation, storage, and switching equipment is static scenery; power production, battery control, and grid dispatch are not functional. Blender execution and target-game import still require validation.


### Blender wind farm blockout

The Blender map generator supports an approval-gated `wind-farm` site with six static three-blade turbine silhouettes, reinforced foundations, towers and nacelles, meteorological mast and sensor arms, collector substation and step-up transformer, operations/control building, maintenance workshop, gravel service spurs, main access road, perimeter fencing, vegetation buffer, and lighting. Rotors are static scenery; power generation, turbine control, grid connection, and met monitoring are not functional. Blender execution and target-game import still require validation.


### Blender geothermal plant blockout

The Blender map generator supports an approval-gated `geothermal-plant` site with six static production/injection wellhead assemblies, steam separator vessels, turbine-generator hall, twin cooling towers, elevated steam pipe racks, control/switchgear building, step-up transformer, maintenance workshop, access road, vegetation buffer, and yard lighting. Wells, turbines, cooling, steam flow, and electrical generation are static scenery only. Blender execution and target-game import still require validation.


### Blender hydroelectric dam blockout

The Blender map generator supports an approval-gated `hydroelectric-dam` site with a broad concrete gravity dam, reservoir and tailrace surfaces, eight spillway gates and hoists, four intake towers and static penstocks, powerhouse with four turbine-generator casings, transformer switchyard, control building, maintenance workshop, crest access road, safety bollards, vegetation buffer, and lighting. Water flow, gate movement, turbines, and electricity generation are static scenery only. Blender execution and target-game import still require validation.


### Blender potable-water treatment plant blockout

The Blender map generator supports an approval-gated `water-treatment-plant` with a raw-water channel, four sedimentation basins, three circular clarifiers, rapid-filter gallery and six filter vessels, high-lift pump hall, four chemical storage tanks, three clearwell tanks, laboratory/control building, maintenance workshop, elevated process pipe racks, access road, planted buffer, and yard lighting. Water treatment, chemical dosing, pumping, and flow are static scenery only. Blender execution and target-game import still require validation.
