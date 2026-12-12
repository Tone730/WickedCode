# Wicked Operator

Wicked Operator is the supervised desktop/terminal control layer for Wicked Code. It is designed to go beyond a one-shot command runner by providing a stable host boundary for workspace inspection, build/test execution, desktop automation adapters, task plans, audit trails, and resumable operations.

## Current implementation

- `command-policy.ts`: workspace-bound executable allowlist, argv-only execution contract, risk classification, approval requirement, and blocks for shell wrappers, privilege escalation, destructive history/deletion commands, path traversal, and credentials on command lines.
- `operator.ts`: host adapter with bounded timeout/output, explicit approval callback for writes/builds/network actions, and structured execution results.
- Tests verify the policy and host approval boundary.

## Host integration still required

The desktop host must implement `OperatorHost.run` using a process API that accepts an executable and argv separately (never shell interpolation), sets the selected workspace as cwd, strips secrets from the child environment, kills timed-out processes, caps stdout/stderr, and records an audit event. The UI must show the exact executable, arguments, working directory, purpose, and expected risk before approval.

`computer-use.ts` now defines the permission and action controller for a future OS accessibility adapter. It separates screen-read, accessibility-read, input-control, and external-action permissions; the adapter classifies sensitive controls; irreversible actions require confirmation; and emergency-stop disables input control. A real Windows/macOS accessibility implementation is still required before arbitrary desktop screenshots, mouse, or keyboard control is available. Never silently install drivers, inject into unrelated processes, or bypass OS permission prompts.

## Roadmap

- [x] Policy and approval contracts.
- [x] Bind the desktop panel to the Electron main-process file picker, workspace selector, and native command process API.
- [x] Expose the model-callable `wicked_operator` tool through OpenCode's permission-aware bash tool and shared command-risk policy.
- [ ] Add a task orchestrator with resumable steps, cancellation, checkpoints, and a review agent.
- [ ] Implement a Windows/macOS accessibility / Computer Use adapter with user-visible control and emergency stop.
- [ ] Add audit history, output artifacts, and rollback-aware patch application.
- [ ] Add Windows integration tests and installer packaging.
