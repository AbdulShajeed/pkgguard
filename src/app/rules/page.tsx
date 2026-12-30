import type { Metadata } from "next";
import Link from "next/link";
import { SeverityBadge } from "@/components/check/SeverityBadge";
import { listRules } from "@/lib/risk/rules";

export const metadata: Metadata = {
  title: "Risk check rules",
  description:
    "Reference for every PkgGuard risk check: missing packages, newly published packages, low-signal packages, typosquats, unpinned versions and failed lookups, with the severity, why it matters, and how to fix it.",
};

export default function RulesPage() {
  const rules = listRules();
  return (
    <>
      <header className="border-b border-zinc-200 dark:border-zinc-800">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between px-6 py-4">
          <Link href="/" className="text-lg font-semibold tracking-tight">
            PkgGuard
          </Link>
          <nav aria-label="Main" className="flex items-center gap-5 text-sm font-medium">
            <Link
              href="/check"
              className="text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
            >
              Check packages
            </Link>
            <Link href="/rules" aria-current="page" className="text-indigo-600 dark:text-indigo-400">
              Rules
            </Link>
            <a
              href="https://github.com/AbdulShajeed/pkgguard"
              className="text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
            >
              GitHub
            </a>
          </nav>
        </div>
      </header>
      <main id="main" tabIndex={-1} className="mx-auto w-full max-w-5xl flex-1 px-6 pb-20 pt-10 outline-none">
        <p className="text-sm font-semibold uppercase tracking-wide text-indigo-600 dark:text-indigo-400">
          Reference
        </p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Risk check rules</h1>
        <p className="mt-3 max-w-2xl text-zinc-600 dark:text-zinc-400">
          Every finding on a package card comes from one of these checks. Each rule explains what the
          check looks at, why it matters, and what to do about it.
        </p>

        <nav aria-label="Rules on this page" className="mt-6">
          <ul className="flex flex-wrap gap-2">
            {rules.map((rule) => (
              <li key={rule.id}>
                <a
                  href={`#${rule.id}`}
                  className="inline-block rounded-full border border-zinc-300 px-3 py-1 text-xs font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
                >
                  {rule.title}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="mt-8 space-y-6">
          {rules.map((rule) => (
            <section
              key={rule.id}
              id={rule.id}
              aria-labelledby={`${rule.id}-heading`}
              className="scroll-mt-6 rounded-2xl border border-zinc-200 p-5 dark:border-zinc-800"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 id={`${rule.id}-heading`} className="text-lg font-semibold">
                  {rule.title}
                </h2>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs text-zinc-600 dark:text-zinc-400">Severity:</span>
                  {rule.severities.map((severity) => (
                    <SeverityBadge key={severity} level={severity} />
                  ))}
                </div>
              </div>
              <p className="mt-1 font-mono text-xs text-zinc-500">{rule.id}</p>
              <dl className="mt-4 space-y-3 text-sm">
                <div>
                  <dt className="font-medium">What it checks</dt>
                  <dd className="mt-0.5 text-zinc-600 dark:text-zinc-400">{rule.description}</dd>
                </div>
                <div>
                  <dt className="font-medium">Why it matters</dt>
                  <dd className="mt-0.5 text-zinc-600 dark:text-zinc-400">{rule.why}</dd>
                </div>
                <div>
                  <dt className="font-medium">How to fix it</dt>
                  <dd className="mt-0.5 text-zinc-600 dark:text-zinc-400">{rule.fix}</dd>
                </div>
              </dl>
            </section>
          ))}
        </div>

        <p className="mt-10 text-sm text-zinc-600 dark:text-zinc-400">
          Ready to check something?{" "}
          <Link href="/check" className="font-medium text-indigo-600 underline dark:text-indigo-400">
            Open the package checker
          </Link>
          .
        </p>
      </main>
    </>
  );
}
