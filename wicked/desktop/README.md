# Wicked Code desktop host

This package layer reuses the Electron desktop application in the pinned OpenCode submodule. It does not introduce a parallel Electron/Vite application or modify upstream files.

## Build a Windows installer

Run from a Windows PowerShell session with the repository submodule initialized and Bun installed:

```powershell
.\scripts\build-windows-desktop.ps1 -Architecture x64
```

For Windows ARM64:

```powershell
.\scripts\build-windows-desktop.ps1 -Architecture arm64
```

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

This creates a branded desktop host installer, not the final all-in-one Wicked Code product. The installer now embeds the Wicked server plugin, GUI extension, pinned Effect runtime, and specialist agent profiles as desktop resources. On first launch and subsequent launches, the packaged desktop copies only the two Wicked-owned directories into the active OpenCode config root (`OPENCODE_CONFIG_DIR`, then `XDG_CONFIG_HOME`, then `~/.config/opencode`). The user's `opencode.json`, provider credentials, permissions, unrelated plugins, and unrelated agents are not replaced. Managed plugin code is refreshed on launch; bundled agent profiles are seeded only when missing, preserving user customizations. Plugin/agent data is intentionally retained when the desktop app is uninstalled so user configuration and project data are not silently deleted. This is an integrated desktop payload, not a bundled inference engine or model library. Guided first-run local model setup and managed local-runtime process lifecycle are still in development. Clean Windows install/upgrade/uninstall and in-app plugin discovery still require a graphical Windows smoke test.


### Blender asset execution boundary

The ComfyUI PBR-to-Blender pipeline now has a dispatch adapter that routes its validated Blender CLI plan through the existing Operator `runCommand` host. The desktop host remains responsible for the native per-command approval prompt, allowlisted command policy, managed child-process lifecycle, cancellation, and captured output. The adapter does not use a shell and does not start processes directly. Blender generation is still not exposed as a completed desktop workflow until the UI invokes this adapter with a reviewed spec and the installed Blender executable; a real Windows Blender run and resulting asset/import checks are still required.
