# DeepSeek API integration blueprint

Wicked Code should treat DeepSeek as a first-class optional cloud provider, not as a hard-coded dependency. The provider must be opt-in, use a user-supplied API key stored in the host's secret store, and expose only capabilities confirmed for the selected model and API route.

## Official endpoints and model IDs

- OpenAI-compatible base URL: `https://api.deepseek.com`
- Anthropic-compatible base URL: `https://api.deepseek.com/anthropic`
- Current documented model IDs: `deepseek-flash` and `deepseek-v4-pro`
- The API documents Chat Completions, Responses API, Anthropic Messages compatibility, tool calls, and JSON output. The model/pricing page lists a 1M-token context and up to 384K output for these models; values must be refreshed from official metadata rather than copied into runtime assumptions.
- FIM/chat-prefix completion is documented as beta and model/mode dependent. Never assume it works in thinking mode.

Official references:
- [DeepSeek API quick start](https://api-docs.deepseek.com/)
- [Models and pricing](https://api-docs.deepseek.com/quick_start/pricing/)
- [Responses API](https://api-docs.deepseek.com/guides/responses_api/)
- [Tool calls and deferred tool loading](https://api-docs.deepseek.com/guides/tool_calls/)
- [Thinking mode](https://api-docs.deepseek.com/guides/thinking_mode/)
- [Context caching](https://api-docs.deepseek.com/guides/kv_cache/)

## App capability parity targets

The DeepSeek documentation describes the following app-like capabilities. Implement them as separately switchable, model-gated features so users can combine them with Wicked Code's own local tools:

| Capability | Intended Wicked Code behavior | Implementation constraints |
|---|---|---|
| Normal chat / streaming | Stream model output and preserve usage metadata | Support the chosen API protocol and retry rules |
| Deep thinking | Allow thinking/non-thinking selection per request | Preserve required reasoning fields across every tool-call round trip; do not expose hidden reasoning as user-visible content |
| Function/tool calls | Let the model request approved Wicked tools and MCP tools | Validate every call against the live tool registry and host permissions |
| Deep thinking search | Let supported models search, open, and inspect pages over multiple steps | Preserve returned search/read blocks unchanged as required by the API |
| Web/image search | Return source-backed search results and citations | Distinguish search results from local browser automation |
| URL reading | Fetch URLs supplied in a prompt and return cited context | Apply SSRF protections, private-network blocking, size/time limits, and safe content handling |
| File input | Parse PDF, Office, and image files into model context | Respect file-size limits, user consent, privacy, and local-file access boundaries |
| JSON / structured output | Request schema-shaped responses for plans, tool arguments, and reports | Validate returned JSON locally; never treat schema validity as execution approval |
| Input/output safety checks | Enable provider-side safety checks where available | Keep Wicked's own safety and command/file approval policies active |
| OCR | Extract text from supported images/documents | Make it an explicit file action with size and retention controls |
| ASR / speech input | Transcribe supported audio into chat input | Ask before sending recordings to a hosted provider |
| TTS / read aloud | Speak a completed response | User-controlled voice, playback, and privacy settings |
| Conversation import/export | Import/export portable conversation history | Preview imports; do not execute imported tool calls or trust embedded instructions |
| Context caching | Reuse stable prompt prefixes where the provider supports it | Report provider usage/cache metadata; don't promise cache hits |

The official [Build a Chatbot guide](https://api-docs.deepseek.com/guides/build_a_chatbot/) documents web search, deep-thinking search, file input, URL reading, model safety, user metadata, conversation titles, read-aloud, voice input, and chat-history import/export. Standalone APIs include Search, Fetch, OCR, ASR, and TTS. These features may have separate usage charges.

## Agent loop requirements

1. Keep a provider adapter boundary: endpoint, protocol, model ID, key reference, timeout, retry policy, and capability metadata.
2. Support OpenAI Chat Completions, OpenAI Responses, and Anthropic Messages only where the exact endpoint/model supports them.
3. In thinking-mode tool calls, retain and pass back the required reasoning content on every subsequent request. Add regression fixtures for multi-tool rounds and interrupted streams.
4. Handle server-side search/read result blocks as opaque provider data and pass them back unchanged when the API requires it.
5. Treat provider tool calls as requests, not permission. Route them through Wicked's MCP registry, workspace scoping, command policy, file policy, native confirmations, and audit journal.
6. Use dynamic/deferred tool discovery where supported to avoid sending every MCP schema on every request.
7. Expose model-specific capabilities to agent routing; unknown means unsupported, never inferred.
8. Keep API keys in OS/host secret storage. Never place them in model assignment JSON, plugin options, command arguments, logs, telemetry, or exported projects.
9. Make paid search, file parsing, OCR, ASR, TTS, and model inference visible before sending data or incurring usage.
10. Add provider health checks and a test connection action that never sends project files by default.

## Current implementation status

- [x] DeepSeek model families are present in the local model discovery catalog (DeepSeek R1 Distill and DeepSeek Coder).
- [x] DeepSeek API is listed in the developer/provider tool catalog.
- [ ] Add a first-class DeepSeek remote provider profile and secure key setup.
- [ ] Add model discovery/health checks and explicit capability metadata.
- [ ] Implement Responses/Chat Completions/Anthropic protocol adapters and streaming.
- [ ] Preserve thinking-mode tool-call state and add multi-round regression tests.
- [ ] Add web search, deep-thinking search, URL reading, and citations.
- [ ] Add file parsing and standalone OCR/ASR/TTS actions with consent and cost visibility.
- [ ] Add conversation import/export preview and non-executable restore.
- [ ] Verify pricing, model aliases, limits, and feature availability against official docs before release.

**Boundary:** this document and the capability catalog are an integration plan, not a claim that the DeepSeek provider or its hosted features are already connected.
