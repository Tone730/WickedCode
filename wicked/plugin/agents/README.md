# Wicked Code agent profiles

These 27 project/global agent files complement OpenCode's pinned built-ins:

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
| `web-development` | coder | Full-stack web apps, APIs, accessibility, and deployment |
| `frontend-ui` | coder | Design systems, responsive UI, and accessibility |
| `nui-imgui` | coder | FiveM NUI, Dear ImGui, ImPlot, and ImGuizmo |
| `gui-development` | coder | Cross-platform desktop and native GUI development |
| `rust-development` | coder | Cargo, async Rust, native libraries, and performance |
| `python-development` | coder | Python apps, APIs, automation, and data tooling |
| `dns-networking` | researcher | DNS records, delegation, DNSSEC, and diagnostics |
| `osint-research` | researcher | Passive public-source research and evidence reporting |
| `isp-diagnostics` | researcher | ISP routing, latency, throughput, and outage triage |
| `image-creation` | coder | Raster/vector editing and generative image pipelines |
| `video-production` | coder | FFmpeg, editing workflows, captions, and export |
| `ascii-art` | coder | ASCII/ANSI art, terminal banners, and text UIs |
| `web-tools` | tester | Playwright, Storybook, Lighthouse, and API testing |
| `media-pipeline` | coder | Blender, FFmpeg, and batch creative workflows |
| `short-form-video` | coder | Reviewable YouTube Shorts/TikTok clip selection, reframing, captions, and export |
| `ai-media-generation` | coder | Local image, animation, GIF, and video generation workflows, plus connected ElevenLabs creative models |
| `blender-3d` | coder | Blender modeling, geometry nodes, materials, rigging, animation, Python automation, and game-ready exports |
| `gta-mod-tooling` | coder | OpenIV, CodeWalker, Sollumz, GTA V asset formats, and authorized FiveM mod pipelines |
| `roblox-studio` | roblox-luau | Roblox Creator Studio production, Studio plugins, Rojo, Wally, Foreman, and Luau toolchains |
| `fivem-ecosystem` | fivem | FXServer, txAdmin, QBCore, ESX, ox_lib, inventory, targeting, voice, SQL, and NUI |
| `game-asset-pipeline` | coder | Cross-engine Blender, Roblox, FiveM, Unreal, Unity, texture, audio, and animation asset workflows |
| `wicked730-code` | coder | Wicked730 Qwen3-Coder derivative for coding and tool use |
| `wicked730-deep` | researcher | Wicked730 DeepSeek-R1 derivative for reasoning and research |
| `wicked730-vision` | researcher | Wicked730 Qwen2.5-VL derivative for screenshots and documents |

The profile IDs are declared explicitly in Markdown frontmatter. OpenCode discovers them from the global or project `agents/` directory. The 27 shipped profiles are staged under `agents/wicked-code/` to avoid overwriting similarly named user-owned files elsewhere. Their explicit `name` frontmatter preserves the stable IDs in the router map.

The server plugin defaults to these exact IDs for the pinned OpenCode revision. An explicit `agentRoles` option can override or extend the defaults. If OpenCode changes its built-in IDs in a future upstream update, update the mapping and its tests alongside the pin.
