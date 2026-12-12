# OpenCode upstream audit

Audit date: 2026-12-12

## Upstream inspected

- Repository: https://github.com/anomalyco/opencode
- Branch inspected: `dev`
- Commit inspected: `07a1a43eb8454276548cb488ce31b852154319b6`
- Package version reported by upstream root manifest: `2.5.1`
- Package manager: Bun `1.4.4`
- License file: MIT License (retain the required copyright and permission notice in redistributed copies/substantial portions).

This is a source-tree inspection, not a local checkout, build, or runtime test. The upstream commit must be pinned and reviewed again immediately before import.

## Reusable foundations confirmed

### Application and desktop
- Upstream has a monorepo with `packages/app` and `packages/desktop`.
- Root scripts include `dev:desktop`, `dev:web`, `lint`, `typecheck`, and `check`.
- Desktop packaging configuration exists in `packages/desktop/electron-builder.config.ts`.
- Upstream README lists a Windows x64 desktop installer.
- The app has extensive component and end-to-end tests, including model-picker and Windows-related coverage.

### Provider ecosystem
The upstream AI package already includes provider adapters and related modules for many vendors, including Anthropic, OpenAI, OpenAI-compatible APIs, DeepSeek, Google/Gemini, Google Vertex, Amazon Bedrock, Azure, Groq, Mistral, OpenRouter, Together AI, Fireworks, Cerebras, Cohere, DeepInfra, Meta, MiniMax, Moonshot, xAI, and Z.AI.

**Decision:** do not rebuild a parallel provider registry. Import and extend the upstream provider/catalog layer. Add a local-runtime adapter and capability metadata only where upstream support is missing or insufficient.

### Desktop and local inference gap to validate
The source-tree listing confirms a desktop package and Windows x64 packaging, but this audit has not yet verified:
- Windows ARM64 packaging.
- AMD GPU acceleration on Windows.
- NVIDIA CUDA runtime bundling/selection.
- llama.cpp GGUF lifecycle, downloads, checksums, and model discovery.
- Reliable VRAM/RAM estimation and safe automatic offload.

These remain Wicked Code integration tasks, not existing capabilities to claim.

## Integration plan

1. Pin the inspected upstream commit and preserve its MIT notices.
2. Import upstream source without copying unrelated applications or their branding.
3. Establish a reproducible Windows x64 build before adding model-runtime changes.
4. Implement a provider-neutral local inference adapter and model capability metadata.
5. Add backend detection: NVIDIA CUDA where available, AMD Vulkan as the initial broad Windows path, and CPU fallback. Validate exact runtime support before advertising it.
6. Add hardware-aware model recommendations for the 12 GB VRAM / 16 GB RAM target.
7. Add Wicked Code theme, branding, Model Hub, agent assignments, and approval-aware Autopilot in separate product-focused changes.
8. Run upstream checks plus new provider, runtime, and Windows packaging tests.

## Important distinction

The separate `Wicked-Abyss-Code-Project` repository is not the selected Wicked Code foundation. Its files were inspected for comparison in earlier work, but they are not being copied into this repository. Wicked Code's selected foundation remains OpenCode, as originally requested.
