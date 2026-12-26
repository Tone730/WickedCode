# Wicked Code background and appearance system

## Goal

Provide a user-configurable background system for the OpenCode-derived Wicked Code desktop experience. Keep the existing OpenCode workspace layout and Wicked Code glass surfaces readable while allowing users to personalize the canvas behind the interface.

## Background sources

- Built-in static presets shipped with the app.
- Built-in lightweight animated presets rendered with CSS/SVG/canvas, not large looping video files.
- User-imported still images: PNG, JPEG, WebP, AVIF, and other formats supported by the installed desktop runtime.
- User-imported animated images: GIF and animated WebP where supported.
- User-imported video: MP4 (H.264) and WebM (VP9/AV1 where supported by the runtime); detect actual codec support rather than assuming every file plays.
- Optional future provider-backed/remote backgrounds only with explicit user consent; never silently fetch arbitrary remote media.

## Built-in preset concepts

1. **Aurora Drift** — slow blurred aurora ribbons, low contrast, dark glass.
2. **Neon Rain** — subtle vertical neon rain and distant glow.
3. **Orbit Lines** — thin orbital paths and softly moving points.
4. **Ember Flow** — restrained warm ember particles and red/gold glow.
5. **Deep Space** — slow star parallax with a restrained nebula.
6. **Liquid Glass** — gentle gradient refraction and soft moving highlights.
7. **Monochrome Pulse** — grayscale waves and a low-motion vignette.
8. **Minimal Grid** — subtle animated grid with occasional light sweep.

Presets must be visually restrained behind editor text and controls. Provide a static fallback for reduced-motion mode and low-power devices.

## User controls

- Browse/import a file through the native desktop file picker.
- Preview before applying; cancel leaves the current background unchanged.
- Choose fit mode (cover, contain, fill, tile), focal position, dim/overlay strength, blur, and optional tint.
- For video: mute by default, loop, pause when app is hidden or minimized, and never autoplay audio.
- Per-background motion toggle and reduced-motion respect.
- Reset to the original Cyberpunk Glass background.
- Remove imported media without affecting the app's bundled presets.
- Persist selection and visual settings across restarts.
- Keep imported media in a dedicated Wicked Code user-data directory, not in the repository or OpenCode submodule.

## Safety, performance, and compatibility

- Validate file type using file signatures/MIME inspection, not filename extension alone.
- Set configurable import size limits and show a clear error for unsupported/oversized files.
- Do not execute imported content or interpret SVG scripts; sanitize or rasterize SVG before display.
- Never embed large video/GIF files as base64 in global settings. Persist a managed local asset ID/path and metadata instead.
- Use safe local-file URL handling and restrict reads to the managed background-media directory.
- Lazy-load media, decode stills asynchronously, pause video when hidden, and avoid unnecessary full-screen repaint loops.
- Honor prefers-reduced-motion and provide a static preview/fallback.
- Keep a readable translucent overlay behind editor/chat surfaces; background customization must not reduce text contrast.
- Support Windows first, with paths abstracted for macOS/Linux.
- Preserve a stable default when a custom asset is missing or corrupt; show a recoverable warning rather than a blank screen.

## Data model

Persist a versioned preferences record containing:
- schema version
- selected preset or managed asset ID
- media kind (preset, image, animated-image, video)
- fit mode and focal point
- dim/overlay opacity, blur, tint
- motion enabled and playback behavior

Keep binary media outside the preferences record. Migrate older theme values (cyberpunk, wicked-fire, wicked-mono) into named preset IDs without losing the user's current selection.

## Implementation checklist

- [ ] Add a versioned background-preferences schema and migration from the three existing theme values.
- [ ] Add a managed media library with native file import, validation, metadata, removal, and safe path resolution.
- [ ] Add IPC contracts for list/import/remove/resolve operations.
- [ ] Add Settings UI for preset gallery, custom media library, preview, fit, focal point, overlay, blur, tint, and reset.
- [ ] Add lightweight animated presets and static reduced-motion variants.
- [ ] Add background rendering layer behind the existing OpenCode/Wicked UI without intercepting pointer input.
- [ ] Add image/GIF/video preview and playback lifecycle management.
- [ ] Add tests for schema migration, import validation, path traversal, missing assets, size limits, and cleanup.
- [ ] Add Windows desktop smoke tests for image, GIF, and video formats.
- [ ] Verify Windows EXE packaging includes preset assets and does not bundle user-imported media.

## Current repository state

The Settings page currently offers three persisted theme choices: Cyberpunk Glass, Wicked Leak · Inferno, and Wicked Leak · Noir. The current store persists only one of those theme identifiers. It does not yet provide user media import, a managed media library, animated preset rendering, or video/GIF playback. This document is the implementation contract for closing those gaps; it is not a claim that those features are already shipped.
