# Wicked Code OpenCode plugin package

This package is the installable boundary for the Wicked Agent Router and Wicked Model Hub GUI. Its exports follow the pinned OpenCode plugin loader contract:

- `.` — server agent-router entry.
- `./gui-experimental` — CommonJS GUI bundle. Its default export contributes the Wicked Model Hub Settings page.

## Build

From the Wicked Code repository root:

```sh
cd upstream/opencode
bun install --frozen-lockfile
bun run ../../wicked/plugin/build.ts
```

The build emits `wicked/plugin/dist/server.js` and `wicked/plugin/dist/gui-experimental.js`. The generated `dist` directory is not committed; build it against the exact pinned SDK.

## Install

OpenCode's supported local-plugin discovery scans the global config directory's `plugins/` folder and the project `.opencode/plugins/` folder. The staging script installs into that layout, not OpenCode's internal workspace. It also installs the exact Effect runtime version required by the server plugin into the plugin's own `node_modules`; the GUI bundle continues to use OpenCode's shared GUI modules:

```sh
# Development: uses upstream/opencode/.opencode as the config root.
bun run wicked/plugin/stage.ts

# Install for the current user (pass the OpenCode global config directory).
bun run wicked/plugin/stage.ts --config-dir "$HOME/.config/opencode"
```

On Windows, run from PowerShell:

```powershell
.\scripts\install-windows.ps1
```

The installer honors `OPENCODE_CONFIG_DIR`, then `XDG_CONFIG_HOME`, and otherwise uses OpenCode's `~/.config/opencode` default. It builds the bundles if needed, then copies the package to `plugins/wicked-code` and all bundled specialist agent profiles to `agents/wicked-code`. It does not modify the user's existing `opencode.json`, provider credentials, permissions, or policies. Restart OpenCode Desktop after installation; its sidecar discovers the server plugin and the desktop host loads its GUI bundle from that server.

Uninstall on Windows:

```powershell
.\scripts\uninstall-windows.ps1
```

The uninstaller removes only the two Wicked-owned directories and supports PowerShell's `-WhatIf`/confirmation behavior.

## Wicked Operator

The same GUI bundle contributes a **Wicked Operator** Settings page and a main-process setup. Its typed IPC contract supports workspace selection, bounded workspace file listing, user-selected file attachments, and command execution.

The command runner uses argument arrays with `shell: false`, resolves executables from system PATH outside the selected workspace, and enforces a reviewed command allowlist. Shell wrappers, inline interpreters, credential-bearing arguments, parent traversal, absolute paths outside the workspace, and destructive history/deletion commands are blocked. File writes, builds/tests, and network publishing require a per-command native approval dialog. Execution has a 15-minute timeout and 2 MiB combined output cap. Attachments are capped at 250 MiB each / 500 MiB per batch; archives are quarantined and never auto-extracted.

These controls are intentionally retained even when users choose less restrictive model response settings. The Operator does not bypass OpenCode tool permissions or workspace boundaries.

## Local llama.cpp inference

The Wicked Operator page lists verified GGUF files in the configured model directory and can start or stop a local `llama-server` process. Users choose a loopback port, context length, and GPU layer count (zero selects CPU offload). Launch arguments are validated and constructed as argv, never shell text; the process binds to `127.0.0.1`, shows its startup log, and must pass a local health check before being marked ready.

The installer currently does not bundle or fetch the llama.cpp executable. Install a compatible llama.cpp build separately and put `llama-server` on PATH. NVIDIA CUDA and AMD Vulkan/ROCm acceleration depend on that exact build and the installed driver; the GPU-layer control does not itself prove acceleration.

## Agent routing defaults

For the pinned OpenCode revision, the router uses these exact agent IDs:

| OpenCode agent ID | Wicked role |
| --- | --- |
| `build` | coder |
| `plan` | planner |
| `general` | orchestrator |
| `explore` | researcher |
| `reviewer` | reviewer |
| `debugger` | debugger |
| `tester` | tester |
| `documentation` | documentation |
| `game-developer` | game-developer |
| `roblox-luau` | roblox-luau |
| `fivem` | fivem |
| `game-security` | game-security |

