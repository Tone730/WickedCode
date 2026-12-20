# Standalone Windows desktop packaging

## Architecture decision

Wicked Code should reuse the Electron desktop host already present in the pinned OpenCode submodule. The pinned revision `07a1a43eb8454276548cb488ce31b852154319b6` contains:

- `packages/desktop`, an Electron application with main, preload, and renderer builds.
- `electron-vite` for the three-process build.
- `electron-builder` for distributable packaging.
- `packages/app` for the shared SolidJS application UI.
- The GUI plugin SDK used by `wicked/gui-plugin`.

This is a much lower-risk path than introducing a second desktop framework or maintaining a parallel renderer. Wicked Code's current GUI plugin can continue to extend the shared OpenCode desktop shell while the product layer adds its own identity and bundled local services.

## What exists versus what is not done

| Area | Verified state |
| --- | --- |
| Desktop host source | Present in pinned upstream |
| Electron build and packaging commands | Present in pinned upstream package manifest |
| Wicked server plugin | Present |
| Wicked GUI plugin contribution | Present |
| Existing Windows PowerShell installer | Installs the plugin overlay into an existing OpenCode setup |
| Wicked-branded standalone installer / EXE | Not yet built |
| Wicked-specific app identity, icons, installer metadata, update channel | Not yet implemented |
| First-run runtime/model setup bundled into the desktop product | Not yet implemented |
| Clean-machine install, upgrade, repair, uninstall validation | Not yet completed |

The existing plugin installer must not be described as the standalone Wicked Code installer.

## Packaging work sequence

1. **Host contract check** — verify the pinned submodule contains the expected Electron package, build/pack scripts, Electron dependency, and builder configuration. CI runs this check before any desktop packaging work.
2. **Branding layer** — add Wicked-specific product name, application ID, executable/artifact names, icons, publisher metadata, and update-feed configuration without editing generated upstream files.
3. **Overlay build** — build the Wicked server and GUI plugin bundles against the exact pinned OpenCode SDK, then stage them into the desktop host's supported plugin discovery path. Verify both entrypoints resolve from the packaged application.
4. **Windows artifact** — invoke the upstream Electron build and Windows packaging target from a reproducible script; produce a signed installer when signing credentials are configured and an unsigned CI artifact otherwise.
5. **Runtime packaging policy** — decide which optional components are downloaded on demand versus shipped as separately verified runtime packages. Do not bundle model weights by default.
6. **Install lifecycle** — test fresh install, upgrade, repair, rollback, uninstall, user-data preservation, and paths containing spaces on clean Windows runners or VMs.
7. **Hardware validation** — separately validate CPU fallback, AMD Vulkan, and NVIDIA CUDA paths on actual supported machines. A packaging CI pass does not prove GPU acceleration.

## Build isolation rules

- Keep the upstream submodule pinned; do not silently advance its revision to make packaging work.
- Keep Wicked branding and installer changes in Wicked-owned scripts/configuration.
- Do not run upstream desktop packaging with production update endpoints until a Wicked update channel exists.
- Keep secrets in the operating-system credential store; never embed provider keys or signing credentials in the installer.
- Keep model downloads user-initiated and checksum-verified. The desktop installer must not silently fetch multi-gigabyte model files.
- The packaged application must retain the upstream Electron security model: isolated renderer, narrow preload bridge, and no renderer Node integration.

## CI contract

`scripts/check-desktop-host.ps1` checks that the pinned upstream desktop package exposes the Electron build and packaging contract. This is an architectural prerequisite check, not a build, installer, or graphical smoke test.
