# Wicked GUI plugin

This folder is the OpenCode GUI-plugin entry for Wicked Model Hub. It uses the pinned OpenCode GUI SDK (`@opencode/plugin/gui`) and contributes a real Settings page through `SettingsPage`; it does not patch OpenCode's internal settings shell.

## Build and load

The renderer is intended to be bundled as the server plugin's `gui-experimental` entry, following the pinned OpenCode GUI plugin SDK. Keep `index.ts` as the definition/default manifest and `renderer.tsx` as the window setup entry. The plugin's normal server-side plugin entry and this GUI entry must be packaged together under the same plugin id. Until the bundle is built and installed in OpenCode's plugin loader, the page will not appear in the desktop app.

The page uses the authenticated server reference supplied by OpenCode to read provider inventory; credentials are not copied into plugin settings. Role preferences are stored using the GUI SDK's namespaced durable store. Model capability/readiness is deliberately not inferred from provider/model names. The current page provides model selection preferences; the separate Wicked runtime/router integration still needs to be packaged and connected before these preferences drive live agent dispatch.

The SDK exposes `SettingsPage`, so no edit to upstream `packages/app/src/settings/shell.tsx` or `packages/app/src/settings/navigation.tsx` is required. OpenCode discovers the page contribution and includes it in Settings navigation and search.
