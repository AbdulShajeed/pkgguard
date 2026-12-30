import type { AnalyzeResult } from "@/lib/risk/analyze";
import type { RiskLevel } from "@/lib/risk/types";
import { BADGE_LABELS, SeverityBadge, SeverityIcon } from "./SeverityBadge";

const LEVELS: readonly RiskLevel[] = ["critical", "high", "medium", "low"];

const KIND_LABELS: Record<AnalyzeResult["kind"], string> = {
  "npm-command": "npm / pnpm / yarn command",
  "python-command": "pip / uv command",
  "package-json": "package.json",
  requirements: "requirements.txt",
  unknown: "unrecognised input",
};

export interface SummaryBarProps {
  result: AnalyzeResult;
}

/** Overall summary: detected input kind, total packages, count at each risk level, and the overall level. */
export function SummaryBar({ result }: SummaryBarProps) {
  const { summary } = result;
  return (
    <section
      aria-labelledby="summary-heading"
      className="rounded-2xl border border-zinc-200 p-5 dark:border-zinc-800"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="summary-heading" tabIndex={-1} className="font-semibold">
            Summary
          </h2>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            Read as {KIND_LABELS[result.kind]}.{" "}
            <span className="font-medium text-zinc-800 dark:text-zinc-200">
              {summary.packages} {summary.packages === 1 ? "package" : "packages"}
            </span>
            {result.duplicatesRemoved > 0
              ? `, ${result.duplicatesRemoved} duplicate ${result.duplicatesRemoved === 1 ? "mention" : "mentions"} merged`
              : ""}
            {summary.findings > 0 ? `, ${summary.findings} ${summary.findings === 1 ? "finding" : "findings"}` : ""}.
          </p>
        </div>
        <div className="flex items-center gap-2 text-sm">
          <span className="text-zinc-600 dark:text-zinc-400">Overall</span>
          <SeverityBadge level={summary.highestLevel} prefix="Overall risk" />
        </div>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {LEVELS.map((level) => (
          <div key={level} className="rounded-xl bg-zinc-100 px-3 py-2 dark:bg-zinc-900">
            <dt className="flex items-center gap-1.5 text-xs text-zinc-600 dark:text-zinc-400">
              <SeverityIcon level={level} />
              {BADGE_LABELS[level]}
            </dt>
            <dd className="text-lg font-semibold">{summary.byLevel[level]}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
