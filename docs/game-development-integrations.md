# Game development integrations

Wicked Code's game-development workspace is designed around project-aware agents, editor connections, local toolchains, asset pipelines, and approval-gated deployment. The specialist profiles are available to the agent router. Wicked Operator now exposes a read-only game-toolchain scan using the shared developer-tool catalog; it checks trusted PATH entries for known CLI executables and checks standard Blender user add-on folders for Sollumz files. A Sollumz file match is reported as detected-but-unverified, not as enabled, compatible, trusted, or working. Other GUI applications remain manual verification. The scan never launches tools or installs software. This guide separates implemented connections from workflows that still require an external application or user-installed plugin.

## Roblox Creator Studio

**Agent profiles:** roblox-luau, roblox-studio, game-developer, game-security.

**Toolchain and ecosystem:**
- Roblox Studio / Creator Hub for place editing, Studio plugins, assets, animation, UI, and private playtests.
- Roblox Studio's supported local MCP connection for context and editor actions when enabled in Studio.
- Rojo for filesystem-to-DataModel sync.
- Wally for package dependencies.
- Foreman for reproducible tool versions.
- StyLua and Selene for formatting and linting.
- Lune for standalone Luau automation.
- Open Cloud APIs only through explicitly configured credentials and documented scopes.

**Safety:** use private places for testing. Publishing, asset uploads, group operations, and live experience changes require explicit user confirmation. Server-authoritative logic and RemoteEvent validation are mandatory.

## FiveM and RedM

**Agent profiles:** fivem, fivem-ecosystem, nui-imgui, gta-mod-tooling, game-security.

**Server and framework ecosystem:**
- FXServer artifacts and txAdmin for local/private server lifecycle and administration.
- QBCore, ESX, and standalone resource patterns.
- ox_lib, ox_inventory, ox_target, oxmysql, PolyZone, and pma-voice where their installed versions are confirmed.
- Lua, JavaScript/TypeScript, C#, NUI, SQL migrations, ACE permissions, OneSync, and resource dependency/start-order analysis.
- Resource packaging, configuration review, log analysis, and private-server smoke tests.

FiveM resource workflows are currently agent/tool-command driven. Wicked Code does not claim to ship a universal FiveM MCP server or automatically install framework resources. A future connector should be selected by the user's framework and server stack, with a separate connection state per server.

## GTA V asset and map modding

**Agent profiles:** gta-mod-tooling, blender-3d, game-asset-pipeline.

- **Blender** for modeling, UVs, materials, rigging, animation, collision, LODs, and scripted batch export.
- **Sollumz** for GTA V asset authoring/import/export workflows inside Blender.
- **CodeWalker** for supported GTA V map, archetype, drawable, collision, and asset inspection workflows.
- **OpenIV** for authorized archive inspection and packaging workflows.
- Common formats include YMAP, YTYP, YDR, YDD, YFT, YBN, and YTD.

OpenIV, CodeWalker, Blender, and Sollumz are external applications/addons. They are not bundled into the Wicked Code installer by this agent-profile change. Their versions, installation paths, license terms, and available command/API surfaces must be detected before automation is enabled. Never redistribute Rockstar or other proprietary game assets without permission.

## Blender and cross-engine assets

**Agent profiles:** blender-3d, game-asset-pipeline, media-pipeline.

- Blender Python automation, background rendering, geometry nodes, procedural modeling, materials, UVs, rigs, animation, cameras, and batch exports.
- Game-ready export profiles for Roblox, GTA V/FiveM, Unreal, and Unity.
- Texture conversion/optimization, mesh validation, collision/LOD generation, audio processing, thumbnails, and asset manifests.
- Optional supporting applications such as Krita, GIMP, Audacity, and FFmpeg when installed.

Blender automation must use the detected Blender version and explicit executable path. Community addons must be reviewed for source, compatibility, license, and permissions before installation or execution.

## Unreal and Unity

The existing Unreal/UEFN editor connection remains a loopback-only MCP integration. Unity workflows use the current Unity CLI/MCP approach documented by the installed Unity version. Both require local editor setup and user approval for project mutation or deployment.

## Connection and installation status

