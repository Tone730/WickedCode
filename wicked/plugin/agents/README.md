# Wicked Code agent profiles

These eight project/global agent files complement OpenCode's pinned built-ins:

| Agent ID | Wicked role | Purpose |
| --- | --- | --- |
| `build` | coder | OpenCode built-in coding agent |
| `plan` | planner | OpenCode built-in planning agent |
| `general` | orchestrator | OpenCode built-in multi-step subagent |
| `explore` | researcher | OpenCode built-in read-only exploration subagent |
| `reviewer` | reviewer | Review changes without editing |
| `debugger` | debugger | Trace failures and propose minimal fixes |
| `tester` | tester | Create/run focused tests without weakening assertions |
| `documentation` | documentation | Keep docs aligned with implemented behavior |
| `game-developer` | game-developer | Gameplay systems, engines, physics, AI, and tooling |
| `roblox-luau` | roblox-luau | Roblox Studio, Luau, Rojo, networking, and private-place tests |
| `fivem` | fivem | FiveM resources, NUI, ACE permissions, OneSync, and private-server workflows |
| `game-security` | game-security | Defensive anti-cheat design, telemetry, and authorized research |

The profile IDs are declared explicitly in Markdown frontmatter. OpenCode discovers them from the global or project `agents/` directory. The eight shipped profiles are staged under `agents/wicked-code/` to avoid overwriting similarly named user-owned files elsewhere. Their explicit `name` frontmatter preserves the stable IDs in the router map.

The server plugin defaults to these exact IDs for the pinned OpenCode revision. An explicit `agentRoles` option can override or extend the defaults. If OpenCode changes its built-in IDs in a future upstream update, update the mapping and its tests alongside the pin.
