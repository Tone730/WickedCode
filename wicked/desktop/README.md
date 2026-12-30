# Wicked Code desktop host

This package layer reuses the Electron desktop application in the pinned OpenCode submodule. It does not introduce a parallel Electron/Vite application or modify upstream files.

## Build a Windows installer

Run from a Windows PowerShell session with the repository submodule initialized and Bun installed:

```powershell
.\scripts\build-windows-desktop.ps1 -Architecture x64
```

Windows x64 is the supported build target. ARM64 is not currently supported by the build script.

The script installs the pinned upstream and Wicked plugin dependencies, builds the server and GUI plugin bundles, applies a guarded bootstrap patch to the disposable upstream checkout, builds the desktop renderer/main/preload bundles, then invokes electron-builder with the Wicked-owned configuration. The resulting installer is copied to `dist/desktop/`.

## Branding and release safeguards

- Product name: Wicked Code.
- Windows application ID: `com.wickedcode.desktop`.
- Deep-link scheme: `wickedcode://`.
- Version is controlled by `version.json`.
- Auto-update publishing is disabled. No OpenCode update endpoint is inherited.
- Installer is per-user and allows the user to choose its installation directory.
- Builds are unsigned by default. Production signing must be configured separately.

The inherited upstream Windows icon is still used as a temporary placeholder. Replace it with the approved Wicked Code ICO before public distribution.

## Current integration status

The Windows x64 installer includes the Wicked server plugin, GUI extension, pinned Effect runtime, specialist agent profiles, offline PEFT worker source, llama.cpp CPU and Vulkan runtimes, license notices, and three bundled Apache-2.0 GGUF models:

- Qwen2.5-Coder 1.5B Instruct Q4_K_M for local coding.
- SmolLM2 1.7B Instruct Q4_K_M as a compact general model/evaluator candidate.
- Qwen2.5 0.5B Instruct Q4_K_M as a lightweight local model.

On first launch, the packaged desktop validates its required payload and copies the Wicked plugin, runtimes, worker, license notices, and missing bundled models into the active OpenCode config root. The config root is selected in this order: `OPENCODE_CONFIG_DIR`, `XDG_CONFIG_HOME/opencode`, `APPDATA/opencode`, then `~/.config/opencode`. Bundled model files are copied only when absent, and specialist agent profiles are seeded only when missing, preserving user customizations. The managed Wicked plugin files are refreshed on launch.

The bootstrap does not replace the user's `opencode.json`, provider credentials, permissions, unrelated plugins, or unrelated agents. Wicked-owned plugin/agent data is intentionally retained when the desktop app is uninstalled so user configuration and project data are not silently deleted.

**Important limitations:** the bundled Windows runtimes are CPU and Vulkan builds. Packaging them does not establish working AMD ROCm or NVIDIA CUDA acceleration. GPU backend selection, guided first-run model setup, and a fully managed local-runtime process lifecycle still need completion/validation. The automated Windows CI smoke test checks installer installation, application process startup, first-run payload seeding, and preservation of a customized agent profile; it is not a substitute for graphical testing on a clean physical Windows PC. AMD/NVIDIA hardware acceleration and actual model generation remain to be tested on physical hardware.

The inherited upstream icon remains a placeholder, and production code signing plus a Wicked-owned update service are still pending.
