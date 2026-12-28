import type { Ecosystem, SpecifierKind } from "../../parse/types";
import type { RiskFinding } from "../types";

export interface VersionSpecifier {
  ecosystem: Ecosystem;
  specifier: string | null;
  specifierKind: SpecifierKind;
}

function clean(specifier: string | null): string {
  let spec = (specifier ?? "").trim();
  if (spec.startsWith("(") && spec.endsWith(")")) spec = spec.slice(1, -1).trim();
  return spec;
}

function isWildcard(spec: string): boolean {
  return spec === "*" || /^[xX]$/.test(spec) || spec === "*.*" || spec === "*.*.*";
}

/**
 * True when a range has no upper bound, so a future release (including a malicious one)
 * can be installed. npm: `>=1.0.0`, `>1`, `1 - *` is not handled as open if bounded.
 * pip: `>=1.0`, `>1.0`, or a range with only a lower bound.
 */
export function isOpenEndedRange(ecosystem: Ecosystem, specifier: string | null): boolean {
  const spec = clean(specifier);
  if (!spec) return false;
  if (ecosystem === "npm") {
    if (spec.includes("||")) {
      return spec.split("||").some((part) => isOpenEndedRange("npm", part.trim()));
    }
    if (/^(>=|>)(?!=)/.test(spec) && !spec.includes("<") && !/\s-\s/.test(spec)) return true;
    return false;
  }
  const clauses = spec.split(",").map((clause) => clause.trim()).filter(Boolean);
  if (clauses.length === 0) return false;
  const hasLower = clauses.some((clause) => /^(>=|>)/.test(clause));
  const hasUpper = clauses.some((clause) => /^(<=|<|==|===|~=)/.test(clause));
  return hasLower && !hasUpper;
}

/**
 * Flag version specifiers that do not pin a release: missing versions, wildcards,
 * dist-tags such as `latest`, and open-ended ranges.
 * Bounded ranges such as `^1.2.3`, `~1.2`, and `~=1.4` are not flagged.
 * URL, alias, and local path specifiers are left alone; they are not registry versions.
 */
export function checkUnpinnedVersion(pkg: VersionSpecifier): RiskFinding[] {
  const spec = clean(pkg.specifier);
  const kind = pkg.specifierKind;

  if (kind === "url" || kind === "alias" || kind === "path" || kind === "pinned") return [];

  if (kind === "unpinned" || spec === "") {
    return [
      {
        check: "unpinned-version",
        severity: "medium",
        title: "No version specified",
        message: "No version was given, so the installer will take whatever release is current, including a newly published one.",
      },
    ];
  }

  if (isWildcard(spec)) {
    return [
      {
        check: "unpinned-version",
        severity: "medium",
        title: "Wildcard version",
        message: `The version \`${spec}\` matches any release.`,
        evidence: spec,
      },
    ];
  }

  if (kind === "tag" || /^latest$/i.test(spec)) {
    return [
      {
        check: "unpinned-version",
        severity: "medium",
        title: "Dist-tag instead of a version",
        message: `\`${spec}\` is a tag, not a fixed version, so the installed release can change.`,
        evidence: spec,
      },
    ];
  }

  if (isOpenEndedRange(pkg.ecosystem, spec)) {
    return [
      {
        check: "unpinned-version",
        severity: "low",
        title: "Open-ended version range",
        message: `\`${spec}\` has no upper bound, so a newer release can be installed later.`,
        evidence: spec,
      },
    ];
  }

  return [];
}
