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
    for (const category of ["web", "frontend-ui", "nui-imgui", "desktop-gui", "dns", "osint", "isp", "image", "video", "ascii", "rust", "python"] as const) {
      expect(listDeveloperTools(category).length).toBeGreaterThan(0);
    }
  });

  test("marks reconnaissance tools as passive and throughput tests as authorized-target only", () => {
    expect(findDeveloperTool("subfinder")?.safeUse).toBe("passive");
    expect(findDeveloperTool("amass-passive")?.safeUse).toBe("passive");
    expect(findDeveloperTool("iperf3")?.safeUse).toBe("authorized-targets");
  });

  test("includes expanded web, UI, DNS, ISP, OSINT, and media tooling", () => {
    for (const id of ["xai-sdk-ts", "openhands-agent-sdk", "goose-agent", "aider", "ollama", "llama-cpp", "vllm", "sglang", "browser-use", "context7", "langfuse", "cypress", "deno", "biome", "tailwindcss", "radix-ui", "imnodes", "egui", "doggo", "kdig", "dnsx", "theharvester", "sherlock", "tcpdump", "tshark", "wireshark", "darktable", "exiftool", "obs", "handbrake", "ascii-image-converter", "boxes", "auto-editor", "yt-dlp", "whisper", "faster-whisper", "comfyui-video", "ltx-video", "wan-video", "stable-video-diffusion", "shotcut", "losslesscut", "audacity", "elevenlabs-mcp", "elevenlabs-tts", "elevenlabs-scribe", "elevenlabs-dubbing", "elevenlabs-music", "elevenlabs-sound-effects", "elevenlabs-voice-tools", "elevenlabs-image-video", "wicked-media-timeline", "wicked-media-export", "wicked-media-quality-check", "wicked-media-quality-report", "elevenlabs-studio", "wicked-media-project", "gifsicle", "gifski", "invokeai", "fooocus", "automatic1111", "realesrgan", "upscayl", "rembg"]) {
      expect(findDeveloperTool(id)).toBeDefined();
    }
    expect(findDeveloperTool("sherlock")?.safeUse).toBe("passive");
    expect(findDeveloperTool("tcpdump")?.safeUse).toBe("authorized-targets");
  });

  test("exposes a dedicated CLI list with ComfyUI, coding, API, and build tools", () => {\n    const cliTools = listCliDeveloperTools();\n    expect(cliTools.length).toBeGreaterThan(20);\n    expect(cliTools.every((tool) => tool.kind === "cli")).toBe(true);\n    for (const id of ["comfy-cli", "comfyui-skill-cli", "codex-cli", "gemini-cli", "qwen-code", "goose-cli", "openhands-cli", "git", "github-cli", "docker", "just", "ripgrep", "fd", "jq", "yq", "httpie", "hurl", "openapi-diff", "cargo-deny", "uvx", "ffprobe", "huggingface-cli"]) {\n      expect(findDeveloperTool(id)).toBeDefined();\n      expect(cliTools.some((tool) => tool.id === id)).toBe(true);\n    }\n    expect(findDeveloperTool("comfy-cli")?.command).toBe("comfy");\n    expect(findDeveloperTool("comfyui-skill-cli")?.command).toBe("comfyui-skill");\n  });\n\n  test("returns no result for unknown IDs", () => {
    expect(findDeveloperTool("not-a-tool")).toBeUndefined();
  });
});
