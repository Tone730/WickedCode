# Importing local YARA-X and capa results

Wicked Code can turn existing JSON output from YARA-X and capa into structured binary-audit findings.

## Workflow

1. Open Model Hub > Binary analysis integrations and create a binary audit plan.
2. Run the scanner on a file you own or are authorized to assess, using its normal local CLI.
3. Export JSON output and paste it into **Import local scanner output**.
4. Select the matching format: YARA-X JSON (`matches` or `results` array) or capa JSON (`rules` object, as emitted by `capa --json`).
5. Import the results. The generated findings are appended to the current evidence log.
6. Review rule source, matched strings/features, addresses, and disassembly before assigning a severity or changing the status. Generate the audit report only after analyst review.

## Import behavior and limitations

- Imports at most 100 matches/rules per operation and accepts JSON up to 2 MB.
- Findings are always created with status `needs-review`; the importer never labels a match confirmed.
- YARA-X rule metadata, tags, namespaces, offsets, and selected string-match details are retained as evidence.
- capa rule IDs, names, namespaces, scopes, ATT&CK metadata, and selected matched-feature details are retained as evidence.
- The import operation itself launches no scanner, opens no binary, and uploads no sample. Scanner execution, when explicitly requested through the separate local scan tool, is approval-gated and workspace-confined.
- A zero-match result is not proof of safety. Scanner signatures can be incomplete, stale, or produce false positives.
- Imported findings are bounded and sanitized for the report format; preserve the original scanner output separately when full forensic provenance is required.

## Tool references

- YARA-X: https://virustotal.github.io/yara-x/docs/
- capa: https://github.com/mandiant/capa

Use only authorized samples and follow each scanner's license and usage guidance.


## Scanner registry and scan profiles

Wicked Code also maintains a local scanner registry for YARA-X (`yr`), capa (`capa`), Detect It Easy (`diec`), and Binwalk (`binwalk`). The registry records executable names, version probes, supported output types, and platform metadata. The runtime can check executable presence on the current process PATH without launching a scanner. A PATH miss is not proof that the tool is absent because it may be installed elsewhere; a PATH hit does not verify version or runtime compatibility. Version-banner normalization is available for a future approved host probe.

Three review plans are available to the runtime:

- **Quick triage** — Detect It Easy and YARA-X.
- **Deep static review** — Detect It Easy, YARA-X, and capa.
- **Firmware review** — Binwalk, YARA-X, and capa.

These remain planning profiles; the execution tool currently runs one explicitly selected scanner at a time so the analyst can inspect each result. It does not silently execute every scanner in a profile.


## Model Hub scanner manager

Open Model Hub > Binary analysis integrations > Local scanner manager. **Check local scanner tools** checks PATH for `yr`, `capa`, `diec`, and `binwalk`; it does not launch them. A PATH miss is not proof of absence, and a PATH hit does not validate the installed version. Select and load one of the three profiles to see its scanner set and target focus. Loading a profile only updates the audit plan target; it does not run commands or open files.


## Additional scanner formats

The importer accepts Detect It Easy JSON (`diec -j`) and standard Binwalk text-table output in addition to YARA-X and capa JSON. Detect It Easy file-type and signature records are converted into low-confidence review leads. Binwalk decimal/hex offsets and wrapped signature descriptions are preserved as evidence. Both paths cap imports at 100 findings and never mark a match as confirmed.

Examples and output conventions are based on the documented Detect It Easy `-j` option and Binwalk's DECIMAL / HEXADECIMAL / DESCRIPTION output table. See the [Detect It Easy CLI reference](https://www.kali.org/tools/detect-it-easy/) and [Binwalk usage examples](https://github.com/uNburNed/binwalk).

## Run a local static scan

The agent tool `wicked_binary_scan` runs one selected scanner against a relative path inside the current workspace. It uses the installed CLI, Wicked Operator command policy, and OpenCode's native command approval. The command is passed as a quoted argument list through the approved local command tool; no untrusted path is interpolated into an unquoted shell command.

