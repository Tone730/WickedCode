# Offline PEFT student-training worker

This worker implements protocol version 1 for `ProcessStudentTrainingBackend`.
It performs real LoRA fine-tuning with PyTorch + Transformers + PEFT and emits
a Safetensors adapter plus a versioned compatibility manifest. It is deliberately
separate from the bundled GGUF inference runtime.

## No automatic installs or downloads

The desktop host must explicitly provision:
- a supported Python runtime;
- the packages in `requirements.txt`;
- a complete local snapshot of one catalog-pinned training checkpoint;
- an empty, app-owned adapter artifact directory.

The worker runs with Hugging Face offline flags and `local_files_only=True`.
It never downloads a checkpoint, runs pip, or executes model-provided code.
The executable, arguments, working directory, checkpoint identity, and artifact
root must be fixed by the trusted desktop host, not derived from a prompt.

Install PyTorch separately using the official PyTorch selector for the exact
platform and accelerator. Install the converter helper package from the pinned
checkout's \`gguf-py\` directory into the same environment:
\`pip install -e <llama.cpp-checkout>/gguf-py\`. The package version must be
recorded by the host's environment manifest. Do not silently substitute a CUDA
wheel for ROCm or CPU.

## Hardware behavior

- NVIDIA: PyTorch CUDA, ordinary LoRA, conservative 8 GiB VRAM floor.
- AMD: PyTorch ROCm builds are detected through `torch.version.hip`; ordinary
  LoRA is used, with a conservative 8 GiB VRAM floor. ROCm availability is
  platform/GPU-specific and is not implied on native Windows.
- CPU: 24 GiB available RAM floor. CPU is a fallback, not a promise that every
  checkpoint will fit.
- Less than 4 GiB available system RAM is always deferred.

These are preflight floors, not performance guarantees. The worker probes again
before training; the host should also enforce process memory/time limits and
stop the worker on cancellation. A Windows AMD machine without a supported
ROCm PyTorch runtime will report CPU and may defer training. Vulkan inference
does not imply Vulkan training support.

## Protocol

The host starts the worker directly with `shell=false` and fixed arguments:

```text
python worker.py --checkpoint-dir <absolute-local-checkpoint>
  --artifact-root <absolute-app-owned-store>
  --catalog-id <catalog-id> --repository <owner/model> --revision <40-char-sha>
```

stdin contains one bounded JSON envelope. stdout contains exactly one JSON
response; diagnostics go to stderr. The artifact root in the request must match
the configured root. The worker independently validates examples, rejects raw
user content, requires explicit consent for contributed examples, and limits
input text, count, sequence length, and adapter size.

The worker's small deterministic validation split is provenance only. It is
**not** the pipeline's promotion benchmark. The existing independent held-out
benchmark and rollback gate must still pass before activation.

## Host integration requirements

Use the existing `ProcessStudentTrainingBackend` with:
- executable = the explicitly provisioned Python interpreter;
- args = the fixed worker path and the arguments above;
- cwd = the worker package directory;
- artifactRoot = the same app-owned root;
- an OS-level restricted child-process policy where available.

The current worker transport does not provide an OS sandbox. Do not expose the
worker to arbitrary project files, shell commands, secrets, or user workspace
paths. Do not enable training automatically on first launch.
