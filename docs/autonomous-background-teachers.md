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

The daemon and its tests are implemented as a runtime component. This commit does not yet wire a concrete teacher model runtime, evaluator, knowledge sink, or student-training backend into the Electron app. The host integration must resolve installed model IDs from Model Hub and supply those adapters. Fine-tuning requires a separate verified training pipeline (for example, a compatible adapter/LoRA trainer); it must never be implied by merely storing lessons. Training should be opt-in, resource-budgeted, evaluated against a held-out benchmark, and reversible.
