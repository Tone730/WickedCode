# Autonomous teacher and student training pipeline

## Background teachers

The autonomous teacher daemon is a separate always-on worker. The host starts it during app startup and leaves it scheduled while the user is idle. Each configured local teacher has an independent daily lesson allowance and curriculum cursor. The allowance is persisted and enforced per teacher, not shared globally. The built-in curriculum targets coding, reasoning, vision, debugging, tooling, documentation, evaluation, and release engineering.

`createLocalBackgroundTeacherHost` connects each teacher to a loopback-only OpenAI-compatible endpoint and uses a distinct local judge endpoint. It rejects remote hosts, HTTPS, credentials in endpoint URLs, and non-standard API paths. The host persists worker state and appends accepted lessons to a local JSONL knowledge store. No user chats, workspace files, terminal output, or credentials are included in teacher prompts.

The Electron Operator host now restores explicitly enabled preferences at startup, validates that configured GGUF filenames exist in the local model directory, and starts the desktop service without blocking the UI. The service uses one managed loopback llama-server, swaps teacher/evaluator GGUFs sequentially, and falls back to CPU if Vulkan startup fails. It waits for two minutes of system idle, retries deferred cycles every minute instead of sleeping through the full curriculum interval, honors local quiet hours, reserves 4 GiB of system RAM and 1.5 GiB of estimated VRAM, and checks the hardware profile periodically. Resume wakes a paused daemon immediately. Vulkan is selected only when a compatible device is detected; a separate bundled CPU runtime handles CPU-only mode and GPU-startup fallback. Unknown thermal telemetry is treated conservatively as warm; no temperature sensor is currently wired.

The Operator panel exposes teacher/evaluator selection, independent daily budgets, enable/disable per teacher, cycle limits, quiet hours, start/pause/resume/stop, lesson counts, resource decisions, and errors. Each teacher's configured daily budget is enforced independently. Teaching remains opt-in and disabled by default.

## Student improvement

`runStudentTraining` is a separate opt-in path. It does not run merely because teachers are active.

- Disabled unless the user explicitly opts in.
- Accepts approved synthetic examples and user-contributed examples only when consent is explicitly true.
- Rejects raw user content, secrets, email addresses, local user paths, low-quality examples, and duplicate prompt/answer pairs.
- Requires a minimum dataset size before invoking a trainer.
- Evaluates the current adapter and candidate against the same held-out benchmark suite.
- Requires the candidate adapter to use a safe relative path, a unique ID/path, and a valid SHA-256; the adapter store must verify the active and candidate artifact bytes against SHA-256 before benchmarking or promotion.
- Requires the baseline and candidate to report exactly the same held-out metric set and sample count.
- Promotes only when overall score improves and no tracked metric regresses beyond the configured threshold.
- Leaves the active adapter untouched on failed evaluation and restores the previous adapter if promotion fails.

The training backend, benchmark suite, and adapter store are injected. `PersistentStudentAdapterStore` now provides immutable version directories, staged writes, SHA-256 verification, symlink/path containment checks, and an atomic active-version pointer with rollback support. Artifact verification is mandatory; production integrations must use this store (or an equivalent implementation) to verify active and candidate bytes before evaluation. The local PEFT LoRA worker and process-backed host transport are implemented as a separate, opt-in component. They require a user-provisioned pinned Python environment, approved training checkpoint, and compatible runtime; this adapter store itself only manages verified artifacts and does not train weights, download/upload models, or make lesson storage alter base-model weights. Every training backend must implement a fresh capability preflight and report their backend, device, available RAM/VRAM, and required RAM/VRAM. The pipeline defers before benchmarking or training when that report is invalid or the declared memory budget is not met; it never guesses that a GPU can fit a job.

## Resource policy

The desktop scheduler reserves memory before loading a teacher, avoids loading every large model concurrently, serializes GPU-heavy jobs on constrained hardware, and defers work under low-memory, thermal, quiet-hour, or foreground-interaction pressure. Model-specific daily lesson budgets remain independent so one exhausted teacher does not block the others. Hardware telemetry is still best-effort: VRAM is estimated from detected capacity rather than a live free-memory counter, and thermal status is not yet measured on all GPUs.


### Local LoRA backend compatibility

