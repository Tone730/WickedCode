# Wicked GUI plugin

This folder is the OpenCode GUI-plugin entry for Wicked Model Hub. It uses the pinned OpenCode GUI SDK (`@opencode/plugin/gui`) and contributes a real Settings page through `SettingsPage`; it does not patch OpenCode's internal settings shell.

## Build and load

The renderer is intended to be bundled as the server plugin's `gui-experimental` entry, following the pinned OpenCode GUI plugin SDK. Keep `index.ts` as the definition/default manifest and `renderer.tsx` as the window setup entry. The plugin's normal server-side plugin entry and this GUI entry must be packaged together under the same plugin id. Until the bundle is built and installed in OpenCode's plugin loader, the page will not appear in the desktop app.

The Model Hub includes a Media Studio planning section for YouTube Shorts and TikTok. It previews a staged workflow for approved scripts, ElevenLabs narration/caption/music/effects/visual generation, and local FFmpeg assembly. Project fields and output destinations are editable in the UI; the timeline is a plan preview, not an execution engine. Remote generation, rendering, upload, and publishing are not triggered by editing the form.

The page reads provider inventory from the authenticated OpenCode client and sends assignment changes through `AgentRouterRpc` to the server plugin. The server validates and persists assignments in its plugin storage namespace; the GUI store is a display cache, not the source of truth. Routing reads the server-owned assignment state for each primary model-resolution request. Model capability/readiness is deliberately not inferred from provider/model names.

The SDK exposes `SettingsPage`, so no edit to upstream `packages/app/src/settings/shell.tsx` or `packages/app/src/settings/navigation.tsx` is required. OpenCode discovers the page contribution and includes it in Settings navigation and search.
