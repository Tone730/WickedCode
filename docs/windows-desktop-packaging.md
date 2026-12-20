# Standalone Windows desktop packaging

## Architecture decision

Wicked Code reuses the Electron desktop host in the pinned OpenCode submodule. The pinned revision contains the Electron main/preload/renderer application, electron-vite build, electron-builder packaging, and shared SolidJS application.

Wicked-owned product metadata lives in `wicked/desktop/`; upstream submodule files are not edited.

## Current implementation

- `wicked/desktop/electron-builder.config.ts` overrides the application identity, product name, artifact name, and deep-link scheme.
- OpenCode's update feed is explicitly removed from the Wicked build. Wicked must not silently update from another product's release channel.
- Windows installers are per-user and allow an installation-directory choice.
- `scripts/build-windows-desktop.ps1` builds the pinned desktop host for Windows x64 or ARM64, applies a strict build-time override to the Electron app name and Windows AppUserModelID, and copies the installer to `dist/desktop/`. The upstream submodule remains pinned and unmodified in the repository.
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
| First-run local model/runtime setup | Pending; local runtime discovery and Model Hub foundations exist, but guided setup is not complete |
| Wicked update feed and signed update manifests | Pending |
| Clean-machine install, upgrade, repair, rollback, uninstall tests | Pending; requires graphical Windows smoke testing |
| AMD/NVIDIA hardware acceleration validation | Pending on physical hardware |

The existing `scripts/install-windows.ps1` remains a plugin-overlay installer for an existing OpenCode installation. The desktop installer does not yet bundle that overlay. The app shell identity is Wicked Code and the installer now includes the server plugin, GUI extension, runtime dependency, and specialist agent profiles. The current build is an integrated desktop installer, but it is not yet a complete standalone local-inference product: guided first-run model setup, local runtime process management, signed updates, and clean-machine graphical validation remain outstanding. Do not advertise it as a fully self-contained inference bundle.

## Build

A Windows x64 installer is also built by the `windows-desktop-exe` job on pushes to `develop`/`main` that touch the project or through manual workflow dispatch. The resulting `.exe` is uploaded as the `wicked-code-windows-x64-installer` Actions artifact for 14 days. This is a CI build artifact, not a signed public release.

On Windows with Bun installed and the submodule initialized:

```powershell
.\scripts\build-windows-desktop.ps1 -Architecture x64
```

The script uses the pinned upstream dependency lockfile and does not update the submodule revision. Builds are unsigned and do not configure an update endpoint. Public release signing and a Wicked-owned update service are separate release tasks.
