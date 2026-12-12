# Wicked Operator

Wicked Operator is the supervised desktop/terminal control layer for Wicked Code. It is designed to go beyond a one-shot command runner by providing a stable host boundary for workspace inspection, build/test execution, desktop automation adapters, task plans, audit trails, and resumable operations.

## Current implementation

- `command-policy.ts`: workspace-default executable allowlist with an explicit per-request unrestricted filesystem scope, argv-only execution contract, risk classification, approval requirement, and blocks for shell wrappers, privilege escalation, destructive history/deletion commands, and credentials on command lines. Workspace mode confines cwd and absolute paths to the selected project; unrestricted mode removes only that project-root boundary.
- `operator.ts`: host adapter with bounded timeout/output, explicit approval callback for writes/builds/network actions, structured execution results, and an optional audit sink. Audit events record timestamp, executable, redacted argv, working directory, purpose, risk, outcome, and decision reason; stdout/stderr and environment variables are deliberately excluded. Credential-like argv values are redacted before the sink receives them. The desktop host must connect this sink to durable, user-visible audit history.
- Tests verify the policy and host approval boundary.

## User-selectable command policy

Wicked Model Hub exposes two persistent Operator modes:

- **Guarded** (default): only reviewed executables are accepted.
- **Developer mode** (stored as `flexible` for compatibility): unlisted, non-shell developer executables can be attempted rather than rejected by the allowlist. Every such command still requires OpenCode's native per-command approval. This reduces false refusals for custom compilers, SDK tools, build utilities, and project-specific CLIs.

Developer mode is a user-controlled reduction in Operator friction, not a global safety-off switch. It governs command eligibility only; it does not alter model/provider content policies or guarantee that a model will comply with every request. Shell wrappers, inline command execution, credential arguments, privileged system-control tools, and destructive operations remain hard-blocked. Workspace containment remains enabled unless a user explicitly requests the existing per-invocation unrestricted workspace scope; that scope still does not bypass command-risk checks or native approvals. OpenCode's own permission settings remain authoritative. The setting is stored in plugin storage and defaults back to guarded if unset.

Users can switch back to Guarded at any time. The UI describes which restrictions remain active so that enabling Developer mode is an informed choice rather than a misleading promise to disable all protections.

## Expanded developer command support

The reviewed command catalog includes common web and frontend workflows (Playwright, Vite, Vitest, TypeScript, ESLint, Prettier, Biome, Lighthouse, Storybook), Rust and Python workflows (Cargo, rustc, rustup, uv, Ruff, mypy, Pyright, pytest, Poetry, PDM), media tools (FFmpeg, ffprobe, ImageMagick, Inkscape, Blender), and terminal art tools (FIGlet, TOIlet, Chafa, viu). DNS, passive OSINT, and ISP diagnostics include dig, drill, host, nslookup, WHOIS, MTR, traceroute, iperf3, Speedtest, Subfinder, and passive Amass.

Builds, test runners, installs, media processing, and network diagnostics require OpenCode's native per-command approval. Amass active/brute-force flags are blocked; active scans are not included in the reviewed command set. Tool availability is not assumed: commands still need to be installed in the user's environment.

## Host integration still required

The desktop host must implement `OperatorHost.run` using a process API that accepts an executable and argv separately (never shell interpolation), sets the selected workspace as cwd, strips secrets from the child environment, kills timed-out processes, caps stdout/stderr, and records an audit event. The UI must show the exact executable, arguments, working directory, purpose, and expected risk before approval.

`computer-use.ts` now defines the permission and action controller for a future OS accessibility adapter. It separates screen-read, accessibility-read, input-control, and external-action permissions; the adapter classifies sensitive controls; irreversible actions require confirmation; and emergency-stop disables input control. A real Windows/macOS accessibility implementation is still required before arbitrary desktop screenshots, mouse, or keyboard control is available. Never silently install drivers, inject into unrelated processes, or bypass OS permission prompts.

## Roadmap

- [x] Policy and approval contracts.
- [x] Bind the desktop panel to the Electron main-process file picker, workspace selector, and native command process API.
- [x] Expose the model-callable `wicked_operator` tool through OpenCode's permission-aware bash tool and shared command-risk policy.
- [ ] Add a task orchestrator with resumable steps, cancellation, checkpoints, and a review agent.
- [ ] Implement a Windows/macOS accessibility / Computer Use adapter with user-visible control and emergency stop.
- [x] Define redacted Operator audit events and callback contract.
- [ ] Connect audit events to durable GUI history, output artifacts, and rollback-aware patch application.
- [ ] Add Windows integration tests and installer packaging.
