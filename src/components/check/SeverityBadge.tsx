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

/**
 * A distinct shape for each level, so severity can be told apart without colour.
 * Drawn in `currentColor`; the text label next to it carries the meaning.
 */
const LEVEL_ICON_PATHS: Record<BadgeLevel, string> = {
  info: "M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13Zm0 3a.9.9 0 1 1 0 1.8.9.9 0 0 1 0-1.8ZM7.2 7h1.6v5H7.2Z",
  low: "M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13Zm3.2 4.9-3.9 4.2a.7.7 0 0 1-1 0L4.8 9.1l1-1 1 1 3.4-3.6Z",
  medium: "M8 1.2 15 14H1Zm-.8 4.6v3.7h1.6V5.8Zm0 4.8v1.6h1.6v-1.6Z",
  high: "M8 .8 15.2 8 8 15.2.8 8Zm-.8 3.4v4.4h1.6V4.2Zm0 5.4v1.6h1.6V9.6Z",
  critical: "M5 1h6l4 4v6l-4 4H5l-4-4V5Zm2.2 3.2-1 1L7 8l-1.8 1.8 1 1L8 9l1.8 1.8 1-1L9 8l1.8-1.8-1-1L8 7Z",
};

/** Shape icon for a severity or risk level. Hidden from assistive tech; the text label is read instead. */
export function SeverityIcon({ level, className = "h-3 w-3" }: { level: BadgeLevel; className?: string }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 16 16"
      fill="currentColor"
      fillRule="evenodd"
      className={`shrink-0 ${className}`}
      data-severity-icon={level}
    >
      <path d={LEVEL_ICON_PATHS[level]} />
    </svg>
  );
}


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
      <SeverityIcon level={level} />
      {prefix ? <span className="sr-only">{prefix}: </span> : null}
      {text}
      {label && label !== BADGE_LABELS[level] ? <span className="sr-only"> ({BADGE_LABELS[level]})</span> : null}
    </span>
  );
}
