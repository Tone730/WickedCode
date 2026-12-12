import { describe, expect, test } from "bun:test";
import { DEVELOPER_TOOL_CATALOG, findDeveloperTool, listDeveloperTools } from "./tool-catalog";

describe("developer tool catalog", () => {
  test("has unique stable IDs and useful install guidance", () => {
    const ids = DEVELOPER_TOOL_CATALOG.map((tool) => tool.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const tool of DEVELOPER_TOOL_CATALOG) {
      expect(tool.name.length).toBeGreaterThan(1);
      expect(tool.purpose.length).toBeGreaterThan(10);
      expect(tool.installHint.length).toBeGreaterThan(10);
    }
  });

  test("covers the requested development and creative categories", () => {
    for (const category of ["web", "frontend-ui", "nui-imgui", "desktop-gui", "dns", "osint", "isp", "image", "video", "ascii", "rust", "python"] as const) {
      expect(listDeveloperTools(category).length).toBeGreaterThan(0);
    }
  });

  test("marks reconnaissance tools as passive and throughput tests as authorized-target only", () => {
    expect(findDeveloperTool("subfinder")?.safeUse).toBe("passive");
    expect(findDeveloperTool("amass-passive")?.safeUse).toBe("passive");
    expect(findDeveloperTool("iperf3")?.safeUse).toBe("authorized-targets");
  });

  test("returns no result for unknown IDs", () => {
    expect(findDeveloperTool("not-a-tool")).toBeUndefined();
  });
});
