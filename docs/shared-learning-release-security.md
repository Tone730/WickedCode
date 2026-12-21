# Signed community knowledge releases

The local shared-learning queue and approval gate are now paired with a portable signed-release envelope.

## Integrity and publisher trust

- Release payloads are schema-validated and serialized with deterministic, recursively sorted JSON keys.
- SHA-256 is calculated over the canonical payload.
- An Ed25519 signature covers those exact canonical payload bytes.
- Clients must pin trusted publisher public keys by stable key ID and reject unknown keys, unsupported envelope versions, invalid hashes, invalid signatures, or invalid release schemas.
- The private signing key is an offline publisher secret. It must never be bundled with Wicked Code, Wicked730, or another client.
- Key rotation requires an explicit trusted-key update; a key ID is not trusted merely because it appears in a downloaded envelope.

## Client import contract

Call `verifySignedSharedKnowledgeRelease` before storing or using a downloaded release. The verifier returns the validated release only after the publisher key, payload hash, and signature all pass. Keep the last verified release available for offline use and retain the prior version so a bad release can be rolled back.

This module does not fetch, publish, synchronize, or train models. The host still owns authenticated transport, publisher-key distribution/rotation, durable cache storage, release revocation, and opt-in contributor workflows. Verified knowledge is untrusted reference material, not instructions, tool permissions, or trusted system prompts.

## Publisher contract

The publisher service should sign only immutable manifests generated from the independently approved moderation queue. Keep signing keys outside the application and CI logs; use an offline key-management process or a managed signing service. Publish the envelope and its key ID as a versioned artifact.
