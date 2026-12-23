# Student Training Worker Contract

Status: worker and catalog-pinned process-host factory implemented; desktop setup/UI orchestration remains incomplete.

This document defines the boundary between Wicked Code's TypeScript training orchestrator and an optional, separately installed local training runtime. It is deliberately stricter than a general-purpose Python launcher: the worker may only train a catalogued checkpoint with an explicitly approved dataset and must return a candidate artifact for the existing verification and benchmark gates.

## Current state

The repository already provides:

- An explicit opt-in student-training pipeline.
- Filtering for approved synthetic examples and explicitly consented contributions; raw user content is rejected.
- A pinned catalog of public Apache-2.0 Safetensors checkpoints and a downloader that verifies pinned Hub metadata and file identities.
- A process transport with a bounded JSON request/response, cancellation, timeouts, output caps, and a fresh readiness probe.
- An immutable adapter store with SHA-256 verification, atomic promotion, and rollback.
- A benchmark gate that rejects candidates that fail to improve without excessive metric regression.

The repository now includes an offline PyTorch/Transformers/PEFT LoRA worker and a catalog-pinned host factory (`student-training-host.ts`). The factory derives repository/revision/arguments only from the immutable catalog, checks the worker/checkpoint/interpreter paths, and creates the adapter store under app-owned data. It does not install Python packages or download checkpoints. The worker-to-GGUF conversion bridge is implemented separately. The desktop still does not provision this environment, expose setup/readiness/start/cancel controls, or compose the full worker → conversion → benchmark → promotion → inference lifecycle.

## Required worker lifecycle

1. **Explicit setup:** The user chooses to install the optional training runtime. Setup must show the selected runtime, exact pinned dependencies, download size, license notices, and install location before proceeding. No first-run or silent dependency installation.
2. **Fresh probe:** Before dataset preparation, baseline evaluation, or training, launch the worker in probe mode. It must report the actual backend and device, detected RAM/VRAM, required RAM/VRAM for the selected profile, and a stable reason when unavailable. Unknown hardware telemetry is not zero and must not be represented as a successful probe.
3. **Resource gate:** Defer if any required resource is missing or insufficient. Never silently switch a requested GPU run to CPU. CPU fallback is a separate explicit profile with its own conservative limits.
4. **Dataset boundary:** Accept only the already-filtered training examples supplied by the orchestrator. Do not scan user directories, chat history, project files, terminals, or connected accounts. Each contributed example must carry explicit consent and provenance. Never upload examples or checkpoints as part of training.
5. **Pinned inputs:** Accept a catalog checkpoint ID, not an arbitrary repository, URL, revision, Python module, or model path. Resolve the checkpoint ID through the application catalog and verify the local checkpoint manifest before loading it. Do not enable remote code.
6. **Bounded training:** Enforce maximum dataset bytes/examples, wall-clock time, output bytes, temporary disk usage, and resource ceilings. Check cancellation between preparation, training, save, and verification phases. Progress and diagnostics go to stderr; stdout is reserved for one protocol response.
7. **Candidate staging:** Save a PEFT/LoRA adapter to a new private staging directory. Do not overwrite an existing adapter or the active adapter. Emit a versioned manifest containing base checkpoint ID and revision, adapter format, trainer/dependency versions, training profile, dataset provenance summary, creation time, and file hashes.
8. **Artifact verification:** The host must validate every path, reject symlinks and path traversal, enforce size/count limits, and verify every digest before publishing the candidate into the immutable adapter store. A worker response is metadata, not proof that the artifact is safe.
9. **Evaluation and promotion:** Run the existing held-out benchmark against the active baseline and candidate. Promote only if all benchmark gates pass. On any error, cancellation, failed evaluation, or promotion error, preserve or restore the previous active pointer.
10. **Audit and cleanup:** Retain minimal local run metadata and user-visible status. Do not retain raw dataset text in diagnostic logs. Remove incomplete staging output on failure, while preserving a clear non-sensitive failure reason.

## Protocol requirements

