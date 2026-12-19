# Wicked Operator

Wicked Operator is the supervised desktop/terminal control layer for Wicked Code. It is designed to go beyond a one-shot command runner by providing a stable host boundary for workspace inspection, build/test execution, desktop automation adapters, task plans, audit trails, and resumable operations.

## Current implementation

- `command-policy.ts`: workspace-default executable allowlist with an explicit per-request unrestricted filesystem scope, argv-only execution contract, risk classification, approval requirement, and blocks for shell wrappers, privilege escalation, destructive history/deletion commands, and credentials on command lines. Workspace mode confines cwd and absolute paths to the selected project; unrestricted mode removes only that project-root boundary.
- `operator.ts`: host adapter with bounded timeout/output, explicit approval callback for writes/builds/network actions, structured execution results, and an optional audit sink. Audit events record timestamp, executable, redacted argv, working directory, purpose, risk, outcome, and decision reason; stdout/stderr and environment variables are deliberately excluded. Credential-like argv values are redacted before the sink receives them. The desktop host must connect this sink to durable, user-visible audit history.
- `continuous-run-profile.ts`: tested policy foundation for Infinity-style runs. It requires finite round/duration/token budgets, caps retries and prompt count/size, rotates prompts deterministically, keeps mutation approvals mandatory, and fails closed if a configured cloud-spend ceiling has no usage telemetry. `continuous-run-engine.ts` executes bounded rounds through an injected host; it does not yet connect to a live model provider or expose a run-profile UI.
- `continuous-run-recovery.ts` detects interrupted checkpoints and requires an explicit abandon or acknowledged retry decision. The full checkpoint snapshot is compared before applying a decision to reject stale reviews. Recovery decisions are included in the same atomic checkpoint write: action, timestamp, last confirmed round, interrupted round, and duplicate-side-effect acknowledgement. The audit is capped at 100 entries and excludes prompts, model output, credentials, and tool results. The Operator recovery review UI and live model-session integration are still pending.\n- Tests verify the policy, checkpoint validation, recovery decisions, and host approval boundary.

## User-selectable command policy

Wicked Model Hub exposes two persistent Operator modes:

- **Guarded** (default): only reviewed executables are accepted.
- **Developer mode** (stored as `flexible` for compatibility): unlisted, non-shell executables are not rejected solely because they are absent from Wicked Code's reviewed allowlist. Execution still goes through OpenCode's native permission flow. This reduces false refusals for custom compilers, SDK tools, build utilities, and project-specific CLIs.

**Prompt privacy and scope:** this command-policy setting evaluates structured tool calls (executable, arguments, working directory, and declared purpose). It does not inspect, classify, score, or retain the user's natural-language prompt. It is not a general prompt monitor or content filter. Chat history and provider-side data handling are governed separately by the app and the selected model provider.

Developer mode is a user-controlled reduction in Operator friction, not a global override of the model provider or host application. It governs local tool eligibility only and does not change model/provider content policies. The host's native permission flow remains authoritative for execution. Shell wrappers, inline command execution, credential arguments, privileged system-control tools, and destructive operations remain blocked by the current Operator implementation. Workspace containment remains enabled unless a user explicitly requests the existing per-invocation unrestricted workspace scope. The setting is stored in plugin storage and defaults back to guarded if unset.

Users can switch modes at any time. The UI now distinguishes prompt handling from local tool execution so users are not led to believe that changing this setting changes provider policies or disables the host's own permissions.

## Expanded developer command support

The reviewed command catalog includes common web and frontend workflows (Playwright, Vite, Vitest, TypeScript, ESLint, Prettier, Biome, Lighthouse, Storybook), Rust and Python workflows (Cargo, rustc, rustup, uv, Ruff, mypy, Pyright, pytest, Poetry, PDM), media tools (FFmpeg, ffprobe, ImageMagick, Inkscape, Blender), and terminal art tools (FIGlet, TOIlet, Chafa, viu). DNS, OSINT, and ISP diagnostics include dig, drill, host, nslookup, WHOIS/RDAP, doggo, kdig, dnsx, PureDNS, shuffledns, MassDNS, DNSRecon, dnsgen, dnstwist, Fierce, MTR, traceroute/PathPing, PsPing, ethtool, iperf3, Speedtest, Subfinder, passive Amass, recon-ng, gau, waybackurls, ProjectDiscovery httpx, Naabu, Nmap, Nuclei, ASNmap, tcpdump, TShark, and Wireshark. Network commands are approval-gated; active enumeration, crawling, port scans, vulnerability templates, throughput tests, and packet capture must use explicit authorized targets and bounded rates/durations. Reverse-engineering CLIs include radare2/Rizin, Frida, DynamoRIO, FLOSS, capa, JADX, Apktool, ILSpy, RetDec, rev.ng, GoReSym, and Kaitai Struct Compiler; these require per-command approval, and runtime instrumentation must remain scoped to authorized isolated targets.

Builds, test runners, installs, media processing, and network diagnostics require OpenCode's native per-command approval. In Developer mode, project script/module execution through Node or Python and package-manager execution/scaffolding/linking/publishing commands can also be attempted with native approval; inline interpreter code, stdin execution, and package-manager login/configuration commands remain unavailable through this tool. Amass active/brute-force flags are blocked; active scans are not included in the reviewed command set. Tool availability is not assumed: commands still need to be installed in the user's environment.

## Host integration still required

The desktop host must implement `OperatorHost.run` using a process API that accepts an executable and argv separately (never shell interpolation), sets the selected workspace as cwd, strips secrets from the child environment, kills timed-out processes, caps stdout/stderr, and records an audit event. The UI must show the exact executable, arguments, working directory, purpose, and expected risk before approval.

