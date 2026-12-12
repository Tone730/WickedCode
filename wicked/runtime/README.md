# Wicked Runtime foundation

This directory contains Wicked Code-owned runtime planning code. Upstream provider discovery remains in OpenCode; Wicked Code adds hardware-aware defaults around the discovered runtimes.

## Current module

- `profile.ts`: deterministic planning from explicit hardware and backend probe results.
- `profile.test.ts`: tests for NVIDIA CUDA, AMD Vulkan, conservative CPU fallback, and low-memory defaults.

## Important compatibility rule

GPU vendor is not proof of backend availability. The runtime detector must report which backends can actually initialize on the current driver/build. For example, an AMD Windows system is not automatically treated as ROCm-capable; Vulkan is selected only when the runtime confirms it.

The 12 GB VRAM / 16 GB RAM target receives an 8K-token starter context and conservative memory budgets. These are starting limits, not promises that every 7B/14B model or quantization will fit. A later model-fit estimator must account for actual GGUF tensor size, quantization, KV cache, context length, GPU offload, and runtime overhead.

## Next integration steps

1. Add platform-specific probes for GPU identity, VRAM, driver, and runtime backend initialization.
2. Feed probe results into `buildInferencePlan`.
3. Display the selected backend and reasons in Model Hub before downloading/loading a model.
4. Add model-specific memory estimation and a safe load retry path.
