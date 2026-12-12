import { cp, mkdir, readdir, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const pluginRoot = fileURLToPath(new URL(".", import.meta.url));
const repositoryRoot = resolve(pluginRoot, "../..");
const upstreamRoot = join(repositoryRoot, "upstream", "opencode");
const dist = join(pluginRoot, "dist");

function configDirectory() {
  const args = process.argv.slice(2);
  const index = args.indexOf("--config-dir");
  if (index !== -1) {
    const value = args[index + 1];
    if (!value || value.startsWith("--")) throw new Error("--config-dir requires a directory path");
    return resolve(value);
  }
  // Development default: the pinned OpenCode checkout discovers .opencode/plugins
  // and .opencode/agents when launched from its repository root.
  return join(upstreamRoot, ".opencode");
}

const configRoot = configDirectory();
const pluginDestination = join(configRoot, "plugins", "wicked-code");
const agentDestination = join(configRoot, "agents", "wicked-code");

for (const file of ["server.js", "gui-experimental.js"]) {
  const path = join(dist, file);
  const info = await stat(path).catch(() => undefined);
  if (!info?.isFile() || info.size === 0) throw new Error(`Missing built Wicked plugin entry: ${path}`);
}
const agentFiles = (await readdir(join(pluginRoot, "agents")))
  .filter((file) => file.endsWith(".md") && file !== "README.md")
  .sort();
if (agentFiles.length < 8) throw new Error("Expected at least eight Wicked agent profiles.");
for (const file of agentFiles) {
  const path = join(pluginRoot, "agents", file);
  const info = await stat(path).catch(() => undefined);
  if (!info?.isFile() || info.size === 0) throw new Error(`Missing or empty Wicked agent profile: ${path}`);
}

await mkdir(pluginDestination, { recursive: true });
await mkdir(agentDestination, { recursive: true });
await cp(join(pluginRoot, "package.json"), join(pluginDestination, "package.json"));
await cp(join(pluginRoot, "README.md"), join(pluginDestination, "README.md"));
await cp(dist, join(pluginDestination, "dist"), { recursive: true, force: true });
await cp(join(pluginRoot, "agents"), agentDestination, { recursive: true, force: true });

const dependencyInstall = Bun.spawnSync([process.execPath, "install"], {
  cwd: pluginDestination,
  stdin: "inherit",
  stdout: "inherit",
  stderr: "inherit",
});
if (dependencyInstall.exitCode !== 0) {
  throw new Error("Could not install the pinned Effect runtime required by the Wicked server plugin.");
}

console.log(`Staged Wicked Code plugin at ${pluginDestination}`);
console.log(`Staged ${agentFiles.length} Wicked Code agent profiles at ${agentDestination}`);
console.log("OpenCode discovers both from its configured global or project config directory.");