`computer-use.ts` now defines the permission and action controller for a future OS accessibility adapter. Screen-read, accessibility-read, input-control, and external-action permissions can be requested, granted, and revoked independently; a session can start with only the scopes the user selects, and denying one optional scope does not disable the others. The adapter classifies sensitive controls; external or sensitive actions require confirmation; and emergency-stop disables the entire session. A real Windows/macOS accessibility implementation is still required before arbitrary desktop screenshots, mouse, or keyboard control is available. Never silently install drivers, inject into unrelated processes, or bypass OS permission prompts.

## Roadmap

- [x] Policy and approval contracts.
- [x] Bind the desktop panel to the Electron main-process file picker, workspace selector, and native command process API.
- [x] Expose the model-callable `wicked_operator` tool through OpenCode's permission-aware bash tool and shared command-risk policy.
- [x] Add a tested task runner with dependency ordering, per-step approval gates, cancellation, bounded results, and durable checkpoints; saved plans recover interrupted work and clear stale approvals on reload.\n- [x] Add a typed operation dispatcher that routes inspect/edit/command operations to a narrow host contract; regression tests cover dispatch, hash preconditions, argv-only commands, denial, cancellation, and unsupported review/report steps.\n- [ ] Wire the dispatcher to the Electron main-process handlers and expose start/pause/resume/retry/cancel controls only after end-to-end approval and recovery tests pass.\n- [ ] Connect review/report operations to a real model session with explicit input-step context and output limits.
- [x] Implement a Windows UIA adapter with temporary user-visible control permission, local control picker, native per-action approval, foreground revalidation, and Emergency stop. macOS adapter remains open.
- [x] Define redacted Operator audit events and callback contract.
- [ ] Connect audit events to durable GUI history, output artifacts, and rollback-aware patch application.
- [ ] Add Windows integration tests and installer packaging.


## Creative media, GIF, and short-form automation

- `wicked/runtime/media-pipeline.ts` builds validated, argv-only FFmpeg plans for looping animated GIFs (separate palette-generation and palette-use passes) and vertical short-form clips.
- Short-form exports target a 1080×1920, 9:16 H.264/AAC MP4 with optional subtitle burn-in, audio loudness normalization, and fast-start metadata. The planner supports YouTube Shorts and TikTok export profiles; it does not assume a platform's current upload duration or API limits.
- `auto-editor` can prepare silence/activity-based rough cuts, and Whisper/faster-whisper can produce timestamped subtitle drafts. Review edit decisions and captions before final render.
- Creative model catalog includes ComfyUI video workflows, LTX-Video, Wan video models, and Stable Video Diffusion. These are optional external model/tool integrations; availability, model license, and hardware fit must be checked on the target machine.
- Downloading media with yt-dlp is network-risk and requires native per-command approval. Use only content the user owns or is authorized to archive.
- Render/export is separate from upload/publishing. The planner never posts, uploads, schedules, or edits a channel account. Any future publishing adapter must use official supported APIs, account authorization, and explicit per-item confirmation. Never claim a post was published unless the platform confirms it.


The server plugin exposes this planner as `wicked_media_plan`. It supports GIF palette/render steps, a single vertical short, or a bounded batch of up to 20 timestamped clips. The assistant can propose candidate timestamps after reviewing supplied media; users should review each selection and rendered draft. Each generated FFmpeg step is then submitted separately to `wicked_operator`, preserving the native approval prompt.


## ElevenLabs Creative MCP

- Model Hub exposes an enable/disable control for the official hosted ElevenLabs MCP endpoint: `https://api.elevenlabs.io/v1/mcp`.
- The server registers it as `Wicked_ElevenLabs_Creative` with OAuth enabled; connection state is persisted in OpenCode plugin storage and restored at startup. Disconnect removes the runtime registration and reloads MCP configuration.
- The official connector can expose ElevenCreative generation and editing tools including speech, Scribe transcription, dubbing, music, sound effects, image/video generation, lip-sync, and Studio-related workflows. Exact available tools are controlled by the user's ElevenLabs workspace and can evolve independently of Wicked Code.
- The user must complete OAuth and grant workspace access. Generated media may consume account credits. Voice cloning/conversion requires rights to the source voice. The integration does not publish to social accounts automatically.


## Workspace file-management policy foundation

- `file-management.ts` defines workspace-relative path validation and a permission decision layer for list/read/preview/create/edit/copy/move/rename/delete operations.
- Read-only inspection requires the `workspace-read` scope. Mutations require `workspace-write` and an explicit host approval prompt that must display the exact source, destination, overwrite behavior, and item count.
- Secret-like paths (including environment files, credentials, tokens, private keys, and certificate/key extensions) require a separate `sensitive-files` scope and explicit approval. This is a conservative name-based warning boundary, not a content scanner or guarantee that every secret filename is recognized.
- Text writes are capped at 2 MiB per operation. Bulk operations are capped at 100 items; bulk deletion additionally requires `bulk-delete`.
- The policy also rejects unknown runtime operation names, same-source/destination moves, and accepts `.` or an empty path only when explicitly listing the workspace root. Regression tests cover these edge cases.
- The policy module deliberately does not touch the filesystem. The host must still canonicalize every existing path with `realpath`, validate the canonical target remains inside the selected workspace, defend against symlinks/junctions and TOCTOU races, and perform operations through the main process. The GUI now supports workspace listing, safe attachment, read-only UTF-8 text preview, and approval-gated exclusive new-file creation. Existing-file editing and the remaining CRUD operations are still pending.

