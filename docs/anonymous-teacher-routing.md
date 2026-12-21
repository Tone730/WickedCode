# Anonymous synthetic teacher routing

This module adapts the latest Wicked730 teacher-daemon ideas into Wicked Code as a separate learning-only lane.

## Included provider catalog

The initial catalog contains four anonymous OpenAI-compatible routes documented and live-tested in Wicked730's 2026-12-20 provider research: OVHcloud, Kilo Gateway, JarvisClaw, and BlockRun. Exact model IDs and per-model minimum spacing are recorded in `ANONYMOUS_TEACHER_PROVIDERS`.

Provider availability and terms can change without notice. The privacy label is shown to the host; Kilo free routes may train on prompts, BlockRun may substitute models, and JarvisClaw terms were not located in the source research. Treat all lanes as synthetic-only.

## Hard privacy boundary

- The public API accepts only a fixed built-in curriculum question ID. It does not accept a free-form prompt parameter.
- It never reads workspace files, chat history, terminal output, credentials, user profiles, or connected-app data.
- Outbound curriculum is scanned for common secret, email, and local-user-path patterns before any request.
- No provider API keys or Authorization headers are sent.
- Anonymous routes are not used for normal user chat, code completion, or repository analysis.
- User-facing coding/model-provider routing remains separate.

## Resilience

- Rotates through each provider's exact model list and persists the next model cursor.
- A model-specific 429/capacity failure cools down only that model; the same synthetic question immediately moves to another eligible model.
- Provider-wide 401/403 failures cool down that provider.
- Honors server Retry-After values as minimum cooldowns, even when they exceed 30 minutes; other providers continue.
- Applies a daily request budget, bounded attempts per question, per-model spacing, response-size limits, and a 90-second request timeout.
- Allows a judge call to put the answer provider last in priority.
- Supports injected persistent storage and an injected fetch adapter for host integration and tests.

This is a routing foundation, not an always-on daemon. The desktop host must explicitly opt into scheduling, display provider privacy labels, expose pause/budget controls, and keep learning promotion behind review and evaluation gates.
