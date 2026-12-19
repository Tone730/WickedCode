# Model freedom and operational safety

## Product requirement

Wicked Code is intended to support provider-flexible, uncensored, and abliterated model workflows where the selected model and provider permit them. The application must not quietly turn that into a restricted-content product by injecting hidden blanket content filters, rewriting ordinary model responses, silently replacing system prompts, or suppressing text based only on viewpoint, topic, tone, or fictional framing.

This is a product architecture requirement, not a promise that every hosted provider or model will answer every request. Provider terms, model behavior, model capabilities, and user-selected settings remain distinct and must be represented honestly.

## Two independent planes

### 1. Model/content plane

This plane governs generation behavior:

- Preserve the selected model's documented behavior and the user's visible configuration.
- Do not silently append broad content-denial prompts or run a hidden response sanitizer.
- Do not rewrite, truncate, or suppress ordinary generated text because it is controversial, profane, politically sensitive, fictional, or otherwise stylistically disfavored.
- Keep provider-specific restrictions and model-originated refusals identifiable as such.
- If a future content-policy option is added, make it explicit, inspectable, user-configurable, and separate from tool permissions. Do not silently enable it as a side effect of a security feature.

### 2. Operational/action plane

This plane governs what the application can do to the machine, workspace, accounts, and network:

- Workspace confinement and explicit file-operation scope.
- Command execution permissions, process isolation, resource limits, and destructive-action confirmation.
- MCP server identity, endpoint validation, per-server/per-tool authorization, and credential isolation.
- Network scanning and external requests scoped to user-authorized targets.
- Secret handling, audit events, cancellation, and recovery.

These controls authorize actions; they must not inspect ordinary prose to decide whether the model is allowed to discuss a subject. A model can generate uncensored text while the host still asks before deleting files, running an untrusted executable, accessing secrets, or contacting an external system.

## Implementation rules

1. Keep content policy and tool authorization in separate modules and separate configuration surfaces.
2. Never use an operational permission denial as a reason to suppress or rewrite the model's textual answer. Explain that the requested action was blocked while preserving the rest of the response where possible.
3. Do not silently replace a selected model, provider, system prompt, or model output with a more restrictive alternative.
4. Show the origin of a limitation: provider, model, user setting, or host action permission.
5. Test the boundary: ordinary text generation must remain unchanged when an unrelated tool permission is denied.
6. Keep security protections narrowly scoped to real operational risks; do not use them as a general-purpose content moderation layer.
7. Keep secrets and raw sensitive tool payloads out of logs. Audit metadata should record the decision and action category without copying credentials or unrestricted output.

## Current status

This document records the intended architecture and acceptance criteria. It does not claim that every existing prompt, adapter, middleware path, or UI filter has already been audited. That audit and regression coverage remain open roadmap tasks.
