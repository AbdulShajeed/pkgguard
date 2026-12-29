import type { RiskLevel, Severity } from "@/lib/risk/types";

/** A risk level for a package, or the severity of one finding. */
export type BadgeLevel = RiskLevel | Severity;

export const BADGE_LABELS: Record<BadgeLevel, string> = {
  info: "Info",
  low: "Low",
  medium: "Medium",
  high: "High",
  critical: "Critical",
};

const BADGE_STYLES: Record<BadgeLevel, string> = {
  info: "border-zinc-400/40 bg-zinc-500/10 text-zinc-700 dark:border-zinc-500/40 dark:bg-zinc-500/15 dark:text-zinc-300",
  low: "border-emerald-500/35 bg-emerald-500/10 text-emerald-800 dark:border-emerald-400/30 dark:bg-emerald-500/15 dark:text-emerald-300",
  medium:
    "border-amber-500/35 bg-amber-500/10 text-amber-800 dark:border-amber-400/30 dark:bg-amber-500/15 dark:text-amber-300",
  high: "border-orange-500/35 bg-orange-500/10 text-orange-800 dark:border-orange-400/30 dark:bg-orange-500/15 dark:text-orange-300",
  critical: "border-red-500/30 bg-red-500/10 text-red-700 dark:border-red-400/30 dark:bg-red-500/15 dark:text-red-300",
};

const DOT_STYLES: Record<BadgeLevel, string> = {
  info: "bg-zinc-500 dark:bg-zinc-400",
  low: "bg-emerald-500 dark:bg-emerald-400",
  medium: "bg-amber-500 dark:bg-amber-400",
  high: "bg-orange-500 dark:bg-orange-400",
  critical: "bg-red-500 dark:bg-red-400",
};

export interface SeverityBadgeProps {
  level: BadgeLevel;
  /** Override the visible text. The level name is always included for screen readers. */
  label?: string;
  /** Text read before the level, e.g. "Risk" gives "Risk: High". */
  prefix?: string;
}

/** Colour-coded badge that always shows the level as text, so colour is never the only signal. */
export function SeverityBadge({ level, label, prefix }: SeverityBadgeProps) {
  const text = label ?? BADGE_LABELS[level];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-semibold ${BADGE_STYLES[level]}`}
    >
      <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${DOT_STYLES[level]}`} />
      {prefix ? <span className="sr-only">{prefix}: </span> : null}
      {text}
      {label && label !== BADGE_LABELS[level] ? <span className="sr-only"> ({BADGE_LABELS[level]})</span> : null}
    </span>
  );
}
