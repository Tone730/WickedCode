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

## 1. Standalone desktop install and first launch

1. Use a disposable Windows x64 machine/profile where possible. Otherwise, back up the existing OpenCode configuration directory before installing.
2. Download the `wicked-code-windows-x64-installer` artifact from a successful `windows-desktop-exe` job in the [Wicked Code Actions workflow](https://github.com/Tone730/WickedCode/actions/workflows/wicked-runtime-tests.yml). Open the successful run, expand **Artifacts**, and download the installer ZIP. Extract the `.exe` from the ZIP.
3. Record the workflow run URL, source commit SHA, installer file size, and SHA-256. The CI job prints the SHA-256 after verifying that the installer was produced.
4. Run the installer as a per-user install and choose the installation directory. The installer is currently unsigned; Windows SmartScreen may show an unfamiliar-publisher warning. Do not bypass a warning unless you have confirmed that the installer came from the expected Wicked Code Actions run and that its SHA-256 matches the run log.
5. Launch **Wicked Code** from the installed shortcut. Confirm the app opens and displays the Wicked Code product identity.
6. On first launch, confirm the bundled Wicked payload is copied into the active OpenCode config root. The bootstrap must preserve the existing `opencode.json`, provider credentials, permissions, unrelated plugins, unrelated agents, existing model files, and customized Wicked agent profiles.
7. Confirm the Wicked Model Hub and Wicked Operator settings pages appear. Verify the eight shipped specialist agent profiles are discoverable: reviewer, debugger, tester, documentation, game-developer, roblox-luau, fivem, and game-security.
8. Confirm the three bundled GGUF models are present: Qwen2.5-Coder 1.5B, SmolLM2 1.7B, and Qwen2.5 0.5B. Confirm the bundled llama.cpp CPU and Vulkan runtime files are present.
9. Inspect application/plugin logs for load errors and verify no API keys, tokens, or other secrets are written to logs.

The standalone desktop installer already includes the Wicked plugin and bundled offline inference payload. Do **not** run `scripts/install-windows.ps1` for this test; that script is a separate plugin-overlay installer for an existing OpenCode installation. Git, Bun, and the source submodule are needed to build Wicked Code from source, not to install the packaged desktop application.

**Pass criteria:** the per-user installer completes; Wicked Code launches; bundled plugin and agent payloads are discovered; the three bundled models and CPU/Vulkan runtime files are present; and existing user configuration is preserved.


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
| AMD GPU with the bundled Vulkan llama.cpp build | Vulkan is offered only after runtime initialization succeeds; verify the inference process actually uses the AMD GPU. Do not label Windows as ROCm-capable based on vendor detection alone. |
| NVIDIA GPU with the bundled Vulkan llama.cpp build | Vulkan is offered only after runtime initialization succeeds; verify the inference process actually uses the NVIDIA GPU. A CUDA-specific build is optional and is not included in the current installer payload. |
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
