"use client";

import { useEffect, useState } from "react";
import type { InputKind } from "@/lib/parse/types";
import {
  generatePinnedCommand,
  managersForKind,
  PACKAGE_MANAGER_LABELS,
  type PackageManager,
  type PinnablePackage,
} from "@/lib/output/pin";

export interface PinnedCommandProps {
  packages: PinnablePackage[];
  kind: InputKind;
  /** Called when the user picks another package manager, so the report can use the same one. */
  onManagerChange?: (manager: PackageManager) => void;
}

type CopyState = "idle" | "copied" | "failed";

/** Pinned install command for the checked packages, with a package-manager switch and a copy button. */
export function PinnedCommand({ packages, kind, onManagerChange }: PinnedCommandProps) {
  const managers = managersForKind(kind, packages);
  const [manager, setManager] = useState<PackageManager | null>(managers[0] ?? null);
  const [copyState, setCopyState] = useState<CopyState>("idle");
  const active = manager && managers.includes(manager) ? manager : (managers[0] ?? null);

  useEffect(() => {
    if (copyState === "idle") return;
    const timer = setTimeout(() => setCopyState("idle"), 2500);
    return () => clearTimeout(timer);
  }, [copyState]);

  if (!active || packages.length === 0) return null;
  const pinned = generatePinnedCommand(packages, active);
  const leftOut = pinned.skipped.filter((item) => item.reason !== "other-ecosystem");

  function choose(next: PackageManager) {
    setManager(next);
    setCopyState("idle");
    onManagerChange?.(next);
  }

  async function copy() {
    if (!pinned.command) return;
    try {
      await navigator.clipboard.writeText(pinned.command);
      setCopyState("copied");
    } catch {
      setCopyState("failed");
    }
  }

  return (
    <section aria-labelledby="pinned-heading" className="rounded-2xl border border-zinc-200 p-5 dark:border-zinc-800">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="pinned-heading" className="font-semibold">
          Pinned install command
        </h2>
        {managers.length > 1 ? (
          <div role="group" aria-label="Package manager" className="flex flex-wrap items-center gap-1.5">
            {managers.map((item) => (
              <button
                key={item}
                type="button"
                aria-pressed={item === active}
                onClick={() => choose(item)}
                className={`rounded-full border px-3 py-1 text-xs font-medium ${
                  item === active
                    ? "border-indigo-500 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300"
                    : "border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
                }`}
              >
                {PACKAGE_MANAGER_LABELS[item]}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {pinned.command ? (
        <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-start">
          <pre className="min-w-0 flex-1 overflow-x-auto rounded-xl bg-zinc-100 p-3 text-sm dark:bg-zinc-900">
            <code>{pinned.command}</code>
          </pre>
          <button
            type="button"
            onClick={copy}
            className="rounded-full border border-zinc-300 px-4 py-2 text-sm font-semibold hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
          >
            Copy command
          </button>
        </div>
      ) : (
        <p className="mt-3 text-sm text-zinc-600 dark:text-zinc-400">
          No package could be pinned to a verified version.
        </p>
      )}

      <p role="status" className="mt-2 min-h-5 text-xs text-zinc-600 dark:text-zinc-400">
        {copyState === "copied" ? "Pinned command copied to the clipboard." : null}
        {copyState === "failed" ? "Could not copy. Select the command and copy it manually." : null}
      </p>

      {pinned.notes.length > 0 ? (
        <ul className="mt-1 list-disc space-y-1 pl-5 text-xs text-zinc-600 dark:text-zinc-400">
          {pinned.notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      ) : null}

      {leftOut.length > 0 ? (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer font-medium">
            {leftOut.length === 1 ? "1 package left out" : `${leftOut.length} packages left out`}
          </summary>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-zinc-600 dark:text-zinc-400">
            {leftOut.map((item) => (
              <li key={`${item.ecosystem}:${item.name}`}>{item.note}</li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}
