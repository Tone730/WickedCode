export type GameDomain =
  | "roblox-luau"
  | "fivem"
  | "unity"
  | "unreal"
  | "godot"
  | "source-cs2"
  | "fortnite-uefn"
  | "sports"
  | "racing"
  | "shooter"
  | "multiplayer"
  | "anti-cheat-research";

export interface GameWorkflow {
  id: GameDomain;
  name: string;
  languages: string[];
  projectFiles: string[];
  tools: string[];
  tasks: string[];
  safeScope: string;
}

export const GAME_WORKFLOWS: readonly GameWorkflow[] = [
  {
    id: "roblox-luau",
    name: "Roblox Studio / Luau",
    languages: ["Luau", "TypeScript"],
    projectFiles: [".luau", ".lua", ".rbxl", ".rbxlx", ".rbxm", ".rbxmx", ".project.json"],
    tools: ["Roblox Studio", "Rojo", "Luau Language Server", "Selene", "StyLua", "Lune", "Roblox Studio MCP"],
    tasks: ["gameplay systems", "UI and HUD", "DataStore patterns", "NPCs and pathfinding", "physics", "network ownership", "Studio plugins", "private-place testing", "performance profiling"],
    safeScope: "Create and test experiences, Studio plugins, private-place tooling, and defensive validation. No executor injection, exploit scripts, or live-game cheating.",
  },
  {
    id: "fivem",
    name: "FiveM / Cfx.re",
    languages: ["Lua", "JavaScript", "TypeScript", "C#"],
    projectFiles: [".lua", ".js", ".ts", ".cs", ".fxmanifest.lua", ".ytyp", ".ymap", ".ytd", ".ydr", ".ydd", ".meta"],
    tools: ["FXServer", "txAdmin", "Cfx.re resources", "ox_lib", "oxmysql", "OneSync", "CodeWalker", "Blender"],
    tasks: ["resource scaffolding", "client/server events", "permissions and ACE", "database migrations", "NUI", "vehicle handling", "map and asset pipelines", "private-server test harnesses"],
    safeScope: "Develop authorized server resources, private-server scripts, maps, and assets. No unauthorized money/item exploits, bypasses, or disruption of public servers.",
  },
  {
    id: "unity",
    name: "Unity",
    languages: ["C#", "ShaderLab", "HLSL"],
    projectFiles: [".cs", ".unity", ".prefab", ".asset", ".shader", ".asmdef"],
    tools: ["Unity Editor", "Unity Test Framework", "Addressables", "ProBuilder", "Profiler"],
    tasks: ["gameplay code", "editor tooling", "shaders", "build automation", "profiling", "automated play-mode tests"],
    safeScope: "Build and test owned projects, editor extensions, and authorized mods.",
  },
  {
    id: "unreal",
    name: "Unreal Engine",
    languages: ["C++", "Blueprints", "HLSL"],
    projectFiles: [".uproject", ".uasset", ".umap", ".h", ".cpp", ".ini", ".uplugin"],
    tools: ["Unreal Editor", "UnrealBuildTool", "Automation Framework", "RenderDoc", "Blender"],
    tasks: ["gameplay systems", "Blueprint/C++ integration", "plugins", "materials", "builds", "profiling", "dedicated servers"],
    safeScope: "Develop owned projects, editor plugins, authorized mods, and test environments.",
  },
  {
    id: "godot",
    name: "Godot",
    languages: ["GDScript", "C#", "ShaderLanguage"],
    projectFiles: [".gd", ".tscn", ".tres", ".godot", ".gdshader"],
    tools: ["Godot Editor", "GUT", "Godot CLI", "Blender"],
    tasks: ["gameplay systems", "tools and editor plugins", "shaders", "headless tests", "export automation"],
    safeScope: "Build and test owned games and authorized add-ons.",
  },
  {
    id: "source-cs2",
    name: "Counter-Strike 2 / Source 2",
    languages: ["C++", "Squirrel", "Python"],
    projectFiles: [".vmap", ".vmdl", ".vmat", ".vpcf", ".kv3", ".vxml", ".cpp"],
    tools: ["Source 2 Workshop Tools", "Hammer", "VConsole", "Steam Workshop"],
    tasks: ["Workshop maps", "custom assets", "private-server plugins", "map validation", "replay and telemetry analysis", "server administration"],
    safeScope: "Create Workshop content, private-server plugins, and defensive server tooling. No aimbots, wallhacks, recoil automation, or anti-cheat evasion.",
  },
  {
    id: "fortnite-uefn",
    name: "Fortnite / UEFN",
    languages: ["Verse", "C++", "Blueprints"],
    projectFiles: [".verse", ".uasset", ".umap", ".device"],
    tools: ["Unreal Editor for Fortnite", "Verse", "UEFN"],
    tasks: ["Verse gameplay", "island mechanics", "devices", "UI", "playtesting", "performance checks"],
    safeScope: "Create and test UEFN islands and authorized experiences, not client cheats or competitive automation.",
  },
  {
    id: "sports",
    name: "Sports games",
    languages: ["C#", "C++", "Python"],
    projectFiles: [".cs", ".cpp", ".json", ".csv", ".fbx", ".blend"],
    tools: ["Unity", "Unreal", "Blender", "MotionBuilder", "Python analysis"],
    tasks: ["player controllers", "ball physics", "animation", "rosters for owned projects", "simulation", "telemetry", "AI opponents"],
    safeScope: "Develop owned sports simulations, analytics, accessibility, and authorized mod tools.",
  },
  {
    id: "racing",
    name: "Racing games",
    languages: ["C#", "C++", "Python"],
    projectFiles: [".cs", ".cpp", ".json", ".csv", ".fbx", ".blend"],
    tools: ["Unity", "Unreal", "Blender", "vehicle physics tools", "telemetry parsers"],
    tasks: ["vehicle dynamics", "tire models", "track tools", "telemetry", "AI drivers", "force-feedback prototypes"],
    safeScope: "Develop simulations, private test rigs, telemetry analysis, and authorized mods.",
  },
  {
    id: "shooter",
    name: "Shooter games",
    languages: ["C#", "C++", "Python"],
    projectFiles: [".cs", ".cpp", ".json", ".csv", ".fbx", ".blend"],
    tools: ["Unity", "Unreal", "Blender", "RenderDoc", "profilers"],
    tasks: ["weapon simulation in owned projects", "NPC AI", "level tools", "netcode tests", "replay analysis", "accessibility options"],
    safeScope: "Build owned game systems and defensive testing. No live-player aimbots, wallhacks, recoil cheats, or anti-cheat bypass.",
  },
  {
    id: "multiplayer",
    name: "Multiplayer and dedicated servers",
    languages: ["C#", "C++", "Go", "Rust", "TypeScript", "Python"],
    projectFiles: [".json", ".yaml", ".yml", ".proto", ".cs", ".cpp", ".go", ".rs", ".ts"],
    tools: ["Docker", "Wireshark", "Prometheus", "Grafana", "k6", "Playwright"],
    tasks: ["server authority", "load tests", "latency simulation", "matchmaking", "observability", "protocol fuzzing in owned test environments"],
    safeScope: "Test owned systems and authorized environments; avoid disrupting third-party services.",
  },
  {
    id: "anti-cheat-research",
    name: "Anti-cheat and game security research",
    languages: ["C++", "Rust", "Python", "C#"],
    projectFiles: [".cpp", ".h", ".rs", ".py", ".cs", ".json"],
    tools: ["Ghidra", "Frida", "WinDbg", "ProcMon", "Wireshark", "YARA"],
    tasks: ["threat modeling", "integrity validation", "replay detection", "server-side validation", "false-positive analysis", "controlled lab instrumentation"],
    safeScope: "Defensive analysis of owned software or explicitly authorized test targets; no stealth, evasion, credential theft, or live-game exploitation.",
  },
];

export function findGameWorkflow(id: string): GameWorkflow | undefined {
  return GAME_WORKFLOWS.find((workflow) => workflow.id === id);
}
