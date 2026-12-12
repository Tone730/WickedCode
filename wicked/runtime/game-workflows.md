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


## Game-specific model candidates\n- Roblox/Luau: [qodelabs/qode1](https://huggingface.co/qodelabs/qode1) is a Qwen2.5-Coder fine-tune with a listed Q4 GGUF around 4.68 GB; [preferedev/Roblox_Coder_gguf](https://huggingface.co/preferedev/Roblox_Coder_gguf) is a smaller Qwen3.5-4B fine-tune, but its model card has conflicting license statements and is flagged for review. A larger Luau-specific Qwen3-Coder 30B-A3B abliterated derivative exists, but its artifact size/quantization is not verified for 12 GB VRAM.\n- FiveM/RedM: [Kurror/fivem-qwen-coder](https://huggingface.co/Kurror/fivem-qwen-coder) lists a Q4 GGUF around 4.68 GB; [RegesCore 9B](https://huggingface.co/iBossonline/RegesCore-1.0-9B-GGUF) lists a Q4 artifact around 5.4 GB and targets game-server systems; [Rooja-GGUF](https://huggingface.co/mradermacher/Rooja-GGUF) is tagged for FiveM/QBcore but its quantization size must be checked. These are community models, not official Roblox/Cfx.re products; benchmark against private test projects and verify license metadata.\n- General abliterated coding: [Qwen2.5-Coder-7B-Abliterated GGUF](https://huggingface.co/nyan-ame/Qwen2.5-Coder-7B-Instruct-Abliterated-GGUF) lists Q4 around 4.68 GB; the 32B Q4 community version lists around 19.9 GB and is too large for a 12 GB GPU.\n\n## Editor-connected MCP integrations
- **Roblox Studio:** the official Studio MCP is built into Studio and exposes script read/edit/search, DataModel inspection, asset generation, Luau execution, playtesting, screenshots, and place management. Wicked Code can configure the official Windows/macOS local launcher after the user opts in. Studio must also have its MCP server enabled. See [Roblox Studio MCP](https://create.roblox.com/docs/studio/mcp).
- **Unreal Editor / UEFN:** Epic's official experimental MCP plugin exposes editor toolsets over a local HTTP endpoint, normally `http://127.0.0.1:8000/mcp`. Wicked Code can configure this loopback endpoint on a user-selected port. The plugin is experimental and the local endpoint has no authentication; never bind it to a network interface or expose the port. See [Unreal MCP](https://dev.epicgames.com/documentation/unreal-engine/unreal-mcp-in-unreal-editor) and [UEFN MCP](https://dev.epicgames.com/documentation/fortnite/uefn-model-context-protocol).
- **Unity:** Unity's official MCP bridge is included with its AI Assistant package for Unity 6+, uses a local relay executable, and requires approving the client inside Unity. It remains a manual connection until the user selects their installed relay path. See [Unity MCP setup](https://unity.com/blog/unity-ai-mcp-how-to-get-started).
- **FiveM / RedM:** community projects such as CFX Developer Tools and Lavender MCP provide resource scaffolding/native lookup and private FXServer diagnostics. They are not official Cfx.re tools; review source and permissions and connect only to a private server you administer. See [CFX Developer Tools](https://tmhsdigital.github.io/CFX-Developer-Tools/) and [Lavender MCP](https://forum.cfx.re/t/lavender-mcp-server-for-fivem-and-redm/5429583).
