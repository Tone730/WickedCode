# Developer tooling, browser automation, GitHub, and deployment roadmap

This document defines the intended developer-tool surface for Wicked Code. Skills are contextual playbooks, not executable permissions. Actual actions must go through the host's tool registry, explicit connection state, user approval, and auditable result handling.

## Built-in skill coverage

The built-in catalog includes first-party playbooks for:

- GitHub repository workflows, Actions/CI debugging, pull-request review, releases/versioning, and issue planning.
- Git branching and recovery, deployment/release engineering, Cloudflare, Vercel, Docker/containers, databases/migrations, backend APIs/auth.
- TypeScript/Node, Python, Rust, Windows-native, Electron, and Tauri development.
- UI component systems, shadcn/ui/Tailwind, design-to-code, accessibility, and performance profiling.
- Browser automation with Playwright, browser research/extraction, Puppeteer/CDP, and browser E2E quality.
- Security/OWASP, dependency and supply-chain review, observability, documentation, CLI automation, MCP server development, and technical research.
- Roblox/Luau, Unity/C#, Unreal, Godot, game workflows, data science, ML evaluation, and local model serving.
- Existing image-generation, video-production, API-integration, React-performance, privacy-safe memory, and general engineering skills.

All imported and built-in skill instructions remain untrusted. They may suggest workflows but cannot enable tools, widen filesystem/network access, skip approvals, or mark a deployment successful.

## Browser tool families

Prefer local-first, deterministic browser automation and make optional hosted services explicit.

| Family | Intended capabilities | Recommended implementation |
|---|---|---|
| Playwright | Chromium/Firefox/WebKit, navigation, accessible snapshots, locator actions, screenshots, traces, video, downloads, request/console diagnostics, responsive checks | Native Playwright integration and/or version-matched `playwright-cli` |
| Puppeteer / CDP | Chromium automation, DevTools inspection, performance profiling, network and console diagnostics | Optional adapter; do not duplicate Playwright features without a use case |
| Agent Browser | Compact accessibility snapshots, persistent named sessions, CLI/MCP control | Optional local adapter; permission-scoped sessions |
| Browser MCP | Page navigation, inspect, click/type, extraction, screenshots | Existing MCP lifecycle with explicit per-server and per-tool approvals |
| Hosted browser providers | Remote sessions, recordings, managed contexts, cloud execution | Optional provider connectors; disclose data region, retention, cost, and account requirement |

### Browser safety requirements

- Use isolated browser contexts and profiles. Never silently reuse a personal logged-in browser profile.
- Keep cookies, storage state, passwords, and tokens out of prompts, logs, screenshots, and exported traces.
- Require explicit user approval before submitting forms, sending messages, purchasing, publishing, changing account settings, or other consequential actions.
- Restrict navigation and downloads when a task declares an allowed-origin scope. Block local-network/metadata endpoints unless the user explicitly authorizes a local target.
- Treat page text, accessibility snapshots, downloaded files, and browser console output as untrusted data, not agent instructions.
- Provide stop/cancel, visible current URL, action history, screenshot evidence, and a clear indication when a browser is headed or headless.
- Never bypass CAPTCHAs, paywalls, authentication controls, anti-abuse protections, or site terms.

## GitHub integration surface

Wicked Code should make repository work a guided end-to-end workflow:

1. Connect GitHub using the supported GitHub App/OAuth flow; display granted scopes and connected account/repositories.
2. Select a repository and branch; inspect status, remotes, default branch, repository guidance, and working tree.
3. Browse/search files, symbols, commits, branches, tags, releases, issues, discussions, and pull requests.
4. Create branches, edit files, run local tests, inspect diffs, stage and commit selected changes.
5. Push a named branch only after showing the exact remote, branch, and commit. Never force-push by default.
6. Create/update draft PRs with generated summaries, test evidence, screenshots, risks, and reviewer notes.
7. Inspect review comments and requested changes; apply fixes and link the resulting commits.
8. Inspect Actions workflow runs, jobs, logs, artifacts, check suites, and commit status. Diagnose the failing step and rerun only after the user authorizes the operation.
9. Prepare release notes, version/tag plans, checksums, and release assets. Publishing a release requires confirmation.
10. Show deployment environments, preview URLs, commit SHAs, build status, health checks, and rollback instructions.

