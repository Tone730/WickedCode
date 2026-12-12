# Contributing to Wicked Code

## Current status

The repository is being bootstrapped. The initial application source has not yet been imported. Do not treat planned paths or features in the README as implemented.

## Engineering expectations

- Prefer upstream OpenCode components where they meet the requirements.
- Keep Wicked Code-specific branding and product features in focused layers.
- Keep provider adapters behind common interfaces; avoid hard-coding one model vendor into the agent runtime.
- Never commit API keys, access tokens, personal data, model weights, or local machine configuration.
- Validate model identifiers and filesystem paths; avoid shell-string interpolation for process execution.
- Bind local inference servers to loopback by default and generate per-process credentials.
- Keep tool execution permissioned and auditable. Autopilot must support approval gates and a visible activity log.
- Document hardware/backend limitations instead of claiming universal AMD/NVIDIA compatibility.

## Before submitting

Run the repository's available formatting, type-check, unit-test, and build commands. Add tests for provider routing, model discovery, hardware-profile selection, and security-sensitive behavior as those components are introduced.