The adapter pipeline deliberately does not assume that an inference runtime can train weights. A real trainer must be installed or bundled as a separate, optional component and must report its supported backend, device, and memory requirements before a job starts. Unsloth publishes Windows installation guidance, but its AMD playbook lists 16 GiB of dedicated GPU memory and 32 GiB of system RAM for the documented fine-tuning workflow. That is above the project's 12 GiB VRAM / 16 GiB RAM baseline, so this hardware profile must not be advertised as guaranteed to support local LoRA training. Keep inference and autonomous lesson generation available independently; defer training when the detected backend or memory budget is insufficient.

References: [Unsloth Windows installation](https://unsloth.ai/docs/get-started/install/windows-installation) · [AMD Unsloth fine-tuning playbook](https://developer.amd.com/playbooks/unsloth-llms-finetuning/).


### Optional process-backed trainer protocol

`ProcessStudentTrainingBackend` is the first concrete host-side transport for a separately managed training engine. It launches a pinned executable directly with `shell: false`, uses a fixed argument list and working directory, sends one bounded JSON request on stdin, and accepts exactly one JSON response on stdout. Worker progress and diagnostics belong on stderr. The host enforces readiness/training timeouts, dataset and output size limits, cancellation, and graceful-then-forced process shutdown.

Protocol version 1 uses two actions:

- `probe`: return `{"type":"readiness","readiness":{...}}` with freshly measured backend, device, ready state, and RAM/VRAM availability and requirements.
- `train`: receive approved examples plus the adapter-store root, then return `{"type":"trained","adapter":{...}}` only after writing a new candidate artifact under that managed root.

The host still verifies candidate containment and SHA-256 using the adapter store before evaluation or promotion. Never pass user-controlled text as executable arguments, never enable shell execution, and never trust worker-reported artifact metadata without store verification. The bridge inherits only a small set of operating-system environment variables and rejects secret-bearing overrides such as API keys, tokens, passwords, and credentials. The worker runs with the current user's operating-system permissions; a child process is not a security sandbox, so only execute a trusted, pinned worker binary and script. The process bridge is not itself a LoRA trainer and does not install Python, ROCm, CUDA, PyTorch, Unsloth, or model checkpoints. A version-pinned worker package and its model/checkpoint manifest remain required before local training is available to end users. Keep this optional: inference and the autonomous teacher daemon must continue working when no trainer environment is installed.


### One-click setup for the bundled background teachers

The Model Hub can configure the bundled Qwen2.5-Coder 1.5B model as the code teacher, SmolLM2 1.7B as the general teacher, and Qwen2.5 0.5B as a separate evaluator. Each teacher receives its own 12-lesson daily allowance and an independent curriculum cursor. Setup verifies that all three GGUF files are present before saving the configuration.

Configuration alone does not start inference. The user must press **Start** to opt in; the saved enabled preference then restores the daemon on later desktop launches. The existing idle/resource scheduler still decides when a lesson may run, and Pause/Resume/Stop remain available. This avoids silently consuming CPU/GPU resources on first launch while making the intended always-available teacher workflow easy to activate.


### Optional training-ready checkpoints

The app's bundled GGUF models are for local inference and are not the source format used by common Transformers/PEFT/Unsloth fine-tuning workflows. The optional training checkpoint catalog in `wicked/runtime/training-checkpoint-catalog.ts` therefore lists separate Apache-2.0 Safetensors snapshots for Qwen2.5-Coder 1.5B Instruct and SmolLM2 1.7B Instruct. Each entry uses an immutable Hugging Face commit, disables remote model code, and limits downloads to weights plus tokenizer/config assets. These checkpoints are not bundled or downloaded automatically. The optional `installTrainingCheckpoint` runtime primitive downloads only catalog-selected files at immutable revisions, confirms the public Apache-2.0 repository metadata, checks available disk space, verifies each file against its upstream SHA-256 or Git blob SHA-1, reports progress, honors cancellation, and publishes the complete checkpoint atomically without overwriting an existing install. It is not yet exposed as a user-facing Model Hub action, downloads cannot yet resume after interruption, and it does not install Python/PyTorch/ROCm/CUDA or start training. Catalog byte estimates are planning hints, not authoritative transfer sizes.

The catalog is metadata only. It does not install Python, PyTorch, ROCm, CUDA, Unsloth, or start training. The worker package is versioned and covered by protocol/privacy tests, but actual training still requires the pinned local dependencies and a fresh hardware readiness check; CI does not claim physical AMD/NVIDIA training hardware has been exercised.


### Pinned training-checkpoint downloads

The optional training checkpoint catalog is separate from the bundled GGUF inference models. `downloadTrainingCheckpoint` accepts a catalog ID only; it does not accept arbitrary repositories, URLs, branches, or revisions. It resolves the exact catalog commit and requires public, ungated upstream metadata carrying the catalog's Apache-2.0 license.

The downloader selects only catalog-allowlisted file extensions, validates every relative path, caps the file count and total size, checks available disk space before transfer, and downloads sequentially into a private staging directory. Each file is checked against its Git blob identity; Git LFS files are additionally checked against the upstream SHA-256. Only after every file passes does a same-volume directory rename publish the checkpoint. Existing installs are not overwritten, and failures/cancellation remove the staging tree.

Downloads are explicit and opt-in; no Python, PyTorch, ROCm, CUDA, Unsloth, or trainer is installed by this operation. Progress callbacks report file and aggregate byte counts. Range-based resume is intentionally not enabled yet: an interrupted transfer is discarded rather than trusting an unverified partial file. A later resume implementation must validate every retained chunk and re-check the complete file before publication.

### Approved teacher lessons as student-training examples

`loadApprovedTeacherTrainingExamples` is the only built-in example source for the desktop student-training path. It reads the local append-only JSONL written by the autonomous teachers' independent evaluator, then revalidates the teacher/topic identity, allowed curriculum category, title, content, quality score, and timestamp. It accepts only lessons above the configured quality floor (0.85 by default), rejects malformed or duplicate records, secrets, emails, local user paths, symlinks, oversized files, and oversized lines, and labels every emitted example as `approved-synthetic`.

This source does not read user chats, workspace files, terminal output, or arbitrary user datasets. It does not upload lesson content, start training, or mutate model weights. Student training remains a separate explicit user action and still requires a fresh hardware readiness probe, the minimum approved-example count, worker-side privacy validation, GGUF conversion, a held-out benchmark gate, and rollback-safe inference activation.

### Desktop training setup and hardware gates

The desktop installer now includes the offline PEFT worker source under the Wicked Code config payload. It deliberately does not bundle or silently install Python, PyTorch, Transformers, PEFT, a training checkpoint, or the converter checkout. Git must also be available in the trusted system PATH so the desktop can verify the converter commit without a shell. The Python environment must also include the converter helper package installed from the checkout's \`gguf-py\` directory (\`pip install -e <llama.cpp-checkout>/gguf-py\`). The optional local setup expects:

- `wicked-code/training/python-env`: a dedicated local Python environment with the pinned worker dependencies installed.
- `wicked-code/training/checkpoints/qwen2.5-coder-1.5b-instruct`: the immutable Safetensors checkpoint from the training checkpoint catalog.
- `wicked-code/training/llama.cpp`: a local llama.cpp checkout at converter revision `6a72ead8115d17ffe8d37bd32d49cd1135548f96`.
- The bundled `qwen2.5-coder-1.5b-instruct-q4_k_m.gguf` base model and CPU/Vulkan inference runtime.

The Model Hub's Local student-model training section reports missing setup, approved-example counts, a fresh PyTorch/device readiness result, RAM/VRAM requirements, training phase and worker progress. Start is unavailable until setup is valid, at least 20 approved synthetic examples exist, and a readiness probe succeeds. The desktop then shows a second confirmation before starting and repeats the readiness probe after stopping any existing teacher inference service, so the final memory check reflects the resources available to training. Teacher inference is restarted afterward only if it had been running and the latest saved preferences still enable it and do not pause it; a previously paused service remains stopped. Cancellation waits for worker shutdown.

The current worker requires at least 24 GiB available RAM for CPU training, or at least 8 GiB VRAM and 6 GiB available system RAM for a supported GPU backend. Native Windows Vulkan inference is not ROCm training support; AMD GPU training is enabled only if the installed PyTorch runtime actually reports a supported backend. A machine that does not meet these checks remains blocked instead of attempting an unsafe run.

