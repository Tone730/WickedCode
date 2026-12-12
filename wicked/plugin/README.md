# Wicked Code OpenCode plugin package

This package is the installable boundary for the Wicked Agent Router and Wicked Model Hub GUI. Its exports follow the pinned OpenCode plugin loader contract:

- `.` — server/TUI-side agent router entry.
- `./gui-experimental` — CommonJS GUI bundle. Its default export is `Plugin.define({ ...declarations, setup })`, which OpenCode evaluates in the desktop window and contributes the Model Hub Settings page.

## Build

Build from a checkout with the pinned OpenCode workspace dependencies installed:

```sh
cd upstream/opencode
bun install --frozen-lockfile
bun run ../../wicked/plugin/build.ts
```

The build emits `wicked/plugin/dist/server.js` and `wicked/plugin/dist/gui-experimental.js`. The generated `dist` directory is intentionally not committed; release packaging should build it against the exact pinned SDK and distribute this package with its peer runtime dependency available.

The GUI bundle externalizes OpenCode's GUI SDK, Effect, and Solid runtime for the host-provided module resolver. It includes the Wicked renderer and CSS contribution. The GUI page uses a typed OpenCode RPC contract to persist role preferences in the server plugin storage namespace; live dispatch reads that state. The server plugin still requires an explicit `agentRoles` map in its plugin options. This package does not silently infer agent IDs or override OpenCode permissions.

## OpenCode configuration

After the package is installed into the app's plugin resolution environment, add the entry from `opencode.example.json` to the OpenCode configuration. The `agentRoles` map is deliberately explicit: replace the illustrative IDs with the actual IDs returned by the OpenCode agent list. Unmapped agents retain OpenCode's selected model.

The server plugin persists assignments through OpenCode's plugin storage API. The GUI calls the server RPC using the authenticated client; it does not write files into the OpenCode configuration directory or copy credentials. Changes are persisted before becoming visible to routing.

## Release gate

CI verifies the pinned SDK typecheck and produces both bundles. A desktop release is not considered integrated until the package is installed by the desktop build, the Model Hub page is visible, an assignment survives app restart, and a mapped agent session demonstrates the selected model in a live integration test. The current CI build does not claim that desktop smoke test.

## Stage into the pinned OpenCode workspace

After building the bundles, run this from the Wicked Code repository root:

```sh
bun run wicked/plugin/stage.ts
cd upstream/opencode
bun install
```

The staging script copies the built package into OpenCode's existing `packages/plugins/*` workspace glob and adds `wicked-code` as a local workspace dependency. It does not edit the upstream Git submodule commit; these are generated working-tree changes for a Wicked Code build. CI stages the package and verifies that Bun resolves the package entry.

Then merge the plugin entry from `opencode.example.json` into the configuration used by the desktop sidecar. Keep the `agentRoles` mapping explicit and verify each ID against the running server's agent list.
