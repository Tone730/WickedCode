# Wicked Code desktop host

This package layer reuses the Electron desktop application in the pinned OpenCode submodule. It does not introduce a parallel Electron/Vite application or modify upstream files.

## Build a Windows installer

Run from a Windows PowerShell session with the repository submodule initialized and Bun installed:

```powershell
.\scripts\build-windows-desktop.ps1 -Architecture x64
```

**Supported build target:** Windows x64 only. ARM64 is deliberately rejected until a native ARM64 inference runtime and model payload are validated.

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

This is an integrated desktop installer with a bundled offline inference payload, not yet a fully release-ready product. The installer embeds the Wicked server plugin, GUI extension, pinned Effect runtime, specialist agent profiles, llama.cpp CPU and Vulkan Windows x64 runtimes, three GGUF models, and license notices. On first launch and subsequent launches, the packaged desktop copies only the Wicked-owned payload into the active OpenCode config root (`OPENCODE_CONFIG_DIR`, then `XDG_CONFIG_HOME`, then `%APPDATA%/opencode` on Windows, with `~/.config/opencode` as the fallback). The user's `opencode.json`, provider credentials, permissions, unrelated plugins, and unrelated agents are not replaced. Managed plugin code is refreshed on launch; bundled agent profiles are seeded only when missing, preserving user customizations. Bundled model files are seeded without overwriting existing files. Plugin, agent, runtime, and model data are intentionally retained when the desktop app is uninstalled so user configuration and project data are not silently deleted. Guided first-run model selection, accelerator auto-detection/selection, and managed runtime lifecycle UX remain in development. Clean Windows graphical install/upgrade/uninstall and in-app plugin discovery still require physical-machine testing.
