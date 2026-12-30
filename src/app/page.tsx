import type { Metadata } from "next";
import Link from "next/link";

const INPUTS = [
  {
    title: "Install commands",
    body: "npm, pnpm, yarn, pip and uv commands, including scoped packages, extras, version specifiers and chained commands.",
    sample: "npm install react-router-dom @tanstack/react-query",
  },
  {
    title: "package.json",
    body: "Dependencies, devDependencies, peerDependencies and optionalDependencies from a pasted manifest.",
    sample: '{ "dependencies": { "zod": "^4.6.7" } }',
  },
  {
    title: "requirements.txt",
    body: "pip requirement lines with comments, environment markers, extras and version specifiers.",
    sample: "requests[socks]==2.32.3",
  },
];

const CHECKS = [
  {
    title: "Missing packages",
    body: "A name that is not registered on npm or PyPI may be hallucinated by an AI assistant, or left open for someone to register.",
  },
  {
    title: "Brand-new packages",
    body: "Packages published very recently deserve a closer look before they run install scripts on your machine.",
  },
  {
    title: "Close typos of popular names",
    body: "Names one or two characters away from a well-known package are a common typosquatting and slopsquatting pattern.",
  },
  {
    title: "Unpinned versions",
    body: "Ranges, tags such as latest, and bare names let a later release change what actually gets installed.",
  },
];

export const metadata: Metadata = {
  title: { absolute: "PkgGuard — check AI-suggested packages before you install" },
  description:
    "Paste an npm, pnpm, yarn, pip or uv install command, a package.json, or a requirements.txt. PkgGuard checks every package name against public npm and PyPI data and flags missing, brand-new, low-signal, typosquatted and unpinned packages.",
};

export default function Home() {
  return (
    <>
      <header className="border-b border-zinc-200 dark:border-zinc-800">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between px-6 py-4">
          <span className="text-lg font-semibold tracking-tight">PkgGuard</span>
          <nav aria-label="Main" className="flex items-center gap-4 text-sm font-medium">
            <Link
              href="/check"
              className="text-zinc-700 hover:text-zinc-950 dark:text-zinc-300 dark:hover:text-zinc-100"
            >
              Check packages
            </Link>
            <Link
              href="/rules"
              className="text-zinc-700 hover:text-zinc-950 dark:text-zinc-300 dark:hover:text-zinc-100"
            >
              Rules
            </Link>
            <span className="rounded-full border border-zinc-300 px-3 py-1 text-xs font-medium text-zinc-600 dark:border-zinc-700 dark:text-zinc-400">
              Day 4: workbench
            </span>
          </nav>
        </div>
      </header>
      <main
        id="main"
        tabIndex={-1}
        className="mx-auto w-full max-w-5xl flex-1 px-6 pb-20 outline-none"
      >
        <section className="py-16 sm:py-24">
          <p className="text-sm font-semibold uppercase tracking-wide text-indigo-600 dark:text-indigo-400">
            Check before you install
          </p>
          <h1 className="mt-3 max-w-3xl text-4xl font-semibold tracking-tight sm:text-6xl">
            Catch AI-invented package names before they reach your project.
          </h1>
          <p className="mt-6 max-w-2xl text-lg text-zinc-600 dark:text-zinc-400">
            Coding assistants sometimes suggest packages that do not exist. Attackers watch for
            these repeated hallucinations and register the names with malicious code, a trick
            called slopsquatting. PkgGuard reads the install command or manifest an assistant
            gave you, lists every package it would install, and (from the next step) checks each
            name against public npm and PyPI data.
          </p>
          <p className="mt-6 max-w-2xl rounded-xl border border-indigo-500/30 bg-indigo-500/5 p-4 text-sm text-zinc-700 dark:text-zinc-300">
            Privacy: PkgGuard only needs package names. Registry lookups are read-only requests
            for public metadata; your source code, lockfiles with private registries, and secrets
            are never needed.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link
              href="/check?example=npm-command"
              className="rounded-full bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500"
            >
              Try the checker with an example
            </Link>
            <Link
              href="/check"
              className="rounded-full border border-zinc-300 px-5 py-2.5 text-sm font-semibold hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
            >
              Open the checker
            </Link>
          </div>
        </section>

        <section aria-labelledby="inputs-heading" className="py-8">
          <h2 id="inputs-heading" className="text-2xl font-semibold tracking-tight">
            What you can paste
          </h2>
          <ul className="mt-6 grid gap-4 sm:grid-cols-3">
            {INPUTS.map((input) => (
              <li
                key={input.title}
                className="rounded-2xl border border-zinc-200 p-5 dark:border-zinc-800"
              >
                <h3 className="font-semibold">{input.title}</h3>
                <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">{input.body}</p>
                <pre className="mt-4 overflow-x-auto rounded-lg bg-zinc-100 p-3 text-xs dark:bg-zinc-900">
                  <code>{input.sample}</code>
                </pre>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="checks-heading" className="py-8">
          <h2 id="checks-heading" className="text-2xl font-semibold tracking-tight">
            What it will flag
          </h2>
          <ul className="mt-6 grid gap-4 sm:grid-cols-2">
            {CHECKS.map((check) => (
              <li
                key={check.title}
                className="rounded-2xl border border-zinc-200 p-5 dark:border-zinc-800"
              >
                <h3 className="font-semibold">{check.title}</h3>
                <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">{check.body}</p>
              </li>
            ))}
          </ul>
          <p className="mt-6 text-sm text-zinc-600 dark:text-zinc-400">
            The checker then suggests a pinned install command and a Markdown report you can share
            in a code review.
          </p>
        </section>
      </main>
      <footer className="border-t border-zinc-200 dark:border-zinc-800">
        <p className="mx-auto w-full max-w-5xl px-6 py-6 text-sm text-zinc-600 dark:text-zinc-400">
          PkgGuard helps you review package names. It does not replace reading a package&apos;s
          source or your own security review.
        </p>
      </footer>
    </>
  );
}