## Computer-use and visual understanding roadmap

- `computer-use.ts` provides independently grantable/revocable screen-read, accessibility-read, input-control, and external-action scopes, plus sensitive-action confirmation and emergency stop.
- Windows now has one-shot Electron screen capture, screenshot-to-session vision handoff, read-only UIA inspection, and guarded Invoke/Toggle/Select actions with foreground-safe hotkey capture. This is not full unrestricted computer use: text/value entry, mouse/keyboard injection, continuous capture, and macOS support remain unimplemented.
- Image understanding must pass screenshots and user-selected images to a vision-capable model with bounded image dimensions/bytes and clear source labels. PDF/document parsing and OCR need their own bounded parsers; a thumbnail or metadata preview must never be described as full visual understanding.
- The UI exposes local screen/accessibility previews, temporary permission state, a searchable eligible-control picker, action history, and Emergency stop. No hidden background capture or silent control sessions.
- Keep browser automation (Playwright/CDP) as a separate adapter from full desktop control; browser access must not be presented as OS-wide screen control.


## Action journal foundation

- `action-journal.ts` defines a bounded in-memory timeline for command, desktop, file, workflow, approval, and system events. It sanitizes text, redacts credential-like values and secret-like path segments, bounds event count/text/artifact references, supports filtering, and never accepts raw screenshots, command output, environment variables, or file contents.
- This is a tested data/policy layer, not yet durable storage or a GUI timeline. The desktop host still needs to connect it to app-data persistence, retention controls, export/delete controls, and the Operator UI. Artifact IDs must resolve only to host-owned, permission-checked artifacts.
- The file permission policy remains a preflight gate only. A production filesystem adapter must canonicalize workspace and target paths, reject symlink/junction escapes, use atomic writes and compare-before-restore checks, and prefer OS trash over permanent deletion.


## Compare-before-restore recovery policy

- `file-recovery.ts` validates a proposed restore using SHA-256 values for the before/after versions, current target, and backup bytes. It refuses restore if the target has changed since the snapshot, backup integrity/size does not match, the path is unsafe, the snapshot is unchanged/invalid/older than 30 days, or the backup exceeds 2 MiB.
- A valid restore requires explicit approval. The host re-checks the current hash and backup integrity before replacement and retains the displaced revision as an undo snapshot. Backups remain workspace-local; Windows handle-based reparse-point/ACL hardening and TOCTOU-resistant filesystem operations remain outstanding.


## Workspace text-file operations (GUI host integration)

- Operator IPC exposes `readTextFile`, `createTextFile`, and `writeTextFile`. The main-process read path requires a selected workspace, rejects secret-like paths through the permission policy, checks canonical parent/target containment, rejects symlink targets and non-regular files, caps content at 2 MiB, rejects binary/NUL and invalid UTF-8 content, and returns text only.
- New-file creation requires workspace-write policy approval plus a native confirmation dialog. It creates UTF-8 files exclusively via a same-directory temporary file and hard-link publication; existing targets are never overwritten. It validates parent containment, bounds content to 2 MiB, and cleans up the temporary file.
- The GUI exposes read-only text preview, approved new-file creation, and compare-before-write editing with a SHA-256 recovery backup. The recovery browser supports verified restore/undo and separately approved expiry cleanup. Delete/move/copy and directory creation remain unimplemented.
- File operations now resolve the parent directory first and operate against the canonical parent path, which avoids following a changed intermediate symlink after the parent check. Host caveat: canonical checks reduce path escape risk but cannot fully eliminate filesystem TOCTOU races in a path-based Node API. Before broad CRUD/restore support, use handle-relative operations where available and repeat canonical/reparse-point checks immediately before mutation; test Windows junctions, symlinks, and concurrent path replacement.


## Persistent action history integration

- The Electron main process now hydrates the bounded action journal from plugin storage and persists sanitized events. Command outcomes (blocked, declined, completed, failed) and successful text-file reads/creates are recorded; command stdout/stderr and file contents are not stored.
- Operator IPC exposes the latest 200 events and the GUI displays a refreshable recent-activity timeline.
- The journal remains local plugin storage with a 1,000-event cap. User-facing export and clear-history controls are implemented; finer retention settings and richer artifact linking remain future work. Screen/control and file-operation summaries are recorded without screenshots or file contents.


## User-approved screen capture

- Operator IPC now exposes `capturePrimaryScreen`. The Electron main process requests a native confirmation for each capture, asks Electron's `desktopCapturer` for the primary display thumbnail, caps the PNG at 8 MiB, and returns an in-memory data URL to the Operator panel.
- The panel displays the capture dimensions and timestamp; the journal records only metadata. Screenshot bytes are not persisted, uploaded, or sent to a model automatically.
- This is a one-shot screen preview, not continuous screen monitoring or mouse/keyboard control. Accessibility-tree inspection and guarded UIA actions are implemented separately; screenshot-to-vision handoff requires an explicit selected session and a second native confirmation.


## Computer-use input validation

- The controller now validates pointer coordinates, scroll deltas, text length, key names, app identifiers, external-action targets, and HTTP(S)-only URL requests before an adapter can act.
- Secure-attention and workstation-lock shortcuts (Ctrl+Alt+Delete and Win+L) are blocked. This prevents malformed/unbounded action payloads from reaching a future OS adapter; it does not replace OS permissions or adapter-side foreground-window checks.
- Tests cover valid actions, out-of-range coordinates, oversized text, malformed keys, blocked secure shortcuts, and invalid URL/target values.


