# Autonomous background teachers

Wicked Code's teacher models are intended to work continuously, including while the user is not chatting or actively coding. The runtime primitive in `wicked/runtime/autonomous-teacher-daemon.ts` provides the long-running worker for that behavior.

## How the loop works

1. The host supplies the teacher models that are actually installed and available in Model Hub. Each teacher has its own ID and specialty (Code, Reasoning/Deep, Vision, or General).
2. The daemon selects synthetic curriculum topics round-robin for each teacher independently.
3. Each teacher produces a lesson from the built-in curriculum. No user conversation, workspace file, terminal output, or personal prompt is passed into this worker.
4. An independent evaluator checks the lesson. Only approved lessons that pass checks and the configured quality threshold reach the local knowledge sink.
5. The host may optionally pass approved lessons to a separately implemented student-training adapter. Generating a lesson or adding knowledge does not itself alter model weights.

The daemon exposes `start`, `pause`, `resume`, `stop`, `runCycle`, and `getStatus`. A desktop host should start it when the app launches, keep it scheduled while the user is idle, and stop it cleanly on shutdown. The loop sleeps between cycles rather than continuously polling.

## Independent teacher budgets

Every teacher model has its own daily lesson allowance and curriculum cursor. A teacher reaching its allowance does not stop another teacher. Usage and limits are visible in the status result. These are local compute/resource safeguards, not claims about a hosted provider's official request quota.

## Quality, privacy, and safety

- Lessons are bounded in size and checked for common credentials, email addresses, and local user paths before evaluation or storage.
- Approval requires an independent evaluator, passing checks, and a score at or above the configured threshold.
- Rejected or unverified lessons are not saved to the knowledge sink.
- The default curriculum is synthetic and fixed. Do not connect this daemon to raw user chats or project files.
- The knowledge sink and evaluator are host-provided interfaces; the host must implement durable storage, audit history, duplicate detection, and knowledge rollback.

## Current implementation boundary

The desktop integration is now present in the Wicked GUI plugin host (`wicked/gui-plugin/operator-main.ts`): it restores explicitly enabled preferences at plugin startup, validates that configured teacher/evaluator GGUF files are installed inside the local model directory, starts the desktop service, exposes IPC methods to get/save preferences and inspect/start/pause/resume/stop teachers, and closes the service during host shutdown. The service uses one managed local llama-server and swaps teacher/evaluator models serially. The current renderer does not yet expose a dedicated teacher-settings/status screen, so these controls are available at the IPC layer but are not yet a polished user-facing settings workflow.

The desktop service currently uses idle-time and memory/VRAM scheduling with conservative CPU fallback. Thermal state is currently reported as `unknown` rather than measured from a supported sensor; do not present thermal protection as fully active until a reliable platform-specific sensor is wired and tested. The current resource estimate and Vulkan device check are best-effort safeguards, not proof of sustained hardware stability.

The local approved-lesson sink is wired, but a production LoRA trainer is not. Fine-tuning must never be implied by merely storing lessons. Training should remain separately opt-in, resource-budgeted, evaluated against a held-out benchmark, and reversible; the student-training pipeline still needs a concrete compatible trainer and adapter activation/rollback integration.
