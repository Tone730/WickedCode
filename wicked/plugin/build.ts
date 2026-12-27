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
  external: ["@opencode/plugin", "effect"],
});
if (!server.success) {
  for (const log of server.logs) console.error(log);
  process.exit(1);
}

const gui = await Bun.build({
  entrypoints: [guiEntry],
  outdir,
  naming: {
    entry: "gui-experimental-[hash].js",
    chunk: "chunks/[name]-[hash].js",
    asset: "assets/[name]-[hash].[ext]",
  },
  target: "node",
  format: "cjs",
  jsx: { runtime: "automatic", importSource: "solid-js" },
  external: ["@opencode/plugin/gui", "effect", "solid-js", "electron"],
});
if (!gui.success) {
  for (const log of gui.logs) console.error(log);
  process.exit(1);
}
const guiEntryOutputs = gui.outputs.filter((output) => output.kind === "entry-point" && output.path.endsWith(".js"));
if (guiEntryOutputs.length === 0) throw new Error("Wicked GUI build did not emit a JavaScript entrypoint.");
const guiEntryOutput = guiEntryOutputs.reduce((largest, current) => current.size > largest.size ? current : largest);
await copyFile(guiEntryOutput.path, join(outdir, "gui-experimental.js"));

await copyFile(join(root, "../operator/windows-uia-snapshot.ps1"), join(outdir, "windows-uia-snapshot.ps1"));
await copyFile(join(root, "../operator/windows-uia-action.ps1"), join(outdir, "windows-uia-action.ps1"));

console.log("Built Wicked Code server and gui-experimental plugin entries, including the Windows UIA snapshot and guarded action helpers.");