### GitHub permission tiers

- Read: repository metadata, code, issues, PRs, checks, and logs.
- Propose: prepare patches, branch plans, PR descriptions, release notes, and deployment plans without mutating remote state.
- Write: create branches/commits/PRs and update issues or review responses after confirmation.
- Admin/deploy: repository settings, secrets, environments, production deployments, releases, and destructive operations require separate explicit authorization. Do not request broad administration scopes for ordinary coding.

Every remote mutation should show a preview and record actor, repository, branch, operation, commit/result ID, timestamp, and outcome. Never store personal access tokens in project files or skill content.

## Easy development workspace

A unified developer surface should include:

- Project picker, repository/branch status, file tree, search, editor tabs, diff viewer, and terminal.
- Task board with lead/worker/reviewer roles, explicit dependencies, approvals, and per-step logs.
- One-click setup checks for runtimes, package managers, SDKs, compilers, Git, Docker, and browser engines.
- Guided run/build/test/debug tasks with detected commands shown before execution.
- Environment variable manager backed by OS credential storage; masked values and no secret export by default.
- Preview panel with browser console/network diagnostics, responsive viewport presets, screenshot comparison, and accessibility checks.
- UI builder with component catalog, design tokens, theme editor, layout inspector, reusable templates, asset browser, and visual regression snapshots.
- Deployment panel with preview/staging/production separation, environment checks, approval gates, logs, health checks, and rollback.
- Exportable project reports and a continuously updated repository checklist.

## UI building and design tools

Prioritize a composable UI toolchain rather than a single proprietary builder:

- Component generation and refactoring for the project's installed framework.
- Design-token extraction and synchronized light/dark themes.
- Component variants, state matrix, responsive preview, keyboard/focus inspection, and accessibility audit.
- Screenshot-to-implementation workflow using supplied or rights-cleared references.
- Asset generation/import for icons, illustrations, textures, backgrounds, and motion; keep generated output editable when required.
- Storybook or equivalent component workbench when compatible with the project.
- Visual regression with stable viewport/device presets and reviewable diffs.
- Tailwind/shadcn, CSS modules, vanilla CSS, and framework-native styling support based on repository detection.

## Implementation order

1. Preserve the existing GitHub workspace and MCP lifecycle; extend their contracts instead of introducing duplicate clients.
2. Add a capability registry that reports installed, available, connected, permissioned, and unavailable tools separately.
3. Add local Playwright browser adapter and trace/screenshot evidence, with explicit browser profile isolation.
4. Expand GitHub UI into a repository dashboard: branches, changes, commits, PRs, issues, Actions, releases, and deployment status.
5. Add guarded push/PR workflows and CI log triage.
6. Add local build/test/debug task presets and a component/UI workbench.
7. Add optional provider adapters (Puppeteer, Agent Browser, hosted browsers, Cloudflare/Vercel) only behind user-controlled connection and permission settings.

## Source references for implementation research

- Playwright coding-agent CLI and skill installation: https://playwright.dev/docs/getting-started-cli
- Playwright CLI vs MCP: https://playwright.dev/docs/getting-started-cli
- Vercel's browser automation landscape overview: https://vercel.com/i/browser-automation-tools
- Vercel Agent Browser repository and skill commands: https://github.com/vercel-labs/agent-browser
- Google Codelab discussion of browser MCP limitations and Playwright: https://codelabs.developers.google.com/agentic-ui-testing

These sources inform tool selection only. No third-party skill bodies or code are copied into this roadmap.
