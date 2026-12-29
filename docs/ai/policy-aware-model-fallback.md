# Policy-aware model fallback

Wicked Code's worker dispatcher resolves an agent's primary model and ordered
fallbacks before creating any OpenCode child sessions. Each candidate must pass
both live capability checks and an optional host-owned eligibility policy.

## Eligibility checks

Use `createModelDispatchEligibility()` from
`wicked/agents/model-dispatch-policy.ts` to create the host callback:

- `local-only` rejects every provider the host does not classify as local.
- `approved-hosted` requires hosted providers to appear in an explicit provider
  allowlist. Local providers may be used without hosted approval.
- `any-configured` allows configured providers, optionally narrowed by an
  explicit allowlist.
- Provider cooldown checks can be supplied through `isProviderAvailable`.
- Account/model quota checks can be supplied through `getQuotaAvailability`.
  Only a confirmed `exhausted` result blocks a candidate. `unknown` remains
  eligible; the router must not invent limits or reset times.

The policy callback is passed to `dispatchAgentWorkerTasks()` using
`options.isModelEligible`. It runs during preflight for the primary and every
configured fallback. A blocked candidate is skipped and the next candidate is
considered in configured order. If no candidate passes, dispatch fails before
any worker session is opened.

## Host integration requirement

The current policy helper and dispatcher callback are reusable runtime
primitives. The desktop/plugin host must explicitly construct the policy from
its trusted privacy settings, provider-health registry, account identity, and
quota ledger, then pass it to the dispatcher. Renderer-supplied policy callbacks
or provider-locality assertions are not trusted. Until that host wiring is
completed, this change does not claim that the desktop worker dispatcher
automatically enforces quota or privacy policy.

## Safety

- Candidate eligibility is evaluated before session creation and before a
  mutating task's approval prompt.
- Host policy exceptions and malformed results fail closed; raw exception
  messages are not copied into routing diagnostics.
- Capability checks still independently enforce tool support, vision support,
  and minimum context requirements.
- Mutating tasks still require the existing explicit task-scoped approval and
  OpenCode's native tool permissions.
- Unknown quota is not treated as exhausted.


## Quota snapshot freshness

Quota snapshots without a provider reset timestamp are not treated as current forever. The quota ledger defaults to a seven-day freshness window; older snapshots return `unknown` with a refresh-required reason rather than continuing to block a model indefinitely. Hosts can supply a different positive safe-integer `maxAgeMs` when creating the ledger. A provider-supplied reset timestamp still takes precedence when its quota window has expired. Unknown quota remains eligible under the existing policy; freshness does not invent provider limits or automatically call a provider quota endpoint.


## Provider quota refresh adapters

The runtime exposes an explicit adapter contract in
`wicked/runtime/provider-quota-adapters.ts`. The registry ships empty unless
the host supplies provider adapters that have been implemented against verified
provider documentation. It does not probe guessed endpoints or assume that all
providers expose usage APIs.

An adapter must:
- identify one configured provider and report account/model-scoped quota data;
- use the provider's established authentication flow without returning or
  persisting credentials;
- return a matching provider/account/model identity and a trustworthy
  observation timestamp;
- return both `limit` and `used`, or neither; partial quota values are rejected;
- omit data when the provider cannot reliably report it.

The registry normalizes successful results to the existing quota snapshot
shape, labels them as provider-sourced, rejects mismatched identities and
malformed values, and maps adapter exceptions to fixed non-sensitive status
codes. It never stores raw response bodies, headers, tokens, or error text.
Unsupported providers remain explicitly unsupported; the UI must not imply
that a refresh occurred.

The host now exposes the adapter registry through the operator RPC
(`getProviderQuotaAdapters` and `refreshProviderQuota`) and provides a
"Refresh from provider" control beside manual quota entry. A successful adapter
response is normalized and persisted in the existing quota ledger. The control
reports unsupported providers explicitly and does not overwrite saved data when
a refresh returns no usable result.

The registry remains empty by default, so this UI is an integration seam rather
than a claim that automatic refresh is already available for a provider. A
concrete adapter must still be implemented and registered for each supported
provider.

For providers whose integration ID matches the provider ID and whose active
connection is a saved OpenCode credential, the host derives the quota account
bucket from the active credential record ID. This distinguishes multiple saved
sign-ins without reading, copying, or persisting secret values. The operator UI
asks the host for this identity before saving a manual snapshot or requesting a
provider refresh, and the host rejects a caller-supplied account ID that does
not match the active connection. Routing preloads the same trusted identity
before evaluating quota eligibility.

Providers backed only by environment variables or ordinary provider config
retain the provider-level bucket: the plugin API exposes the environment
variable name, not proof of the underlying service account. A provider whose
integration ID differs from its provider ID also retains the provider-level
bucket until an explicit trusted mapping exists. This is intentionally
conservative; credential-scoped quota separation is available only where the
host can verify the selected credential.


## Credential-scoped quota migration

Credential-scoped account IDs intentionally do not inherit historical provider-level quota snapshots. A legacy snapshot keyed to the provider bucket may describe a different sign-in, an environment-provided key, or an unknown account; copying it to a saved credential would risk blocking the wrong account or falsely reporting usage. The host therefore leaves legacy snapshots in their original bucket and evaluates the currently active credential against its own account/model key. Operators should refresh quota data or enter a verified snapshot for each saved sign-in before relying on exhaustion-based fallback. No automatic migration or duplication is performed.

Changing the active saved credential changes the account bucket used by routing. Existing snapshots remain available for their original credential and can be reused if that credential becomes active again. Environment-variable and config-only connections continue to use the provider-level bucket because the host cannot prove which service account a secret represents.
