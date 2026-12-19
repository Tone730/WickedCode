# Wicked Agent Router plugin

This directory contains the OpenCode plugin entrypoint. It uses the pinned OpenCode plugin API and the tested pure adapter in
`../opencode-routing.ts`.

## Configuration

The server plugin requires an explicit `agentRoles` map from real OpenCode agent IDs to Wicked roles:

```json
{
  "agentRoles": {
    "build": "coder",
    "plan": "planner",
    "review": "reviewer"
  }
}
```

Agent IDs are illustrative. No role is inferred from display names. Do not put API keys or other credentials in plugin options.

The GUI sends primary/fallback preferences to the server plugin through the authenticated OpenCode RPC client. The server validates each assignment and persists it in the plugin's own storage namespace. Routing reads that authoritative state on each primary model-resolution request; it does not depend on a local GUI-only copy.

## Existing upstream desktop surface

The pinned OpenCode desktop already contains a native Settings → Roles page (`packages/app/src/settings/roles/roles.tsx`) that lets users select a model for built-in and configured subagents, and stores those selections through the server config API. Wicked Code's assignment layer extends that model with explicit role presets, primary/fallback choices, readiness diagnostics, and per-role generation settings. The Wicked GUI plugin now contributes a separate Model Hub Settings page with primary/fallback assignment controls. Its RPC bridge persists preferences in the server plugin namespace and feeds the routing hooks. This source is bundled and validated in CI, but still must be installed into a running Wicked Code desktop build for end-to-end verification.

## Operator filesystem scope

Wicked Operator's reviewed command tool accepts an optional `workspaceScope` value:

- `workspace` (default): the working directory and absolute file arguments must remain inside the selected project.
- `unrestricted`: removes that project-root boundary for this invocation, allowing explicitly requested work in another folder or an absolute path.

The broader scope is opt-in per call, not a persistent global bypass. It does not enable shell wrappers, arbitrary executables, credential arguments, destructive commands, or privileged/system-control tools. Build, write, and network operations still pass through OpenCode's native permission flow. The host resolves the working directory with `realpath` before policy evaluation.

## Hook behavior

- The live `context` hook discovers `AGENTS.md` and `WICKED.md` from the canonical project root to the active working directory and appends them as a tagged system instruction part. It re-reads files for each context build, avoids duplicate insertion, and logs a warning rather than breaking a request if discovery fails.
- Custom-agent preferences are applied through OpenCode’s native `permission.hook("evaluate")`: profile deny/ask rules can add restrictions, while profile allow rules never relax native ask/deny decisions. Actions without a profile rule retain the native decision.
- The live `tool.execute.before` hook applies `AgentLoopGuard` per session. It warns on repeated calls, rejects persistent identical calls before execution, and stops a turn after the bounded 40-call budget. Session state is released on the upstream idle hook and capped at 500 tracked sessions.
- Project instruction text is explicitly marked as user-controlled, lower-priority workspace guidance. It cannot replace higher-priority system/developer instructions or grant tools. Host authorization governs actions only and must not silently filter ordinary generated text.
- Routes only `kind === "primary"` requests.
- Reads the live model inventory before making a routing decision.
- Requires explicit tool-calling support for a candidate.
- Applies temperature and max-token overrides only when configured.
- Leaves unknown agents, invalid settings, unavailable models, and incompatible candidates on OpenCode's current selection.
- Does not route across providers. This is a limitation of OpenCode's pinned experimental model-resolve hook, not a Wicked Code policy choice.
- Does not alter tool permissions, filesystem boundaries, shell permissions, or approval requirements. Loop detection is a reliability guard, not a substitute for native permissions.

## Cloud model provider registrations

The plugin registers Venice AI, Abliterator, and Meta Muse through OpenCode's native provider and integration registries. API keys are entered through native key integrations and remain in OpenCode's credential store; Wicked Code does not copy them into plugin project storage.

- Venice uses the OpenAI-compatible endpoint and queries the account's live `/models` catalog and `/models/traits` at plugin startup when an active key is available. The catalog's per-model tool-calling and vision flags are used; account-selected trait labels (such as default code or most uncensored) are display hints only and do not invent model capabilities. A traits endpoint failure does not discard a valid model catalog. If discovery is unavailable, an existing discovered catalog is preserved.
- Abliterator currently exposes the documented DeepSeek V4.1 Flash and Kimi K3.1 Pro model IDs through the OpenAI-compatible adapter.
- Meta Muse currently exposes conversational Wonder, Spark, and Ember models through the OpenAI-compatible adapter. Image generation and audio transcription models are intentionally not presented as chat models.
- Tool calling remains disabled for Abliterator and Meta Muse until model-specific probes verify it. Venice follows its live per-model function-calling metadata.
- Venice's runtime now includes a tested chat-parameter builder for web search (off/auto/on), Exa/Brave provider selection, and citations. Paid search is off by default and requires explicit per-request confirmation plus a positively discovered model capability. This helper is not yet wired into OpenCode's live chat request path or a user-facing consent control. The integrations do not yet provide dynamic pricing/credit display, usage reporting, automatic refresh after a credential is added without restarting the plugin, or Abliterator's Anthropic Messages adapter. Venice model and trait discovery currently refreshes at plugin startup only. Muse account entitlements and paid usage still require live verification.

## Packaging status

The entrypoint is committed as a Wicked Code product-layer plugin, but is not yet installed into the upstream desktop application.
The desktop packaging step must make this directory available to OpenCode's plugin loader and include the `@opencode/plugin` runtime dependency. The context-hook integration is type-checked by the repository CI, but still requires end-to-end verification in a running desktop session.
The pinned upstream source remains an unmodified Git submodule.
