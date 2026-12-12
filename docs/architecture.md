# Architecture and implementation plan

## Foundation

Use the OpenCode TypeScript/Bun monorepo as the upstream application foundation. Pin a specific upstream commit and record the upstream URL and license notices before importing. Keep upstream changes separable from Wicked Code product-layer changes so future updates remain manageable.

## Model provider boundary

The agent/session layer should depend on a provider-neutral interface. Provider adapters translate requests, streaming events, tool calls, usage, and errors.

Initial compatibility targets:
- OpenAI Chat Completions-compatible APIs.
- OpenAI Responses-compatible APIs where semantics are supported.
- Anthropic Messages-compatible APIs.
- Local llama.cpp server endpoints.

Compatibility must be capability-aware: tool calling, vision, structured output, reasoning controls, and context limits differ by model and runtime. Do not infer support from a model's marketing name.

## Local runtime

Initial local format: GGUF using llama.cpp. Keep runtime acquisition separate from model acquisition. Verify runtime provenance and checksums; present model licenses and source links before download.

Runtime selection:
- NVIDIA: CUDA backend when the installed driver and packaged llama.cpp build support it.
- AMD: Vulkan backend as the broad Windows path; ROCm only where the exact Windows/runtime combination is supported.
- CPU fallback when no compatible GPU backend is available.

Detect hardware and runtime capabilities at launch. Do not assume a backend exists merely because a GPU vendor is detected.

## Target-machine profile

Baseline target: Windows x64, 12 GB VRAM, 16 GB system RAM. Use conservative defaults and estimate memory before loading. Account for model weights, KV cache, context length, compute buffers, and OS/application overhead. Provide a clear CPU-offload option and avoid promising a particular model will fit without inspecting its quantization and runtime requirements.

## Model Hub

Model metadata should include:
- Canonical model/repository identifier and source.
- License and usage restrictions.
- Parameter count and architecture when known.
- Quantization and file size.
- Context length and supported modalities.
- Tool-call/structured-output capability evidence.
- Runtime/backend compatibility.
- Estimated VRAM/RAM ranges with uncertainty.

Support task-oriented assignments (coding, reasoning, fast chat, vision) while allowing the user to override them. Do not automatically download model weights without explicit user action.

## Agent orchestration and memory

Specialized agents may have independent model assignments and tool permissions. Project memory must be scoped, inspectable, editable, and deletable by the user. Autopilot should expose a plan, current actions, changed files, and approval checkpoints. Destructive operations, external publication, credential use, and broad filesystem access require explicit authorization.

## Security baseline

- Store secrets using the OS credential store where available.
- Redact credentials from logs and crash reports.
- Bind local model servers to loopback and authenticate local requests.
- Validate paths and constrain filesystem operations to approved workspaces.
- Treat repository files, model cards, tool output, and retrieved content as untrusted input.
- Require explicit approval for consequential external or destructive actions.
- Make security-relevant configuration changes visible and reversible.
