# IDA Pro MCP workflows

Wicked Code connects to a separately installed IDA-compatible MCP server. It does not bundle IDA Pro, Hex-Rays components, a database, or a third-party server.

## Recommended server choices

The `mrexodia/ida-pro-mcp` project is MIT-licensed and documents both a legacy GUI plugin and newer `idalib-mcp` headless sessions. Its current README recommends the official Hex-Rays server for new setups. Prefer the official server when supported by your IDA version and deployment; retain the mrexodia adapter for compatible existing environments.

The Model Hub connector registers a loopback endpoint with a configurable port and path. Choose `/mcp` for Streamable HTTP (default) or `/sse` for a legacy SSE listener. The mrexodia README documents a GUI SSE listener (example port 8744) and a separate headless `idalib-mcp` listener (example port 8745). Match the selected path and port to the exact server command and version you launch; do not assume the examples are universal.

## Suggested analysis workflow

The Binary Audit planner now lists suggested MCP tools alongside each evidence checklist. The names below match the mrexodia adapter's documented tool set; other servers may expose different names or schemas.

1. Open or select a database with `idb_open`, then retain the returned session ID.
2. Check session health and record metadata, segments, and entry points before analysis.
3. Enumerate functions and imports; use targeted searches and cross-references to identify relevant paths.
4. Decompile promising functions, then inspect disassembly, callers, callees, and call graphs when needed.
5. Record addresses and source tool outputs as evidence. Use `int_convert` for numeric-base conversions rather than mental conversion.
6. Treat renames, comments, type edits, and database saves as explicit analyst-reviewed changes. Save or close the intended database session deliberately.

For the mrexodia headless server, every database operation requires the explicit session ID returned by `idb_open`; do not assume an implicit active database. Its documented tools include `lookup_funcs`, `list_funcs`, `decompile`, `disasm`, `xrefs_to`, `callees`, `callgraph`, `analyze_funcs`, `stack_frame`, `infer_types`, `set_type`, `rename`, `set_comments`, `declare_type`, `export_funcs`, and `idb_save`.

## Evidence and report quality

- Include database/session identity and binary hashes when the server provides them.
- Cite function or data addresses and the exact tool operation that produced each observation.
- Separate confirmed findings from hypotheses and false positives.
- State confidence, impact, limitations, and an actionable remediation.
- A generated report is only as reliable as the analyst-supplied findings; it does not independently validate a binary.

## Compatibility and safety

Use only binaries you own or are explicitly authorized to assess. Keep the server bound to loopback unless you have deliberately configured and secured a remote deployment. Do not expose an unauthenticated analysis server to an untrusted network. IDA Pro licensing and server installation remain the user's responsibility.

References:
- https://github.com/mrexodia/ida-pro-mcp
- https://github.com/HexRaysSA/ida-mcp
- https://hex-rays.com/blog/hex-rays-ida-mcp-server