| Integration | Current status |
| --- | --- |
| Roblox Studio local MCP | Existing connection toggle plus live OpenCode MCP server status in Wicked Operator (`connected`, `pending`, `failed`, `needs_auth`, or not configured) |
| Unreal / UEFN local MCP | Existing loopback connection toggle |
| Roblox Luau / Rojo / Wally / Foreman toolchain | Specialist-agent guidance plus read-only PATH detection for CLI tools; version checks and setup automation remain follow-up work |
| FiveM / RedM / FXServer / txAdmin | Specialist-agent guidance plus read-only FXServer PATH detection; txAdmin and GUI/server paths require manual verification; no universal MCP connection yet |
| QBCore / ESX / ox ecosystem | Version-aware specialist workflows; resources remain user/project installed |
| Blender / Sollumz | Blender executable PATH detection plus read-only Sollumz file discovery in standard per-user Blender add-on/extension folders; presence is unverified and does not prove enabled/compatible; version-aware setup automation remains follow-up work |
| OpenIV / CodeWalker | Manual verification in the toolchain scan; external desktop tools, not bundled or auto-installed |
| Unreal / Unity | Existing editor workflow foundations; validate local versions and connections |

A catalog entry or agent profile is not proof that an external application is installed, connected, licensed, or working. Before a connector is marked connected, Wicked Code must verify the executable or endpoint, perform a safe read-only health check, and show the user which permissions it receives.

For Roblox Studio, the Operator panel distinguishes the saved connection toggle from the live MCP server state. Enabling the toggle only registers the official local launcher; it does not prove Studio has enabled its MCP server. Use **Check connection** to refresh the host-reported server state. A `pending` result means the launcher is configured but the server has not reported connected; `failed` and `needs_auth` remain visible rather than being presented as success.

## Integration principles

1. Prefer official editor APIs, documented CLI interfaces, and maintained MCP servers.
2. Keep each editor/server connection independent and show its status and version.
3. Never install community plugins or addons silently; show source, license, permissions, and version first.
4. Run commands with argument arrays, workspace confinement, timeouts, bounded output, and native approval for writes, installs, migrations, publishing, and server restarts.
5. Keep credentials in the host's secure credential store; never place tokens in project files, logs, or prompts.
6. Test on private projects/servers before deployment. Do not automate cheating, exploit execution, anti-cheat evasion, or unauthorized modification of third-party environments.



## FiveM manifest inspection

The runtime includes a conservative text-only inspector for `fxmanifest.lua` files. It checks for required `fx_version` and `game` directives, detects duplicates, reports missing client/server/shared script declarations, and warns about uncommon game target values. It strips Lua line and long comments before inspection and never evaluates Lua, resolves referenced file paths, executes resource scripts, or contacts FXServer.

This helper is a validation foundation, not a full Lua parser or server health check. Dynamic Lua expressions are intentionally not evaluated; manifests that build directives programmatically require manual review. Wicked Operator exposes an explicit inspection action that accepts a workspace-relative path, resolves symlinks before checking confinement, accepts only a regular file named `fxmanifest.lua`, and enforces a 1 MiB size limit. It returns diagnostics in the panel without editing files, executing Lua, resolving referenced assets, or restarting a server.

## Plugin and MCP projects reviewed for possible adapters

These are candidate projects, not dependencies bundled by Wicked Code. Each needs a version/license/security review and a host compatibility test before being offered as a one-click installer.

