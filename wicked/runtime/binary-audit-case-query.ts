import type { BinaryAuditCase } from "./binary-audit-cases";

export type BinaryAuditCaseQueryItem = Omit<BinaryAuditCase, "createdAt" | "reviewStatus"> & { reviewStatus?: BinaryAuditCase["reviewStatus"] };
export type BinaryAuditCaseSort = "updated-desc" | "updated-asc" | "name-asc" | "findings-desc";
export type BinaryAuditCaseReviewFilter = "all" | BinaryAuditCase["reviewStatus"];
export type BinaryAuditCaseFindingFilter = "all" | "needs-review" | "confirmed" | "false-positive";

export interface BinaryAuditCaseQuery {
  search?: string;
  reviewStatus?: BinaryAuditCaseReviewFilter;
  findingStatus?: BinaryAuditCaseFindingFilter;
  sort?: BinaryAuditCaseSort;
}

export interface BinaryAuditCaseDispositionCounts {
  needsReview: number;
  confirmed: number;
  falsePositive: number;
}

export function countBinaryAuditCasesByDisposition(cases: readonly BinaryAuditCaseQueryItem[]): BinaryAuditCaseDispositionCounts {
  return {
    needsReview: cases.filter((item) => item.findings.some((finding) => finding.status === "needs-review")).length,
    confirmed: cases.filter((item) => item.findings.some((finding) => finding.status === "confirmed")).length,
    falsePositive: cases.filter((item) => item.findings.some((finding) => finding.status === "false-positive")).length,
  };
}

function matchesSearch(item: BinaryAuditCaseQueryItem, query: string): boolean {
  if (!query) return true;
  const values = [
    item.name, item.plan.fileName, item.plan.format ?? "", item.plan.architecture ?? "",
    ...item.findings.flatMap((finding) => [
      finding.title, finding.description, finding.severity, finding.status, finding.address ?? "",
      finding.reviewRationale ?? "", finding.impact ?? "", finding.recommendation ?? "", ...finding.evidence,
    ]),
  ];
  return values.some((value) => value.toLocaleLowerCase().includes(query));
}

function compareCases(a: BinaryAuditCaseQueryItem, b: BinaryAuditCaseQueryItem, sort: BinaryAuditCaseSort): number {
  const idTieBreak = () => a.id.localeCompare(b.id);
  switch (sort) {
    case "updated-asc":
      return a.updatedAt - b.updatedAt || idTieBreak();
    case "name-asc":
      return a.name.localeCompare(b.name) || b.updatedAt - a.updatedAt || idTieBreak();
    case "findings-desc":
      return b.findings.length - a.findings.length || b.updatedAt - a.updatedAt || idTieBreak();
    default:
      return b.updatedAt - a.updatedAt || idTieBreak();
  }
}

/** Applies search and both independent review filters before deterministic sorting. */
export function queryBinaryAuditCases(
  cases: readonly BinaryAuditCaseQueryItem[],
  options: BinaryAuditCaseQuery = {},
): BinaryAuditCaseQueryItem[] {
  const query = (options.search ?? "").trim().toLocaleLowerCase();
  const reviewFilter = options.reviewStatus ?? "all";
  const findingFilter = options.findingStatus ?? "all";
  const sort = options.sort ?? "updated-desc";

  return cases.filter((item) => {
    const reviewStatus = item.reviewStatus ?? "not-reviewed";
    if (reviewFilter !== "all" && reviewStatus !== reviewFilter) return false;
    if (findingFilter !== "all" && !item.findings.some((finding) => finding.status === findingFilter)) return false;
    return matchesSearch(item, query);
  }).sort((a, b) => compareCases(a, b, sort));
}