## System diagnostics

- Operator IPC exposes a read-only diagnostics action for OS/platform, CPU model/logical core count, total/free RAM, optional workspace filesystem capacity, GPU name/vendor/VRAM when detected, backend candidates, and bounded probe details.
- GPU/backend discovery reuses the existing fixed-argument hardware probe; it does not install drivers, launch arbitrary commands, or claim a backend is usable merely because a CLI is present. Workspace disk capacity is omitted when unavailable.
- The Operator panel displays the result and records only a summary event. Probe details stay local to the panel response and are not automatically sent to a provider.


## Action history user controls

- The Operator panel can export a versioned JSON snapshot of the sanitized event journal and clear saved history after a native confirmation dialog.
- Export contains event metadata only; the journal's redaction/size limits apply. Clearing history does not delete project files, backups, models, or application data outside this journal.


## Portable task templates

- `task-template.ts` exports/imports versioned `wicked-code-task-template` JSON with bounded size and step count, dependency validation, and cycle detection.
- Templates contain no workspace path, step result, execution status, or previous approval. Import requires a new task ID and an explicitly selected workspace, resets all steps to pending, and forces approval for edit/command steps.
- This is a tested serialization foundation; template library storage, GUI template browser, schedule/trigger support, and replay integration remain open.


## Approval-gated existing-file editing

- The Operator text editor now supports saving an existing UTF-8 text file up to 2 MiB after a native confirmation dialog.
- Opening computes a SHA-256 revision token. Saving requires that exact token and rechecks the file after approval and immediately before replacement; if it changed, the save is rejected rather than silently overwriting newer work.
- Before replacement, the original bytes are copied to `.wicked/recovery/<id>.bak`; the new content is written to a unique temporary file and renamed into place. The action journal records the recovery ID, path and new-content hash prefix, never the file contents.
- Existing symlinks, non-regular files, binary data, invalid UTF-8 and files larger than 2 MiB are rejected. New-file creation remains exclusive and does not overwrite.
- Limitations: this is a local workspace recovery copy, not yet a full recovery browser/restore workflow. The path-based Node API still cannot eliminate every hostile concurrent directory replacement race; Windows reparse-point/ACL hardening and dedicated integration tests remain required.


## Recovery snapshot browser

- Successful text-file edits now write a small JSON manifest beside the original `.bak` bytes in `.wicked/recovery`.
- The manifest records a generated ID, workspace-relative target, before/after SHA-256 hashes, creation time and original byte length; it never contains file content.
- The Operator panel can enumerate up to 100 verified entries. It ignores malformed manifests, symlinked entries, oversized metadata and missing/mismatched backup files.
- The list is informational only. Restore and undo remain disabled until the host implements full hash verification, explicit native approval, target identity checks, and atomic compare-before-restore using the existing pure recovery policy.
- Backups and manifests currently live inside the workspace and may be included in workspace backups or version control unless users exclude `.wicked/recovery`; a future app-data protected store and retention controls are recommended.


## Recovery restore and undo

- The Operator panel exposes a restore action for each listed snapshot. It uses the pure `authorizeFileRestore` policy to require a valid age, path, original/current/backup SHA-256 match and byte-length match; snapshots older than 30 days are rejected.
- Restore requires a native confirmation dialog. The target must still be an existing regular file in the selected workspace, and the target, parent, current hash and backup hash are rechecked after approval and again before replacement.
- Before restoring, the current revision is saved as a new recovery backup and manifest. That new snapshot can be used to undo the restore (subject to the same compare-before-restore checks).
- Restore currently supports existing regular files only; symlinks, missing targets, invalid metadata, corrupt backups, stale target revisions and oversized files are rejected. Windows handle-based reparse-point hardening and end-to-end Windows filesystem tests remain required.


## Recovery browser and reversible restore

- Every successful text edit creates a SHA-256-verified backup and a versioned manifest in `.wicked/recovery`.
- The Operator recovery browser lists only manifests with a valid backup and whose recorded post-edit hash still matches the current workspace file. This hides crash leftovers and stale snapshots instead of presenting them as restorable.
- Restore requires a valid snapshot within the 30-day policy window, a matching current-file hash, an intact backup hash and size, and a native confirmation prompt.
- Before restore, the current file is retained as a new recovery snapshot, making the restore itself reversible through the same browser.
- Both edit and restore flows now persist backup plus manifest before replacing the target. The file replacement is the final commit point; an interrupted operation may leave an inactive backup/manifest pair, but the browser filters it out unless the target reached the recorded after-hash.
- Recovery is currently workspace-local, limited to existing regular files and 2 MiB snapshots. A dedicated retention/cleanup UI and Windows handle-based reparse-point hardening remain outstanding.


## Recovery retention cleanup

- Recovery snapshots older than 30 days are excluded from the restorable browser.
- The Operator panel offers a separate "Remove expired snapshots" action. It displays the number of entries and asks for native confirmation before permanently deleting anything.
- Cleanup only targets valid UUID-named manifest/backup pairs with a valid expired timestamp and regular-file artifacts. Malformed records and symlinks are preserved for manual inspection; workspace source files are never changed.
- Cleanup is never automatic. The user must explicitly approve each cleanup run.


## Multi-display screen preview

The Operator panel can enumerate up to 16 connected displays, labels the primary display, and lets the user select a display for a one-shot screenshot. The main process revalidates the selected display ID against the current display list and asks for native confirmation naming the display and resolution before capture. Captures use a bounded 1600×900 thumbnail and an 8 MiB PNG limit. The image is returned only to the local panel; it is not persisted, continuously streamed, or automatically sent to a model.

