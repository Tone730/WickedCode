import { copyFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL(".", import.meta.url));
const outdir = join(root, "dist");
const guiEntry = join(root, "../gui-plugin/bundle.tsx");

const server = await Bun.build({
  entrypoints: [join(root, "server.ts")],
  outdir,
  naming: "server.js",
  target: "node",
  format: "esm",
  external: ["@opencode/plugin"],
});
if (!server.success) {
  for (const log of server.logs) console.error(log);
  process.exit(1);
}

const gui = await Bun.build({
  entrypoints: [guiEntry],
  outdir,
  naming: "gui-experimental.js",
  target: "node",
  format: "cjs",
  jsx: { runtime: "automatic", importSource: "solid-js" },
  external: ["@opencode/plugin/gui", "solid-js", "electron"],
});
if (!gui.success) {
  for (const log of gui.logs) console.error(log);
  process.exit(1);
}

await copyFile(join(root, "../operator/windows-uia-snapshot.ps1"), join(outdir, "windows-uia-snapshot.ps1"));
await copyFile(join(root, "../operator/windows-uia-action.ps1"), join(outdir, "windows-uia-action.ps1"));
await copyFile(join(root, "../runtime/blender_asset_generator.py"), join(outdir, "blender_asset_generator.py"));

console.log("Built Wicked Code server and gui-experimental plugin entries with Effect bundled into the runtime artifacts, including the Windows UIA snapshot and guarded action helpers.");
