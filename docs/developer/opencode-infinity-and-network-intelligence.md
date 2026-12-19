# OpenCode Infinity, network intelligence, and reverse-engineering expansion

Updated: 2026-12-19

## OpenCode Infinity research

Repository reviewed: [Wing9897/opencode-infinity](https://github.com/Wing9897/opencode-infinity), default branch `main`, inspected source snapshot `ca28194776a915497dfc95395adbad5f78eb3e4c`.

The English README describes a Python 3.10+ Textual TUI and Windows executable for running OpenCode, Codex, Claude Code, and Copilot in a long-running loop. The inspected design includes:

- Rotating prompts and reusable YAML profiles.
- Retry/backoff and per-round timeouts.
- A configurable maximum round count (zero means unlimited in the inspected core defaults).
- Session rotation by token threshold or round count.
- Live output, elapsed-time/status display, and start/stop controls.
- Hot reload of YAML settings between rounds.
- Working-directory override and environment diagnostics.
- Optional full-auto configuration, so its permission behavior must not be inherited blindly.
- Windows PyInstaller executable build and release workflow.

The upstream README states MIT licensing, but a standalone LICENSE file was not returned by the repository content lookup during this review. Treat the repository as a feature reference until its license notice is verified from the actual checked-out source. Do not copy source files into Wicked Code before license verification and attribution review.

A different repository, [notbedrotting/Open-Code-Infinity](https://github.com/notbedrotting/Open-Code-Infinity), is archived and its README directs users to [Charm Crush](https://github.com/charmbracelet/crush). It is not the integration target. Search also surfaced a small `piinalpin/opencode-infinity` repository; the feature-rich Windows/Textual automation project reviewed here is Wing9897's repository.

## Wicked Code integration decision

Prefer implementing the useful Infinity behavior in Wicked Code's native Operator task runner rather than embedding a second independent agent runtime. The native service already has workspace binding, cancellation, checkpoint persistence, native approval hooks, and provider lifecycle handling. The missing work is a complete user-facing orchestration experience and model-session adapter.

Planned native capabilities:

1. **Run profiles:** reusable, schema-validated profiles with task goal, prompt sequence, model/agent, workspace, allowed tools, and output/checkpoint locations.
2. **Bounded loops:** finite default round count, maximum wall-clock duration, maximum model/tool spend, token/round budget, and explicit opt-in for unlimited operation.
3. **Prompt rotation:** ordered prompts and continuation prompts, with visible per-round inputs and outcomes.
4. **Retry policy:** capped retries, exponential backoff with jitter, timeout classification, and a stop-on-repeated-failure circuit breaker.
5. **Session management:** token/context-aware rollover, summary checkpoints, session IDs, and resumable runs.
6. **Live controls:** start, pause, resume, stop, emergency stop, elapsed time, round count, active model, spend estimate, and current workspace.
7. **Hot reload safely:** validate changed profiles, apply only at round boundaries, show a diff, and never silently widen permissions or workspace scope.
8. **Durable history:** structured per-round logs, command/test outcomes, diffs, artifacts, failure causes, and recovery checkpoints.
9. **Concurrency control:** one active run per workspace by default, explicit limits for parallel runs, and locks against conflicting edits.
10. **Human checkpoints:** require approval for remote writes, destructive changes, installs, network scans, privileged actions, and any scope expansion.

The existing upstream CLI loop may be offered as an optional external companion after a pinned release, Python dependency checks, and license review. It must run in a user-selected workspace with a bounded profile. Do not turn on full-auto permissions, unlimited rounds, or auto-continue-on-error by default. The upstream prompt sanitizer is not a substitute for argv-safe process execution, workspace confinement, native approvals, and a proper sandbox.

## Expanded network, DNS, ISP, and OSINT catalog

The catalog now separates passive research from active network interaction.

### DNS

- Baseline diagnosis: `dig`, `nslookup`, `doggo`, `kdig`, WHOIS/RDAP.
- Authorized inventory and resolution: ProjectDiscovery `dnsx`, PureDNS, shuffledns, MassDNS.
- Authorized DNS audit: DNSRecon, Fierce, dnsgen, dnstwist (passive lookalike checks).

### OSINT and attack-surface inventory

- Passive sources: Subfinder, Amass passive mode, certificate transparency/RDAP, Sherlock, recon-ng passive modules, gau, waybackurls.
- Scoped active discovery: SpiderFoot with active modules disabled by default, Photon, ProjectDiscovery httpx, Naabu, Nmap, and Nuclei.
- Active crawls, port scans, and vulnerability templates require an explicit host/CIDR allowlist, rate and depth caps, and approval. Do not turn username/domain lookups into doxxing, account access attempts, credential collection, or personal-data aggregation.

### ISP and local network diagnostics

- Route/latency/loss: MTR, traceroute/tracert, PathPing, PsPing.
- Throughput: Speedtest and iperf3, with iperf servers restricted to hosts the user controls.
- Local link/interface: ethtool and read-only OS network-interface diagnostics.
- Public routing context: ASNmap, RDAP, and public ASN/ISP metadata.
- Packet analysis: tcpdump, TShark, and Wireshark only on selected interfaces/capture files with explicit consent, bounded capture duration, and secret/PII redaction.

### Reverse engineering additions

Existing REA, Ghidra, Rizin, Cutter, angr, Frida, Binwalk, JADX, Apktool, and ILSpy entries are supplemented with radare2, x64dbg, Detect It Easy, Qiling, DynamoRIO, QBDI, Kaitai Struct, Sysinternals, FLOSS, capa, RetDec, rev.ng, and GoReSym.

Use a staged evidence workflow: identify and hash the artifact; preserve the original; run static triage first; record tool/version/configuration; isolate emulation or runtime instrumentation; set CPU/memory/time/output limits; and link every conclusion to supporting evidence and confidence. Debugging, injection, patching, extraction, firmware writes, and runtime instrumentation require explicit authorization and approval. Never execute unknown binaries on the host desktop.

## Implementation status

Implemented in this change:
- Catalog entry for OpenCode Infinity and expanded DNS, ISP, OSINT, and reverse-engineering tools.
- Catalog tests for new tool IDs and safety classifications.
- `wicked/operator/command-policy.ts` now routes the added network tools through explicit network approval and the reverse-engineering CLIs through explicit build/tool approval; regression tests cover those routes.
- `wicked/operator/continuous-run-profile.ts` adds a bounded run-profile policy: finite round/duration/token limits, capped retries, prompt rotation, explicit mutation-approval requirement, optional spend ceiling, and fail-closed behavior when configured spend telemetry is missing. Its tests cover these rules.
- This research and integration blueprint.

Not implemented yet:
- A live Infinity-compatible run-profile UI and full native loop orchestration; the new profile module is a tested policy foundation only and does not schedule or execute rounds.
- The optional external Infinity installer/launcher.
- Managed DNS/OSINT/ISP scan workflows, live adapters, scope editor, and result viewer.
- REA tool installation/connection management, Evidence viewer, and sandboxed analysis runner.

The catalog is discovery metadata only; an entry does not mean the tool is installed, connected, or executable.


## Research references

- [OpenCode Infinity upstream repository](https://github.com/Wing9897/opencode-infinity) and [English README](https://github.com/Wing9897/opencode-infinity/blob/main/README.en.md).
- [Archived Open-Code-Infinity repository](https://github.com/notbedrotting/Open-Code-Infinity), which points to [Charm Crush](https://github.com/charmbracelet/crush).
- [ProjectDiscovery dnsx](https://github.com/projectdiscovery/dnsx) for DNS record/query and wildcard-resolution capabilities.
- [OWASP Web Security Testing Guide — Attack Surface Identification](https://github.com/OWASP/www-project-web-security-testing-guide/blob/master/latest/4-Web_Application_Security_Testing/01-Information_Gathering/04-Attack_Surface_Identification.md) for reconnaissance categories and common tools.
- [Awesome Reverse Engineering](https://github.com/morluto/awesome-reverse-engineering) for additional static-analysis, decompilation, emulation, and dynamic-instrumentation candidates.
