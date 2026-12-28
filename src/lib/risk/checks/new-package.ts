import type { PackageMetadata } from "../../registry/types";
import type { RiskFinding } from "../types";

export interface NewPackageThresholds {
  /** Packages younger than this many days are high risk. */
  highUnderDays: number;
  /** Packages younger than this many days (but not high) are medium risk. */
  mediumUnderDays: number;
}

export const DEFAULT_NEW_PACKAGE_THRESHOLDS: NewPackageThresholds = {
  highUnderDays: 7,
  mediumUnderDays: 30,
};

function resolveThresholds(overrides: Partial<NewPackageThresholds> = {}): NewPackageThresholds {
  const merged = { ...DEFAULT_NEW_PACKAGE_THRESHOLDS, ...overrides };
  const highUnderDays = Math.max(0, merged.highUnderDays);
  const mediumUnderDays = Math.max(highUnderDays, merged.mediumUnderDays);
  return { highUnderDays, mediumUnderDays };
}

function ageLabel(days: number): string {
  if (days === 0) return "today";
  if (days === 1) return "1 day ago";
  return `${days} days ago`;
}

/**
 * Flag packages that were first published recently.
 * A brand-new package that an assistant suggested is a common slopsquatting pattern:
 * the attacker registers the invented name shortly before it is recommended.
 * Only packages that were found are checked. Unknown ages produce no finding.
 */
export function checkNewlyPublished(
  metadata: PackageMetadata | null,
  thresholds: Partial<NewPackageThresholds> = {},
): RiskFinding[] {
  if (!metadata || metadata.status !== "found") return [];
  const age = metadata.ageDays;
  if (age === null || !Number.isFinite(age)) return [];

  const { highUnderDays, mediumUnderDays } = resolveThresholds(thresholds);
  if (age >= mediumUnderDays) return [];

  const high = age < highUnderDays;
  return [
    {
      check: "newly-published",
      severity: high ? "high" : "medium",
      title: high ? "Published in the last few days" : "Recently published",
      message: `\`${metadata.name}\` was first published ${ageLabel(age)}. New packages have little history, so check who published it before installing.`,
      evidence: metadata.firstPublishedAt ?? `${age} days`,
    },
  ];
}
