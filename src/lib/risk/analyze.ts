import { parseInput, type DedupedPackage, type InputKind } from "../parse";
import { lookupPackages, type BatchLookupOptions, type BatchLookupStats } from "../registry/lookup";
import { normalizePackageName, registryCacheKey, type PackageMetadata } from "../registry/types";
import { checkLowSignal } from "./checks/low-signal";
import { checkMissingPackage } from "./checks/missing";
import { checkNewlyPublished, type NewPackageThresholds } from "./checks/new-package";
import { checkTyposquat } from "./checks/typosquat";
import { checkUnpinnedVersion } from "./checks/unpinned";
import { highestLevel, scoreFindings } from "./score";
import { compareFindings, type PackageRisk, type RiskLevel } from "./types";

export interface AnalyzeOptions extends BatchLookupOptions {
  newPackageThresholds?: Partial<NewPackageThresholds>;
  /** Injected lookup, used by tests. Defaults to the registry batch lookup. */
  lookup?: typeof lookupPackages;
}

export interface AnalyzeSummary {
  packages: number;
  byLevel: Record<RiskLevel, number>;
  highestLevel: RiskLevel;
  /** Highest package score, or 0 when there are no packages. */
  highestScore: number;
  findings: number;
}

export interface AnalyzeResult {
  kind: InputKind;
  warnings: string[];
  duplicatesRemoved: number;
  packages: PackageRisk[];
  summary: AnalyzeSummary;
  lookupStats: BatchLookupStats | null;
}

function emptySummary(): AnalyzeSummary {
  return {
    packages: 0,
    byLevel: { low: 0, medium: 0, high: 0, critical: 0 },
    highestLevel: "low",
    highestScore: 0,
    findings: 0,
  };
}

/** Run every risk check for one parsed package and score the findings. */
export function assessPackage(
  pkg: DedupedPackage,
  metadata: PackageMetadata | null,
  thresholds: Partial<NewPackageThresholds> = {},
): PackageRisk {
  const findings = [
    ...checkMissingPackage(metadata),
    ...checkNewlyPublished(metadata, thresholds),
    ...checkLowSignal(metadata),
    ...checkTyposquat(pkg.ecosystem, pkg.name),
    ...checkUnpinnedVersion(pkg),
  ].sort(compareFindings);
  const { score, level } = scoreFindings(findings);
  return {
    ecosystem: pkg.ecosystem,
    name: pkg.name,
    normalizedName: normalizePackageName(pkg.ecosystem, pkg.name),
    specifier: pkg.specifier,
    specifierKind: pkg.specifierKind,
    extras: [...pkg.extras],
    notes: [...pkg.notes],
    lookupStatus: metadata?.status ?? "error",
    metadata,
    findings,
    score,
    level,
  };
}

function summarize(packages: PackageRisk[]): AnalyzeSummary {
  const summary = emptySummary();
  summary.packages = packages.length;
  for (const pkg of packages) {
    summary.byLevel[pkg.level]++;
    summary.findings += pkg.findings.length;
    if (pkg.score > summary.highestScore) summary.highestScore = pkg.score;
  }
  summary.highestLevel = highestLevel(packages.map((pkg) => pkg.level));
  return summary;
}

/**
 * Parse pasted text, look up every package, run the risk checks, and score each package.
 * Lookups are read-only and send only package names.
 */
export async function analyzeInput(input: string, options: AnalyzeOptions = {}): Promise<AnalyzeResult> {
  const parsed = parseInput(input);
  if (parsed.packages.length === 0) {
    return {
      kind: parsed.kind,
      warnings: parsed.warnings,
      duplicatesRemoved: parsed.duplicatesRemoved,
      packages: [],
      summary: emptySummary(),
      lookupStats: null,
    };
  }

  const lookup = options.lookup ?? lookupPackages;
  const batch = await lookup(
    parsed.packages.map((pkg) => ({ ecosystem: pkg.ecosystem, name: pkg.name })),
    options,
  );
  const byKey = new Map<string, PackageMetadata>();
  for (const metadata of batch.results) {
    byKey.set(registryCacheKey(metadata.ecosystem, metadata.name), metadata);
    byKey.set(`${metadata.ecosystem}:${metadata.normalizedName}`, metadata);
  }

  const packages = parsed.packages.map((pkg) => {
    const metadata = byKey.get(registryCacheKey(pkg.ecosystem, pkg.name)) ?? null;
    return assessPackage(pkg, metadata, options.newPackageThresholds);
  });

  return {
    kind: parsed.kind,
    warnings: parsed.warnings,
    duplicatesRemoved: parsed.duplicatesRemoved,
    packages,
    summary: summarize(packages),
    lookupStats: batch.stats,
  };
}
