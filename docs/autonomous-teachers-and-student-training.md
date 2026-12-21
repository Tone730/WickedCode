# Autonomous teacher and student training pipeline

## Background teachers

The autonomous teacher daemon is a separate always-on worker. The host starts it during app startup and leaves it scheduled while the user is idle. Each configured local teacher has an independent daily lesson allowance and curriculum cursor. The built-in curriculum targets coding, reasoning, vision, debugging, tooling, documentation, evaluation, and release engineering.

`createLocalBackgroundTeacherHost` connects each teacher to a loopback-only OpenAI-compatible endpoint and uses a distinct local judge endpoint. It rejects remote hosts, HTTPS, credentials in endpoint URLs, and non-standard API paths. The host persists worker state and appends accepted lessons to a local JSONL knowledge store. No user chats, workspace files, terminal output, or credentials are included in teacher prompts.

The host adapter is a runtime composition primitive; it is not yet wired to Electron startup or Model Hub model discovery. The packaged app must not claim background teaching is active until that integration is complete. The UI must show per-teacher state, independent resource budgets, pause/resume, and errors.

## Student improvement

`runStudentTraining` is a separate opt-in path. It does not run merely because teachers are active.

- Disabled unless the user explicitly opts in.
- Accepts approved synthetic examples and user-contributed examples only when consent is explicitly true.
- Rejects raw user content, secrets, email addresses, local user paths, low-quality examples, and duplicate prompt/answer pairs.
- Requires a minimum dataset size before invoking a trainer.
- Evaluates the current adapter and candidate against the same held-out benchmark suite.
- Promotes only when overall score improves and no tracked metric regresses beyond the configured threshold.
- Leaves the active adapter untouched on failed evaluation and restores the previous adapter if promotion fails.

The training backend, benchmark suite, and adapter store are injected. A production host must implement them with local, resource-bounded LoRA training and an atomic active-adapter pointer. The current module does not train weights by itself, does not download or upload models, and does not imply that lesson storage changes base-model weights.

## Resource policy

The eventual desktop scheduler must reserve memory before loading a teacher, avoid loading every large model concurrently, serialize GPU-heavy jobs on constrained hardware, and stop or defer work under low-memory, thermal, or foreground-interaction pressure. Model-specific compute budgets remain independent so one exhausted teacher does not block the others.
