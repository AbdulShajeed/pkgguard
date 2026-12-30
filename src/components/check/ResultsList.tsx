"use client";

import { useState, type Ref } from "react";
import {
  applyResultView,
  countByLevel,
  DEFAULT_VIEW,
  isSortKey,
  RISK_LEVELS,
  toggleLevel,
  type ResultView,
} from "@/lib/results/filter";
import type { PackageRisk, RiskLevel } from "@/lib/risk/types";
import { PackageCard } from "./PackageCard";
import { BADGE_LABELS, SeverityIcon } from "./SeverityBadge";

export interface ResultsListProps {
  packages: PackageRisk[];
  /** Lets the workbench move keyboard focus to the results heading after a check. */
  headingRef?: Ref<HTMLHeadingElement>;
}

/** Results with severity filter toggles and a sort selector, followed by one card per package. */
export function ResultsList({ packages, headingRef }: ResultsListProps) {
  const [view, setView] = useState<ResultView>(DEFAULT_VIEW);
  const counts = countByLevel(packages);
  const visible = applyResultView(packages, view);
  const filtering = view.levels.length > 0;

  function toggle(level: RiskLevel) {
    setView((previous) => ({ ...previous, levels: toggleLevel(previous.levels, level) }));
  }

  return (
    <section aria-labelledby="results-heading" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 id="results-heading" ref={headingRef} tabIndex={-1} className="text-lg font-semibold">
          Results
        </h2>
        <div className="flex flex-wrap items-center gap-3">
          <div role="group" aria-labelledby="filter-label" className="flex flex-wrap items-center gap-1.5">
            <span id="filter-label" className="mr-1 text-xs text-zinc-600 dark:text-zinc-400">
              Filter by risk level
            </span>
            <button
              type="button"
              aria-pressed={!filtering}
              onClick={() => setView((previous) => ({ ...previous, levels: [] }))}
              className={`rounded-full border px-3 py-1 text-xs font-medium ${
                !filtering
                  ? "border-indigo-500 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300"
                  : "border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
              }`}
            >
              All ({packages.length})
            </button>
            {RISK_LEVELS.map((level) => {
              const active = view.levels.includes(level);
              return (
                <button
                  key={level}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggle(level)}
                  className={`rounded-full border px-3 py-1 text-xs font-medium ${
                    active
                      ? "border-indigo-500 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300"
                      : "border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
                  }`}
                >
                  <SeverityIcon level={level} className="mr-1 inline h-3 w-3" />
                  {BADGE_LABELS[level]} ({counts[level]})
                </button>
              );
            })}
          </div>
          <label className="flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-400">
            Sort by
            <select
              value={view.sort}
              onChange={(event) => {
                const sort = event.target.value;
                if (isSortKey(sort)) setView((previous) => ({ ...previous, sort }));
              }}
              className="rounded-lg border border-zinc-300 bg-white px-2 py-1 text-xs text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            >
              <option value="score">Highest score</option>
              <option value="name">Name (A to Z)</option>
            </select>
          </label>
        </div>
      </div>

      <p className="text-xs text-zinc-600 dark:text-zinc-400" aria-live="polite">
        Showing {visible.length} of {packages.length} {packages.length === 1 ? "package" : "packages"}.
      </p>

      {visible.length === 0 ? (
        <p className="rounded-xl border border-dashed border-zinc-300 p-4 text-sm text-zinc-600 dark:border-zinc-700 dark:text-zinc-400">
          No packages match the selected risk levels.
        </p>
      ) : (
        <ul className="space-y-4">
          {visible.map((pkg) => (
            <li key={`${pkg.ecosystem}:${pkg.normalizedName}`}>
              <PackageCard pkg={pkg} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
