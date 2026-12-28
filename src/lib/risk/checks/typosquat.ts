import type { Ecosystem } from "../../parse/types";
import { normalizePackageName } from "../../registry/types";
import { damerauLevenshtein, normalizeForTyposquat } from "../distance";
import { isPopularPackage, popularPackages } from "../popular";
import type { RiskFinding } from "../types";

export interface TyposquatMatch {
  popular: string;
  distance: number;
  /** True when the names match after removing separators, case, or an npm scope. */
  sameAfterNormalization: boolean;
}

/** Names shorter than this are too easy to confuse, so distance-2 matches are ignored for them. */
const MIN_LENGTH_FOR_DISTANCE_TWO = 8;

/**
 * Find the closest popular package that `name` resembles.
 * Exact popular packages return null. A match is a distance of 1, a distance of 2
 * for longer names, or a name that becomes a popular name after normalization.
 */
export function findTyposquatMatch(ecosystem: Ecosystem, name: string): TyposquatMatch | null {
  if (isPopularPackage(ecosystem, name)) return null;
  const candidate = normalizeForTyposquat(ecosystem, name);
  if (!candidate.compact) return null;

  let best: TyposquatMatch | null = null;
  for (const popular of popularPackages(ecosystem)) {
    const target = normalizeForTyposquat(ecosystem, popular);
    if (!target.compact) continue;
    const distance = damerauLevenshtein(candidate.compact, target.compact);
    const sameAfterNormalization = distance === 0;
    const closeEnough =
      sameAfterNormalization ||
      distance === 1 ||
      (distance === 2 && Math.min(candidate.compact.length, target.compact.length) >= MIN_LENGTH_FOR_DISTANCE_TWO);
    if (!closeEnough) continue;
    if (!best || distance < best.distance) {
      best = { popular, distance, sameAfterNormalization };
    }
  }
  return best;
}

/**
 * Flag a name that is a near-miss of a popular package.
 * Exact matches of popular packages are skipped.
 */
export function checkTyposquat(ecosystem: Ecosystem, name: string): RiskFinding[] {
  const match = findTyposquatMatch(ecosystem, name);
  if (!match) return [];

  const shown = normalizePackageName(ecosystem, name);
  if (match.sameAfterNormalization) {
    return [
      {
        check: "typosquat",
        severity: "medium",
        title: "Looks like a popular package",
        message: `\`${shown}\` matches the popular package \`${match.popular}\` except for separators, letter case, or scope. Check that this is the package you meant.`,
        evidence: match.popular,
      },
    ];
  }

  return [
    {
      check: "typosquat",
      severity: match.distance === 1 ? "high" : "medium",
      title: "Possible typosquat",
      message: `\`${shown}\` is ${match.distance} edit${match.distance === 1 ? "" : "s"} away from the popular package \`${match.popular}\`. It may be a typosquat.`,
      evidence: match.popular,
    },
  ];
}
