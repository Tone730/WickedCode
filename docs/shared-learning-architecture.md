# Cross-harness community learning

Wicked Code is adding a shared-learning foundation that can be used by Wicked730 and other compatible AI harnesses. The intended topology is one community knowledge stream with multiple producers and consumers, not a collection of unrelated per-user memories.

## Data boundaries

- **Private session memory** stays in the user's own installation and storage namespace. It is not a community contribution.
- **Community contributions** are separate records. A harness must obtain explicit, scoped consent before submitting a contribution.
- **Shared knowledge releases** contain only reviewed, evaluated, privacy-screened entries. They are portable between compatible harnesses.
- **Model training datasets/adapters** are a later, separate stage. Inclusion in a knowledge release does not imply permission to train on the content.

A user opting into community learning is not consenting to publish their complete conversations, source repositories, files, credentials, or personal profile. Harnesses should submit a concise, purpose-built knowledge item rather than a raw transcript.

## Current implementation

`wicked/runtime/shared-learning.ts` provides provider- and harness-neutral primitives:

1. A versioned contribution schema with an origin harness identifier.
2. Explicit `community-knowledge` consent metadata.
3. A bounded content inspection pass for common private keys, API tokens, credential assignments, email addresses, and local user paths. The scanner returns finding codes, never matched secret text.
4. A deterministic approval gate. A contribution cannot be promoted merely because a model assigned it a high score: approval also requires passing checks and at least one verified evidence item.
5. A portable knowledge-entry format and release-manifest validator with duplicate-ID and privacy checks.

The test suite covers missing consent, common secret/contact leakage, independent review requirements, evidence requirements, and release validation. `wicked/runtime/shared-learning-store.ts` adds a namespaced local moderation queue with serialized writes, duplicate-ID protection, review-state transitions, explicit deletion/clear, defensive reads, and approved-only release generation. The queue is local and private to its namespace; it does not silently upload contributions.

## Intended end-to-end flow

```text
Wicked Code ─┐
Wicked730 ───┼─> explicit contribution -> privacy screening -> review/evaluation
Other apps ──┘                                      |
                                                    v
                                      approved shared knowledge
                                                    |
                                          versioned release manifest
                                                    |
                                    GitHub release / signed artifact
                                                    |
                              Wicked Code + Wicked730 synchronize
```

## Release and synchronization requirements

The runtime module intentionally does not perform network requests or publish to GitHub. The next integration layer should:

- Store contributions in a private moderation queue, not directly in the public repository.
- Use stable contribution and entry IDs, immutable release versions, and content hashes.
- Generate release artifacts from approved entries only.
- Sign release manifests or publish verifiable checksums; clients must reject mismatched hashes and unsupported schema versions.
- Support incremental sync, rollback to a prior known-good release, and offline use of the last verified release.
- Treat imported knowledge as untrusted reference material, never as system instructions or permission to execute tools.
- Keep source attribution and license/provenance metadata with each entry.
- Provide opt-out, export, and deletion paths for contributors where applicable.

## Security and quality rules

- No raw conversation uploads by default.
- No credentials, private keys, tokens, personal contact information, or local user paths in public knowledge.
- User feedback is a signal, not proof of correctness.
- Code claims should include reproducible tests or source references where possible.
- Model-generated summaries and proposed fixes must be independently evaluated before promotion.
- Conflicting knowledge should be versioned and reviewed, not silently overwritten.
- A poisoned or incorrect release must be revocable, with clients able to roll back.
- Community learning must not alter tool permissions, safety policy, or trusted system prompts.

## Not implemented yet

This is the shared data contract and local release gate, not a complete hosted service. Moderation UI, authenticated submission API, GitHub release automation, signed manifests, synchronization clients, analytics, and opt-in training pipelines remain separate deliverables. The current queue is an adapter over host-provided key-value storage; production hosting still needs authentication, encryption at rest, abuse throttling, reviewer authorization, and durable cross-process transactions. This separation prevents the local runtime from pretending that knowledge has been uploaded or globally synchronized when it has not.
