import type { Metadata } from "next";
import Link from "next/link";
import { CheckWorkbench } from "@/components/check/CheckWorkbench";

export const metadata: Metadata = {
  title: "Check packages — PkgGuard",
  description:
    "Paste an npm, pnpm, yarn, pip or uv install command, a package.json, or a requirements.txt to check every package for missing, brand-new, low-signal, typosquatted or unpinned names.",
};

export default function CheckPage() {
  return (
    <>
      <header className="border-b border-zinc-200 dark:border-zinc-800">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between px-6 py-4">
          <Link href="/" className="text-lg font-semibold tracking-tight">
            PkgGuard
          </Link>
          <nav aria-label="Main" className="flex items-center gap-5 text-sm font-medium">
            <Link href="/check" aria-current="page" className="text-indigo-600 dark:text-indigo-400">
              Check packages
            </Link>
            <Link
              href="/rules"
              className="text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
            >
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
      <main
        id="main"
        tabIndex={-1}
        className="mx-auto w-full max-w-5xl flex-1 px-6 pb-20 pt-10 outline-none"
      >
        <p className="text-sm font-semibold uppercase tracking-wide text-indigo-600 dark:text-indigo-400">
          Check before you install
        </p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Check packages</h1>
        <p className="mt-3 max-w-2xl text-zinc-600 dark:text-zinc-400">
          Paste an install command, a <code>package.json</code>, or a <code>requirements.txt</code>.
          PkgGuard lists every package, looks up its public npm or PyPI metadata, and shows a risk
          level with the reasons behind it. Only package names are sent to the registries.
        </p>

        <CheckWorkbench />
      </main>
    </>
  );
}
