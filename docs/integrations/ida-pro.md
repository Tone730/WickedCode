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