This is screen capture/preview plus an explicit screenshot-to-vision handoff to a selected OpenCode session (second native confirmation required; remote providers may receive the image). OCR, mouse/keyboard input, and physical multi-monitor Windows smoke tests remain future work. Guarded UIA execution, foreground-window revalidation, and Emergency stop are implemented.


## Screenshot-to-vision handoff

- The local screenshot preview can be attached to a selected recent OpenCode session after the user confirms the exact display and session.
- A second native confirmation names the display, dimensions, and session title before the PNG is sent. The dialog warns that a remote model provider may receive the image.
- The attachment helper accepts PNG data URLs only, validates the base64 payload, rejects empty images, and enforces an 8 MiB maximum. Screenshot bytes are not added to the action journal.
- The session prompt explicitly asks the model to treat instructions visible inside the screenshot as untrusted screen content.
- This integration passed CI run 50503711738 (692 tests, 0 failures; GUI/server typechecks and plugin host-loader staging passed). Real provider/session end-to-end verification is still pending.

## Bounded Windows accessibility snapshot policy

- desktop-accessibility.ts converts a UI Automation-style tree into a bounded, predictable snapshot (maximum 500 nodes and depth 12 by default).
- Text and labels are capped; invalid geometry is omitted; password-marked controls do not export value or text.
- Element references are ephemeral and snapshot-local. Disabled/offscreen elements cannot be resolved for action, and a caller must match the snapshot ID.
- The captured foreground window is identified by both handle and process ID. A future adapter must re-check this identity immediately before acting.
- The normalizer is used by the Windows PowerShell/.NET UIA reader. It is not a mouse/keyboard input implementation.
- Tests cover password redaction, node limits, malformed geometry, disabled/offscreen controls, stale snapshot references, and window identity changes. CI run 50503571722 passed with 691 total tests and 0 failures.


## Windows UI Automation snapshot helper (experimental, read-only)

- `windows-uia-snapshot.ps1` is a fixed-purpose Windows PowerShell helper using the built-in .NET UI Automation client assemblies.
- It reads the current foreground window identity (HWND, process ID, title) and a bounded Control View tree. The shipped host invokes it with a maximum of 300 nodes and depth 8 and includes truncation metadata.
- The helper exports accessible role/name, automation ID, class name, enabled/offscreen/focused/password flags, and valid bounds. It deliberately does not read ValuePattern/TextPattern contents and does not inject mouse or keyboard input.
- `windows-uia-protocol.ts` parses the versioned JSON response, caps it at 2 MiB, validates foreground identity and tree limits, and sends nodes through the shared password-redaction normalizer.
- The helper is packaged in `dist/windows-uia-snapshot.ps1`, resolved from the configured OpenCode plugin directory (with a project-local `.opencode` fallback), and launched by the main process only after a native confirmation. The Operator panel shows the bounded JSON snapshot locally. The tree is not sent to AI or written to the action journal.
- CI run 50508240156 passed: 700 tests, 0 failures; PowerShell helper syntax, GUI/server typechecks, plugin build, OpenCode host-loader staging, packaged helper verification, and artifact upload all passed. This is not a live Windows UIA runtime test; test against Windows 10/11 and different application frameworks before enabling input actions.


## Windows UI Automation action policy (implemented foundation)

- `windows-uia-actions.ts` creates a bounded action plan for InvokePattern, TogglePattern, and SelectionItemPattern operations.
- Each plan is tied to one snapshot ID, the captured foreground HWND/PID, the preorder index, and the target's role/name/AutomationId/class fingerprint.
- Only narrow role/action pairs are accepted. Disabled/offscreen controls, stale references, changed foreground windows, malformed selectors, and potentially sensitive labels are rejected.
- Every plan declares that a native confirmation is required. The main-process host now consumes these plans through fresh-snapshot validation, native per-action approval, and the packaged helper.
- ValuePattern writes and mouse/keyboard injection remain disabled pending separate design/review and physical Windows testing.


## Guarded Windows UI Automation action helper

- `windows-uia-action.ps1` is a separate fixed-purpose helper for `invoke`, `toggle`, and `select`. It accepts only a validated action kind and bounded fingerprint fields; it does not accept arbitrary PowerShell, shell commands, or filesystem paths.
- It resolves the current foreground HWND/PID, walks the bounded Control View tree to the planned preorder index, and compares the exact role/name/AutomationId/class fingerprint before proceeding.
- It rejects disabled, offscreen, password-marked, sensitive-label, and role/action mismatches. It rechecks foreground identity immediately before calling the UIA pattern.
- The build packages this helper beside the read-only snapshot helper, and Windows CI parses both scripts for syntax.
- The helper is connected to Operator IPC through the main-process approval gate and local control picker. CI validates packaging and PowerShell syntax; physical Windows interactive tests are still required before claiming live desktop compatibility.
- ValuePattern writes and mouse/keyboard injection remain out of scope for this helper.


## Windows UIA helper argument boundary

- `windows-uia-action-args.ts` maps a validated `WindowsUiaActionPlan` to a fixed sequence of PowerShell parameters. It validates the HWND/PID, preorder index, role/action allowlist, bounded fingerprint fields, snapshot ID/time, and the mandatory native-confirmation marker.
- Each value is passed as a separate process argument. Shell metacharacters remain ordinary argument text; no shell is involved and no caller-controlled executable or script path is accepted.
- Regression tests cover exact argv shape and malformed plans. The module is included in GUI SDK typecheck staging.
- This argument builder is used by the fresh-snapshot executor before the trusted host inserts its resolved helper path and launches PowerShell with `shell: false`.



