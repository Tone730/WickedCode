# Wicked Code first-run readiness audit

**Audit baseline:** `feat/guarded-browser-mcp-dispatch` at `739e9150339b685799ee7fa7d123d40860f961ae` (2026-12-28).

This document distinguishes code/CI evidence from real desktop validation. A green CI build is necessary, but it is not proof that the packaged app has launched successfully on a clean Windows machine or that a particular GPU backend works.

## Current evidence

- The current browser-MCP branch's GitHub Actions run `52407979270` completed successfully. Its four jobs covered runtime tests, Python training worker tests, Windows installer PowerShell syntax, and a Windows x64 desktop installer build.
- The installer build checks that a Windows x64 installer is produced and is larger than 50 MB. It does not launch the installer or exercise the installed app.
- The packaged desktop bootstrap checks for the Wicked server plugin, its Effect runtime dependency, specialist-agent payload, PEFT worker source, CPU and Vulkan llama.cpp binaries, three GGUF model files, and license notices. It seeds missing model/profile files without overwriting existing user files.
- The bundled model set is limited to Qwen2.5-Coder 1.5B Q4_K_M, SmolLM2 1.7B Q4_K_M, and Qwen2.5 0.5B Q4_K_M. Additional model catalog entries are not automatically installed.
- The current browser-MCP dispatcher is a tested host-side wrapper, not proof that every configured Playwright, Chrome DevTools, Agent Browser, or other browser transport routes every tool call and redirect through the wrapper. The actual transport adapter and network-level DNS/address pinning still need end-to-end verification.
- The browser-MCP branch is a stacked feature branch. It does not include every separately developed feature branch listed below.

## Branch integration ledger

At this audit baseline, these feature PRs remain separate open draft PRs rather than being part of one verified first-run build:

| Workstream | PRs | Integration status |
| --- | --- | --- |
| Model checkpoint downloads, animated backgrounds, feature research, model routing, parallel inspection, updater, prompt inspector, task-board assignments | #58–#65 | Separate branches; not included in the #89 branch ancestry |
| Slash commands and MCP registry/policy | #67–#70 | Separate branches; not included in the #89 branch ancestry |
| Project skill discovery, worker dispatch, skill RPC, slash-command RPC, Node discovery, worker-session host | #71–#77 | #71/#73/#75/#76 are in the #89 ancestry; #72/#74/#77 are separate; #77's worker-session host is not in this baseline |
| Built-in skill packs, developer skills, marketplace, GitHub Actions workbench, repository inspector | #78–#82 | Included in the #89 branch ancestry |
| Browser policy, confirmation ledger, session adapter, MCP dispatcher | #83–#89 | Included in this baseline |

Do not infer that an item is part of a combined installer merely because its individual PR has a green CI run. Before a release candidate is declared, reconcile the independent branches, resolve conflicts, and run the full workflow on the resulting combined commit. Keep the work in a reviewable integration branch until the combined checks pass.

## First-run release gates

### A. Clean Windows installation

- [ ] Build from the exact pinned OpenCode submodule revision.
- [ ] Install on a clean Windows 10/11 x64 profile with no existing OpenCode config.
- [ ] Confirm the Wicked Code app starts, the first window renders, and no plugin-load error appears.
- [ ] Confirm the Wicked Model Hub and Wicked Operator pages are visible.
- [ ] Confirm the bootstrap chooses the expected config directory and installs only Wicked-owned files.
- [ ] Confirm existing OpenCode settings, credentials, plugins, and user-edited agent profiles are preserved on an upgrade.
- [ ] Confirm restart after first launch does not duplicate or corrupt installed files.

### B. Local inference

- [ ] Confirm all three bundled GGUF files exist in the active model directory and match their expected SHA-256 values.
- [ ] Start a real coding prompt using the bundled Qwen model and verify a response.
- [ ] Start a separate lightweight prompt using the 0.5B model.
- [ ] Verify model switching and process cleanup between models.
- [ ] Test CPU fallback independently.
- [ ] Test Vulkan acceleration on the exact AMD/NVIDIA GPU, driver, and bundled llama.cpp build. GPU vendor detection alone is not a pass.
- [ ] Record peak VRAM/RAM and verify conservative settings on the 12 GB VRAM / 16 GB RAM target.
- [ ] Confirm a missing or incompatible optional model/runtime produces a clear unavailable state rather than a false ready state.

