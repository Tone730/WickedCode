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
- No scanner process is launched, no binary is opened or executed, and no sample is uploaded. The user runs scanners locally and supplies their JSON output.
- A zero-match result is not proof of safety. Scanner signatures can be incomplete, stale, or produce false positives.
- Imported findings are bounded and sanitized for the report format; preserve the original scanner output separately when full forensic provenance is required.

## Tool references

- YARA-X: https://virustotal.github.io/yara-x/docs/
- capa: https://github.com/mandiant/capa

Use only authorized samples and follow each scanner's license and usage guidance.
