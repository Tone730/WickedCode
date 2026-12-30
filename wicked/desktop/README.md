# Wicked Code desktop host

This package layer reuses the Electron desktop application in the pinned OpenCode submodule. It does not introduce a parallel Electron/Vite application or modify upstream files.

## Build a Windows installer

Run from a Windows PowerShell session with the repository submodule initialized and Bun installed:

```powershell
.\scripts\build-windows-desktop.ps1 -Architecture x64
```

The current offline runtime and model payload is validated for Windows x64 only. ARM64 builds are deliberately disabled by the build script until native runtime and model payloads are validated.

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

## Important integration status

The Windows x64 installer is an integrated Wicked Code desktop package, not merely a branded shell. It embeds the Wicked server plugin, GUI extension, pinned Effect runtime, specialist agent profiles, offline PEFT worker source, llama.cpp CPU and Vulkan runtimes, and three checksum-verified GGUF models (Qwen2.5-Coder 1.5B, SmolLM2 1.7B, and Qwen2.5 0.5B). The build script smoke-tests all three models through the bundled CPU runtime before packaging. On first launch and subsequent launches, the packaged desktop validates the payload and copies only Wicked-owned plugin, agent, runtime, license, training-worker, and missing model files into the active OpenCode config root (`OPENCODE_CONFIG_DIR`, then `XDG_CONFIG_HOME`, then `%APPDATA%\\opencode`, with a home-directory fallback). Existing model files and customized agent profiles are not overwritten; the user's `opencode.json`, provider credentials, permissions, unrelated plugins, and unrelated agents are not replaced. Managed plugin code is refreshed on launch. Plugin, agent, runtime, and model data are intentionally retained when the desktop app is uninstalled so user configuration and project data are not silently deleted.

This is sufficient for an early Windows x64 test build with bundled offline CPU inference. Vulkan acceleration is included as a candidate backend, but AMD/NVIDIA acceleration must be verified on the exact GPU and driver; the installer does not include a separate CUDA runtime. Guided first-run model selection, clean Windows install/upgrade/repair/uninstall, and in-app discovery still require graphical smoke testing. The build is unsigned and has no Wicked-owned update feed, so it is not yet a public production release.
