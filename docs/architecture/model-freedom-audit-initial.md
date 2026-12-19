# Model-freedom audit — initial pass

## Scope inspected

This is an initial source-level review, not a complete repository-wide proof. Files inspected on `develop` include:

- `wicked/runtime/agent-behavior.ts`: user response preferences are rendered separately from host tool permissions. The formatter now explicitly says tool permissions govern actions only and must not silently rewrite or filter generated text.
- `wicked/runtime/custom-agent.ts`: custom system prompts are accepted as user-authored profile content; tool permissions default to `ask` when no rule exists. The permission resolver concerns tool actions, not generated prose.
- `wicked/agents/opencode-plugin/index.ts` context hook: the custom-profile prompt wording was narrowed. New `custom-agent-prompt.ts` makes clear that host authorization governs tool/external actions only and must not silently rewrite or filter ordinary generated text. Regression tests cover the wording and verbatim preservation of profile text.
- `wicked/runtime/prompt-library.ts`: prompt templates are stored and searched as user content; no content-topic suppression was found in this module.
- `wicked/runtime/agent-observation-prompts.ts`: observer/reflector prompts protect memory integrity, treat quoted conversation/tool output as untrusted data, and avoid retaining secrets. These are memory-handling constraints, not a general response filter.
- `wicked/agents/opencode-routing.ts`: routes model assignments based on provider/model inventory and declared tool/vision/context capabilities; it does not add a content policy prompt.
- `wicked/agents/opencode-plugin/agent-roles.ts` and selected specialist profiles: read-only modes and restrictions apply to workspace mutation or external actions. Examples include passive OSINT scope and prohibitions on unauthorized live-game manipulation; they are not blanket limits on discussion or fictional content.
- Provider profiles for Abliterator, Venice, and Meta Muse now explicitly declare `contentHandling: "provider-and-model-controlled"` and `responseTransformation: "passthrough"`, with tests asserting those declarations.

## Findings

- No general-purpose content moderation or response-sanitization layer was identified in the files reviewed.
- Operational controls remain relevant for tool calls: file/workspace scope, command execution, network access, secrets, and destructive operations.
- Venice model metadata includes a per-model `uncensored` capability flag; it must remain descriptive metadata and must not be treated as a global guarantee.
- Abliterator profile entries and model metadata are present, but provider-profile metadata alone does not prove live API adapter or UI selection is complete.
- Meta Muse, Venice, and Abliterator declarations are currently explicit provider-profile contracts. Their live response adapters still require end-to-end verification for actual passthrough behavior.

## Remaining audit work

- Search all prompt construction, OpenCode hooks, tool wrappers, UI rendering, and response middleware beyond the files listed above.
- Add end-to-end adapter tests that compare provider response content before and after Wicked Code processing.
- Verify that denied tool actions do not suppress the model's surrounding text response.
- Verify that selected provider/model identity and user-configured system prompts are preserved through the live Model Hub.
- Label provider-side refusals and model-native behavior separately from Wicked Code host permission decisions.

## Acceptance rule

A content-generation decision and an operational tool authorization decision are separate. A model may generate text without a host action being authorized; a host may deny a tool call without rewriting unrelated generated text. Never claim a provider is uncensored solely from its name or a static capability flag.
