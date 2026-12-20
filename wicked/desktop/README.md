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

The script installs the pinned upstream dependencies, builds the desktop renderer/main/preload bundles, then invokes electron-builder with the Wicked-owned configuration. The resulting installer is copied to `dist/desktop/`.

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

This creates a branded desktop host installer, not the final all-in-one Wicked Code product. The Wicked server/GUI plugin and agent profiles are still installed by the existing plugin installer. The next integration step is to package those files and their runtime dependencies into the desktop install lifecycle, with safe upgrade/uninstall behavior and without overwriting the user's OpenCode configuration.
