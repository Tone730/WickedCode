import { describe, expect, test } from "bun:test"
import { probeHardware, type CommandResult } from "./probe"

const success = (stdout: string): CommandResult => ({ status: 0, stdout, stderr: "" })
const missing = (): CommandResult => ({ status: null, stdout: "", stderr: "", error: "not found" })

describe("probeHardware", () => {
  test("identifies NVIDIA and parses VRAM without claiming CUDA initialized", async () => {
    const report = await probeHardware({
      platform: "win32",
      totalMemoryBytes: 16 * 1024 ** 3,
      runner: (command) =>
        command === "nvidia-smi"
          ? success("NVIDIA GeForce RTX 4070, 12288 MiB, 555.12")
          : missing(),
    })
    expect(report.gpuName).toBe("NVIDIA GeForce RTX 4070")
    expect(report.snapshot.gpu?.vendor).toBe("nvidia")
    expect(report.snapshot.gpu?.memoryGiB).toBe(12)
    expect(report.backendCandidates).toContain("cuda")
    expect(report.snapshot.availableBackends).toEqual(["cpu"])
  })

  test("detects AMD through AMD management tooling", async () => {
    const report = await probeHardware({
      platform: "win32",
      totalMemoryBytes: 16 * 1024 ** 3,
      runner: (command) =>
        command === "amd-smi" ? success("GPU Name: AMD Radeon RX 7900 XTX") : missing(),
    })
    expect(report.snapshot.gpu?.vendor).toBe("amd")
    expect(report.backendCandidates).toContain("rocm")
    expect(report.snapshot.availableBackends).toEqual(["cpu"])
  })

  test("parses AMD VRAM from AMD SMI output without treating used memory as total", async () => {
    const report = await probeHardware({
      platform: "win32",
      totalMemoryBytes: 16 * 1024 ** 3,
      runner: (command, args) => {
        if (command === "amd-smi") return success("GPU Name: AMD Radeon RX 7900 XTX\\nVRAM: 24576 MB");
        return missing();
      },
    });
    expect(report.snapshot.gpu?.vendor).toBe("amd");
    expect(report.snapshot.gpu?.name).toBe("AMD Radeon RX 7900 XTX");
    expect(report.snapshot.gpu?.memoryGiB).toBe(24);
  });

  test("parses AMD VRAM total reported in bytes by ROCm SMI", async () => {
    const report = await probeHardware({
      platform: "linux",
      totalMemoryBytes: 16 * 1024 ** 3,
      runner: (command, args) => {
        if (command === "rocm-smi" && args[0] === "--showproductname") return success("Card Series: AMD Radeon RX 7900 XT");
        if (command === "rocm-smi" && args[0] === "--showmeminfo") return success("VRAM Total Memory (B): 25769803776\\nVRAM Total Used Memory (B): 1073741824");
        return missing();
      },
    });
    expect(report.snapshot.gpu?.vendor).toBe("amd");
    expect(report.snapshot.gpu?.memoryGiB).toBe(24);
  });

  test("discovers llama.cpp only through its fixed loopback OpenAI-compatible endpoint", async () => {
    const urls: string[] = [];
    const report = await probeHardware({
      platform: "linux",
      totalMemoryBytes: 16 * 1024 ** 3,
      runner: () => missing(),
      fetcher: async (url) => {
        urls.push(url);
        return new Response("{}", { status: url === "http://127.0.0.1:8080/v1/models" ? 200 : 503 });
      },
    });
    expect(urls).toContain("http://127.0.0.1:8080/v1/models");
    expect(report.snapshot.localServers).toContain("llamacpp");
    expect(report.snapshot.availableBackends).toEqual(["cpu"]);
  });

  test("does not invent a GPU when probes fail", async () => {
    const report = await probeHardware({
      platform: "linux",
      totalMemoryBytes: 8 * 1024 ** 3,
      runner: () => missing(),
    })
    expect(report.snapshot.gpu).toBeUndefined()
    expect(report.snapshot.systemMemoryGiB).toBe(8)
    expect(report.snapshot.availableBackends).toEqual(["cpu"])
  })
})


describe("additional local inference server probes", () => {
  test("detects vLLM, Jan and KoboldCpp independently on loopback", async () => {
    const urls: string[] = [];
    const report = await probeHardware({
      platform: "linux",
      totalMemoryBytes: 16 * 1024 ** 3,
      runner: () => missing(),
      fetcher: async (url) => {
        urls.push(url);
        return new Response("{}", {
          status: [
            "http://127.0.0.1:8000/v1/models",
            "http://127.0.0.1:1337/v1/models",
            "http://127.0.0.1:5001/v1/models",
          ].includes(url) ? 200 : 503,
        });
      },
    });
    expect(report.snapshot.localServers).toEqual(["vllm", "jan", "koboldcpp"]);
    expect(urls).toContain("http://127.0.0.1:8000/v1/models");
    expect(urls).toContain("http://127.0.0.1:1337/v1/models");
    expect(urls).toContain("http://127.0.0.1:5001/v1/models");
  });

  test("probes configured llama.cpp and LocalAI ports independently", async () => {
    const urls: string[] = [];
    const report = await probeHardware({
      platform: "linux",
      totalMemoryBytes: 16 * 1024 ** 3,
      llamacppPort: 8081,
      localaiPort: 9090,
      runner: () => missing(),
      fetcher: async (url) => {
        urls.push(url);
        return new Response("ok", {
          status: url === "http://127.0.0.1:8081/v1/models" || url === "http://127.0.0.1:9090/readyz" ? 200 : 503,
        });
      },
    });
    expect(report.snapshot.localServers).toContain("llamacpp");
    expect(report.snapshot.localServers).toContain("localai");
    expect(urls).toContain("http://127.0.0.1:8081/v1/models");
    expect(urls).toContain("http://127.0.0.1:9090/readyz");
  });

  test("ignores invalid custom ports and falls back to safe defaults", async () => {
    const urls: string[] = [];
    await probeHardware({
      platform: "linux",
      llamacppPort: 80,
      localaiPort: 70000,
      runner: () => missing(),
      fetcher: async (url) => {
        urls.push(url);
        return new Response("no", { status: 503 });
      },
    });
    expect(urls).toContain("http://127.0.0.1:8080/v1/models");
    expect(urls).not.toContain("http://127.0.0.1:80/v1/models");
    expect(urls).not.toContain("http://127.0.0.1:70000/readyz");
  });

});

describe("LocalAI runtime probe", () => {
  test("uses the LocalAI readiness endpoint to distinguish it from llama.cpp on the shared default port", async () => {
    const urls: string[] = [];
    const report = await probeHardware({
      platform: "linux",
      totalMemoryBytes: 16 * 1024 ** 3,
      runner: () => missing(),
      fetcher: async (url) => {
        urls.push(url);
        return new Response("ready", { status: url === "http://127.0.0.1:8080/readyz" ? 200 : 503 });
      },
    });
    expect(report.snapshot.localServers).toEqual(["localai"]);
    expect(urls).toContain("http://127.0.0.1:8080/readyz");
  });
});
