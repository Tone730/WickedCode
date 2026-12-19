# CLI tool integrations

Wicked Code keeps a curated, optional CLI catalog so users can discover command-line tools without making every tool a required dependency.

## ComfyUI workflow tools

| Tool | Command | Primary use | Upstream |
|---|---|---|---|
| Comfy CLI | `comfy` | Install/launch ComfyUI, manage custom nodes and models, validate and run workflows, inspect jobs, and download outputs | https://github.com/Comfy-Org/comfy-cli |
| ComfyUI Skill CLI | `comfyui-skill` | Agent-friendly workflow discovery, validation, execution, queue/job status, multi-server management, and model/node discovery | https://github.com/HuangYuChuh/ComfyUI_Skill_CLI |

Comfy CLI is GPL-3.0 and is an optional external dependency; Wicked Code does not vendor or relicense it. The official README currently documents Python 3.10+ and Windows, macOS, and Linux support. On Windows, activate a project virtual environment, run `pip install comfy-cli`, then use `comfy setup` for guided setup or `comfy install` for direct local installation. Pin the CLI release in reproducible environments. The Skill CLI project is MIT-licensed. Review each upstream project's current license and release before installing.

### Comfy CLI capabilities and operating notes

The official CLI exposes a structured command surface for automation:

- `comfy setup` — guided local/cloud setup and agent-skill installation.
- `comfy install`, `comfy launch`, `comfy update`, and `comfy stop` — manage local instances.
- `comfy node` and `comfy extension` — manage custom nodes and frontend extensions.
- Model download helpers — retrieve model files from supported registries and direct URLs.
- `comfy validate --workflow <file>` — check workflow node/model readiness before generation.
- `comfy run --workflow <file>`, `comfy jobs`, and `comfy download` — submit workflows, inspect/wait for jobs, and collect outputs.
- `--json` — return structured command envelopes suitable for agent orchestration and CI.
- `comfy skills` — install and inspect bundled agent guidance.

Cloud/partner runs are not equivalent to local inference: Comfy Cloud requires sign-in and generation may spend credits. Wicked Code must show the selected target (local, cloud, or partner), any account requirement, and estimated cost before a cloud/partner run. Read-only discovery and validation should not silently trigger paid generation.

Official references: [Comfy CLI README](https://github.com/Comfy-Org/comfy-cli/blob/main/README.md), [Comfy CLI product guide](https://comfy.org/cli), and [Comfy MCP documentation](https://docs.comfy.org/agent-tools/mcp).
## Coding-agent companions

The catalog includes optional terminal agents for different model ecosystems and workflows:

- Codex CLI — https://github.com/openai/codex
- Gemini CLI — https://github.com/google-gemini/gemini-cli
- Qwen Code — https://github.com/QwenLM/qwen-code
- Goose CLI — https://github.com/block/goose
- OpenHands SDK/CLI — https://github.com/OpenHands/software-agent-sdk
- Aider — https://github.com/Aider-AI/aider

These are companion runtimes, not replacements for Wicked Code's core agent loop. Integration should use a reviewed process, ACP, or MCP adapter and must preserve workspace scoping, tool permissions, and user approval.

## General development and API CLI tools

The expanded catalog also covers:

- Git and GitHub CLI for version control, worktrees, issues, pull requests, and Actions. Operator allows reviewed read commands and approval-gates selected writes; generic `gh api`, secrets, token extraction, and unreviewed subcommands are blocked.
- Docker and just for reproducible development environments and task recipes.
- ripgrep and fd for fast repository search and file discovery.
- jq and yq for structured JSON/YAML processing.
- HTTPie and Hurl for API exploration and declarative HTTP tests.
- OpenAPI diff and Spectral for API contract linting and compatibility review.
- grpcurl and Buf for gRPC/Protocol Buffers inspection, generation, and breaking-change checks.
- Postman CLI and Bruno CLI for version-controlled REST/API collections and CI assertions.
- Qdrant, Chroma, and LanceDB as optional local-first vector stores for future RAG/project indexing.
- cargo-deny for Rust dependency policy checks.
- uvx for isolated Python CLI tools and FFprobe for media inspection.
- Hugging Face CLI for model and dataset discovery/download workflows.


## Git hosting, MCP, and API integrations

Wicked Code's developer catalog now includes:

- Git and GitHub CLI for local history, branches, remotes, issues, pull requests, releases, and Actions.
- GitLab CLI and Gitea/Forgejo CLI for other source-hosting platforms.
- GitHub's official remote MCP server, plus GitLab and Atlassian MCP integration candidates.
- Playwright MCP for authorized browser testing; Sentry MCP for error/trace investigation.
- Docker MCP, PostgreSQL MCP, SQLite MCP, Fetch MCP, Memory MCP, and Sequential Thinking MCP as optional connectors.
- MCP Inspector for debugging server capabilities and protocol behavior.
- REAPER/ReaScript for scriptable audio editing and rendering.

GitHub remote MCP endpoint: `https://api.githubcopilot.com/mcp/`. Wicked Code uses host-managed OAuth. The integration does not collect a PAT in chat or persist one in plugin settings. The actual toolset is determined by the GitHub account's permissions.

The catalog is discovery metadata, not an assertion that every MCP server is installed or connected. Use a managed connector lifecycle with explicit transport, auth, health, tool/resource/prompt inventory, and per-tool allow/ask/deny policy. Keep remote writes, merges, releases, database mutations, and workflow changes approval-gated.

## Discovery API

The runtime catalog exposes `listCliDeveloperTools()` to return only entries whose `kind` is `cli`. Existing `listDeveloperTools(category?)` and `findDeveloperTool(id)` remain available for category and exact-ID lookups.

The catalog is descriptive metadata; it does not install or execute commands. Any future CLI runner must route argv through Wicked Operator's command policy, workspace path checks, timeout/output limits, and approval rules. Do not concatenate user input into shell commands or invoke shell wrappers.

## ComfyUI integration guidance

Wicked Code's built-in ComfyUI client remains the native, loopback-only integration for status, node metadata, queue/history, and approval-gated workflow submission. The external CLIs are optional alternatives for setup, model/custom-node management, multi-server operations, and terminal automation. Avoid silently switching a user's configured ComfyUI server to a cloud target. Cloud generation may require sign-in and credits; always show the selected target and estimated cost before a cloud submission.
