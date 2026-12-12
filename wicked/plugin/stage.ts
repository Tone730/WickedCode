import { cp, mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const pluginRoot = fileURLToPath(new URL(".", import.meta.url));
const repositoryRoot = resolve(pluginRoot, "../..");
const upstreamRoot = join(repositoryRoot, "upstream", "opencode");
const destination = join(upstreamRoot, "packages", "plugins", "wicked-code");
const packageManifest = join(pluginRoot, "package.json");
const dist = join(pluginRoot, "dist");

for (const file of ["server.js", "gui-experimental.js"]) {
  const path = join(dist, file);
  const info = await stat(path).catch(() => undefined);
  if (!info?.isFile() || info.size === 0) throw new Error(`Missing built Wicked plugin entry: ${path}`);
}

await mkdir(destination, { recursive: true });
await cp(packageManifest, join(destination, "package.json"));
await cp(join(pluginRoot, "README.md"), join(destination, "README.md"));
await cp(dist, join(destination, "dist"), { recursive: true, force: true });

// The pinned OpenCode workspace already includes packages/plugins/*; add the local
// workspace package as a root dependency so the server's package resolver can find it.
const rootManifestPath = join(upstreamRoot, "package.json");
const rootManifest = JSON.parse(await readFile(rootManifestPath, "utf8")) as {
  dependencies?: Record<string, string>;
};
rootManifest.dependencies ??= {};
rootManifest.dependencies["wicked-code"] = "workspace:*";
await writeFile(rootManifestPath, JSON.stringify(rootManifest, null, 2) + "\n", "utf8");

console.log("Staged Wicked Code plugin at packages/plugins/wicked-code.");
console.log("Run bun install in upstream/opencode before launching the desktop app.");
