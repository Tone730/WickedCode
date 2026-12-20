# IDA Pro and binary-audit integration

Wicked Code can register a local IDA Pro MCP endpoint from Model Hub → Binary analysis integrations. The default endpoint is `http://127.0.0.1:13337/mcp`, matching the default local endpoint used by the community `mrexodia/ida-pro-mcp` project. The integration stores only the enabled flag and port; it does not install IDA Pro, install Python packages, or launch IDA.

## Supported workflow

1. Install and configure a compatible IDA Pro MCP server separately.
2. Keep its listener bound to loopback; do not expose an unauthenticated analysis endpoint to a LAN or the public internet.
3. Enable the Wicked Code connection and review the tools advertised by the server.
4. Use the Binary Audit Plan to structure static review: metadata, imports/strings, entry flow, API contracts, security-relevant behavior, and evidence-backed reporting.
5. Treat decompiler output and automated labels as hypotheses. Record addresses, cross-references, and confidence in each finding.

The community `ida-pro-mcp` README currently recommends the official Hex-Rays IDA MCP server for new setups. The community project is MIT licensed. IDA Pro itself is commercial software; Wicked Code does not bundle it or its SDK.

## SourceForge IDA-Pro-Code archive

The supplied SourceForge project describes an application-auditing extension set for IDA Pro. Its project page reports a last update in 2015, while its visible `openaudit` archive is dated 2003. The archive's current license and compatibility are not established from the project listing, so Wicked Code does not redistribute or copy it. It is retained as a historical reference only. Prefer the maintained IDA MCP connection and Wicked Code's independently implemented audit planning workflow.

## Boundaries and status

- The MCP toggle registers a remote MCP client entry at a loopback URL; enabling it does not prove that IDA or the MCP server is running.
- The default community server requires a compatible IDA Pro installation and Python environment; IDA Free is not supported by the upstream README.
- Tool availability depends on the selected IDA MCP server and installed IDA capabilities.
- Binary auditing is intended for software you own or are authorized to assess. The planner is static-review organization only; it does not run samples, exploit vulnerabilities, bypass licensing, or patch binaries.

References:
- https://github.com/mrexodia/ida-pro-mcp
- https://github.com/mrexodia/ida-pro-mcp/blob/main/LICENSE
- https://sourceforge.net/projects/ida-pro-code/
- https://sourceforge.net/projects/ida-pro-code/files/


## Findings and report workflow

The Model Hub binary analysis panel can generate a target-aware checklist, then accept a JSON array of analyst-reviewed findings and produce a Markdown report. Each finding includes a unique ID, title, severity, confidence, status, description, and at least one evidence reference. Optional fields include address, impact, and recommendation.

Example finding:

```json
[
  {
    "id": "F-001",
    "title": "Input length is not bounded before copy",
    "severity": "high",
    "confidence": "medium",
    "status": "needs-review",
    "address": "0x401000",
    "description": "The decompiled path appears to copy a caller-controlled length into a fixed-size destination.",
    "evidence": [
      "0x401000: decompiler excerpt",
      "0x402100: cross-reference to the function"
    ],
    "impact": "Potential memory corruption if the input is attacker-controlled.",
    "recommendation": "Validate the input length against the destination capacity and add boundary tests."
  }
]
```

The report generator checks field sizes, enumerated values, unique IDs, and evidence references. It does not validate the analyst's conclusions against IDA or execute the binary. A `confirmed` status is an analyst assertion, and an empty report explicitly warns that no findings is not proof of safety.
## Agent-driven audit brief

After building a binary audit plan, the panel also creates a copyable agent task brief. It instructs the active agent to inspect the MCP tools actually advertised by the connected server, check their schemas, and prefer read-only metadata, import/string, function, disassembly, decompilation, cross-reference, and call-graph operations. The brief does not assume that a specific community or official server exposes a fixed tool list.

The task requires exact addresses and concrete evidence references, separates observations from interpretations, and leaves unsupported leads in `needs-review`. It tells the agent to stop if no IDA Pro or Ghidra MCP server is available. This is a handoff brief for the coding agent; it is not itself proof that a binary has been analyzed. Write-capable database operations are excluded unless separately requested by the user.