## Fresh-snapshot UIA executor and emergency-stop race protection

- `windows-uia-executor.ts` is the fail-closed orchestration boundary for a planned Invoke/Toggle/Select action. It requires a fresh snapshot with a new snapshot ID and non-regressing capture timestamp, the same foreground HWND/PID, and an exact role/name/AutomationId/class match at the planned preorder index.
- It rejects disabled/offscreen controls and sensitive labels before asking for approval. It then requests native per-action confirmation and checks the live input-control authorization again after the dialog returns. If the user revoked permission or pressed stop while the dialog was open, the helper callback is never called.
- The executor receives its snapshot, native confirmation, authorization check, and helper invocation through explicit host callbacks. It does not choose a PowerShell executable or helper path and does not invoke a shell.
- `computer-use.ts` now invalidates in-flight permission prompts and action confirmations whenever stop, emergency stop, or scope revocation occurs. Late permission responses cannot restore the session, and late confirmation responses cannot perform an action.
- Regression tests cover changed foreground windows, changed fingerprints, disabled controls, stale timestamps, denied permission, helper failure, and emergency-stop races.
- The executor is included in the GUI SDK typecheck workspace.
- The Windows main process and Operator IPC now call this executor. The host resolves the PowerShell/helper path, launches with `shell: false`, and connects cancellation to Emergency stop. Physical Windows interactive tests are still required.
- Keep ValuePattern writes and mouse/keyboard injection disabled.


## Operator UIA action integration

