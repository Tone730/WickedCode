import { describe, expect, test } from "bun:test";
import { DEVELOPER_TOOL_CATALOG, findDeveloperTool, listCliDeveloperTools, listDeveloperTools } from "./tool-catalog";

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
    for (const category of ["web", "frontend-ui", "nui-imgui", "desktop-gui", "dns", "osint", "isp", "image", "video", "ascii", "rust", "python", "models", "reverse-engineering"] as const) {
      expect(listDeveloperTools(category).length).toBeGreaterThan(0);
    }
  });

  test("marks reconnaissance tools as passive and throughput tests as authorized-target only", () => {
    expect(findDeveloperTool("subfinder")?.safeUse).toBe("passive");
    expect(findDeveloperTool("amass-passive")?.safeUse).toBe("passive");
    expect(findDeveloperTool("iperf3")?.safeUse).toBe("authorized-targets");
    expect(findDeveloperTool("asnmap")?.safeUse).toBe("passive");
    expect(findDeveloperTool("dnsrecon")?.safeUse).toBe("authorized-targets");
    expect(findDeveloperTool("nmap")?.safeUse).toBe("authorized-targets");
    expect(findDeveloperTool("opencode-infinity")?.safeUse).toBe("local");
  });

  test("includes expanded web, UI, DNS, ISP, OSINT, and media tooling", () => {
    for (const id of ["xai-sdk-ts", "openhands-agent-sdk", "goose-agent", "aider", "ollama", "llama-cpp", "vllm", "sglang", "browser-use", "context7", "github-mcp", "gitlab-mcp", "atlassian-mcp", "sentry-mcp", "playwright-mcp", "docker-mcp", "postgres-mcp", "sqlite-mcp", "fetch-mcp", "memory-mcp", "sequential-thinking-mcp", "deepseek-api", "mcp-inspector", "opencode-infinity", "puredns", "shuffledns", "massdns", "dnsrecon", "dnsgen", "dnstwist", "fierce", "spiderfoot", "recon-ng", "photon", "gau", "waybackurls", "pd-httpx", "naabu", "nmap", "nuclei", "asnmap", "pathping", "ethtool", "psping", "radare2", "x64dbg", "detect-it-easy", "qiling", "dynamorio", "qbdi", "kaitai-struct", "sysinternals-suite", "flare-floss", "flare-capa", "retdec", "revng", "goresym", "kaitai-compiler", "reaper", "spectral", "grpcurl", "buf", "postman-cli", "bruno-cli", "qdrant", "chroma", "lancedb", "langfuse", "venice-ai", "abliterator-api", "obliteratus", "rea-agents", "ghidra", "rizin", "cutter", "angr", "frida", "binwalk", "jadx", "apktool", "ilspy", "cypress", "deno", "biome", "tailwindcss", "radix-ui", "imnodes", "egui", "doggo", "kdig", "dnsx", "theharvester", "sherlock", "tcpdump", "tshark", "wireshark", "darktable", "exiftool", "obs", "handbrake", "ascii-image-converter", "boxes", "auto-editor", "yt-dlp", "whisper", "faster-whisper", "comfyui-video", "ltx-video", "wan-video", "stable-video-diffusion", "shotcut", "losslesscut", "audacity", "elevenlabs-mcp", "elevenlabs-tts", "elevenlabs-scribe", "elevenlabs-dubbing", "elevenlabs-music", "elevenlabs-sound-effects", "elevenlabs-voice-tools", "elevenlabs-image-video", "wicked-media-timeline", "wicked-media-export", "wicked-media-quality-check", "wicked-media-quality-report", "elevenlabs-studio", "wicked-media-project", "gifsicle", "gifski", "invokeai", "fooocus", "automatic1111", "realesrgan", "upscayl", "rembg"]) {
      expect(findDeveloperTool(id)).toBeDefined();
    }
    expect(findDeveloperTool("sherlock")?.safeUse).toBe("passive");
    expect(findDeveloperTool("tcpdump")?.safeUse).toBe("authorized-targets");
    expect(findDeveloperTool("rea-agents")?.safeUse).toBe("authorized-targets");
    expect(findDeveloperTool("frida")?.safeUse).toBe("authorized-targets");
    expect(findDeveloperTool("obliteratus")?.installHint).toContain("AGPL-3.0");
  });

  test("exposes a dedicated CLI list with ComfyUI, coding, API, and build tools", () => {
    const cliTools = listCliDeveloperTools();
    expect(cliTools.length).toBeGreaterThan(20);
    expect(cliTools.every((tool) => tool.kind === "cli")).toBe(true);
    for (const id of ["comfy-cli", "comfyui-skill-cli", "codex-cli", "gemini-cli", "qwen-code", "goose-cli", "openhands-cli", "rea-cli", "git", "github-cli", "gitlab-cli", "gitea-cli", "mcp-inspector", "spectral", "grpcurl", "buf", "postman-cli", "bruno-cli", "docker", "just", "ripgrep", "fd", "jq", "yq", "httpie", "hurl", "openapi-diff", "cargo-deny", "uvx", "ffprobe", "huggingface-cli"]) {
      expect(findDeveloperTool(id)).toBeDefined();
      expect(cliTools.some((tool) => tool.id === id)).toBe(true);
    }
    expect(findDeveloperTool("comfy-cli")?.command).toBe("comfy");
    expect(findDeveloperTool("comfy-cli")?.purpose).toContain("structured JSON");
    expect(findDeveloperTool("comfy-cli")?.installHint).toContain("Python 3.10+");
    expect(findDeveloperTool("comfy-cli")?.installHint).toContain("comfy setup");
    expect(findDeveloperTool("comfyui-skill-cli")?.command).toBe("comfyui-skill");
  });

  test("returns no result for unknown IDs", () => {
    expect(findDeveloperTool("not-a-tool")).toBeUndefined();
  });
});
