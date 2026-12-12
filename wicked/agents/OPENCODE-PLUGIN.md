# OpenCode session routing integration

Wicked Code's routing adapter targets the pinned OpenCode plugin API documented at
`upstream/opencode/services/site/src/docs/content/build/plugins/server.mdx`.

The integration points are:

- `ctx.session.hook("experimental.model.resolve", ...)` for request-time model selection.
- `ctx.session.hook("context", ...)` for generation options such as temperature and max output tokens.
- `ctx.model.list()` for the live model inventory used by capability checks.
- `event.agent` is mapped explicitly to a Wicked role; agent names are never guessed.

## Important upstream constraint

The pinned API documents that `experimental.model.resolve` may select another model only
from the same provider. A cross-provider model fails as unavailable. The adapter therefore
treats every configured model whose provider differs from the active request provider as
unavailable. It never rewrites provider IDs or bypasses OpenCode's provider/session logic.

The adapter also requires live model metadata and explicit tool-calling support before
routing code-agent requests. Missing capability metadata is not treated as support.

## Adapter contract

- `resolveOpenCodeAgentRoute` is a pure adapter from OpenCode's agent/model event and
  current model inventory to a same-provider model selection.
- `openCodeGenerationOptions` returns only configured generation overrides.
- `agentRoles` must explicitly map OpenCode agent IDs (such as `build`) to Wicked roles.
- Invalid persisted assignment configuration is rejected before model inventory is used.
- Unknown agent IDs and incompatible models leave the current OpenCode selection unchanged.

This adapter is not yet a loaded desktop plugin. The runtime tests validate its behavior;
the next step is to package it as an OpenCode plugin inside the checked-out upstream
application and wire its settings into the desktop Model Hub.
