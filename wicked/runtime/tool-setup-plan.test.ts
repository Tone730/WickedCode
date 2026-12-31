import { describe, expect, test } from "bun:test";
import { createDeveloperToolSetupPlan } from "./tool-setup-plan";

describe("developer tool setup plans", () => {
  test("creates project-local dependency commands without shell strings", () => {
    const plan = createDeveloperToolSetupPlan("playwright", "win32");
    expect(plan).toMatchObject({ status: "supported", platform: "win32", approvalRequired: true });
    expect(plan.commands[0]).toMatchObject({ executable: "npm", args: ["install", "--save-dev", "@playwright/test"], phase: "install" });
    expect(plan.commands[0].args.join(" ")).not.toContain("&&");
  });

  test("offers inspection before supported system package installation", () => {
    const plan = createDeveloperToolSetupPlan("ffmpeg", "darwin");
    expect(plan.status).toBe("supported");
    expect(plan.commands.map((command) => command.phase)).toEqual(["inspect", "install"]);
    expect(plan.commands[0].executable).toBe("brew");
  });

  test("does not assume Debian package management for every Linux distribution", () => {
    const plan = createDeveloperToolSetupPlan("ffmpeg", "linux");
    expect(plan.status).toBe("manual");
    expect(plan.commands).toHaveLength(0);
    expect(plan.summary).toContain("apt, dnf, pacman");
  });

  test("does not guess Windows package IDs", () => {
    const plan = createDeveloperToolSetupPlan("ffmpeg", "win32");
    expect(plan.status).toBe("manual");
    expect(plan.commands).toHaveLength(1);
    expect(plan.commands[0]).toMatchObject({ executable: "winget", args: ["search", "ffmpeg"], phase: "inspect" });
  });

  test("falls back to manual guidance for unreviewed tools", () => {
    const plan = createDeveloperToolSetupPlan("dear-imgui", "linux");
    expect(plan.status).toBe("manual");
    expect(plan.commands).toHaveLength(0);
  });

  test("offers read-only version checks for Roblox and Luau CLI tools", () => {
    for (const toolId of ["rojo", "wally", "lune", "stylua", "selene", "luau-analyze"]) {
      const plan = createDeveloperToolSetupPlan(toolId, "win32");
      expect(plan).toMatchObject({ status: "supported", approvalRequired: true });
      expect(plan.commands).toHaveLength(1);
      expect(plan.commands[0].phase).toBe("inspect");
      expect(plan.commands[0].args).toEqual(["--version"]);
      expect(plan.commands[0].purpose.toLowerCase()).toContain("version");
      expect(plan.commands.some((command) => command.phase === "install")).toBe(false);
    }
  });

  test("offers Blender version inspection without guessing an installer", () => {
    const plan = createDeveloperToolSetupPlan("blender", "win32");
    expect(plan.status).toBe("supported");
    expect(plan.commands).toEqual([{
      executable: "blender",
      args: ["--version"],
      purpose: "Read the installed Blender version without changing the system or project.",
      phase: "inspect",
    }]);
  });

  test("keeps server administration applications on manual setup guidance", () => {
    for (const toolId of ["fxserver", "txadmin", "openiv", "codewalker", "sollumz", "roblox-studio"]) {
      const plan = createDeveloperToolSetupPlan(toolId, "win32");
      expect(plan.status).toBe("manual");
      expect(plan.commands).toHaveLength(0);
    }
  });

  test("rejects unknown tool IDs", () => {
    expect(() => createDeveloperToolSetupPlan("unknown-tool", "linux")).toThrow("Unknown developer tool");
  });

  test("sets up Comfy CLI only inside a project virtual environment", () => {
    const plan = createDeveloperToolSetupPlan("comfy-cli", "win32");
    expect(plan).toMatchObject({ status: "supported", platform: "win32", approvalRequired: true });
    expect(plan.commands[0]).toMatchObject({ executable: "python", args: ["--version"], phase: "inspect" });
    expect(plan.commands[1]).toMatchObject({ executable: "python", args: ["-m", "venv", ".venv"], phase: "install" });
    expect(plan.commands[2].executable).toBe(".venv\\Scripts\\python.exe");
    expect(plan.commands[3].args).toEqual(["-m", "pip", "install", "comfy-cli"]);
    expect(plan.summary).toContain("No global Python packages are changed");
  });

  test("uses a POSIX virtual-environment interpreter for Comfy CLI", () => {
    const plan = createDeveloperToolSetupPlan("comfy-cli", "linux");
    expect(plan.commands[2].executable).toBe(".venv/bin/python");
  });
});
