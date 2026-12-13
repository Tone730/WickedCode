import type { BinaryAuditFinding } from "./binary-audit";
import type { BinaryScanner } from "./binary-scanner-import";

export interface BinaryScannerEvidence {
  scanner: BinaryScanner;
  finding: BinaryAuditFinding;
}

export interface BinaryEvidenceGroup {
  id: string;
  title: string;
  address?: string;
  scanners: BinaryScanner[];
  findings: BinaryAuditFinding[];
  correlation: "same-scanner-duplicate" | "shared-address" | "unmatched";
}

/** Normalize only explicit addresses; do not guess offsets from descriptions. */
function addressKey(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const normalized = value.trim().toLowerCase().replace(/^0x0+([0-9a-f])/, "0x$1");
  return /^(?:0x[0-9a-f]+|[0-9]+)$/.test(normalized) ? normalized : undefined;
}

function titleKey(value: string): string {
  return value.normalize("NFKC").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function scannerFromEvidence(evidence: string): BinaryScanner | undefined {
  const match = evidence.match(/^(yara-x|capa|detect-it-easy|binwalk)(?:\\s|$)/i);
  return match?.[1].toLowerCase() as BinaryScanner | undefined;
}

/**
 * Groups exact same-scanner duplicates and findings sharing an explicit address.
 * Original findings are retained; correlation is a navigation aid, not proof that
 * separate detections describe the same behavior.
 */
export function correlateBinaryScannerEvidence(
  items: BinaryScannerEvidence[],
): BinaryEvidenceGroup[] {
  if (!Array.isArray(items) || items.length > 400) {
    throw new Error("Binary evidence correlation accepts at most 400 findings.");
  }
  const groups: BinaryEvidenceGroup[] = [];
  const byScannerIdentity = new Map<string, BinaryEvidenceGroup>();
  const byAddress = new Map<string, BinaryEvidenceGroup>();

  for (const item of items) {
    if (!item || !["yara-x", "capa", "detect-it-easy", "binwalk"].includes(item.scanner)
      || !item.finding || typeof item.finding.title !== "string") {
      throw new Error("Binary scanner evidence entry is invalid.");
    }
    const finding = item.finding;
    const address = addressKey(finding.address);
    const identity = item.scanner + "|" + (address ?? "") + "|" + titleKey(finding.title);
    let group = byScannerIdentity.get(identity);
    if (group) {
      group.findings.push(finding);
      group.correlation = "same-scanner-duplicate";
      continue;
    }

    const addressGroup = address ? byAddress.get(address) : undefined;
    if (addressGroup && !addressGroup.scanners.includes(item.scanner)) {
      group = addressGroup;
      group.findings.push(finding);
      group.scanners.push(item.scanner);
      group.correlation = "shared-address";
    } else {
      group = {
        id: "evidence-" + String(groups.length + 1).padStart(3, "0"),
        title: finding.title.slice(0, 180),
        ...(finding.address ? { address: finding.address } : {}),
        scanners: [item.scanner],
        findings: [finding],
        correlation: "unmatched",
      };
      groups.push(group);
      if (address) byAddress.set(address, group);
    }
    byScannerIdentity.set(identity, group);
  }

  return groups.map((group) => ({
    ...group,
    scanners: [...group.scanners],
    findings: [...group.findings],
  }));
}

/** Recover scanner provenance from normalized importer evidence where available. */
export function scannerEvidenceFromFindings(findings: BinaryAuditFinding[]): BinaryScannerEvidence[] {
  return findings.slice(0, 400).flatMap((finding) => {
    const scanner = finding.evidence.map(scannerFromEvidence).find(Boolean);
    return scanner ? [{ scanner, finding }] : [];
  });
}
