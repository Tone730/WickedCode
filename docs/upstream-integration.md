# Upstream OpenCode integration

Wicked Code tracks the official OpenCode repository as a Git submodule at `upstream/opencode`.

## Pinned revision

- Upstream: https://github.com/anomalyco/opencode
- Branch observed during audit: `dev`
- Pinned commit: `07a1a43eb8454276548cb488ce31b852154319b6`

The submodule pointer is pinned to a commit, not a moving branch. This keeps builds reproducible and makes upstream changes reviewable.

## Clone and initialize

```bash
git clone https://github.com/Tone730/WickedCode.git
cd WickedCode
git switch develop
git submodule update --init --recursive
```

To clone in one step:

```bash
git clone --recurse-submodules --branch develop https://github.com/Tone730/WickedCode.git
```

The upstream application source is then available under `upstream/opencode/`.

## Update policy

Do not blindly follow upstream `dev`. To evaluate an update:

1. Fetch upstream tags and branches inside the submodule.
2. Select a specific upstream commit.
3. Review the diff, package/runtime changes, provider changes, and security-sensitive changes.
4. Run upstream lint, typecheck, tests, and the Windows desktop build where available.
5. Update the gitlink in a dedicated Wicked Code commit and record the new commit and validation results here.

Keep Wicked Code branding, product-specific UI, model catalog, hardware detection, and orchestration changes in a clearly separated layer wherever practical. Avoid editing upstream files when a plugin, adapter, theme, or wrapper can provide the behavior.

## Licensing

OpenCode is MIT-licensed in the audited revision. Preserve its license and copyright notices in the submodule and in any redistributed derivative. Recheck the license and notices at every upstream revision change.

## Validation status

The submodule pointer and repository tree were verified on GitHub. This integration step does not mean the source has been cloned locally, dependencies installed, or the app built. Those checks remain outstanding.