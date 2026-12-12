# Hardware probing

`probeHardware()` gathers host RAM, GPU identity when available, candidate accelerator tooling, and local server health.

## Safety and accuracy properties

- Commands are invoked with argument arrays and a timeout; no shell interpolation is used.
- Windows GPU enumeration uses PowerShell/CIM only as a fallback when NVIDIA's query tool is absent.
- NVIDIA VRAM is read from `nvidia-smi` in MiB.
- AMD tooling is treated as a hardware/driver hint, not proof that a given inference engine can execute ROCm kernels.
- Vulkan, CUDA, and ROCm are listed as **backend candidates** only. `snapshot.availableBackends` remains CPU-only until an inference runtime successfully initializes and runs a smoke test.
- Ollama and LM Studio are discovered by checking their local HTTP endpoints.
- The probe does not install software, download models, change drivers, or start services.

## Current limitations

AMD VRAM reporting is not yet normalized across AMD-SMI and ROCm-SMI versions. Windows adapter memory from WMI is intentionally not used as authoritative VRAM because its reported value can be truncated. The next stage should add version-aware AMD-SMI parsing and runtime-specific CUDA/ROCm/Vulkan initialization checks.
