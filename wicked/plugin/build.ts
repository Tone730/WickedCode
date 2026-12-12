const root = new URL(".", import.meta.url).pathname;
const outdir = root + "dist/";

const server = await Bun.build({
  entrypoints: [root + "server.ts"],
  outdir,
  naming: "server.js",
  target: "bun",
  format: "esm",
  external: ["@opencode/plugin"],
});
if (!server.success) {
  for (const log of server.logs) console.error(log);
  process.exit(1);
}

const gui = await Bun.build({
  entrypoints: [root + "gui-experimental.ts"],
  outdir,
  naming: "gui-experimental.js",
  target: "bun",
  format: "cjs",
  external: ["@opencode/plugin/gui", "effect", "solid-js"],
});
if (!gui.success) {
  for (const log of gui.logs) console.error(log);
  process.exit(1);
}

console.log("Built Wicked Code server and gui-experimental plugin entries.");
