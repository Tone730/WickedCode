# Wicked GUI plugin

This folder is the OpenCode GUI-plugin entry for Wicked Model Hub. It uses the pinned OpenCode GUI SDK (`@opencode/plugin/gui`) and contributes a real Settings page through `SettingsPage`; it does not patch OpenCode's internal settings shell.

## Build and load

The renderer is intended to be bundled as the server plugin's `gui-experimental` entry, following the pinned OpenCode GUI plugin SDK. Keep `index.ts` as the definition/default manifest and `renderer.tsx` as the window setup entry. The plugin's normal server-side plugin entry and this GUI entry must be packaged together under the same plugin id. Until the bundle is built and installed in OpenCode's plugin loader, the page will not appear in the desktop app.

The page reads provider inventory from the authenticated OpenCode client and sends assignment changes through `AgentRouterRpc` to the server plugin. The Media Studio section also reads the local ComfyUI queue and a bounded recent-history window through a server-side loopback-only adapter; it displays job states and validated output filenames without exposing arbitrary filesystem paths. The server validates and persists assignments in its plugin storage namespace; the GUI store is a display cache, not the source of truth. Routing reads the server-owned assignment state for each primary model-resolution request. Model capability/readiness is deliberately not inferred from provider/model names.

The SDK exposes `SettingsPage`, so no edit to upstream `packages/app/src/settings/shell.tsx` or `packages/app/src/settings/navigation.tsx` is required. OpenCode discovers the page contribution and includes it in Settings navigation and search.


## Additional model and agent ecosystems

### xAI / Grok

Wicked Model Hub reads the provider/model inventory exposed by OpenCode. When the installed OpenCode version exposes xAI as a provider, configure its credentials through OpenCode's provider settings, refresh the model inventory, and assign an available Grok model to the desired agent roles. Do not add a second API-key store to this plugin.

The new `grok-integration` agent skill documents the xAI API capability families and implementation rules. Text/code, search/tool calling, image, video, and voice are separate provider capabilities; the exact models and tools must be discovered from the connected provider. Cloud requests can incur usage charges.

Official references: https://docs.x.ai/docs/overview and https://grok.com/product/api.

### Open-source project evaluation

The `opensource-ecosystem` agent skill tracks candidate integrations including OpenHands, Goose, AutoGPT, Ollama, llama.cpp, vLLM, SGLang, ComfyUI, Whisper, and Playwright. It prioritizes API/MCP/ACP adapters and checks exact component licenses before code reuse. Listing a project does not mean it has been installed or integrated.



## Secure local media preview

The desktop Operator IPC can load a local audio/video clip for the Media Studio preview without exposing a file URL or granting the renderer arbitrary filesystem access. Requests must be relative to the selected workspace, are canonicalized with realpath, and are rejected if they escape the workspace or use unsupported media extensions. Browser preview is capped at 24 MiB per file and returns a MIME-typed data URL over app IPC. Larger media remains available to approved local FFmpeg workflows but is not loaded into renderer memory. This is a bounded convenience preview, not a streaming server.

The local preview bridge also supports PNG images so the Media Studio can load the waveform image after an approved FFmpeg extraction command has been run. PNG previews use the same workspace boundary and 24 MiB cap as local audio/video previews.
