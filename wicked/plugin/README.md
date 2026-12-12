# Wicked Code OpenCode plugin package

This package is the installable boundary for the Wicked Agent Router and Wicked Model Hub GUI. Its exports follow the pinned OpenCode plugin loader contract:

- `.` — server/TUI-side agent router entry.
- `./gui-experimental` — CommonJS GUI bundle. Its default export is `Plugin.define({ ...declarations, setup })`, which OpenCode evaluates in the desktop window and contributes the Model Hub Settings page.

## Build

Build from a checkout with the pinned OpenCode workspace dependencies installed:

```sh
cd upstream/opencode
bun install --frozen-lockfile
mkdir -p packages/gui-plugins/src/wicked-model-hub
cp ../../wicked/gui-plugin/* packages/gui-plugins/src/wicked-model-hub/
bun run ../../wicked/plugin/build.ts
```

The build emits `wicked/plugin/dist/server.js` and `wicked/plugin/dist/gui-experimental.js`. The generated `dist` directory is intentionally not committed; release packaging should build it against the exact pinned SDK and distribute this package with its peer runtime dependency available.

The GUI bundle externalizes OpenCode's GUI SDK, Effect, and Solid runtime for the host-provided module resolver. It includes the Wicked renderer and CSS contribution. The GUI page uses a typed OpenCode RPC contract to persist role preferences in the server plugin storage namespace; live dispatch reads that state. The server plugin still requires an explicit `agentRoles` map in its plugin options. This package does not silently infer agent IDs or override OpenCode permissions.