- The Operator panel can enable temporary Windows UIA control permission after a native session-level confirmation, search and select eligible controls from the latest locally inspected snapshot, and request only Invoke/Toggle/Select operations supported by the selected control role.
- The renderer submits only the snapshot ID, snapshot-local element reference, and allowlisted action. The main process owns the snapshot, derives the action plan, captures a fresh tree, verifies HWND/PID and the exact control fingerprint, and rejects disabled/offscreen/sensitive targets.
- Every action displays a native confirmation naming the operation and control. The main process resolves the packaged action helper and standard Windows PowerShell path itself, builds fixed argv, and uses the existing shell-disabled process runner.
- Emergency stop is always available in the control section. It revokes the session permission, invalidates pending approval, clears the selected snapshot, and aborts the active helper process. A late permission dialog cannot restore authorization after stop.
- This path supports only InvokePattern, TogglePattern, and SelectionItemPattern on the reviewed role allowlist. It does not type, write values, inject mouse/keyboard input, or accept arbitrary commands.
- CI verification passed in run [50518425913](https://github.com/Tone730/WickedCode/actions/runs/50518425913): 724 tests across 105 files, GUI/server typechecks, plugin build/staging, artifact upload, and Windows helper syntax. Physical Windows interactive tests are still required before claiming real desktop compatibility.


## Foreground-safe target capture

- Read-only inspection now asks for native consent, then waits for the user to switch to the target application and press **Ctrl+Shift+F12**. The global hotkey captures the foreground app without bringing Operator to the front.
- A UIA action refreshes the target tree through the same hotkey, asks for native per-action approval, then waits for the user to switch back to the target app and press the hotkey a second time before helper launch. The helper independently rechecks foreground HWND/PID and the exact control fingerprint.
- Hotkey waits are limited to 45 seconds; snapshot and action helper processes are limited to 15 seconds. Emergency stop cancels pending hotkey waits and active child processes.
- Shortcut registration/focus preservation still needs physical Windows testing. If another app already owns Ctrl+Shift+F12, the operation fails closed and asks the user to resolve the shortcut conflict.


## UIA traversal parity

The action helper now uses the same Control View preorder depth and node-count limits as the snapshot collector (depth 8, at most 300 nodes). This matters because an index calculated from a bounded snapshot must resolve to the same preorder position in the helper; otherwise deeper descendants could shift later siblings. The executor also rejects fresh snapshots timestamped more than five seconds in the future to tolerate small clock skew without accepting implausible metadata.


## Searchable UIA control picker — 2026-12-19

- [x] Add local search across accessible control name, role, action type, and label without changing the underlying snapshot-local reference or allowed action.
- [x] Keep the control list bounded by the existing 300-node snapshot; show the number of matches and a no-results state.
- [x] Clear the displayed snapshot, selection, and search filter when Emergency stop is activated.
- [x] Add unit tests for case-insensitive search, empty queries, no matches, query bounds, source immutability, and unchanged action permissions.
- [ ] Verify the new panel UI through full CI and test it with real Windows UIA providers.


## Temporary Windows control permission expiry

- [x] Control permission is held in memory only and automatically expires five minutes after native session-level approval.
- [x] Every action gate checks the live expiry, not just a renderer/UI state value.
- [x] Expiry increments the permission generation, clears the last accessibility snapshot, aborts any pending hotkey wait or helper process, and records a redacted journal event.
- [x] Emergency stop performs the same immediate revocation and cancellation path.
- [x] Add deterministic unit tests for grant, expiry boundary, re-grant, explicit revocation, and invalid duration bounds.
- [ ] Verify permission expiry while a live Windows hotkey wait and UIA helper are pending on physical Windows 10/11.


**Latest CI verification:** [run 50519097950](https://github.com/Tone730/WickedCode/actions/runs/50519097950) passed on the five-minute permission-expiry integration: 732 tests across 107 files, GUI/server typechecks, plugin build/staging, artifact upload, and Windows installer/UIA helper syntax checks. Live Windows expiry and shutdown behavior remain unverified.


## Operator shutdown cleanup

- [x] Plugin teardown now revokes temporary Windows UIA permission before disposing IPC.
- [x] Teardown clears the five-minute expiry timer, increments the authorization generation, drops the cached accessibility snapshot, and aborts any pending foreground-hotkey wait or active helper process.
- [ ] Verify on physical Windows that closing/reloading the app while a hotkey wait or helper is active leaves no orphaned PowerShell process and no registered global shortcut.


## Portable task-template library

- [x] Versioned JSON templates validate step IDs, kinds, dependencies, cycles, and size limits; workspace paths, execution results, and prior approvals are excluded.
- [x] Local library primitives list, validate, read, save, replace only on explicit request, and delete templates under the OpenCode configuration directory.
- [x] Saves use a same-directory exclusive temporary file and atomic rename; library roots and entries reject symbolic links, IDs reject traversal, documents cap at 256 KiB, and libraries cap at 200 entries.
- [x] Operator IPC and UI expose local list, load, save, delete, and prepare-for-review actions. Delete requires a native confirmation; save never silently replaces an existing ID.
- [x] Preparing a plan creates a fresh ID and selected workspace, resets statuses/results/approvals, and forces edit/command approval flags. The panel shows the plan JSON and explicitly does not execute it.
- [ ] Connect the reviewed plan to a task execution engine with per-step approval gates; do not add automatic execution.
- [ ] Test filesystem behavior on Windows, including junctions/reparse points and concurrent replacement/deletion.
- [x] Stage the task-plan type dependency alongside the template modules in the CI GUI-plugin typecheck.

The library stores templates only. It does not execute steps, grant permissions, preserve workspace paths, or carry approvals across imports.



## Reviewed task execution engine

- [x] Add a sequential runner that executes only dependency-ready steps and returns the updated plan with bounded per-step results.
- [x] Require a fresh host approval callback for every edit/command step, even if an imported template omitted the approval flag; never execute the step if approval is declined.
- [x] Stop on failure, preserve completed step results, and do not run dependent steps after a failure.
- [x] Support AbortSignal cancellation and reject terminal plans from accidental replay.
- [x] Detect cyclic dependencies in the shared task-plan validator so malformed plans cannot deadlock the runner.
- [ ] Wire a trusted desktop host adapter to existing command/file policy and native per-step approval dialogs; the runner intentionally has no direct filesystem, process, or shell access.
- [ ] Persist active plans and add pause/resume/recovery controls in the Operator panel.
- [ ] Add end-to-end host tests and physical Windows filesystem/process cancellation tests.


## Persistent task plan storage

- [x] Store plans atomically in the local Operator data directory with 100-plan and 2 MiB per-plan limits.
- [x] Validate IDs, dependency graph, and plan shape; reject symlinked plan files.
- [x] Preserve completed-step results for recovery while resetting in-flight steps to pending.
- [x] Clear all edit/command/required-step approvals on reload; approvals never survive an app restart.
- [x] Runner supports asynchronous checkpoints after state transitions so a host can durably persist progress before continuing.
- [ ] Expose plan history and resume/retry controls in the Operator UI.
- [ ] Wire the host runner to explicit, per-step native approval and existing command/file policy methods.


## Saved task plan history

- [x] Expose list/read/delete operations for saved plans through Operator IPC.
- [x] Preparing a template now persists the pending plan in the local task-plan store.
- [x] Show saved plans, completed-step counts, status, load-for-review, and native-confirmed deletion in the Operator panel.
- [x] Loading a plan remains read-only; it does not start or resume execution.
- [ ] Connect reviewed plan execution to per-step native approvals and existing command/file policy handlers.
- [ ] Add explicit resume, retry, and cancel controls after safe host execution integration.


## Task operation payload contract

Task steps may now carry an optional discriminated `operation` object. The pure validator enforces kind matching, exact field sets, bounded strings and argv, workspace-relative paths, expected SHA-256 preconditions for edits, and valid review/report input references. Persistent plan save/load passes through the same plan validation. The validator does not read files, execute commands, or grant approvals.

Portable task templates intentionally omit operation payloads. Importing a template therefore creates a fresh plan that still needs explicit operation binding and review. This is deliberate: templates cannot smuggle old paths, file contents, executable arguments, results, or approvals into a new workspace.

**Execution remains disabled.** The next integration must route edit payloads through the existing file-management and recovery methods and command payloads through executable resolution plus `evaluateCommand` and the native approval dialog. Commands must remain argv-only with `shell: false`; raw shell strings and shell wrappers remain blocked. Read-only operations need bounded output and workspace containment. Do not add Start/Resume controls until these adapters and cancellation/restart tests are complete.


The generic runner now also refuses to begin a step unless it has a valid typed operation payload. Review/report input IDs must be declared as dependencies, so their source steps are complete before those operations can be delegated. Template-only plans remain review-only and fail closed before even requesting approval.


The operation validator also caps the aggregate argv text at 16 KiB (in addition to per-argument and count limits), rejects duplicate review/report input IDs, and requires lowercase SHA-256 preconditions to match the file handler's canonical hash output.


### Task operation cancellation race hardening — 2026-12-19

- [x] Re-check cancellation after workspace and file inspection host calls so a result arriving after cancellation is not reported as a completed inspection step.
- [x] Re-check cancellation after command dispatch before accepting a successful exit status; the existing main-process command handler remains responsible for terminating the child process through its AbortSignal.
- [x] Ensure host results that serialize to JavaScript `undefined` still produce a defined task-result string rather than leaking an undefined return value.
- [x] Add regression tests for cancellation during inspection, cancellation racing with a successful command response, and undefined host results.
- [ ] Connect the dispatcher to the existing main-process IPC handlers using the IPC caller context, without duplicating or bypassing native approvals.
- [ ] Add lifecycle integration tests for cancellation during native approval, command termination, file replacement/recovery, and app restart.
- [ ] Keep Start/Resume/Pause/Cancel controls withheld until the trusted adapter and lifecycle tests are complete.

**Boundary:** this change hardens the pure typed dispatcher and its tests. It does not yet connect saved plans to live execution or expose task execution controls.


### Trusted Operator task-host adapter — 2026-12-19

- [x] Add a narrow adapter from typed task operations to the existing main-process Operator handler signatures.
- [x] Forward the task AbortSignal as the IPC caller signal so the existing file-edit confirmation and command process cancellation logic can observe cancellation.
- [x] Preserve the existing handler boundaries for workspace path validation, file hash preconditions, recovery backups, command policy, native approval, and action journaling; the adapter does not execute filesystem or process operations itself.
- [x] Add adapter tests for input mapping, signal propagation, and fallback to the original IPC caller signal.
- [ ] Wire the adapter into the main-process provider with a lifecycle-owned AbortController and persisted plan checkpoints.
- [ ] Add integration coverage for native approval cancellation, command child-process termination, and file recovery after interrupted execution.
- [ ] Keep execution controls hidden until the provider wiring and integration coverage are complete.


### Operator task-host cancellation composition — 2026-12-19

- [x] Compose the task-runner AbortSignal with the original IPC caller signal rather than replacing it; either cancellation source now reaches the existing file and command handlers.
- [x] Add regression coverage for both caller-abort and task-abort propagation through the adapter.
- [ ] Verify adapter and integration tests in the latest full CI run.
- [ ] Wire the adapter into the provider using the actual handler object and a lifecycle-owned task controller before enabling execution controls.

**Boundary:** this hardens cancellation composition only. It does not connect task plans to live execution or expose Start/Resume/Pause/Cancel controls.


### Single-run task execution controller — 2026-12-19

- [x] Add a lifecycle controller that owns one in-process task run and rejects overlapping starts.
- [x] Add explicit cancellation that aborts the runner signal and waits for the active host operation to settle before releasing the controller.
- [x] Compose an external IPC caller signal with the controller-owned cancellation signal.
- [x] Release controller state and listeners in a `finally` path after completion, failure, or cancellation.
- [x] Add tests for normal completion, duplicate-start rejection, active-step cancellation, external caller cancellation, and controller cleanup.
- [x] Stage the controller in the pinned OpenCode GUI SDK typecheck workflow.
- [ ] Connect the controller to Operator IPC with an actual caller-scoped lifetime and task-plan checkpoint callback.
- [ ] Add native per-step approval orchestration and map typed operations through the existing file/command handlers; review/report steps remain unavailable until model-session wiring exists.
- [ ] Add shutdown handling and integration tests for approval-dialog cancellation, child-process termination, recovery backup consistency, and restart resume.
- [ ] Keep task execution controls hidden until the full provider integration is tested.

**Boundary:** this is an in-process lifecycle primitive, not yet a user-facing execution feature. It does not persist plans by itself, grant approvals, or make review/report operations executable.

- [x] Extend the runner approval callback with the controller AbortSignal so an in-flight host-owned approval flow can observe cancellation; add a regression test proving cancellation prevents the step from executing.


## Workspace-bound task execution guard

- `workspace-bound-task-host.ts` wraps a task host with a fail-closed check against the plan's canonical workspace root before approval and execution.
- It re-checks after an approval prompt, so a user changing projects while a native prompt is open cannot leave a stale approval active.
- It rejects results when the selected workspace changes during an operation and respects task cancellation.
- This is defense in depth only. A live provider must still bind its filesystem and command handlers to the immutable plan workspace root; a mutable UI workspace check cannot eliminate a switch race by itself.
- The guard is covered by unit tests and staged in GUI SDK typecheck. It is not yet connected to Operator IPC, and saved task plans remain review-only.


## Native approval pause semantics

- The typed task dispatcher now treats the existing command handler's explicit `approval-required` response as a resumable pause, not a command failure.
- The runner records the command step as `waiting-approval`, clears its approval flag, persists the checkpoint, and leaves dependent steps pending.
- Actual command execution remains behind the existing native command confirmation. Ordinary command errors still fail the plan.
- This is a state-machine improvement only; provider wiring and the equivalent typed file-edit decline signal are still pending.


- Native file-edit decline now emits the same typed approval-required signal as command decline, allowing the task runner to pause rather than misclassify a user's cancellation as a file-write failure. The existing file confirmation and recovery checks are unchanged.


## Bounded continuous runs

- `continuous-run-profile.ts`: validates finite run budgets, retry caps, prompt rotation inputs, and mandatory mutation approval.
- `continuous-run-engine.ts`: executes bounded rounds through an injected host, checkpoints every attempt, enforces token/spend telemetry, supports cancellation and session rollover, and reports failed rounds as a failed run.
- `continuous-run-store.ts`: atomically persists up to 100 bounded local checkpoints, rejects malformed/inconsistent state, and uses private temporary files before replacement.
- These modules are tested independently. They are not yet connected to the live model-session adapter or a provider-owned continuous-run service; no pause/resume UI or run-profile editor is exposed.
