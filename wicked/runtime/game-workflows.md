# Game development toolchain references

These are project-development and authorized testing integrations, not cheat injectors.

## Roblox / Luau
- Roblox Studio and its official Studio MCP integration can connect a coding agent to the active Studio session. Roblox recommends external editors, Rojo, Luau Language Server, and Selene for script workflows.
- Rojo synchronizes filesystem projects with Studio; StyLua formats Luau; Lune runs Luau scripts for build and automation tasks.
- Sources: [Roblox developer onboarding](https://create.roblox.com/docs/onboarding/developers), [Roblox external tools](https://create.roblox.com/docs/projects/external-tools), [Luau](https://github.com/luau-lang/luau).

## FiveM
- Use the official Cfx.re server/resource workflow, fxmanifest, txAdmin, ACE permissions, and documented server APIs.
- Common project dependencies such as ox_lib and oxmysql must be pinned and license-reviewed per project.
- No public-server exploit or anti-cheat bypass functionality is included.

## CS2 / Source 2 and Fortnite / UEFN
- Support Workshop maps, authorized private-server plugins, Source 2 assets, Verse, UEFN islands, and testing pipelines.
- Do not automate aim, recoil, wall visibility, game memory writes, anti-cheat evasion, or unauthorized injection.

## Unity, Unreal, Godot, racing, and sports
- Detect engine project markers, use native build/test tools, parse logs, run project tests, and help create owned mods, plugins, simulations, telemetry, and accessibility features.
- Keep game-specific dependencies and SDKs opt-in and version-pinned.
