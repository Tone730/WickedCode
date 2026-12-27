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
- Uses the Wicked Code GitHub Releases feed for in-app updates; never inherits the OpenCode update endpoint. The built-in Settings → General → Updates page provides manual checks, automatic notifications, and staged restart/install.
- Installer is per-user and allows the user to choose its installation directory.
- Builds are unsigned by default. Production signing must be configured separately.

The inherited upstream Windows icon is still used as a temporary placeholder. Replace it with the approved Wicked Code ICO before public distribution.

## Important integration status

This creates a branded desktop host installer, not the final all-in-one Wicked Code product. The installer now embeds the Wicked server plugin, GUI extension, pinned Effect runtime, and specialist agent profiles as desktop resources. On first launch and subsequent launches, the packaged desktop copies only the two Wicked-owned directories into the active OpenCode config root (`OPENCODE_CONFIG_DIR`, then `XDG_CONFIG_HOME`, then `~/.config/opencode`). The user's `opencode.json`, provider credentials, permissions, unrelated plugins, and unrelated agents are not replaced. Managed plugin code is refreshed on launch; bundled agent profiles are seeded only when missing, preserving user customizations. Plugin/agent data is intentionally retained when the desktop app is uninstalled so user configuration and project data are not silently deleted. This is an integrated desktop payload, not a bundled inference engine or model library. Guided first-run local model setup and managed local-runtime process lifecycle are still in development. Clean Windows install/upgrade/uninstall and in-app plugin discovery still require a graphical Windows smoke test.


## In-app updates

The pinned OpenCode desktop host already supplies the Electron updater engine and built-in Updates settings UI. Wicked Code enables it through its own GitHub Releases provider. Automatic checks are enabled by default (launch and every ten minutes); users can turn them off, check manually, and choose whether a staged update installs on quit. By default, updates wait for the user to restart. Stable version tags publish the installer, blockmap, and SHA-512 `latest.yml` through `.github/workflows/wicked-code-release.yml`.

The updater is available only when the packaged application contains `app-update.yml`. Installs made from older builds without that file require one final installer upgrade. Production code signing and graphical clean-machine update/rollback validation are still required before calling the update path fully release-verified.