### C. Core app workflows

- [ ] Create a project and complete a short read-only exploration.
- [ ] Complete a small approved code edit and run its tests.
- [ ] Confirm native permission prompts are shown for writes, commands, and consequential desktop actions.
- [ ] Cancel an approval and verify the operation does not execute.
- [ ] Restart the app and confirm provider/model assignments and user settings persist.
- [ ] Verify model quota state and fallback behavior with real provider responses; unknown limits must remain unknown.
- [ ] Confirm skill discovery/import and slash-command preparation work in the actual composer, not only in their registry/RPC tests.
- [ ] Confirm worker-session results are persisted and accepted through the task board before claiming a task complete.

### D. Browser, MCP, and GitHub

- [ ] Connect a browser MCP server through the actual transport and verify tool discovery, per-tool authorization, guarded dispatch, and session close.
- [ ] Verify every redirect is checked before following and DNS answers are pinned/revalidated at the network layer.
- [ ] Verify unknown browser tools fail closed and consequential actions require fresh visible confirmation.
- [ ] Verify GitHub public read-only workbench behavior.
- [ ] Verify authenticated private-repository access only after the user explicitly connects GitHub.
- [ ] Keep GitHub writes, workflow reruns/cancellations, releases, and deployments behind explicit user approval and verify the actual connected integration before describing them as available.

### E. Recovery and release

- [ ] Test upgrade over an existing OpenCode configuration.
- [ ] Test repair/relaunch after interrupting first launch.
- [ ] Test uninstall and confirm user configuration/model files are retained.
- [ ] Verify installer hash, version, license notices, and release artifact.
- [ ] Replace the inherited upstream icon with the approved Wicked Code icon before public distribution.
- [ ] Configure signing and a Wicked-owned update feed before public auto-update claims.
- [ ] Record PASS / FAIL / NOT RUN for every gate, with sanitized logs and the exact commit.

## Known release blockers / honest limitations

1. No clean-machine graphical Windows install/launch test is evidenced by CI.
2. No physical AMD or NVIDIA inference test is evidenced by CI.
3. The feature branches listed above are not yet one integrated candidate.
4. The browser-MCP dispatcher is not yet wired into every actual browser MCP transport; redirect interception and network DNS/address pinning must be proven in the concrete adapter.
5. The first-run bootstrap seeds bundled models and runtimes, but a complete guided first-run model/setup experience and end-to-end model-switch lifecycle still need validation.
6. The GitHub Actions workbench and repository inspector are read-only. Do not describe GitHub push, branch creation, commit, PR creation, workflow dispatch, or deployment as fully integrated until those write paths are implemented and tested.
7. Background teacher and student-training components must be validated against their actual desktop host lifecycle, installed model identities, resource scheduler, and user opt-in controls before claiming autonomous learning is ready.

## Go / no-go rule

Wicked Code is ready for a **first controlled test** only after the combined branch builds and the clean Windows install, first launch, one real local inference, one approved project edit, and uninstall/recovery gates pass. It is not ready for a public release until the remaining hardware, signing, update, and security-integration gates are also closed.

## Additional routing integration note

The provider-health cooldown registry has unit-tested input validation and cooldown calculations, but the current OpenCode `experimental.model.resolve` hook only performs model assignment and capability-based route selection. It does not receive provider request completion/failure events, and the provider-health registry is not yet connected to a request adapter or persisted storage. Therefore it must not be described as active automatic failover or as durable health tracking. The model routing release gate remains open until real provider success/failure events update health state, the router consults that state, and restart behavior is explicitly tested. The existing model quota ledger and this transient provider-health cooldown state are separate mechanisms and should remain separate in the UI.
