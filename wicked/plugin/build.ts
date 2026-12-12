import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL(".", import.meta.url));
const outdir = join(root, "dist");
const workspace = process.cwd();
const guiEntry = join(workspace, "packages/gui-plugins/src/wicked-model-hub/bundle.ts");

const server = await Bun.build({
  entrypoints: [join(root, "server.ts")],
  outdir,
  naming: "server.js",
  target: "bun",
  format: "esm",
  external: ["@opencode/plugin"],
  alias: { "@opencode/schema/rpc": join(workspace, "packages/schema/src/rpc.ts") },
});
if (!server.success) {
  for (const log of server.logs) console.error(log);
  process.exit(1);
}

const gui = await Bun.build({
  entrypoints: [guiEntry],
  outdir,
  naming: "gui-experimental.js",
  target: "bun",
  format: "cjs",
  external: ["@opencode/plugin/gui", "effect", "solid-js"],
  alias: { "@opencode/schema/rpc": join(workspace, "packages/schema/src/rpc.ts") },
});
if (!gui.success) {
  for (const log of gui.logs) console.error(log);
  process.exit(1);
}

console.log("Built Wicked Code server and gui-experimental plugin entries.");
