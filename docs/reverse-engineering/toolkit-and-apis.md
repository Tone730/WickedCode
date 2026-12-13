# Reverse-engineering APIs and toolchain

Wicked Code's reverse-engineering workspace is designed to orchestrate separately installed tools rather than redistribute commercial products or execute arbitrary downloaded binaries.

## Available integrations

### IDA Pro MCP
- Configure in Model Hub > Binary analysis integrations.
- Loopback-only remote MCP registration, configurable port and `/mcp` or legacy `/sse` path.
- Supports compatible mrexodia and Hex-Rays MCP server deployments. Tool names and transport depend on the server version.
- The connector does not install IDA Pro or validate a live session until the server is running.

### Ghidra MCP
- Configure in Model Hub > Binary analysis integrations.
- Streamable HTTP endpoint defaults to `http://127.0.0.1:8081/mcp`.
- For the bethington bridge, start it with `bridge-mcp-ghidra --transport streamable-http --mcp-host 127.0.0.1 --mcp-port 8081`.
- The bridge also documents stdio and deprecated SSE modes. Wicked Code currently registers its Streamable HTTP endpoint.
- Keep Ghidra's bridge and analysis service on loopback. Configure its optional auth token if your deployment requires it; do not expose an unauthenticated service to a network.

## Read-only threat-intelligence APIs

### VirusTotal
- API: `GET https://www.virustotal.com/api/v3/files/{hash}`.
- Configure an API key in Model Hub > Threat intelligence APIs.
- The key is stored in local plugin storage and is not returned to the renderer.
- Supports MD5, SHA-1, and SHA-256 hash reputation. Wicked Code normalizes verdict counts, file metadata, tags, timestamps, and report link.
- No sample upload, download, or execution is performed.

### MalwareBazaar (abuse.ch)
- API: `POST https://mb-api.abuse.ch/api/v1/` with `query=get_info` and a file hash.
- Requires an abuse.ch Auth-Key, configured in Model Hub > Threat intelligence APIs.
- Returns basic indexed sample metadata and tags.
- No sample download or execution is performed.

These are reputation lookups, not proof that a file is safe or malicious. Preserve the provider, lookup time, queried hash, and original report link in audit notes. Respect provider rate limits and terms.

### NIST National Vulnerability Database (NVD)
- API: `GET https://services.nvd.nist.gov/rest/json/cves/2.0?cveId={CVE-ID}`.
- No API key is required for basic queries; NVD API keys can improve rate limits for higher-volume integrations.
- Wicked Code returns the English description, available CVSS severity/score/vector, weakness identifiers, dates, and HTTPS references.
- A CVE match is vulnerability context, not evidence that the analyzed binary is affected. Verify product/version/configuration independently.

## Recommended complementary tools

| Tool | Role | Integration status |
|---|---|---|
| Ghidra | Static analysis, decompilation, scripting | MCP connection controls available |
| IDA Pro / Hex-Rays | Commercial static analysis and decompilation | MCP connection controls available |
| radare2 / rizin | CLI disassembly, analysis, binary patch inspection | Recommended local companion; no built-in process adapter yet |
| Frida | Authorized dynamic instrumentation and runtime observation | API reference and workflow guidance; no script runner yet |
| YARA-X | Rule-based file classification and scanning | Recommended local scanner; no execution adapter yet |
| capa | Capability-oriented static analysis | Recommended local scanner; no execution adapter yet |
| Detect It Easy | Compiler, packer, and file identification | Recommended triage companion |
| Binwalk | Firmware extraction and analysis | Recommended firmware companion |
| JADX | Android DEX/APK decompilation | Recommended mobile companion |
| Binary Ninja | Static analysis and decompilation | External MCP integration can be added when configured |
| angr / Ghidra p-code | Program analysis and symbolic execution | Future analysis adapter |

## Suggested workflow

1. Identify the file type, architecture, hash, and acquisition source.
2. Run local metadata and signature triage (for example Detect It Easy, YARA-X, capa, or Binwalk).
3. Open the authorized sample in Ghidra or IDA and capture the function/import/string inventory.
4. Use cross-references and decompilation to investigate reachable input paths and trust boundaries.
5. If runtime behavior is required, use Frida only against an application/device you own or are authorized to test. Record the process, device, version, and observation context.
6. Check hashes against VirusTotal and MalwareBazaar where appropriate. A missing result is not a clean verdict.
7. Record each finding with addresses, tool/version, evidence, confidence, impact, and remediation. Keep hypotheses separate from confirmed observations.

## References

- Ghidra MCP bridge: https://github.com/bethington/ghidra-mcp
- IDA Pro MCP: https://github.com/mrexodia/ida-pro-mcp
- Official Hex-Rays MCP: https://github.com/HexRaysSA/ida-mcp
- Frida JavaScript API: https://frida.re/docs/javascript-api/
- Frida Core API: https://frida.re/docs/frida-core-api/
- YARA-X documentation: https://virustotal.github.io/yara-x/docs/
- VirusTotal API v3: https://docs.virustotal.com/reference/overview
- MalwareBazaar API: https://bazaar.abuse.ch/api/\n- NVD API: https://nvd.nist.gov/developers/vulnerabilities
- capa: https://github.com/mandiant/capa
- radare2: https://github.com/radareorg/radare2
- Binwalk: https://github.com/ReFirmLabs/binwalk
- JADX: https://github.com/skylot/jadx

Analyze only binaries and systems you own or are explicitly authorized to assess.
