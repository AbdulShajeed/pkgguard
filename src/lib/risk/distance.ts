import type { Ecosystem } from "../parse/types";

/**
 * Optimal string alignment distance (restricted Damerau-Levenshtein).
 * Counts insertions, deletions, substitutions, and adjacent transpositions,
 * which covers the usual typos: `reqeusts` vs `requests`, `lodahs` vs `lodash`.
 */
export function damerauLevenshtein(a: string, b: string): number {
  if (a === b) return 0;
  const rows = a.length;
  const cols = b.length;
  if (rows === 0) return cols;
  if (cols === 0) return rows;

  const d: number[][] = Array.from({ length: rows + 1 }, () => new Array<number>(cols + 1).fill(0));
  for (let i = 0; i <= rows; i++) d[i][0] = i;
  for (let j = 0; j <= cols; j++) d[0][j] = j;

  for (let i = 1; i <= rows; i++) {
    for (let j = 1; j <= cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(
        d[i - 1][j] + 1,
        d[i][j - 1] + 1,
        d[i - 1][j - 1] + cost,
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }
  return d[rows][cols];
}

export interface NormalizedName {
  /** Lowercased name with the npm scope removed, separators kept as `-`. */
  canonical: string;
  /** `canonical` with separators removed, so `react-dom`, `react_dom` and `react.dom` match. */
  compact: string;
  /** npm scope without `@`, or null. */
  scope: string | null;
}

/**
 * Normalize a package name for typosquat comparison.
 * - case is ignored
 * - an npm scope (`@scope/name`) is separated from the package name
 * - PyPI and npm separators (`-`, `_`, `.`) are treated as the same separator
 */
export function normalizeForTyposquat(ecosystem: Ecosystem, name: string): NormalizedName {
  let value = name.trim().toLowerCase();
  let scope: string | null = null;
  if (ecosystem === "npm" && value.startsWith("@")) {
    const slash = value.indexOf("/");
    if (slash > 1) {
      scope = value.slice(1, slash);
      value = value.slice(slash + 1);
    }
  }
  const canonical = value.replace(/[-_.]+/g, "-");
  const compact = canonical.replace(/-/g, "");
  return { canonical, compact, scope };
}

/**
 * Distance between two package names after normalization.
 * Uses the compact form, so separator-only differences have distance 0.
 */
export function packageNameDistance(ecosystem: Ecosystem, a: string, b: string): number {
  const left = normalizeForTyposquat(ecosystem, a);
  const right = normalizeForTyposquat(ecosystem, b);
  return damerauLevenshtein(left.compact, right.compact);
}