- **YARA-X** requires both `inputPath` and an explicit `rulesPath`; it requests JSON output and never downloads rules.
- **capa** requests JSON output with `--json`.
- **Detect It Easy** requests JSON output with `-j`.
- **Binwalk** runs the default signature listing only; it does not enable extraction or carving.

Input and rules paths are resolved through real paths and must remain inside the workspace. Output is capped at 500,000 characters and marked when truncated. The tool does not install scanners, fetch rules, modify samples, extract embedded files, or claim that findings are confirmed. Review scanner version, rule provenance, and every finding. Use only samples you own or are authorized to assess. CLI flags can vary by installed version; if a scanner rejects its invocation, check that tool's own help/version output before retrying.

## Normalized results from local scans

When a local scan returns complete output within the output cap, `wicked_binary_scan` also passes that output through the same conservative importer used for pasted results. The tool response includes normalized findings and importer warnings alongside the bounded raw output:

- YARA-X matches retain rule identifiers, namespaces, tags, metadata, string evidence, and available offsets.
- capa matches retain rule IDs, names, namespaces, scopes, ATT&CK metadata, and selected matched-feature evidence.
- Detect It Easy records retain file-type and signature details.
- Binwalk rows retain decimal/hex offsets and wrapped signature descriptions.

Every normalized finding is marked `needs-review` with conservative confidence. Scanner severity metadata is preserved only when it maps to a supported severity; otherwise it defaults to informational. Normalization does not infer that a match is malicious or that a binary is vulnerable. If output is truncated, empty, or incompatible with the installed scanner's output shape, Wicked Code keeps the raw bounded output and reports why it did not create normalized findings. A zero-match result is not proof of safety.


## Cross-scanner evidence correlation

The runtime helper `correlateBinaryScannerEvidence` groups exact same-scanner duplicates and can associate findings from different scanners when they report the same explicit address. It retains every original finding and scanner identity. Address normalization is limited to case and leading-zero normalization for hexadecimal values; descriptions are never mined for guessed offsets. Findings without explicit addresses remain separate.

A shared-address group is a review convenience, not proof of a common root cause or behavior. Different tools can use different address spaces (file offsets, RVAs, virtual addresses), so analysts must verify the binary format, image base, and address semantics before treating correlated entries as one issue. Correlation does not merge severity, confidence, or analyst status.


## Using correlated evidence in Binary Audit

Normalized scanner imports and local scan results now expose evidence groups. The `correlateBinaryScannerEvidence` RPC accepts up to 400 normalized findings from multiple scanners and returns groups while retaining each original finding. Local single-scanner runs also include groups for any same-scanner duplicates. Use the group list to navigate related evidence, then inspect each underlying finding before drafting the audit report.

Correlation is intentionally not a verdict. A shared numeric address can mean different things across file offsets, RVAs, and virtual addresses. Confirm address semantics against the binary's image base and segment map. The report workflow continues to use the original findings; grouping does not collapse or silently upgrade their severity, confidence, or analyst status.


## Persistent Binary Audit cases

Binary Audit cases can be saved through the server RPC library and reopened after a restart. A case stores its name, audit plan, up to 100 findings, up to 100 analyst notes, and creation/update timestamps. The library keeps at most 50 cases, validates IDs and field sizes, returns newest-updated cases first, and skips malformed individual records while continuing through the stored list until it recovers up to 50 valid unique cases, so damaged entries near the beginning do not hide later recoverable cases. If the library's top-level stored value is not an array, reads and writes fail closed rather than treating it as empty and overwriting potentially recoverable data. Updating a case preserves its original creation time; deleting a case removes only that case.

Case storage is local to the OpenCode plugin storage backend. Export/backup and cross-device synchronization are not implied. Findings retain their analyst-supplied severity, confidence, and status; saving a case does not validate a security conclusion.


