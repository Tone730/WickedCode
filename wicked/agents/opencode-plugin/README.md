# Wicked Agent Router plugin

This directory contains the OpenCode plugin entrypoint. It uses the pinned OpenCode plugin API and the tested pure adapter in
`../opencode-routing.ts`.

## Configuration

The plugin expects two explicit options:

```json
{
  "agentRoles": {
    "build": "coder",
    "plan": "planner",
    "review": "reviewer"
  },
  "assignments": {
    "coder": {
      "primary": { "provider": "ollama", "modelId": "qwen-coder" },
      "fallback": { "provider": "ollama", "modelId": "deepseek-coder" },
      "temperature": 0.15,
      "maxOutputTokens": 4096
    }
  }
}
```

Agent IDs are illustrative: map the IDs actually configured in the OpenCode instance. Role names and provider references are validated.
Do not put API keys or other credentials in plugin options.

## Producing plugin options from Model Hub state

The desktop host should call `prepareAgentRouter(appDataDirectory, agentRoles)` from `bootstrap.ts` during startup. It loads saved preferences through `assignment-store.ts`, validates that every mapped Wicked role has an assignment, and returns the exact options expected by this plugin. It does not infer mappings from agent display names or mutate OpenCode configuration itself. Persisted preferences remain in Wicked Code's app data directory; credentials must remain in OpenCode's credential store.

## Existing upstream desktop surface

The pinned OpenCode desktop already contains a native Settings → Roles page (`packages/app/src/settings/roles/roles.tsx`) that lets users select a model for built-in and configured subagents, and stores those selections through the server config API. Wicked Code's assignment layer extends that model with explicit role presets, primary/fallback choices, readiness diagnostics, and per-role generation settings. The native page does not by itself expose Wicked's full assignment/fallback model, so this plugin bootstrap remains a separate integration seam until the Wicked desktop UI is wired.

## Hook behavior

- Routes only `kind === "primary"` requests.
- Reads the live model inventory before making a routing decision.
- Requires explicit tool-calling support for a candidate.
- Applies temperature and max-token overrides only when configured.
- Leaves unknown agents, invalid settings, unavailable models, and incompatible candidates on OpenCode's current selection.
- Does not route across providers. This is a limitation of OpenCode's pinned experimental model-resolve hook, not a Wicked Code policy choice.
- Does not alter tool permissions, filesystem boundaries, shell permissions, or approval requirements.

## Packaging status

The entrypoint is committed as a Wicked Code product-layer plugin, but is not yet installed into the upstream desktop application.
The desktop packaging step must make this directory available to OpenCode's plugin loader and include the `@opencode/plugin` runtime dependency.
The pinned upstream source remains an unmodified Git submodule.