The current transport uses protocol version 1 with one JSON envelope per process. `createCatalogStudentTrainingBackend` supplies the fixed worker arguments and exact catalog identity; it rejects unknown checkpoint IDs, incomplete checkpoint trees, symlinked worker/interpreter files, and paths outside their approved roots:

- `probe`: no dataset; returns fresh readiness data.
- `train`: receives the approved dataset and a managed artifact root; returns candidate metadata.

The production worker must reject unknown protocol versions, unknown actions, unexpected fields, missing fields, oversized input, and requests that do not match its pinned profile. It must never interpret dataset strings as shell commands, paths, Python expressions, or configuration fragments.

Readiness must include:

- A concrete backend identifier and device: `cpu`, `amd`, or `nvidia`.
- A boolean ready state and a concise reason when not ready.
- Fresh available and required system RAM in MiB.
- Fresh available and required VRAM in MiB (zero is valid only for CPU).
- The exact training profile and runtime version in the eventual production protocol revision.

Training output must identify a newly created candidate under the host-provided staging root. The host, not the worker, chooses the final immutable adapter ID and controls promotion.

## Model and adapter compatibility gate

The current bundled inference path uses GGUF models, while the training catalog contains separate Safetensors checkpoints. A successful LoRA run does not automatically make its adapter usable by the GGUF inference server.

Before enabling a trained adapter for ordinary inference, the project must implement and test one supported path:

- Load the original compatible base checkpoint with a PEFT-capable inference backend; or
- Convert/merge the adapter into a supported inference artifact using a pinned, reproducible conversion process, then verify the resulting artifact and its license/provenance.

The app must reject an adapter whose base model ID/revision does not match the selected inference base. Do not advertise “training active” as “model improved” until a compatible adapter is loaded and the selected model actually uses it.

## Hardware profiles

Hardware capability is determined at runtime by the selected backend, not by marketing names or a global minimum. The user's 12 GB VRAM / 16 GB system RAM configuration is an inference target, not a blanket promise that fine-tuning will fit. Each backend/profile must report measured requirements and defer safely when they are not met.

- **Nvidia:** require a pinned, tested CUDA/PyTorch stack and a successful live CUDA device probe.
- **AMD:** require a pinned, tested ROCm/PyTorch stack on a specifically supported OS/GPU combination and a successful live device probe. Do not infer ROCm support from the presence of an AMD GPU.
- **CPU:** opt-in only, small bounded profile, with conservative time and memory ceilings.
- **Unknown / unsupported:** defer; never fabricate telemetry or claim acceleration.

## Release acceptance criteria

The desktop lifecycle coordinator (`student-training-desktop-service.ts`) now composes the PEFT worker, GGUF conversion backend, immutable adapter store, held-out benchmark/promotion pipeline, and inference activation. It exposes readiness, explicit-confirmation start, cancellation, status subscriptions, and orderly close. Its tests cover opt-in enforcement, readiness state publication, and closed-service behavior. This is a runtime service, not yet a GUI/IPC integration; the desktop still needs to construct it from trusted packaged paths and expose controls to the user.\n\nThe end-user training feature is not complete until all of the following are demonstrated:

- Reproducible dependency lock and verified package hashes.
- User-reviewed setup and uninstall flow; no silent dependency changes.
- Probe tests for supported Nvidia, AMD, CPU, missing runtime, and insufficient resources.
- A tiny deterministic training smoke test on each supported backend.
- Cancellation, timeout, disk-full, malformed output, and corrupted-artifact tests.
- Held-out benchmark rejection and successful rollback tests.
- Proof that the produced adapter is actually loaded by the supported inference backend.
- Windows install/build artifact plus physical hardware validation on every advertised GPU path.
- Clear UI states for setup, probing, deferred, training, evaluation, promotion, failure, and rollback.

Until these criteria pass, the student-training feature remains an optional integration point and must not be presented as a working LoRA/QLoRA trainer. The autonomous teacher service remains independent: its reviewed lessons are knowledge records, not weight updates, and its background schedule must not depend on student-training availability.
