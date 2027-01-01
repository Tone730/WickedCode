import { describe, expect, test } from "bun:test";
import { createComfyUiClient, createComfyUiEndpoints, describeComfyUiOperations } from "./comfyui";

describe("ComfyUI local connection planning", () => {
  test("derives local API endpoints", () => {
    expect(createComfyUiEndpoints()).toEqual({
      origin: "http://127.0.0.1:8188", systemStats: "http://127.0.0.1:8188/system_stats",
      objectInfo: "http://127.0.0.1:8188/object_info", queue: "http://127.0.0.1:8188/queue",
      prompt: "http://127.0.0.1:8188/prompt", history: "http://127.0.0.1:8188/history",
      view: "http://127.0.0.1:8188/view", installedCustomNodes: "http://127.0.0.1:8188/customnode/installed",
    });
  });
  test("accepts loopback and rejects remote or malformed origins", () => {
    expect(createComfyUiEndpoints("http://localhost:8188/").origin).toBe("http://localhost:8188");
    expect(createComfyUiEndpoints("https://[::1]:9000").origin).toBe("https://[::1]:9000");
    for (const address of ["https://example.com", "http://192.168.1.10:8188", "http://user:pass@127.0.0.1:8188", "http://127.0.0.1:8188/api", "file:///tmp/comfy", "http://127.0.0.1:8188?token=secret"]) expect(() => createComfyUiEndpoints(address)).toThrow();
  });
  test("marks workflow submission as approval-gated", () => {
    const operations = describeComfyUiOperations(createComfyUiEndpoints());
    expect(operations.filter((operation) => operation.mutates).map((operation) => operation.id)).toEqual(["submit-workflow"]);
    expect(operations.find((operation) => operation.id === "installed-custom-nodes")).toMatchObject({ method: "GET", mutates: false });
    expect(operations.at(-1)).toMatchObject({ method: "POST", approvalRequired: true });
  });
});

