import type { PackageRisk, RiskLevel } from "../risk/types";

export const RISK_LEVELS: readonly RiskLevel[] = ["critical", "high", "medium", "low"];

export type SortKey = "score" | "name";

export const SORT_KEYS: readonly SortKey[] = ["score", "name"];

export interface ResultView {
  /** Levels to show. An empty list means "all levels". */
  levels: readonly RiskLevel[];
  sort: SortKey;
}

export const DEFAULT_VIEW: ResultView = { levels: [], sort: "score" };

export function isSortKey(value: string): value is SortKey {
  return (SORT_KEYS as readonly string[]).includes(value);
}

/** Count packages at each risk level. */
export function countByLevel(packages: readonly PackageRisk[]): Record<RiskLevel, number> {
  const counts: Record<RiskLevel, number> = { low: 0, medium: 0, high: 0, critical: 0 };
  for (const pkg of packages) counts[pkg.level]++;
  return counts;
}

/** Keep packages whose level is selected. No selection keeps everything. */
export function filterByLevel(packages: readonly PackageRisk[], levels: readonly RiskLevel[]): PackageRisk[] {
  if (levels.length === 0) return [...packages];
  const wanted = new Set(levels);
  return packages.filter((pkg) => wanted.has(pkg.level));
}

function compareNames(a: PackageRisk, b: PackageRisk): number {
  const byName = a.normalizedName.localeCompare(b.normalizedName, "en");
  if (byName !== 0) return byName;
  return a.ecosystem.localeCompare(b.ecosystem, "en");
}

/** Sort a copy: by score (highest first, then name) or by name (A to Z). */
export function sortPackages(packages: readonly PackageRisk[], sort: SortKey): PackageRisk[] {
  const copy = [...packages];
  if (sort === "name") return copy.sort(compareNames);
  return copy.sort((a, b) => b.score - a.score || compareNames(a, b));
}

/** Apply the level filter and then the sort. */
export function applyResultView(packages: readonly PackageRisk[], view: ResultView): PackageRisk[] {
  return sortPackages(filterByLevel(packages, view.levels), view.sort);
}

/** Toggle one level in the selection, keeping the canonical level order. */
export function toggleLevel(levels: readonly RiskLevel[], level: RiskLevel): RiskLevel[] {
  const next = levels.includes(level) ? levels.filter((item) => item !== level) : [...levels, level];
  return RISK_LEVELS.filter((item) => next.includes(item));
}