The custom profiles are installed under `agents/wicked-code/` and declare stable IDs in their frontmatter. The router uses these defaults even when the plugin is auto-discovered without options. An explicit `agentRoles` plugin option can override or extend them; unknown or malformed mappings disable routing instead of being guessed.

## Model Hub and dispatch behavior

The server plugin registers a model-callable `wicked_operator` tool. It accepts an executable plus an argv array, validates project boundaries and command risk, then delegates through OpenCode's native bash tool so the normal permission checks still apply. The GUI also provides a native Electron workspace/file picker and a command panel with per-command confirmation.\n\nThe Model Hub can search Hugging Face's public model catalog for coding, Roblox, FiveM, and abliterated variants. Results are metadata-only and never auto-downloaded; the exact publisher, license, revision, quantization, and SHA-256 must be checked first.\n\nThe Model Hub can inspect public Hugging Face repositories for GGUF files and download only artifacts pinned to a 40-character repository revision, exact byte size, and SHA-256 LFS object ID. It resolves a signed HTTPS CDN URL immediately before download and restricts the final host to the Hugging Face download allowlist. Gated/private repositories and unverified files are rejected. Downloads are stored under the OpenCode config model directory and tracked in the install store; this does not yet provide a standalone llama.cpp inference runtime.

The Model Hub also includes a game-editor MCP catalog. Roblox Studio and Unreal/UEFN have separate quick-setup toggles; Unity uses the current official Unity CLI MCP workflow (`unity pipeline install`, then `unity mcp`) because Unity deprecated its older in-Editor Assistant MCP server. FiveM/RedM guidance is explicitly community/manual and is not auto-installed. The Unreal endpoint remains loopback-only because its documented MCP server has no authentication.

The GUI reads the authenticated server's provider inventory and sends assignments through the typed RPC contract. It also exposes separate Roblox Studio and Unreal Editor MCP lifecycle toggles; each toggle registers or disposes only its own MCP integration. The server plugin validates and persists assignments in OpenCode's plugin storage namespace; the GUI's local store is only a display cache. It also discovers Ollama and LM Studio models through fixed loopback endpoints and supports user-initiated Ollama pulls with progress events and RPC cancellation. LM Studio installation remains read-only until a documented API is integrated. No credentials are copied into plugin options or storage.

The pinned `experimental.model.resolve` hook can only switch models within the active provider. Cross-provider assignments are retained but will not route until a supported provider-switching integration exists. Capability support is not inferred. OpenCode's permission, approval, and workspace boundaries remain authoritative.

## GitHub and source-hosting connection

Wicked Model Hub includes a GitHub MCP connection toggle. It registers GitHub's official hosted remote endpoint, `https://api.githubcopilot.com/mcp/`, with OpenCode-managed OAuth. The plugin stores only whether the integration is enabled; OAuth credentials remain managed by the host. The available GitHub tools inherit the signed-in account's repository and organization permissions.

The GitHub MCP integration complements local Git. The Operator's Git command policy already permits reviewed status/diff/log/branch/stage/commit/fetch/pull/push operations. Network writes require a fresh native approval. Force-pushes and destructive history rewrites are blocked. A configured server is not proof that OAuth completed or that write tools were granted.

See [GitHub integration and source-hosting workflow](../../docs/developer/github-integration.md).

## DeepSeek API compatibility roadmap

The runtime now has a model-specific capability profile for `deepseek-flash` and `deepseek-v4-pro`, including protocol, tool-call, structured-output, thinking, and FIM gates. This is discovery metadata only; the DeepSeek provider, key setup, streaming adapters, web/file/voice tools, and citation UI are still planned. See [DeepSeek API integration blueprint](../../docs/ai/deepseek-integration.md).

## Validation and release gate

CI verifies the pinned upstream revision, runs Wicked unit tests, typechecks the GUI plugin against the pinned SDK, builds both bundles, stages them into OpenCode's supported config discovery layout, and calls the same `Host.resolve` entrypoint resolver used by OpenCode to load the server and GUI exports.

