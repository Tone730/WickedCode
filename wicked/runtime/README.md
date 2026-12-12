# Wicked Runtime foundation

This directory contains Wicked Code-owned runtime planning and model-management code. OpenCode remains the provider/inference foundation; Wicked Code adds hardware-aware planning and product-layer orchestration.

## Current modules

- `profile.ts`: deterministic planning from explicit hardware and backend probe results.
- `probe.ts`: host/GPU and local Ollama/LM Studio discovery. Detected accelerator tooling is only a candidate until inference initialization succeeds.
- `memory.ts`: estimates model weights, KV cache, runtime overhead, and CPU/GPU memory split from supplied metadata.
- `model-catalog.ts`: source-neutral model-family presets; exact revisions, licenses, and artifacts must be resolved by a provider.
- `recommendations.ts`: combines hardware planning and artifact metadata; unknown artifact metadata stays unknown.
- `discovery.ts`: read-only Ollama and LM Studio local model discovery through fixed loopback endpoints.
- `install-state.ts`: provider-neutral install state machine, progress tracking, retry handling, and strict descriptor validation.
- `download.ts`: streamed HTTPS artifact downloader with exact-host validation, redirect rejection, cancellation, size/SHA-256 verification, opaque filenames, and no-overwrite publication.
- `ollama-pull.ts`: native fixed-loopback Ollama `/api/pull` adapter with streamed progress and cancellation.
- `install-store.ts`: atomic, hashed-filename persistence for install records; IDs never become filesystem paths.
- `ollama-pull.ts`: native Ollama `/api/pull` adapter with streamed status/progress parsing; Ollama owns its model storage.
- `../agents/model-assignment.ts`: per-role primary/fallback model routing for specialized agents.

## Download safety contract

A download adapter must receive a resolved descriptor from a trusted provider/catalog, use HTTPS, enforce the configured exact-host allowlist, stream into a temporary artifact, support cancellation, verify a supplied SHA-256 and expected size, then atomically finalize. Never derive filesystem paths from model IDs. Ollama installs should use its native pull API; do not assume undocumented LM Studio download endpoints.

## Important compatibility rule

GPU vendor is not proof of backend availability. The runtime detector must report which backends can actually initialize on the current driver/build. For example, an AMD Windows system is not automatically treated as ROCm-capable; Vulkan is selected only when the inference runtime confirms it.

The 12 GB VRAM / 16 GB RAM target receives conservative starter limits. These are planning limits, not promises that every model or quantization will fit.

## Next integration steps

1. Add provider catalog resolvers that supply trusted artifact descriptors and verified license/revision metadata.
2. Add LM Studio integration only against a documented, version-verified API; keep manual import as a fallback.
3. Wire agent assignments into the actual agent/session configuration and validate model capabilities before launch.
4. Surface discovery, readiness, install state, and assignment controls in Model Hub.
5. Run the new Bun test workflow and fix any failures before treating the overlay as validated.
