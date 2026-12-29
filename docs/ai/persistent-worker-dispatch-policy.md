# Persistent worker-dispatch policy and quota state

The OpenCode plugin host now connects worker preflight to persisted model quota
and provider-health state.

## Trusted host data

- Provider request outcomes are observed from OpenCode's `http.response` and
  `retry` hooks. Only provider ID, bounded counters, cooldown timestamps, and
  fixed failure classifications are persisted.
- Token usage is read from a bounded clone of successful JSON or event-stream
  responses. Only numeric usage/cost metadata and provider/model/session
  identifiers are retained; prompts, completions, credentials, headers, and
  raw errors are not stored.
- Quota snapshots are persisted by provider instance, account bucket, and model
  ID. The current OpenCode plugin API exposes provider instance IDs, not a
  separate credential-account identifier; separate provider instances are
  therefore required for independent account buckets.
- A quota snapshot with no reliable limit/usage remains unknown. Expired
  snapshots also become unknown until refreshed. Only confirmed exhaustion
  blocks a candidate.

## Operator settings

The Operator panel exposes:
- `local-only`: use known local provider IDs only.
- `approved-hosted`: hosted provider IDs must be in the explicit allowlist.
- `any-configured`: preserve the existing configured-provider behavior.
- An optional provider allowlist.
- Manual quota limit, usage, and reset-time snapshots per provider/account/model.
- Numeric usage summaries where the provider reports usage.

The initial policy defaults to `any-configured` for backward compatibility.
Users can tighten it before dispatch. Provider IDs are checked by the host and
not accepted as renderer assertions of locality or quota state.

## Worker preflight

Before opening any child session, the host evaluates every primary and ordered
fallback candidate against:
1. OpenCode's live model inventory and capability requirements.
2. The saved privacy policy and provider allowlist.
3. Persisted provider cooldown state.
4. Confirmed quota status for the provider-instance/model tuple.

If a candidate is blocked, the next configured candidate is considered. If no
candidate qualifies, the worker plan fails before sessions are created.
Mutating-task approvals and native OpenCode permissions remain authoritative.

## Limitations

- OpenCode's current plugin API does not identify multiple credentials hidden
  behind one provider instance as separate accounts.
- Provider usage metadata is provider-dependent and may be absent.
- Manual quota values require user maintenance unless a provider-specific
  quota API is integrated. Token usage is not automatically converted into
  provider billing/quota usage because those are not interchangeable.
- Local provider detection uses a bounded list of known local provider IDs;
  add a provider ID only after verifying its local runtime behavior.
