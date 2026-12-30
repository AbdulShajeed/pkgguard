import { z } from "zod";
import type { SpecifierKind, Ecosystem } from "../parse/types";
import type { LookupStatus, PackageMetadata } from "../registry/types";

/** The risk checks PkgGuard can run against one package. */
export const checkIdSchema = z.enum([
  "missing-package",
  "newly-published",
  "low-signal",
  "typosquat",
  "unpinned-version",
  "lookup-error",
]);
export type CheckId = z.infer<typeof checkIdSchema>;

/** How serious one finding is, from least to most serious. */
export const severitySchema = z.enum(["info", "low", "medium", "high", "critical"]);
export type Severity = z.infer<typeof severitySchema>;

/** Overall risk level for a package or a whole input. */
export const riskLevelSchema = z.enum(["low", "medium", "high", "critical"]);
export type RiskLevel = z.infer<typeof riskLevelSchema>;

export const SEVERITY_ORDER: readonly Severity[] = ["info", "low", "medium", "high", "critical"];

/** One problem found for one package. */
export interface RiskFinding {
  check: CheckId;
  severity: Severity;
  /** Short label suitable for a badge or list heading. */
  title: string;
  /** One or two sentences explaining the finding. */
  message: string;
  /** Optional detail, such as the popular package a name resembles. */
  evidence?: string;
}

/** Risk result for one parsed package. */
export interface PackageRisk {
  ecosystem: Ecosystem;
  name: string;
  normalizedName: string;
  specifier: string | null;
  specifierKind: SpecifierKind;
  /** Python extras requested for this package, e.g. `["socks"]` for `requests[socks]`. */
  extras?: string[];
  /** Parser notes for this package, such as an environment marker. */
  notes?: string[];
  lookupStatus: LookupStatus;
  metadata: PackageMetadata | null;
  findings: RiskFinding[];
  /** 0 (no findings) to 100 (most risky). */
  score: number;
  level: RiskLevel;
}

export function severityRank(severity: Severity): number {
  return SEVERITY_ORDER.indexOf(severity);
}

/** The most serious severity among findings, or null when there are none. */
export function highestSeverity(findings: readonly RiskFinding[]): Severity | null {
  let best: Severity | null = null;
  for (const finding of findings) {
    if (best === null || severityRank(finding.severity) > severityRank(best)) best = finding.severity;
  }
  return best;
}

export function compareFindings(a: RiskFinding, b: RiskFinding): number {
  const bySeverity = severityRank(b.severity) - severityRank(a.severity);
  if (bySeverity !== 0) return bySeverity;
  return a.check.localeCompare(b.check);
}