| Project | What it offers | Integration decision |
| --- | --- | --- |
| [Roblox/roblox-studio-agent-plugin](https://github.com/Roblox/roblox-studio-agent-plugin) | Roblox Corporation's official Studio agent plugin and setup/skill guidance; Studio's own MCP server provides live place tools | Use as the official workflow reference. Its published client list names ChatGPT desktop, Codex CLI, and Claude; OpenCode-specific plugin compatibility still needs an adapter test. |
| [djeada/blender-mcp-server](https://github.com/djeada/blender-mcp-server) | Blender MCP server with typed modeling, scene, animation, and asset workflows | Candidate for a local Blender connector after code, dependency, license, and Blender-version audit. |
| [scenario-labs/blender-plugin](https://github.com/scenario-labs/blender-plugin) | Blender extension with image/video/3D/PBR/audio generation and local MCP surface | Optional cloud creative integration only; requires Blender 5+, Scenario account/API access, internet, and usage credits. Not a keyless default. |
| [mkcrw/fivem-server-doctor-mcp](https://github.com/mkcrw/fivem-server-doctor-mcp) | Local FiveM/txAdmin config, resource-manifest, and log diagnostics; writes disabled by default | Strong read-only candidate for FiveM project diagnostics. Must keep configured root confinement and verify all proposed patches before enabling writes. |
| [SaxxSaxx/txadmin-mcp](https://github.com/SaxxSaxx/txadmin-mcp) | Community MCP client for txAdmin server/player/resource administration | Not enabled by default. It uses txAdmin's private web API and can expose high-impact administration; any future adapter must use a dedicated least-privilege account, read-only mode first, and separate explicit approval for every server-changing action. |

The archived [PatrykIti/blender-ai-mcp](https://github.com/PatrykIti/blender-ai-mcp) project was not selected because its own README states it is discontinued. OpenIV and CodeWalker currently have no verified maintained MCP adapter in this review; use their supported desktop workflows and local file tooling until a safe, maintained connector is identified.

Wicked Code should maintain a reviewed connector manifest with source repository, license, supported host, tested versions, permission scope, install method, health check, and last review date. Third-party MCP servers must run with the minimum required filesystem/network scope and must never receive credentials as command-line arguments or plain-text project configuration.


## Blender and Sollumz file discovery

The game-toolchain scan checks the current user's standard Blender preferences directories for version folders, then looks for Sollumz's add-on entry point in the legacy `scripts/addons` folder and the newer `extensions/user_default` folder. It reports the exact matching path as **Files found · unverified**. This is only a filesystem presence check: it does not import Python modules, start Blender, inspect add-on code, verify the Blender/Sollumz compatibility matrix, or prove that the add-on is enabled in the active Blender profile. Custom portable installs, custom extension repositories, and nonstandard paths may still require manual verification. No add-on is installed or enabled automatically.


## AI-assisted Blender asset creation (initial blockout stage)

Wicked Code now includes a bundled Blender Python blockout generator and an approval-gated job planner. The current supported asset classes are fictional non-functional weapon props, generic props, chain links, clothing/wearable blockouts, foliage, vehicle-part and accessory blockouts, and modular map grayboxes. The AI can also compose custom silhouettes from up to 256 allowlisted cube, cylinder, sphere, and torus components with bounded transforms and material slots, without executing arbitrary Python. The agent writes a small JSON spec in the workspace, then calls `createBlenderGameAssetJobPlan`; the RPC checks that the spec and output directory resolve inside the active workspace, checks the JSON metadata, and returns a command using the bundled generator. The plan does not execute Blender. The host's normal command approval must authorize execution.

The generator saves an editable `.blend`, generates first-pass smart UVs for mesh objects, fits and renders a preview PNG, records a geometry/UV report, and attempts FBX and GLB interchange exports. Smart UV projection is a starting point only; manual seam cleanup, texel-density matching, and atlas packing are not yet automated. Exporter failures are recorded in the manifest and do not erase the source scene. The current output is a procedural blockout, not finished game-ready content. UVs, high-quality topology, detailed textures, rigging/weights, animation, collision meshes, LODs, target-engine import, packaging, and in-game validation remain follow-up steps.

### Supported target profiles and limits

| Target | Current handoff | Required finishing step |
| --- | --- | --- |
| Roblox | FBX/GLB blockout | Import through Studio; verify scale, triangle/texture budgets, pivots, collision, avatar attachments, then private-place test |
| FiveM / GTA V | FBX/GLB + editable Blender source | Compatible Sollumz conversion and CodeWalker/OpenIV validation; create and test the resource on a private server |
| Rust | FBX/GLB interchange | Import/build through the correct Unity version and authorized project pipeline; test on a private server |
| Unity | FBX/GLB interchange | Project-specific materials, colliders, LODs, prefabs, and build validation |
| Unreal | FBX/GLB interchange | Engine-version import, materials, collision, sockets, LOD/Nanite validation |
| Generic | Editable .blend + interchange | User-defined engine profile and validation |

The first implementation is intentionally small and honest: it creates a scene blockout and a plan, not a finished asset marketplace package. No uploads, game publishing, archive replacement, or server deployment are automated.


## Game asset production roadmap

| Capability | Current state | Next production step |
| --- | --- | --- |
| Prompt-to-blockout | AI can prepare bounded JSON primitive compositions and Blender job plans | Add a guided asset brief with reference images, dimensions, scale, style, poly budget, and material palette |
| Blender scene generation | Bundled script creates editable scenes for supported asset classes and custom primitive compositions | Add richer geometry-node recipes, bevel/topology refinement, reusable modular kits, and scene iteration |
| Preview | Camera, lighting, and preview PNG are generated | Add turntable previews, multi-angle review, and automated visual QA |
| Materials and textures | Approval-gated ComfyUI PBR workflow batches, result-to-history matching, Blender Principled BSDF material application, and per-map color-space handling | Add output-byte download into the workspace, pixel/dimension/UV validation, AO shader mixing, material-slot targeting, and editor import checks |
| Game optimization | FBX/GLB interchange and an output manifest | Add polygon/texture budgets, pivots, LODs, collision meshes, naming checks, and target-specific scale rules |
| Roblox | Studio MCP connection status plus FBX/GLB handoff | Import into a private place, validate mesh/accessory limits, preview, and require confirmation for uploads/publishing |
| FiveM/GTA V | Sollumz discovery plus Blender interchange | Version-aware Sollumz conversion, CodeWalker validation, resource packaging, and private FXServer smoke tests |
| Rust | Dedicated Rust asset specialist and Unity interchange handoff | Confirm the authorized Unity/project pipeline, build target assets, and validate on a private modded server |
| Unity / Unreal | Engine target profiles and interchange handoff | Editor connection, version-aware import presets, automated validation, and project build checks |
| Clothing and animation | Basic clothing blockout | Production garment topology, UVs, avatar fitting, skeletons, weights, and animation validation |

The goal is a repeatable loop: describe the asset, create a draft, preview it, request revisions, optimize it for the target engine, import it into a private test project, and only then package or publish with approval. Each stage must report its own result; a successful Blender render is not proof of a successful game import.


### Target-aware export preflight

The asset manifest now includes a target review profile for Roblox, FiveM/GTA V, Rust, Unity, Unreal, or generic interchange. Each profile records the available interchange handoff formats, a scale policy that deliberately preserves the Blender source dimensions, and a checklist for the actual editor import and validation stage. FiveM's checklist includes Sollumz and CodeWalker; Roblox includes Studio import and private-place review; Rust includes the authorized Unity pipeline and private modded-server review. The profile is guidance only: it does not rescale geometry, create a native game package, upload assets, or prove the target editor accepted the export.

### Non-destructive LOD blockouts

The generator creates two separate copies per visual mesh in a `Wicked LOD Blockouts` collection. Each copy has a live Decimate modifier at a nominal 50% or 25% ratio; the source mesh is never modified and modifiers remain editable. LOD copies are hidden from rendering and excluded from the default FBX/GLB visual export, but remain in the saved Blender scene for review. Polygon reduction is topology-dependent and the ratios are targets, not guaranteed exact counts or platform-specific LOD budgets. Review silhouettes, normals, UVs, collision and transition distances in Blender and the target engine.

### Per-mesh geometry and material audit

The manifest includes a report for each generated visual mesh: vertex and polygon counts, material assignments, UV-map presence, dimensions, and basic review warnings. This helps the agent identify which pieces need topology reduction, UV repair, or material work before export. Counts are diagnostic only; each game's performance budgets and import settings still need validation in its editor.

### Collision proxy blockouts

The generator adds editable, non-rendering wireframe bounding-box helpers in a dedicated `Wicked Collision Proxies` collection. Each helper records its source mesh name and is reported in the geometry manifest. FBX/GLB visual exports intentionally exclude these helpers so they do not accidentally become visible game geometry. Artists must review and adapt collision shapes in the target editor; these coarse boxes are not final physics meshes or proof of engine collision compatibility.

### Multi-angle asset previews

The Blender generator renders a four-angle turntable set after the primary preview. These images are listed in the output manifest and job plan so the agent can inspect silhouettes from multiple sides before requesting revisions. This is a review aid, not a substitute for opening the editable scene or testing imports in the target game editor.

### Geometry preflight and preview framing

The Blender generator now frames its preview camera from the generated mesh bounds rather than relying on a fixed camera distance. Its manifest records mesh-object count, base vertex and polygon totals, world-space bounding dimensions, material names, UV-mapped mesh count, and review warnings. It flags missing UVs/material slots and high base polygon counts. This is a blockout preflight only: it does not evaluate final modifier topology, texture memory, collisions, LODs, engine import rules, or in-game performance.


### AI asset iteration loop

For each request, the asset specialist should:
1. Read the target project's scale, naming, and performance conventions and inspect the existing asset folder before generating.
2. Create a bounded JSON specification, using named asset types or an allowlisted custom primitive composition.
3. Prepare the workspace-confined Blender command plan and wait for native approval.
4. Inspect the preview PNG and geometry manifest; revise the spec when proportions, silhouette, or bounds are wrong.
5. Review generated smart UVs, create target-specific materials and texture maps, and optimize mesh topology.
6. Export interchange files, then import them into the actual target editor and run that editor's validation.
7. Record evidence separately for Blender generation, preview, UV review, export, engine import, and private in-game test.

Texture generation should reuse the user's installed ComfyUI workflow presets where appropriate. The agent must inspect the selected API-format workflow, required custom nodes and model choices, and expected image outputs before submitting. ComfyUI workflow submission remains approval-gated. A generated texture image is not automatically a valid UV-aligned PBR map; the agent must verify resolution, color space, UV alignment, channel meaning, and material assignment before calling it usable.


### ComfyUI PBR texture generation and Blender material application

The PBR workflow path now builds one map-specific API workflow from a user-supplied ComfyUI API template, runs a live node-catalog/schema/model preflight, and requires explicit approval before sequential submission. It stops on the first submission failure and reports any jobs already accepted. The result collector matches returned prompt IDs against ComfyUI history, distinguishes pending, failed, missing, and ambiguous outputs, and exposes only safe relative `/view` references for a single recognized output image. The local ComfyUI client can now download a selected output image from the loopback-only `/view` endpoint using the parsed filename/subfolder/type fields; it rejects traversal, non-output references, unsupported PBR extensions, non-image responses, empty files, and responses larger than 128 MiB. Downloads are streamed with redirect blocking, no-cache behavior, and a request timeout. The client returns bytes to the runtime; workspace persistence and image-semantic review remain separate explicit steps.

The Blender generator accepts optional `pbrMaterials` entries in the asset JSON spec. Each entry has a material `name`, optional exact `objectNames` mesh targets, a `textures` object with relative image paths, and optional `scalars` (`baseColor`, `metallic`, `roughness`). If a single material omits `objectNames`, it is assigned to all eligible visual meshes; multiple materials must name their target meshes explicitly. Collision proxies and LOD copies are excluded, unknown targets and overlapping assignments are rejected, and polygon material indices are set so the assigned material is actually used.

Texture paths are resolved relative to the spec file and must remain inside that directory; each image must exist, be non-empty, and be no larger than 128 MiB. Supported extensions are PNG, JPEG, TIFF, BMP, and EXR. Blender loads each image and validates dimensions (maximum 8192 pixels per side and 67,108,864 pixels total); all maps on one material must have matching dimensions. The generator assigns sRGB to base-color/emissive maps and Non-Color to normal/roughness/metallic/AO/height maps, connects the maps to Principled BSDF, combines normal and height through the bump node when both are present, and records dimensions and assignments in the asset manifest. AO is loaded and reported for review but is not automatically mixed into the shader.

A separate approval-gated workspace importer can now take one selected output reference, download its bytes through the loopback ComfyUI client, verify the file signature for PNG/JPEG/TIFF/BMP/EXR, and save it as a map-specific filename inside a selected workspace asset directory. It refuses traversal, symlinked destination directories, unsupported image formats, invalid signatures, and overwrites. The saved file is marked for review; signature checking is not a full image decode, and Blender remains responsible for validating that it can load the image and that its dimensions match the other maps.

The TypeScript handoff serializer converts an approved workspace material plan into the relative-path JSON structure consumed by the Blender generator, including optional mesh targets. Place the spec and referenced textures in the same asset directory tree before serialization. The planner does not verify file existence; the Blender runtime performs file and dimension checks when executed. This path has not yet been exercised against an installed Blender build in CI. It does not download ComfyUI output bytes, inspect visual semantics or UV alignment, or prove target-editor compatibility. Review generated images and the resulting material in Blender before export.

The reviewed-texture bridge now joins those stages: after the user confirms that each downloaded map has been visually reviewed and approves preparing a Blender handoff, the runtime converts the imported map paths into a target-aware Blender material plan and a generator-ready relative-path `pbrMaterials` entry. It preserves optional exact mesh targets and scalar defaults, assigns sRGB/Non-Color intent, and refuses duplicate maps or paths outside the selected workspace texture directory. It can merge that entry into an existing asset spec without dropping geometry settings, and rejects duplicate material names, overlapping mesh targets, or ambiguous multi-material assignments. This prepares the JSON handoff only; a separate explicit approval is still required to execute Blender, and Blender remains responsible for decoding images and checking matching dimensions.


The spec-writer step now persists the reviewed PBR handoff as a new workspace-relative Blender JSON asset spec. It preserves the existing geometry and scene fields, requires separate explicit approval plus a visual-review confirmation, creates parent folders without following symlinks, rejects unsafe paths, and uses exclusive file creation so an existing spec is never overwritten. The result is marked `saved-for-review`; it does not launch Blender. The user must inspect the saved JSON and approve the separate Blender execution step. CI exercises filesystem and approval behavior with temporary workspaces, but does not run an installed Blender GUI or import into Roblox Studio, CodeWalker/OpenIV, Rust, Unity, or Unreal.


### Approved ComfyUI PBR-to-Blender execution preflight

After a reviewed asset spec has been saved, the execution preflight can validate the JSON schema inputs, the asset kind/target, the workspace-relative spec and output paths, and every referenced PBR texture. Texture references must be relative to the spec directory, point to non-empty regular files inside the workspace, and stay within the 128 MiB per-image limit; symlinked image files and symlinked output-directory components are rejected. The preflight returns the exact Blender CLI arguments, expected output paths, and the texture files it checked. It does not spawn Blender. The desktop host must show that exact command and obtain a separate execution approval before invoking its managed process runner. Blender remains responsible for actual image decoding, image dimensions, color-space nodes, UV alignment, rendering, and export; target-editor import is still a separate manual validation step.


### Approval-gated Blender process dispatch

The runtime now includes a host-integration adapter that connects the validated ComfyUI PBR Blender execution plan to an injected desktop process runner. The adapter asks the host UI to display the exact executable, argument list, working directory, and expected outputs; it dispatches only after a second explicit approval. A declined or cancelled task never reaches the process runner. The runner contract requires argument-array execution with `shell: false`, a workspace working directory, and the task's abort signal. Non-zero Blender exits are reported as failures rather than successful asset generation.

This is an integration seam, not yet a claim that the Electron desktop UI is wired to the adapter. The host must still connect its native approval UI and managed process lifecycle to these callbacks, then validate a real Blender binary and resulting .blend / interchange files in a Windows environment.


The dispatch adapter also exposes `dispatchApprovedComfyUiPbrBlenderThroughOperatorHost`, which routes the validated Blender executable and argument array through the existing Operator `runCommand` host. This is the preferred desktop integration path: the established main-process handler remains responsible for command allowlisting, native per-command approval, managed process execution, cancellation, and captured output. Blender is already categorized as a build tool in the command policy, so it requires the host's explicit approval. The adapter treats declined approval, cancellation, and non-zero exits as non-success. The older callback-based adapter remains useful for isolated host integrations and tests.


### Blender PBR as a first-class Operator task step

The Operator task-plan executor accepts a dedicated `blender-pbr` operation. The Wicked Operator panel now has a reviewed-spec confirmation and a **Create executable Blender task** action. The main process verifies that the bundled generator exists under the installed Wicked Code plugin, validates workspace-relative paths through the asset job planner, and saves a one-step task plan containing only the reviewed spec path, output directory, and bundled generator path. The task store accepts and recovers this operation while clearing approval state after restart.

Starting the saved task first triggers a fresh task-level approval. Only after that approval does the executor run the PBR/spec preflight and pass the exact Blender argv through the existing Operator command handler, which performs its own command-policy check and native execution approval. The UI exposes Start and Cancel controls and refreshes the saved plan and action history when execution settles. A declined native approval pauses the task rather than marking it complete, and cancellation/non-zero process results are never reported as success.

After the managed Blender process exits with code 0, the dispatch adapter now verifies that the `.blend`, preview PNG, all four turntable previews, and manifest exist as non-empty regular files (not symlinks) before the task can be marked complete. FBX and GLB remain best-effort interchange exports because Blender exporter availability varies. The task runner and UI integration are covered by runtime tests, but a real installed Blender run, output inspection, and Roblox/FiveM/Rust/Unity/Unreal import validation remain outstanding. This task action expects the asset JSON spec to already exist in the selected workspace; it does not yet create or edit the spec automatically or submit a ComfyUI workflow.
