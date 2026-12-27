# Model routing, account buckets, and usage accounting

## Live request routing

Wicked Code's OpenCode plugin uses the host's `experimental.model.resolve` hook for actual model selection. The hook runs for each model request and the resolved model is the one used for that request.

The adapter currently supports model switching **within the active provider only**. OpenCode rejects cross-provider changes in this hook. Wicked Code therefore evaluates the assigned primary and fallback models only when they belong to the current provider; it never pretends a cross-provider assignment succeeded. Cross-provider dispatch needs a separate session/provider orchestration path.

When a configured quota snapshot says a model/account tuple is exhausted, the resolver skips that model and tries the next compatible same-provider assignment. Unknown quota remains eligible. Provider cooldown and model quota remain separate states.

## Persistent usage

The server plugin records provider response usage when the response contains supported token metadata:

- OpenAI-compatible: `prompt_tokens`, `completion_tokens`, `total_tokens`.
- Anthropic: `input_tokens`, `output_tokens`, `cache_read_input_tokens`, including streamed message usage frames.
- Gemini: `promptTokenCount`, `candidatesTokenCount`, `cachedContentTokenCount`, `totalTokenCount`.

The response is inspected from a clone, capped at 2 MiB. Only numeric usage metadata, provider/model identifiers, session ID, request kind, and timestamp are stored. Prompts, responses, API keys, headers, and tool arguments are not persisted. Usage data is stored in OpenCode's local plugin storage with a 180-day retention window and 20,000-record cap.

If a provider omits usage metadata, Wicked Code records no fabricated token count. Cost remains zero/unknown unless the provider returns an explicit cost field.

## Account identity

OpenCode's current model-resolution hook exposes a provider ID and model ID, but not an independent credential-account identifier. Wicked Code uses the configured provider instance ID as the account bucket. Separate configured provider instances remain isolated; multiple sign-ins hidden behind one provider ID cannot yet be distinguished by this hook. The UI labels this behavior rather than implying account identity that the host does not expose.

## User-configured quota limits

The Model Hub can store a limit, used amount, and optional reset timestamp for each provider-instance/account/model tuple. Values are user-configured, validated, and persisted. Expired reset windows become unknown rather than staying falsely exhausted. No provider plan limit or reset date is guessed.

## Settings surface

The Model Hub already provides provider inventory filtering and role-based primary/fallback assignment. It now also displays measured usage by provider/account/model and allows optional quota limits to be configured per model. The server RPC remains the authoritative source for persisted usage and quota settings.
