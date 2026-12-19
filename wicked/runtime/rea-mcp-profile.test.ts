import { describe, expect, test } from "bun:test";
import {
  createReaMcpLaunchSpec,
  parseNodeRuntimeVersion,
  REA_NODE_ENGINE_RANGE,
  REA_PACKAGE_SPEC,
  supportsReaNodeRuntime,
} from "./rea-mcp-profile";

describe("REA MCP launch profile", () => {
  test("pins the upstream package and documents its Node engine range", () => {
    expect(REA_PACKAGE_SPEC).toBe("rea-agents@7.1.0");
    expect(REA_NODE_ENGINE_RANGE).toBe("^22.23.4 || ^24.22.1 || >=26.12.1");
  });

  test("parses strict Node versions and rejects malformed input", () => {
    expect(parseNodeRuntimeVersion("v22.23.4")).toEqual({ major: 22, minor: 23, patch: 4 });
    expect(parseNodeRuntimeVersion("24.22.1")).toEqual({ major: 24, minor: 22, patch: 1 });
    expect(parseNodeRuntimeVersion("22.23")).toBeUndefined();
    expect(parseNodeRuntimeVersion("22.23.4-beta.1")).toBeUndefined();
    expect(supportsReaNodeRuntime("26.12.1-rc.1")).toBe(false);
    expect(parseNodeRuntimeVersion("not-node")).toBeUndefined();
  });

  test("accepts only versions in the declared engine range", () => {
    for (const version of ["22.23.4", "22.24.0", "24.22.1", "26.12.1", "27.0.0"]) {
      expect(supportsReaNodeRuntime(version)).toBe(true);
    }
    for (const version of ["20.0.0", "22.23.3", "23.0.0", "24.22.0", "26.12.0", "garbage"]) {
      expect(supportsReaNodeRuntime(version)).toBe(false);
    }
  });

  test("creates a shell-free pinned launch description for an absolute workspace", () => {
    expect(createReaMcpLaunchSpec("C:\\work\\project")).toEqual({
      command: "npx",
      args: ["--yes", "rea-agents@7.1.0", "mcp"],
      cwd: "C:\\work\\project",
    });
    expect(createReaMcpLaunchSpec("/work/project").args).toEqual(["--yes", "rea-agents@7.1.0", "mcp"]);
  });

  test("rejects relative, empty, and NUL-containing workspaces", () => {
    for (const path of ["", "relative/project", "/work/\\0project"]) {
      expect(() => createReaMcpLaunchSpec(path)).toThrow();
    }
  });
});
