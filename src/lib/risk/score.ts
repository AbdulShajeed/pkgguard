import { highestSeverity, type RiskFinding, type RiskLevel, type Severity } from "./types";

/** Points added by one finding, before the score is capped at 100. */
export const SEVERITY_POINTS: Record<Severity, number> = {
  info: 0,
  low: 10,
  medium: 25,
  high: 50,
  critical: 80,
};

/**
 * Minimum score implied by the most serious finding, so one critical finding
 * cannot be hidden by an otherwise low total... the points already do this,
 * and these floors keep the level aligned with the worst finding.
 */
const LEVEL_FLOOR: Record<Severity, RiskLevel> = {
  info: "low",
  low: "low",
  medium: "medium",
  high: "high",
  critical: "critical",
};

const LEVEL_RANK: Record<RiskLevel, number> = { low: 0, medium: 1, high: 2, critical: 3 };

export interface RiskScore {
  score: number;
  level: RiskLevel;
}

/** Map a 0-100 score to a level. */
export function levelForScore(score: number): RiskLevel {
  if (score >= 75) return "critical";
  if (score >= 45) return "high";
  if (score >= 20) return "medium";
  return "low";
}

function maxLevel(a: RiskLevel, b: RiskLevel): RiskLevel {
  return LEVEL_RANK[a] >= LEVEL_RANK[b] ? a : b;
}

/**
 * Combine findings into a score from 0 to 100 and a level.
 * Points are summed and capped at 100. The level is the higher of the score band
 * and the level implied by the most serious finding.
 */
export function scoreFindings(findings: readonly RiskFinding[]): RiskScore {
  const total = findings.reduce((sum, finding) => sum + SEVERITY_POINTS[finding.severity], 0);
  const score = Math.max(0, Math.min(100, total));
  let level = levelForScore(score);
  const worst = highestSeverity(findings);
  if (worst) level = maxLevel(level, LEVEL_FLOOR[worst]);
  return { score, level };
}

/** Highest level across packages, or "low" when there are none. */
export function highestLevel(levels: readonly RiskLevel[]): RiskLevel {
  return levels.reduce<RiskLevel>((best, level) => maxLevel(best, level), "low");
}
