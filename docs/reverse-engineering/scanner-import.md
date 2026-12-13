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


## Scanner registry and scan profiles

Wicked Code also maintains a local scanner registry for YARA-X (`yr`), capa (`capa`), Detect It Easy (`diec`), and Binwalk (`binwalk`). The registry records executable names, version probes, supported output types, and platform metadata. The runtime can check executable presence on the current process PATH without launching a scanner. A PATH miss is not proof that the tool is absent because it may be installed elsewhere; a PATH hit does not verify version or runtime compatibility. Version-banner normalization is available for a future approved host probe.

Three review plans are available to the runtime:

- **Quick triage** — Detect It Easy and YARA-X.
- **Deep static review** — Detect It Easy, YARA-X, and capa.
- **Firmware review** — Binwalk, YARA-X, and capa.

These are planning profiles, not command execution. A future host adapter must resolve executable paths, collect version/status output, run only an explicitly selected profile against a user-selected local file, and return bounded structured output for analyst review. No shell command is assembled from untrusted file names or user text by this configuration layer.


## Model Hub scanner manager

Open Model Hub > Binary analysis integrations > Local scanner manager. **Check local scanner tools** checks PATH for `yr`, `capa`, `diec`, and `binwalk`; it does not launch them. A PATH miss is not proof of absence, and a PATH hit does not validate the installed version. Select and load one of the three profiles to see its scanner set and target focus. Loading a profile only updates the audit plan target; it does not run commands or open files.


## Additional scanner formats

The importer accepts Detect It Easy JSON (`diec -j`) and standard Binwalk text-table output in addition to YARA-X and capa JSON. Detect It Easy file-type and signature records are converted into low-confidence review leads. Binwalk decimal/hex offsets and wrapped signature descriptions are preserved as evidence. Both paths cap imports at 100 findings and never mark a match as confirmed.

Examples and output conventions are based on the documented Detect It Easy `-j` option and Binwalk's DECIMAL / HEXADECIMAL / DESCRIPTION output table. See the [Detect It Easy CLI reference](https://www.kali.org/tools/detect-it-easy/) and [Binwalk usage examples](https://github.com/uNburNed/binwalk).