Case notes and the generated report are retained when saving and reopening a case. The case panel supports version-1 JSON export and import for moving a single case between local installations. Import validates the schema, identifiers, plan metadata, findings, notes, report size, and collection limits; it assigns a fresh local timestamp and a new ID if the imported ID already exists. Treat exported case files as untrusted data and review findings before relying on them. Import does not execute files, scanner commands, or report content. The same panel can export the currently filtered saved-case list as a version-1 archive (`kind: wicked-binary-audit-archive`) and import that archive in one operation. Archives contain 1–50 validated cases and are limited to 8 MB measured as UTF-8 bytes (not JavaScript character count); imports validate every case and reject duplicate archive IDs before writing anything. Export requests also reject repeated case IDs, and single-case imports enforce their 2 MB limit using the same byte-accurate measurement. An import is rejected if it would exceed the 50-case local library limit, and IDs colliding with existing local cases are regenerated. Archive import/export preserves plans, findings, notes, reports, and analyst review state; timestamps are reset on import. Filters determine which cases are included in an archive export, so clear or adjust filters before exporting if a broader backup is intended. Case-library APIs return detached snapshots: changing a returned case, its plan imports, finding evidence, or notes does not mutate persisted data. Saving also detaches nested finding evidence from caller-owned input arrays, so later edits to the original request object cannot mutate the stored case. This applies to create/update, single-case import, archive import, list/get, and removal results.

## Searching and tracking saved cases

Each saved-case row also shows a compact disposition breakdown (confirmed, needs review, and false positives) so analysts can spot unfinished reviews without opening every case. These are counts of stored analyst statuses, not independently verified findings. Rows also show the local creation and last-updated timestamps to help distinguish original case age from recent review activity.

The saved-case list supports text search across case names, target filenames, format/architecture metadata, and finding titles, severities, statuses, and explicit addresses. A separate filter narrows the list by case review state. Another independent filter shows only cases containing findings with a selected disposition (`needs-review`, `confirmed`, or `false-positive`); cases with no findings are excluded when a disposition is selected. Each disposition option displays the number of saved cases that contain at least one finding with that status; these counts are independent of the currently active filters. The list can also be sorted by newest update, oldest update, case name (A–Z), or finding count (highest first). Sorting is applied after the active search and filters. Each case stores one of three analyst workflow states: **Not reviewed**, **In review**, or **Reviewed**. This is a case-management label only; it does not change individual finding statuses, confirm scanner output, or certify that a binary is safe. Changing the state is persisted when the case is next saved.


## Finding-level analyst review

The Binary Audit findings panel provides a separate status filter and per-finding status selector for `needs-review`, `confirmed`, and `false-positive`. Changing a selector updates the corresponding finding in the editable evidence JSON; the change is included in the next case save, JSON export, and generated report. The original severity, confidence, description, and evidence are left unchanged. This is an analyst workflow aid: `confirmed` is an analyst assertion, not an automated validation or security certification. The case-level review state (`not-reviewed`, `in-review`, or `reviewed`) remains independent and does not change finding verdicts.


The evidence editor also checks that the JSON is parseable, is an array, and that each entry has a string ID and title. Invalid evidence JSON is surfaced inline and blocks saving or report generation rather than silently presenting an empty findings list.

The editor detects duplicate IDs before saving or generating a report, identifies the conflicting IDs, and disables those actions until the evidence JSON is corrected. This avoids ambiguous per-finding status and rationale edits.

Finding IDs must be unique within a saved case so per-finding status and rationale edits always address one unambiguous record. Imports with duplicate finding IDs are rejected during case validation.

Each finding can also carry an optional analyst review rationale (up to 2,000 characters). Use it to record why a lead was confirmed, rejected, or left unresolved. The rationale is stored with the finding, included in case JSON export/import, and printed in generated reports. It does not alter severity, confidence, evidence, or status, and it is not a substitute for supporting technical evidence.


Binary Audit reports also summarize finding disposition independently of severity: the count of findings marked `confirmed` or `false-positive` is shown against the total findings recorded. Findings still marked `needs-review` are not counted as dispositioned. An empty report says no findings rather than implying a completed review. These counts describe analyst workflow state only; they do not measure coverage or prove that the binary is safe.


The saved-case query and disposition-count logic is implemented in a standalone runtime helper and covered by unit tests. Search covers case metadata plus finding titles, descriptions, severity, status, explicit addresses, impact, recommendations, scanner evidence, and analyst rationale. Review-state and finding-disposition filters are applied independently before sorting. Equal sort keys use stable secondary ordering (update time and/or case ID) so results remain deterministic.
