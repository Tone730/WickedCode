export type GameMcpId = "roblox-studio" | "unreal-uefn" | "unity-editor" | "fivem-private-server";

export interface GameMcpIntegration {
  id: GameMcpId;
  name: string;
  publisher: "official" | "community";
  transport: "stdio" | "streamable-http" | "manual";
  platforms: string[];
  capabilities: string[];
  setup: string[];
  security: string[];
  autoConfigure: boolean;
}

export const GAME_MCP_CATALOG: readonly GameMcpIntegration[] = [
  {
    id: "roblox-studio",
    name: "Roblox Studio MCP",
    publisher: "official",
    transport: "stdio",
    platforms: ["Windows", "macOS"],
    capabilities: ["Luau script read/edit/search", "DataModel inspection", "asset generation and insertion", "playtest control", "Studio screenshots", "console output", "place management"],
    setup: ["Install/update Roblox Studio.", "In Studio Assistant > Manage MCP Servers, enable Studio as MCP server.", "Connect Wicked Code using the built-in Roblox Studio toggle.", "Verify the green connected-client indicator in Studio."],
    security: ["Studio can access places the signed-in account can open, not only the currently open place.", "Open Cloud scopes and upload folders remain controlled by Studio's per-game MCP permissions.", "Never enable high-impact publishing, monetization, player-ban, or secret scopes unless required."],
    autoConfigure: true,
  },
  {
    id: "unreal-uefn",
    name: "Unreal Editor / UEFN MCP",
    publisher: "official",
    transport: "streamable-http",
    platforms: ["Windows", "macOS", "Linux"],
    capabilities: ["actor and scene editing", "Blueprint and Verse workflows", "materials and assets", "play-session control", "profiling and automation tests"],
    setup: ["Enable Unreal MCP and the required Toolset Registry/toolset plugins in the editor.", "Keep the server bound to 127.0.0.1.", "Enable Auto Start or start ModelContextProtocol.StartServer.", "Connect Wicked Code to the local /mcp endpoint and verify the configured port."],
    security: ["The documented server is experimental and has no authentication layer.", "Never expose the listener beyond loopback or forward its port to a network.", "Review editor actions before saving or publishing project changes."],
    autoConfigure: true,
  },
  {
    id: "unity-editor",
    name: "Unity CLI MCP",
    publisher: "official",
    transport: "stdio",
    platforms: ["windows", "macos", "linux"],
    capabilities: ["editor state", "scene and asset inspection", "editor commands", "builds", "tests"],
    autoConfigure: false,
    setup: [
      "Install the official Unity CLI and authenticate as required by Unity.",
      "Run `unity pipeline install` to install the Unity Pipeline package.",
      "Use the Unity CLI's `unity mcp` mode as a local stdio server; follow Unity's current CLI reference for project-path options and client configuration.",
      "Use Unity 6.0 LTS or later when driving a running Editor through the Pipeline package.",
    ],
    security: [
      "The CLI MCP server is local and accepts connections on localhost only.",
      "Unity has deprecated the MCP server bundled in the in-Editor AI Assistant package; use the Unity CLI replacement.",
      "Review editor commands and build/test operations before approval.",
    ],
  },
  {
    id: "fivem-private-server",
    name: "FiveM / RedM development MCP options",
    publisher: "community",
    transport: "manual",
    platforms: ["Windows", "Linux"],
    capabilities: ["resource scaffolding", "native/event lookup", "private FXServer console and resource diagnostics", "controlled Lua/JavaScript development"],
    setup: ["Review the CFX Developer Tools and Lavender MCP project source and license.", "Install only into a private FXServer/RedM test environment.", "Configure the MCP server command manually after reviewing every tool and permission."],
    security: ["Community projects are not official Cfx.re products and require independent code review.", "Some server-control tools can restart resources or execute code on server/client; never connect them to a public server you do not administer."],
    autoConfigure: false,
  },
];

export function getGameMcpIntegration(id: GameMcpId): GameMcpIntegration | undefined {
  return GAME_MCP_CATALOG.find((integration) => integration.id === id);
}
