import Link from "next/link";
import type { SpecifierKind } from "@/lib/parse/types";
import { getRule, ruleHref } from "@/lib/risk/rules";
import type { PackageRisk, Severity } from "@/lib/risk/types";
import { PackageMeta } from "./PackageMeta";
import { SeverityBadge } from "./SeverityBadge";

export const ECOSYSTEM_LABELS: Record<PackageRisk["ecosystem"], string> = {
  npm: "npm",
  pypi: "PyPI",
};

const SPECIFIER_LABELS: Record<SpecifierKind, string> = {
  pinned: "pinned",
  range: "range",
  tag: "tag",
  unpinned: "no version",
  url: "URL source",
  alias: "alias",
  path: "local path",
};

const FINDING_BORDER: Record<Severity, string> = {
  info: "border-zinc-300 dark:border-zinc-700",
  low: "border-emerald-400/60",
  medium: "border-amber-400/70",
  high: "border-orange-400/70",
  critical: "border-red-500/70",
};

export interface PackageCardProps {
  pkg: PackageRisk;
}

/** Risk card for one package: name, ecosystem, requested version, score, level, and findings. */
export function PackageCard({ pkg }: PackageCardProps) {
  const headingId = `pkg-${pkg.ecosystem}-${pkg.normalizedName}`.replace(/[^A-Za-z0-9_-]/g, "-");
  return (
    <article
      aria-labelledby={headingId}
      className="rounded-2xl border border-zinc-200 p-5 dark:border-zinc-800"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 id={headingId} className="break-all font-mono text-base font-semibold">
            {pkg.name}
          </h3>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-zinc-600 dark:text-zinc-400">
            <span className="rounded border border-zinc-300 px-1.5 py-0.5 font-medium dark:border-zinc-700">
              {ECOSYSTEM_LABELS[pkg.ecosystem]}
            </span>
            <span>
              Requested:{" "}
              <span className="font-mono text-zinc-800 dark:text-zinc-200">
                {pkg.specifier ?? "none"}
              </span>{" "}
              ({SPECIFIER_LABELS[pkg.specifierKind]})
            </span>
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-sm text-zinc-600 dark:text-zinc-400">
            Score <span className="font-semibold text-zinc-900 dark:text-zinc-100">{pkg.score}</span>/100
          </span>
          <SeverityBadge level={pkg.level} prefix="Risk" />
        </div>
      </div>

      {pkg.findings.length === 0 ? (
        <p className="mt-4 text-sm text-zinc-600 dark:text-zinc-400">No issues found for this package.</p>
      ) : (
        <ul className="mt-4 space-y-2" aria-label={`Findings for ${pkg.name}`}>
          {pkg.findings.map((finding, index) => (
            <li
              key={`${finding.check}-${index}`}
              className={`border-l-2 pl-3 ${FINDING_BORDER[finding.severity]}`}
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-medium">{finding.title}</span>
                <SeverityBadge level={finding.severity} />
                <Link
                  href={ruleHref(finding.check)}
                  className="text-xs text-indigo-600 underline underline-offset-2 hover:text-indigo-500 dark:text-indigo-400"
                >
                  About this check<span className="sr-only">: {getRule(finding.check).title}</span>
                </Link>
              </div>
              <p className="mt-0.5 text-sm text-zinc-600 dark:text-zinc-400">{finding.message}</p>
              {finding.evidence ? (
                <p className="mt-0.5 break-all font-mono text-xs text-zinc-500 dark:text-zinc-500">{finding.evidence}</p>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      <PackageMeta metadata={pkg.metadata} lookupStatus={pkg.lookupStatus} name={pkg.name} />
    </article>
  );
}
