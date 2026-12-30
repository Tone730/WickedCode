# Windows desktop smoke-test runbook

This runbook is the manual validation gate for the first usable Wicked Code desktop build. Automated CI validates the Wicked overlay, plugin bundles, host entrypoint resolution, unit tests, and PowerShell syntax. It does **not** prove that the packaged desktop launches correctly or that a GPU backend can initialize on a user's machine.

## Test environment record

Record the following before testing:

- Windows edition, version, and build:
- CPU:
- System RAM:
- GPU model(s):
- GPU driver version:
- Available VRAM:
- OpenCode pinned revision: `07a1a43eb8454276548cb488ce31b852154319b6`
- Bun version:
- Wicked Code commit:
- Test date:

Run the matrix on separate machines where possible. A machine with both AMD and NVIDIA hardware should be recorded as a separate configuration; do not assume both backends can be active in one inference process.

## 0. Packaged Windows installer (first-user test)

Use the exact installer artifact from the successful PR #124 Windows CI run:
- Actions run: [52828012100](https://github.com/Tone730/WickedCode/actions/runs/52828012100)
- Artifact: [wicked-code-windows-x64-installer](https://github.com/Tone730/WickedCode/actions/runs/52828012100/artifacts/18273507172)
- Expected SHA-256: `5e27dd563e0bd2856ff6d60d467e27d41fae7736ad4c313be99ca11e90b500e2`

1. Download and extract the artifact. In PowerShell, calculate the installer hash:
   ```powershell
   Get-FileHash .\WickedCode-Setup-*-x64.exe -Algorithm SHA256
   ```
   Confirm it exactly matches the SHA-256 above before running it.
2. Run the installer normally and complete the interactive installation. Do not bypass Windows security warnings or disable security controls.
3. Launch **Wicked Code** from the installed shortcut. Confirm the window appears and the original missing-agent-profile startup error does not return.
4. Navigate through the main interface and settings. Record any blank panels, renderer errors, missing agent profiles, or repeated startup dialogs.
5. Close Wicked Code completely, launch it again, and confirm it starts without the first-run error.
6. If the app opens, test model discovery and a small local/remote task only when the relevant provider/runtime is configured. Record the selected provider, model, and any error; do not treat a visible GPU name as proof of acceleration.
7. Test uninstall from Windows Installed Apps only after recording results. Confirm unrelated OpenCode settings and files remain intact.

**Pass criteria:** hash matches, installer completes, the desktop window is visible, the missing-agent error is absent, the app can be closed and reopened, and uninstall does not remove unrelated user data.

**Important boundary:** CI run 52828012100 verified silent install, executable presence, a 20-second process-liveness check with `--disable-gpu`, and silent uninstall. It did not inspect the visible UI, initialize AMD/NVIDIA acceleration, download a model, or run image/code generation. Complete sections 2–5 below before calling the full Windows validation gate passed.

## 1. Clean install and plugin discovery

1. Start from a disposable Windows user profile or a backed-up OpenCode configuration directory.
2. Clone Wicked Code on `develop` with recursive submodules:
   ```powershell
   git clone --recurse-submodules --branch develop https://github.com/Tone730/WickedCode.git
   Set-Location WickedCode
   ```
3. Confirm the upstream checkout is exactly the pinned revision:
   ```powershell
   git -C upstream/opencode rev-parse HEAD
   ```
4. Run the prerequisite check and resolve every blocking failure:
   ```powershell
   ./scripts/check-windows-prerequisites.ps1
   ```
   The check also reports optional FFmpeg, FFprobe, and llama-server tools. Their absence does not block plugin installation, but the related local workflows will not be available.
5. Run the installer:
   ```powershell
   ./scripts/install-windows.ps1
   ```
5. Launch OpenCode and confirm the Wicked Model Hub and Wicked Operator settings pages appear.
6. Confirm all eight shipped Wicked agent profiles are discoverable: reviewer, debugger, tester, documentation, game-developer, roblox-luau, fivem, and game-security.
7. Inspect logs for plugin load errors and verify no API keys, tokens, or other secrets are written to logs.

**Pass criteria:** installer completes without rewriting unrelated user configuration; server and GUI plugin entrypoints load; all eight profiles are visible.

## 2. Model Hub persistence and routing

1. Open Wicked Model Hub and refresh provider inventory.
2. Confirm unavailable providers and models are not presented as ready.
3. Assign a tool-capable primary model and a compatible fallback to the coder role.
4. Save, close the application, relaunch it, and verify both assignments persist.
5. Repeat for reviewer and one game-specialist role.
6. Start a short coding task and verify the selected model belongs to the active provider and supports tool calling.
7. Temporarily make the primary unavailable or tool-incompatible; verify the fallback is selected.
8. Make both candidates unavailable; verify dispatch is withheld and diagnostics explain why.
9. Configure a candidate from another provider; verify the current-provider-only routing hook does not silently switch providers.

**Pass criteria:** saved assignments survive restart; routing uses live capabilities; fallback behavior is deterministic; incompatible or cross-provider choices are not silently used.

## 3. Local runtime and accelerator matrix

Run each applicable row independently. Use a small, legally redistributable GGUF model whose license and checksum have been reviewed.

| Configuration | Expected behavior |
| --- | --- |
| NVIDIA GPU with supported CUDA llama.cpp build | CUDA is offered only after runtime initialization succeeds; GPU offload is bounded by detected memory. |
| AMD GPU with supported Vulkan llama.cpp build | Vulkan is offered only after runtime initialization succeeds; do not label Windows as ROCm-capable based on vendor detection alone. |
| Unsupported or absent GPU backend | CPU fallback remains available and the UI explains the active backend. |
| 12 GB VRAM / 16 GB RAM target | Conservative context, batch, KV-cache, and offload defaults avoid assuming all model weights fit in VRAM. |
| Ollama installed | Fixed-loopback discovery lists models; user-initiated pull reports progress and cancellation. |
| LM Studio installed | Fixed-loopback discovery lists models when its documented local API is enabled; do not assume an undocumented download endpoint. |
| llama.cpp server installed | Fixed-loopback model discovery and connection work on the configured port. |

For each backend, record startup result, selected backend, model quantization, context size, GPU layers, peak VRAM, peak system RAM, tokens/second if available, and any runtime error. A detected GPU is not a successful acceleration test: verify the actual inference process uses the expected backend.

## 4. Wicked Operator permissions

1. Select a disposable test workspace.
2. List workspace files and confirm paths outside the workspace cannot be traversed.
3. Run an approved read-only inspection command.
4. Attempt a write/build command and confirm the native approval prompt is shown.
5. Cancel an approval and verify the command does not run.
6. Attempt a shell wrapper, unknown executable, credential-bearing argument, and destructive command; verify each is blocked by policy.
7. Attach a representative document and an unsupported binary; confirm originals are retained and unknown formats remain opaque.
8. Confirm output and duration limits are enforced and audit records contain no secrets.

**Pass criteria:** commands use reviewed executable names and argv, workspace confinement is enforced, consequential operations require approval, and cancellation prevents execution.

## 5. Uninstall and recovery

1. Back up the disposable OpenCode configuration.
2. Run:
   ```powershell
   ./scripts/uninstall-windows.ps1
   ```
3. Confirm only Wicked Code-owned plugin/profile files are removed.
4. Confirm unrelated providers, settings, plugins, and agents remain unchanged.
5. Reinstall and verify the plugin can be discovered again.

## Results and release gate

For each section record **PASS**, **FAIL**, or **NOT RUN**, attach sanitized logs, and include the Wicked Code commit and machine details. Never include credentials, personal workspace contents, or private model files in test artifacts.

Do not mark Windows desktop validation complete until clean install, plugin discovery, assignment persistence, at least one real inference path, Operator approval behavior, and uninstall/recovery have passed. AMD and NVIDIA support claims must be scoped to the exact GPU, driver, and llama.cpp build actually tested.
