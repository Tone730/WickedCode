import { describe, expect, test } from "bun:test";
import {
  diagnoseComfyUiExtensions,
  parseComfyUiExtensionManifest,
  parseComfyUiExtensionManifestCatalog,
  parseComfyUiManagerInstalledCatalog,
} from "./comfyui-extensions";

const required = parseComfyUiExtensionManifest({
  id: "example.nodes",
  name: "Example Nodes",
  version: "1.2.0",
  repository: "https://github.com/example/nodes",
  nodeClasses: ["ExampleSampler", "ExampleLoader"],
  pythonDependencies: ["numpy>=1.26", "Pillow"],
  restartRequired: true,
});

describe("ComfyUI explicit extension metadata", () => {
  test("parses and normalizes explicit extension metadata", () => {
    expect(required).toMatchObject({
      id: "example.nodes",
      version: "1.2.0",
      nodeClasses: ["ExampleSampler", "ExampleLoader"],
      pythonDependencies: ["numpy>=1.26", "Pillow"],
      restartRequired: true,
    });
  });

  test("detects installed, missing, and version mismatch only from explicit metadata", () => {
    const installed = [
      parseComfyUiExtensionManifest({ id: "example.nodes", name: "Example", version: "1.1.0", restartRequired: false }),
    ];
    const [diagnostic] = diagnoseComfyUiExtensions([required], installed, true);
    expect(diagnostic.state).toBe("version-mismatch");
    expect(diagnostic.restartRequired).toBe(false);
    expect(diagnostic.installedVersion).toBe("1.1.0");
    expect(diagnoseComfyUiExtensions([required], [], false)[0].state).toBe("unknown");
    expect(diagnoseComfyUiExtensions([required], [], true)[0].state).toBe("missing");
  });

  test("does not infer extension ownership or absence from node class names", () => {
    const noOwner = parseComfyUiExtensionManifest({ id: "opaque", name: "Opaque", nodeClasses: [] });
    const result = diagnoseComfyUiExtensions([noOwner], [], false)[0];
    expect(result.state).toBe("unknown");
    expect(result.notes.join(" ")).toMatch(/no node-to-extension ownership was inferred/);
    expect(result.notes.join(" ")).toMatch(/absence cannot be confirmed/);
  });

  test("rejects malformed manifests, duplicate IDs, unsafe repositories, and invalid restart flags", () => {
    expect(() => parseComfyUiExtensionManifest({ id: "../escape", name: "Bad" })).toThrow(/unsupported characters/);
    expect(() => parseComfyUiExtensionManifest({ id: "ok", name: "Bad", repository: "http://example.com" })).toThrow(/HTTPS/);
    expect(() => parseComfyUiExtensionManifest({ id: "ok", name: "Bad", restartRequired: "yes" })).toThrow(/boolean/);
    expect(() => parseComfyUiExtensionManifestCatalog(JSON.stringify([
      { id: "same", name: "One" }, { id: "SAME", name: "Two" },
    ]))).toThrow(/duplicate/);
    expect(() => parseComfyUiExtensionManifestCatalog("{")).toThrow(/valid JSON/);
  });

  test("bounds UTF-8 bytes, manifest count, node classes, and dependencies", () => {
    expect(() => parseComfyUiExtensionManifestCatalog("😀".repeat(70_000))).toThrow(/256 KB/);
    expect(() => parseComfyUiExtensionManifestCatalog(JSON.stringify(Array(2001).fill({ id: "x", name: "x" })))).toThrow(/2000/);
    expect(() => parseComfyUiExtensionManifest({ id: "x", name: "x", nodeClasses: Array(2001).fill("N") })).toThrow(/item limit/);
    expect(() => parseComfyUiExtensionManifest({ id: "x", name: "x", pythonDependencies: Array(501).fill("pkg") })).toThrow(/item limit/);
  });

  test("normalizes the ComfyUI-Manager installed inventory without inventing unavailable metadata", () => {
    const installed = parseComfyUiManagerInstalledCatalog({
      "example.nodes": { title: "Example Nodes", name: "example-nodes", version: "1.2.0", install_type: "git" },
      "another.nodes": { name: "another-nodes" },
    });
    expect(installed).toHaveLength(2);
    expect(installed[0]).toMatchObject({ id: "example.nodes", name: "Example Nodes", version: "1.2.0", nodeClasses: [], pythonDependencies: [] });
    expect(installed[1]).toMatchObject({ id: "another.nodes", name: "another-nodes" });
    expect(installed[1].version).toBeUndefined();
    expect(installed[1].restartRequired).toBeUndefined();
    expect(() => parseComfyUiManagerInstalledCatalog([])).toThrow(/object keyed/);
    expect(() => parseComfyUiManagerInstalledCatalog({ "bad/id": { name: "Bad" } })).toThrow(/invalid package key/);
  });

  test("treats missing version and restart metadata as unknown", () => {
    const installed = parseComfyUiExtensionManifest({ id: "example.nodes", name: "Example" });
    const result = diagnoseComfyUiExtensions([required], [installed])[0];
    expect(result.state).toBe("unknown");
    expect(result.restartRequired).toBe(true);
    expect(result.notes.join(" ")).toMatch(/version was not supplied/);
  });
});
