# Wicked Code Prompt Inspector

## Purpose

The Prompt Inspector is a display-only view of the sources that contribute to a model request. It makes precedence, source trust, inclusion/exclusion, and approximate token cost visible before the prompt is sent.

The current implementation is a pure runtime primitive in `wicked/runtime/prompt-inspector.ts`. It is not yet mounted in the desktop UI and does not replace or modify OpenCode's live provider prompt builder.

## Section order

The inspector presents sections in this order:

1. Platform safety constraints.
2. Provider protocol and required tool schemas.
3. Wicked Code agent role.
4. Project instructions (`AGENTS.md`, `WICKED.md`).
5. Shared run context.
6. User request.
7. Host tool-policy metadata.

Project and user-controlled text is labeled as untrusted guidance/data. Tool policy is displayed as host-enforced metadata and is deliberately excluded from the prompt preview: permissions are enforced by the host, not granted by prompt text.

## Display protections

- Credential-like values (Bearer tokens, common API-key assignments, GitHub tokens, AWS access-key IDs, and PEM private-key blocks) are redacted in the preview.
- Raw section content is not returned in the inspection result.
- Redaction is display-only; the inspector does not rewrite or dispatch model requests.
- Each section is bounded to 32,000 characters; the full inspection is bounded to 128,000 characters and 64 sections.
- Token estimates use characters divided by four and are explicitly labeled approximate. The selected model's tokenizer is authoritative.
- Disabled, empty, and host-enforced sections remain visible with an explicit exclusion reason.

## API

`inspectPromptPipeline(sections)` accepts source-tagged prompt sections and returns an ordered, redacted preview, inclusion state, source trust label, character counts, approximate token estimate, and redaction count.

Supported section kinds: `platform-safety`, `provider-protocol`, `agent-role`, `project-instructions`, `run-context`, `user-request`, and `tool-policy`.

## Next integration steps

- Mount a Prompt Inspector panel in the run composer and session details.
- Feed it the exact source fragments from the live prompt assembly path, after provider-specific transformations.
- Add a before-send context preview and explicit remote-provider destination label.
- Add provider adapter regression tests proving required provider instructions, tool schemas, and safety constraints are preserved.
- Add prompt template selection and prompt linting without silently changing the user's request.
- Keep tool authorization, filesystem boundaries, network policy, and approval state enforced outside prompt text.
