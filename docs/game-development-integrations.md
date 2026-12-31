# Game development integrations

Wicked Code's game-development workspace is designed around project-aware agents, editor connections, local toolchains, asset pipelines, and approval-gated deployment. The specialist profiles are available to the agent router; this guide separates implemented connections from workflows that still require an external application or user-installed plugin.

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
| Roblox Studio local MCP | Existing connection toggle in Wicked Operator |
| Unreal / UEFN local MCP | Existing loopback connection toggle |
| Roblox Luau / Rojo / Wally / Foreman toolchain | Specialist-agent guidance; local tool detection/setup automation is a follow-up |
| FiveM / RedM / FXServer / txAdmin | Specialist-agent guidance and guarded command workflows; no universal MCP connection yet |
| QBCore / ESX / ox ecosystem | Version-aware specialist workflows; resources remain user/project installed |
| Blender / Sollumz | Specialist-agent guidance; external app/addon detection and setup automation are follow-up work |
| OpenIV / CodeWalker | Specialist-agent guidance; external desktop tools, not bundled or auto-installed |
| Unreal / Unity | Existing editor workflow foundations; validate local versions and connections |

A catalog entry or agent profile is not proof that an external application is installed, connected, licensed, or working. Before a connector is marked connected, Wicked Code must verify the executable or endpoint, perform a safe read-only health check, and show the user which permissions it receives.

## Integration principles

1. Prefer official editor APIs, documented CLI interfaces, and maintained MCP servers.
2. Keep each editor/server connection independent and show its status and version.
3. Never install community plugins or addons silently; show source, license, permissions, and version first.
4. Run commands with argument arrays, workspace confinement, timeouts, bounded output, and native approval for writes, installs, migrations, publishing, and server restarts.
5. Keep credentials in the host's secure credential store; never place tokens in project files, logs, or prompts.
6. Test on private projects/servers before deployment. Do not automate cheating, exploit execution, anti-cheat evasion, or unauthorized modification of third-party environments.
