import { describe, expect, test } from "bun:test";
import { createComfyUiEndpoints, describeComfyUiOperations } from "./comfyui";

describe("ComfyUI local connection planning", () => {
  test("uses the local default and derives documented API paths", () => {
    expect(createComfyUiEndpoints()).toEqual({
      origin: "http://127.0.0.1:8188",
      systemStats: "http://127.0.0.1:8188/system_stats",
      objectInfo: "http://127.0.0.1:8188/object_info",
      queue: "http://127.0.0.1:8188/queue",
      prompt: "http://127.0.0.1:8188/prompt",
      history: "http://127.0.0.1:8188/history",
    });
  });

  test("accepts localhost, IPv4 loopback, and IPv6 loopback origins", () => {
    expect(createComfyUiEndpoints("http://localhost:8188/").origin).toBe("http://localhost:8188");
    expect(createComfyUiEndpoints("https://127.0.0.1:9000").origin).toBe("https://127.0.0.1:9000");
    expect(createComfyUiEndpoints("http://[::1]:8188").origin).toBe("http://[::1]:8188");
  });

  test("rejects remote hosts, credentials, paths, and non-http protocols", () => {
    for (const address of [
      "https://example.com",
      "http://192.168.1.10:8188",
      "http://user:pass@127.0.0.1:8188",
      "http://127.0.0.1:8188/api",
      "file:///tmp/comfy",
      "http://127.0.0.1:8188?token=secret",
    ]) {
      expect(() => createComfyUiEndpoints(address)).toThrow();
    }
  });

  test("marks workflow submission as mutating and approval-gated", () => {
    const operations = describeComfyUiOperations(createComfyUiEndpoints());
    expect(operations.filter((operation) => operation.mutates).map((operation) => operation.id))
      .toEqual(["submit-workflow"]);
    expect(operations.at(-1)).toMatchObject({ method: "POST", approvalRequired: true });
  });
});