describe("ComfyUI API client", () => {
  test("downloads a safe ComfyUI PBR output with a bounded binary response", async () => {
    let captured: { url: string; init?: RequestInit } | undefined;
    const bytes = new Uint8Array([137, 80, 78, 71]);
    const client = createComfyUiClient("http://localhost:8188", {
      fetcher: (async (input: RequestInfo | URL, init?: RequestInit) => {
        captured = { url: String(input), init };
        return new Response(bytes, { headers: { "content-type": "image/png", "content-length": String(bytes.length) } });
      }) as typeof fetch,
    });
    const result = await client.downloadImageOutput({ filename: "roughness.png", subfolder: "Wicked/steel", type: "output" });
    expect(result.filename).toBe("roughness.png");
    expect(result.subfolder).toBe("Wicked/steel");
    expect(result.contentType).toBe("image/png");
    expect([...result.bytes]).toEqual([...bytes]);
    expect(captured?.url).toBe("http://localhost:8188/view?filename=roughness.png&subfolder=Wicked%2Fsteel&type=output");
    expect(captured?.init?.redirect).toBe("error");
    expect(captured?.init?.cache).toBe("no-store");
    expect(captured?.init?.headers).toMatchObject({ Accept: "image/*, application/octet-stream" });
  });

  test("rejects unsafe ComfyUI output references before making a request", async () => {
    let called = false;
    const client = createComfyUiClient(undefined, {
      fetcher: (async () => { called = true; return new Response("x"); }) as typeof fetch,
    });
    await expect(client.downloadImageOutput({ filename: "../secret.png", subfolder: "", type: "output" })).rejects.toThrow(/safe output filename/);
    await expect(client.downloadImageOutput({ filename: "ok.png", subfolder: "../outside", type: "output" })).rejects.toThrow(/safe relative output path/);
    await expect(client.downloadImageOutput({ filename: "movie.mp4", subfolder: "", type: "output" })).rejects.toThrow(/supported PBR image/);
    await expect(client.downloadImageOutput({ filename: "input.png", subfolder: "", type: "input" as "output" })).rejects.toThrow(/safe output filename/);
    expect(called).toBe(false);
  });

  test("rejects non-image responses and images above the 128 MiB limit", async () => {
    const htmlClient = createComfyUiClient(undefined, {
      fetcher: (async () => new Response("<html/>", { headers: { "content-type": "text/html" } })) as typeof fetch,
    });
    await expect(htmlClient.downloadImageOutput({ filename: "base.png", subfolder: "", type: "output" })).rejects.toThrow(/not an image/);
    const largeClient = createComfyUiClient(undefined, {
      fetcher: (async () => new Response("x", { headers: { "content-type": "image/png", "content-length": String(129 * 1024 * 1024) } })) as typeof fetch,
    });
    await expect(largeClient.downloadImageOutput({ filename: "base.png", subfolder: "", type: "output" })).rejects.toThrow(/128 MiB/);
  });

  test("reads metadata from fixed local endpoints", async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const client = createComfyUiClient(undefined, { fetcher: (async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(input), init }); return Response.json({ status: "ok" });
    }) as typeof fetch });
    await expect(client.getSystemStats()).resolves.toEqual({ status: "ok" });
    await expect(client.getNodeCatalog()).resolves.toEqual({ status: "ok" });
    await expect(client.getQueue()).resolves.toEqual({ status: "ok" });
    await expect(client.getInstalledCustomNodes()).resolves.toEqual({ status: "ok" });
    expect(calls.map((call) => call.url)).toEqual(["http://127.0.0.1:8188/system_stats", "http://127.0.0.1:8188/object_info", "http://127.0.0.1:8188/queue", "http://127.0.0.1:8188/customnode/installed"]);
    expect(calls.every((call) => call.init?.redirect === "error")).toBe(true);
  });
  test("applies bounded no-cache request settings and a timeout signal to every API call", async () => {
    const requests: Array<{ url: string; init?: RequestInit }> = [];
    const client = createComfyUiClient("http://localhost:8188", {
      timeoutMs: 2_500,
      fetcher: (async (input: RequestInfo | URL, init?: RequestInit) => {
        requests.push({ url: String(input), init });
        return Response.json({ ok: true });
      }) as typeof fetch,
    });

    await client.getSystemStats();
    await client.getNodeCatalog();
    await client.getQueue();
    await client.getHistory("prompt-1");
    await client.getInstalledCustomNodes();

    expect(requests).toHaveLength(5);
    for (const request of requests) {
      expect(request.init?.redirect).toBe("error");
      expect(request.init?.cache).toBe("no-store");
      expect(request.init?.signal).toBeInstanceOf(AbortSignal);
      expect(request.init?.headers).toMatchObject({ Accept: "application/json" });
    }
  });

  test("aborts a stalled API request when the configured timeout expires", async () => {
    let observedSignal: AbortSignal | undefined;
    const client = createComfyUiClient("http://localhost:8188", {
      timeoutMs: 100,
      fetcher: (( _input: RequestInfo | URL, init?: RequestInit) => {
        observedSignal = init?.signal as AbortSignal | undefined;
        return new Promise<Response>((_resolve, reject) => {
          if (!observedSignal) return reject(new Error("missing abort signal"));
          const abort = () => reject(observedSignal?.reason ?? new Error("aborted"));
          if (observedSignal.aborted) abort();
          else observedSignal.addEventListener("abort", abort, { once: true });
        });
      }) as typeof fetch,
    });

    await expect(client.getQueue()).rejects.toBeDefined();
    expect(observedSignal?.aborted).toBe(true);
  });

  test("requires approval before workflow submission", async () => {
    let captured: { url: string; init?: RequestInit } | undefined;
    const client = createComfyUiClient(undefined, { fetcher: (async (input: RequestInfo | URL, init?: RequestInit) => {
      captured = { url: String(input), init }; return Response.json({ prompt_id: "job-123" });
    }) as typeof fetch });
    const workflow = { "1": { class_type: "CheckpointLoaderSimple", inputs: {} } };
    expect(() => client.submitWorkflow({ approved: false, workflow })).toThrow(/approval/);
    expect(captured).toBeUndefined();
    await expect(client.submitWorkflow({ approved: true, workflow, clientId: "wicked-code" })).resolves.toEqual({ prompt_id: "job-123" });
    expect(captured?.url).toBe("http://127.0.0.1:8188/prompt");
    expect(captured?.init?.method).toBe("POST");
    expect(JSON.parse(String(captured?.init?.body))).toEqual({ prompt: workflow, client_id: "wicked-code" });
  });
  test("bounds recent history requests", async () => {
    const urls: string[] = [];
    const client = createComfyUiClient(undefined, { fetcher: (async (input: RequestInfo | URL) => {
      urls.push(String(input)); return Response.json({});
    }) as typeof fetch });
    await client.getRecentHistory(12);
    expect(urls[0]).toBe("http://127.0.0.1:8188/history?max_items=12");
    expect(() => client.getRecentHistory(0)).toThrow(/history limit/);
    expect(() => client.getRecentHistory(101)).toThrow(/history limit/);
  });
  test("encodes history IDs and rejects malformed IDs", async () => {
    const urls: string[] = [];
    const client = createComfyUiClient(undefined, { fetcher: (async (input: RequestInfo | URL) => {
      urls.push(String(input)); return Response.json({});
    }) as typeof fetch });
    await client.getHistory("job/one");
    expect(urls[0]).toBe("http://127.0.0.1:8188/history/job%2Fone");
    expect(() => client.getHistory(" ")).toThrow(/prompt ID/);
  });
  test("rejects empty workflows and invalid timeout settings", async () => {
    expect(() => createComfyUiClient(undefined, { timeoutMs: 99 })).toThrow(/timeout/);
    const client = createComfyUiClient(undefined, { fetcher: (async () => Response.json({})) as typeof fetch });
    expect(() => client.submitWorkflow({ approved: true, workflow: {} })).toThrow(/non-empty/);
  });
  test("enforces workflow request limits using UTF-8 bytes", () => {
    const client = createComfyUiClient(undefined, {
      fetcher: (async () => Response.json({ prompt_id: "unused" })) as typeof fetch,
    });
    const workflow = {
      "1": { class_type: "SaveImage", inputs: { filename_prefix: "é".repeat(2_500_001) } },
    };
    expect(JSON.stringify(workflow).length).toBeLessThan(5_000_000);
    expect(() => client.submitWorkflow({ approved: true, workflow })).toThrow(/5 MB request limit/);
  });
  test("rejects oversized response bodies before JSON parsing", async () => {
    const client = createComfyUiClient(undefined, {
      fetcher: (async () => new Response("{}", { headers: { "content-length": String(26 * 1024 * 1024) } })) as typeof fetch,
    });
    await expect(client.getNodeCatalog()).rejects.toThrow(/25 MB response limit/);
  });
  test("cancels streamed responses that exceed the byte limit without a length header", async () => {
    let chunks = 0;
    let cancelled = false;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        chunks += 1;
        controller.enqueue(new Uint8Array(1024 * 1024));
      },
      cancel() { cancelled = true; },
    });
    const client = createComfyUiClient(undefined, {
      fetcher: (async () => new Response(body)) as typeof fetch,
    });
    await expect(client.getNodeCatalog()).rejects.toThrow(/25 MB response limit/);
    expect(chunks).toBeGreaterThanOrEqual(26);
    expect(chunks).toBeLessThanOrEqual(27);
    expect(cancelled).toBe(true);
  });
  test("reports HTTP and JSON errors", async () => {
    const httpClient = createComfyUiClient(undefined, { fetcher: (async () => new Response("no", { status: 503 })) as typeof fetch });
    await expect(httpClient.getQueue()).rejects.toThrow(/503/);
    const jsonClient = createComfyUiClient(undefined, { fetcher: (async () => new Response("not json")) as typeof fetch });
    await expect(jsonClient.getQueue()).rejects.toThrow(/invalid JSON/);
  });
});
