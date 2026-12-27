# Standalone Windows desktop packaging

## Architecture decision

Wicked Code reuses the Electron desktop host in the pinned OpenCode submodule. The pinned revision contains the Electron main/preload/renderer application, electron-vite build, electron-builder packaging, and shared SolidJS application.

Wicked-owned product metadata lives in `wicked/desktop/`; upstream submodule files are not edited.

## Current implementation

- `wicked/desktop/electron-builder.config.ts` overrides the application identity, product name, artifact name, and deep-link scheme.
- OpenCode's update feed is explicitly removed from the Wicked build. Wicked must not silently update from another product's release channel.
- Windows installers are per-user and allow an installation-directory choice.
- `scripts/build-windows-desktop.ps1` builds the pinned desktop host for verified Windows x64 only, applies a strict build-time override to the Electron app name and Windows AppUserModelID, and copies the installer to `dist/desktop/`. The upstream submodule remains pinned and unmodified in the repository.
- Version is controlled by `wicked/desktop/version.json`.

## Remaining before an all-in-one release

| Area | Status |
| --- | --- |
| Pinned Electron host | Verified |
| Wicked product identity and installer config | Implemented |
| Windows x64 build orchestration | Implemented; full installer build now runs in Windows CI and publishes a 14-day artifact |
| Wicked-branded icon | Pending; inherited upstream icon is a temporary placeholder |
| Wicked server/GUI plugin bundled into desktop installer | Implemented; Windows CI builds and uploads integrated installer |
| Agent profiles and plugin runtime dependencies bundled | Implemented; managed plugin refresh and non-destructive profile seeding |
| First-run local model/runtime setup | Bundled runtimes and all bundled GGUF models are seeded non-destructively into the active OpenCode config; guided setup is still incomplete |
| Wicked-owned GitHub update feed | Configured; release publishing and clean-machine update still require end-to-end validation |
| Clean-machine install, upgrade, repair, rollback, uninstall tests | Pending; requires graphical Windows smoke testing, including an in-app update |
| AMD/NVIDIA hardware acceleration validation | Pending on physical hardware |

The existing `scripts/install-windows.ps1` remains a plugin-overlay installer for an existing OpenCode installation. The desktop installer does not yet bundle that overlay. The app shell identity is Wicked Code and the installer includes the server plugin, GUI extension, runtime dependency, specialist agent profiles, pinned llama.cpp CPU/Vulkan runtimes, and three offline Apache-2.0 GGUF models:
- Qwen2.5-Coder 1.5B Instruct Q4_K_M (~1.12 GB) for coding.
- SmolLM2 1.7B Instruct Q4_K_M (~1.06 GB) as a compact general model and separate evaluator candidate.
- Qwen2.5 0.5B Instruct Q4_K_M (~491 MB) as a lightweight local model.

The first-run bootstrap verifies required payload files and copies every bundled GGUF into the user's model directory without overwriting existing files. The build script verifies SHA-256 for each downloaded artifact and smoke-tests all three models through the local CPU server. The Windows installer uses a pinned Electron-Builder-compatible NSISBI 3.10.3 toolset because the classic NSIS 3.0.4.1 compiler cannot package an archive larger than 2 GiB. The NSISBI archive URL and SHA-512 checksum are pinned in the Electron Builder config. The build checkout upgrades the pinned Electron Builder tooling from 26.15.7 to 26.16.1 after the frozen upstream install because 26.15.7 has a known base64 SHA-512 custom-NSIS checksum parsing defect; this is an ephemeral build-tool adjustment and does not change the committed OpenCode submodule revision. The expected payload remains below the 4 GiB single-file boundary; if future models push the final installer beyond 4 GiB, NSISBI emits a small `.exe` plus a companion `.nsisbin` data file, which must be distributed together.

The current installer is self-contained for these three local inference models, but it is not yet a fully release-ready product: clean-machine graphical install/upgrade/repair/uninstall validation, physical AMD/NVIDIA GPU validation, signing, and a Wicked-owned update service remain outstanding.

## Build

A Windows x64 installer is also built by the `windows-desktop-exe` job on pushes to `develop`/`main` that touch the project or through manual workflow dispatch. The resulting `.exe` is uploaded as the `wicked-code-windows-x64-installer` Actions artifact for 14 days. This is a CI build artifact, not a signed public release.

On Windows with Bun installed and the submodule initialized:

```powershell
.\scripts\build-windows-desktop.ps1 -Architecture x64
```

The script uses the pinned upstream dependency lockfile and does not update the submodule revision. Builds are unsigned. The packaged desktop now uses the Wicked Code GitHub Releases feed and the pinned OpenCode host's built-in Electron updater. Production code signing and end-to-end graphical update validation remain separate release gates.


## In-app update behavior

The pinned desktop host already includes a first-party Electron updater and a built-in **Settings → General → Updates** page. Wicked Code enables that updater only for packaged builds that contain the generated `app-update.yml`; it never inherits the OpenCode update endpoint.

- **Check for updates:** users can manually check from Settings. The same action is exposed through the desktop's update menu command.
- **Notifications:** automatic checks run at launch and every ten minutes while the default `Check automatically` preference is enabled. When an update is staged, the host shows an update notification and a title-bar update action.
- **Install:** downloaded updates are staged first. Users can choose to restart into the update, or enable the optional install-on-quit preference. The default is to wait for the user's explicit restart.
- **Release channel:** stable GitHub Releases for `Tone730/WickedCode`; prereleases are not automatically installed.
- **Integrity:** electron-builder writes SHA-512 update metadata and the release workflow publishes the exact installer filename, blockmap, and `latest.yml` referenced by that metadata. The updater verifies the downloaded artifact against the published metadata.
- **Publishing:** pushing a version tag such as `v0.1.1` runs `.github/workflows/wicked-code-release.yml`, builds the Windows x64 installer, and publishes the update assets. Ordinary CI builds do not publish releases.
- **First updater-enabled upgrade:** existing installs created before the Wicked update feed was enabled do not contain `app-update.yml`; they need one final installer upgrade before in-app updates can be used. Subsequent stable releases are offered in the app.

This is a configured release path, not yet a claim that a public update has been exercised on a clean Windows machine. Code signing and graphical upgrade/rollback smoke tests remain outstanding.
