import type { PackageMetadata } from "../../registry/types";
import type { RiskFinding } from "../types";

/** A PyPI package is "mostly yanked" when at least this share of its releases are fully yanked. */
export const MOSTLY_YANKED_RATIO = 0.5;

/**
 * Flag weak signals on a package that exists: a single release, no repository link,
 * no license, a deprecated latest release, or mostly yanked PyPI releases.
 * Each signal is its own finding. Only packages that were found are checked.
 */
export function checkLowSignal(metadata: PackageMetadata | null): RiskFinding[] {
  if (!metadata || metadata.status !== "found") return [];
  const findings: RiskFinding[] = [];
  const name = `\`${metadata.name}\``;

  if (metadata.releaseCount === 1) {
    findings.push({
      check: "low-signal",
      severity: "low",
      title: "Only one release",
      message: `${name} has only one published release. That is common for placeholder or throwaway packages.`,
      evidence: "1 release",
    });
  } else if (metadata.releaseCount === 0) {
    findings.push({
      check: "low-signal",
      severity: "medium",
      title: "No releases",
      message: `${name} exists but has no published releases.`,
      evidence: "0 releases",
    });
  }

  if (!metadata.repositoryUrl) {
    findings.push({
      check: "low-signal",
      severity: "low",
      title: "No repository link",
      message: `${name} does not list a source repository, so its code is harder to review.`,
    });
  }

  if (!metadata.license) {
    findings.push({
      check: "low-signal",
      severity: "low",
      title: "No license",
      message: `${name} does not declare a license.`,
    });
  }

  if (metadata.deprecated) {
    findings.push({
      check: "low-signal",
      severity: "medium",
      title: "Deprecated",
      message: metadata.deprecationMessage
        ? `${name} is marked deprecated: ${metadata.deprecationMessage}`
        : `${name} is marked deprecated.`,
      evidence: metadata.deprecationMessage ?? undefined,
    });
  }

  if (metadata.yankedRatio !== null && metadata.yankedRatio >= MOSTLY_YANKED_RATIO) {
    const percent = Math.round(metadata.yankedRatio * 100);
    findings.push({
      check: "low-signal",
      severity: metadata.yankedRatio >= 1 ? "high" : "medium",
      title: metadata.yankedRatio >= 1 ? "All releases yanked" : "Most releases yanked",
      message: `${percent}% of the releases of ${name} are yanked on PyPI.`,
      evidence: `${percent}% yanked`,
    });
  }

  return findings;
}
