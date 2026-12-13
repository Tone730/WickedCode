import { describe, expect, test } from "bun:test";
import { BINARY_SCANNERS, createUnknownBinaryScannerStatuses, parseBinaryScannerVersion, resolveBinaryScanProfile } from "./binary-scanner-config";

describe("binary scanner configuration", () => {
  test("registers local scanner executables without claiming they are installed", () => {
    expect(BINARY_SCANNERS.map((scanner) => scanner.id)).toEqual(["yara-x", "capa", "detect-it-easy", "binwalk"]);
    expect(createUnknownBinaryScannerStatuses().every((status) => status.availability === "unknown")).toBe(true);
  });

  test("resolves the deep static profile to scanner definitions", () => {
    const result = resolveBinaryScanProfile("deep-static");
    expect(result.profile.requiresAnalystReview).toBe(true);
    expect(result.scanners.map((scanner) => scanner.id)).toEqual(["detect-it-easy", "yara-x", "capa"]);
    result.scanners[0].versionArgs.push("unexpected");
    expect(BINARY_SCANNERS[2].versionArgs).toEqual(["-v"]);
  });

  test("includes firmware-oriented Binwalk profile", () => {
    const result = resolveBinaryScanProfile("firmware-review");
    expect(result.profile.target).toBe("firmware");
    expect(result.scanners[0].id).toBe("binwalk");
  });

  test("parses a bounded first-line version banner", () => {
    expect(parseBinaryScannerVersion("capa 9.2.1\nmore details")).toBe("capa 9.2.1");
    expect(parseBinaryScannerVersion("  \n  ")).toBeUndefined();
    expect(parseBinaryScannerVersion("v".repeat(200))).toHaveLength(160);
  });

  test("rejects unknown profiles", () => {
    expect(() => resolveBinaryScanProfile("automatic" as never)).toThrow("Unknown binary scan profile");
  });
});
