import { describe, expect, test } from "bun:test";
import { DEFAULT_AGENT_ROLES, resolveAgentRoles, resolveWickedWorkMode, WICKED_WORK_MODES } from "./agent-roles";

describe("default OpenCode agent role mapping", () => {
  test("maps pinned OpenCode built-ins and shipped Wicked profiles", () => {
    expect(resolveAgentRoles(undefined)).toEqual(DEFAULT_AGENT_ROLES);
    expect(DEFAULT_AGENT_ROLES).toMatchObject({
      build: "coder",
      plan: "planner",
      general: "orchestrator",
      explore: "researcher",
      reviewer: "reviewer",
      debugger: "debugger",
      tester: "tester",
      documentation: "documentation",
      "game-developer": "game-developer",
      "roblox-luau": "roblox-luau",
      fivem: "fivem",
      "game-security": "game-security",
      "web-development": "coder",
      "frontend-ui": "coder",
      "nui-imgui": "coder",
      "gui-development": "coder",
      "rust-development": "coder",
      "python-development": "coder",
      "dns-networking": "researcher",
      "osint-research": "researcher",
      "isp-diagnostics": "researcher",
      "image-creation": "coder",
      "video-production": "coder",
      "ascii-art": "coder",
      "web-tools": "tester",
      "media-pipeline": "coder",
      "short-form-video": "coder",
      "ai-media-generation": "coder",
      "blender-3d": "coder",
      "gta-mod-tooling": "coder",
      "roblox-studio": "roblox-luau",
      "fivem-ecosystem": "fivem",
      "game-asset-pipeline": "coder",
    });
  });

  test("allows explicit overrides while retaining other defaults", () => {
    expect(resolveAgentRoles({ agentRoles: { build: "orchestrator", "team/reviewer": "reviewer" } })).toMatchObject({
      build: "orchestrator",
      plan: "planner",
      "team/reviewer": "reviewer",
    });
  });

  test("rejects malformed mappings rather than guessing", () => {
    expect(resolveAgentRoles({ agentRoles: [] })).toBeUndefined();
    expect(resolveAgentRoles({ agentRoles: { build: "unknown" } })).toBeUndefined();
    expect(resolveAgentRoles({ agentRoles: { " ": "coder" } })).toBeUndefined();
  });
});


describe("Ollie-inspired work modes", () => {
  test("maps plan, build, and explore to explicit Wicked roles", () => {
    expect(WICKED_WORK_MODES.plan.role).toBe("planner");
    expect(WICKED_WORK_MODES.build.role).toBe("coder");
    expect(WICKED_WORK_MODES.explore.role).toBe("researcher");
  });

  test("keeps plan and explore read-only and build under native permissions", () => {
    expect(WICKED_WORK_MODES.plan.mutationPolicy).toBe("read-only");
    expect(WICKED_WORK_MODES.explore.mutationPolicy).toBe("read-only");
    expect(WICKED_WORK_MODES.build.mutationPolicy).toBe("native-permission-gated");
  });

  test("rejects unknown modes", () => {
    expect(resolveWickedWorkMode("plan")?.id).toBe("plan");
    expect(resolveWickedWorkMode("unrestricted")).toBeUndefined();
    expect(resolveWickedWorkMode(null)).toBeUndefined();
  });
});
