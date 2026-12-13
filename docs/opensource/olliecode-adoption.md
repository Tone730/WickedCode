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
| Observer / Reflector memory | Ollie v0.5.0 describes an asynchronous Observer, a compression Reflector, buffered chunks, and SQLite-backed session observations. | Added provider-neutral observation validation, priority-aware context budgeting, background-buffer threshold planning, safe Observer/Reflector prompts and parsing, and host-storage-injected per-session persistence under `wicked/runtime/agent-observations*`. Model invocation and automatic loop integration remain future work. |
| Configurable autonomy and tool permissions | Ollie v0.4.0 documents paranoid, cautious, balanced, and autonomous profiles with per-tool overrides. | Wicked Operator already has safe/flexible/developer execution modes and explicit approval gates. Preserve those controls; next step is a unified settings surface for per-tool review preferences, without bypassing immutable command/path checks. |
| Subagents and parallel tasks | Ollie documents named subagents, restricted tool sets, delegation depth limits, and parallel task calls. | Wicked Code has specialized agent roles and native OpenCode sessions. A first-class team/delegation coordinator is still a follow-up; do not duplicate OpenCode's native agent execution engine. |
| Project instructions and custom agents | Ollie supports global/project AGENTS.md files, markdown agent definitions, and `/init`. | OpenCode already supplies project instruction support; Wicked Code has bundled specialist profiles. A user-facing agent profile manager and project-instruction generator remain candidates. |
| Slash commands and keyboard-driven TUI | Ollie exposes `/mode`, `/model`, `/session`, `/theme`, `/compact`, and keyboard shortcuts in its terminal UI. | Map equivalent actions into Wicked Code's GUI command/search surfaces instead of transplanting the terminal UI framework. |
| Themes | Ollie ships Ollie, Catppuccin, Dracula, Nord, Tokyo Night, and Monokai terminal palettes. | Wicked Code already has selectable cyberpunk, Wicked Fire, and Wicked Mono backgrounds. Adapt the palettes as optional UI color themes rather than treating them as background images. |
| Auto JB prompt toggle | Documented by the GitLab fork. | Do not copy a prompt intended to bypass safeguards. Wicked Code should instead provide transparent, configurable review/approval behavior while retaining platform safety and native permission controls. |

## Implementation notes

Custom specialist profiles now have a persistent server-side registry exposed through the agent-router RPC contract. The registry validates profile fields, caps the number of profiles, supports primary/subagent/all modes, and provides list, save, disable, and remove operations. Profile permission settings are user-authored preferences only; Wicked Code never blocks or rejects a tool call because of a custom profile. Native OpenCode permissions and platform approvals remain authoritative. The Model Hub now includes a persistent profile editor. Matching active OpenCode agent IDs receive the profile guidance and optional temperature; the model-resolution hook also applies an optional model when it is present and enabled in the active provider's inventory and the profile mode matches the primary/subagent kind. Cross-provider switching is not supported by the host hook. Profile permission rules are stored as user preferences and are never enforced by Wicked Code to block or reject a tool call. They do not grant access or override native OpenCode permissions. Max-iteration values remain declarative because the host hook does not expose a reliable per-profile iteration budget. Profiles do not automatically create or launch OpenCode agents.

The observational-memory modules are foundations, not a claim of feature parity with Ollie's full live Observer/Reflector orchestration. The host must still call an appropriate model, schedule background work, inject the resulting memory into agent context, and manage user-visible memory controls. Keep raw notes local by default and make retention/deletion explicit.

## Licensing and reuse notes

Both projects identify their source as MIT. Before copying any source files, verify the exact upstream repository, current LICENSE text, file-level copyright notices, dependency licenses, and provenance. Prefer small, attributable adaptations over importing a second OpenCode fork wholesale. Preserve upstream notices and record source commit/revision for any copied code.

## References

- olliEcode Free source and README: https://gitlab.com/123-group5802346/olliecode
- Ollie Code repository and README: https://github.com/ollielabs/olliecode
- Ollie Code README feature details: https://github.com/ollielabs/olliecode/blob/main/README.md
