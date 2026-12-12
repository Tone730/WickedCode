# Ollie Code / olliEcode research and adoption

Research date: 2026-12-12

## Disambiguation

There are two similarly named public projects:

1. **olliEcode Free** (https://gitlab.com/123-group5802346/olliecode) is described by its public source README as an MIT-licensed OpenCode fork. Its documented differentiator is a Settings toggle named Auto JB, with an editable prompt stored in the core plugin prompt file. The source export says private release-signing and license infrastructure are not included.
2. **Ollie Code** (https://github.com/ollielabs/olliecode) is a separate MIT-licensed, Ollama-powered agentic coding tool. Its README describes local/cloud Ollama model support, Plan/Build/Explore modes, file and search tools, command execution, persistent sessions, and theme choices.

Do not confuse these projects or assume they share code. The GitLab source page was discoverable, but direct GitLab source retrieval was not available during this review; its README and file listing are the basis for the limited feature claims above.

## Useful ideas for Wicked Code

| Idea | Wicked Code status | Adoption |
|---|---|---|
| Plan / Build / Explore modes | Existing OpenCode built-in role mapping already maps plan, build, and explore to planner, coder, and researcher. | Added explicit typed mode profiles and tests in agent-roles.ts. Plan and Explore are marked read-only; Build remains subject to native permission checks. |
| Local Ollama models | Existing local runtime discovery, model hub, model pull, capability routing, and primary/fallback assignments. | Continue strengthening local-first model setup and readiness feedback. |
| File read/write, search, command tools | Existing Wicked Operator and OpenCode tools. | Preserve workspace boundaries and native approval for mutations. |
| Persistent sessions | Provided by the OpenCode foundation. | Keep native session storage and session UX rather than duplicating it. |
| Themes | Wicked Code already has selectable cyberpunk, Wicked Fire, and Wicked Mono backgrounds. | Consider adding a curated theme pack, with accessible contrast checks. |
| Auto JB prompt toggle | Documented by the GitLab fork. | Do not copy a prompt intended to bypass safeguards. Wicked Code should instead provide transparent, configurable review/approval behavior while retaining platform safety and native permission controls. |

## Licensing and reuse notes

Both projects identify their source as MIT. Before copying any source files, verify the exact upstream repository, current LICENSE text, file-level copyright notices, dependency licenses, and provenance. Prefer small, attributable adaptations over importing a second OpenCode fork wholesale. Preserve upstream notices and record source commit/revision for any copied code.

## References

- olliEcode Free source and README: https://gitlab.com/123-group5802346/olliecode
- Ollie Code repository and README: https://github.com/ollielabs/olliecode
- Ollie Code README feature details: https://github.com/ollielabs/olliecode/blob/main/README.md