CI does not run a graphical Windows desktop session, contact local Ollama/LM Studio services, or validate real AMD/NVIDIA hardware. A desktop release still needs a Windows smoke test confirming the Settings page appears, assignments survive restart, and a mapped session selects the assigned model when compatible.


## Expanded developer skills and tool catalog

Wicked Code ships specialist profiles for full-stack web development, frontend/UI systems, FiveM NUI and Dear ImGui, desktop GUI engineering, Rust, Python, DNS/network diagnostics, passive OSINT, ISP troubleshooting, image creation/editing, video production, ASCII/ANSI art, browser testing, and creative-media pipelines. Profiles are installed as OpenCode agent definitions and mapped to the existing coder, researcher, or tester model role; users can still override those mappings and model assignments.

The curated tool catalog lives in `wicked/runtime/tool-catalog.ts` and currently covers browser testing (Playwright, Storybook, axe-core, Lighthouse), UI/desktop libraries (Dear ImGui, ImPlot, ImGuizmo, Tauri, Qt), DNS and ISP diagnostics (dig, nslookup, WHOIS/RDAP, MTR, traceroute, iperf3, Speedtest), passive OSINT (Subfinder, passive Amass, certificate-transparency and RDAP lookups), creative tools (GIMP, Krita, Inkscape, ComfyUI, ImageMagick, FFmpeg, Kdenlive, Blender), ASCII tooling (FIGlet, TOIlet, Chafa, viu), and Rust/Python quality tools (rustfmt, Clippy, cargo-nextest, cargo-audit, uv, Ruff, mypy, pytest).

The catalog is advisory metadata, not an installer. The Model Hub now has a **View platform setup plan** action for each tool. It generates project-local npm/uv/Cargo/rustup commands where reviewed, Homebrew inspect/install suggestions on macOS, Winget search-only guidance on Windows, and distribution-specific manual guidance on Linux rather than assuming every Linux host uses apt. Setup plans never execute commands; any install must go through the approved Operator workflow. The Model Hub also has a **Scan installed tools** action backed by `wicked/runtime/tool-detection.ts`, plus text search and category filters across the catalog. Detection checks PATH entries without executing discovered programs and reports available, missing, or manual verification. Compound commands such as `cargo fmt` are deliberately marked manual rather than treating the parent executable as proof that the subcommand is installed. Windows command aliases such as `tracert` are recognized. Detection does not claim versions or runtime compatibility. A future installer can offer explicit, version-pinned setup after trusted source and signature checks. Network and OSINT workflows are passive by default; active throughput tests and diagnostics must target systems the user owns or is authorized to test. Creative workflows preserve source files and respect model/media licenses.


## MCP server status visibility

The Wicked Model Hub queries the OpenCode MCP registry through the server RPC bridge and displays each registered server's live state (connected, pending, disabled, failed, or needs authentication), with bounded error details when available. This is the host's current connection state, not a claim that a server is authenticated or that all of its tools are authorized. OAuth and remote transport remain owned by OpenCode.


## Game development toolchains

Wicked Code includes specialist agents for Roblox Creator Studio, FiveM/RedM, Blender, GTA V asset workflows, and cross-engine game assets. The profiles cover Roblox Studio, Rojo, Wally, Foreman, StyLua, Selene, Lune, FXServer, txAdmin, QBCore, ESX, ox_lib, ox_inventory, ox_target, pma-voice, Blender, Sollumz, OpenIV, and CodeWalker.

The Roblox Studio and Unreal/UEFN MCP connection toggles are existing integrations. FiveM/RedM, Blender, OpenIV, CodeWalker, Sollumz, and most supporting CLI tools are currently specialist-agent workflows, not bundled applications or automatically installed plugins. Wicked Code must detect the local tool/version and verify a safe connection before marking any such integration ready. See [Game development integrations](../../docs/game-development-integrations.md) for the supported workflow and current status.
