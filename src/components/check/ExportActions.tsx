"use client";

import { useEffect, useMemo, useState } from "react";
import type { AnalyzeResult } from "@/lib/risk/analyze";
import type { PackageManager } from "@/lib/output/pin";
import { reportFileName, toMarkdownReport } from "@/lib/output/report";

export interface ExportActionsProps {
  result: AnalyzeResult;
  /** Package manager used for the pinned command in the report. */
  manager?: PackageManager;
  /** Clock, injectable for tests. */
  now?: () => Date;
}

type ExportState = "idle" | "copied" | "downloaded" | "copy-failed";

/** Download text as a Markdown file in the browser. */
export function downloadMarkdown(markdown: string, fileName: string): void {
  const blob = new Blob([markdown], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/** Copy the Markdown report to the clipboard or download it as a .md file. */
export function ExportActions({ result, manager, now = () => new Date() }: ExportActionsProps) {
  const [state, setState] = useState<ExportState>("idle");
  // One timestamp per result, so copying and downloading give the same report.
  const [stamp, setStamp] = useState(() => ({ result, at: now() }));
  if (stamp.result !== result) setStamp({ result, at: now() });
  const generatedAt = stamp.result === result ? stamp.at : now();
  const markdown = useMemo(
    () => toMarkdownReport(result, { generatedAt, manager }),
    [result, generatedAt, manager],
  );

  useEffect(() => {
    if (state === "idle") return;
    const timer = setTimeout(() => setState("idle"), 2500);
    return () => clearTimeout(timer);
  }, [state]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(markdown);
      setState("copied");
    } catch {
      setState("copy-failed");
    }
  }

  function download() {
    downloadMarkdown(markdown, reportFileName(generatedAt));
    setState("downloaded");
  }

  return (
    <section
      aria-labelledby="export-heading"
      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-200 p-5 dark:border-zinc-800"
    >
      <div>
        <h2 id="export-heading" className="font-semibold">
          Markdown report
        </h2>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          Summary, findings for each package, and the pinned command, ready to paste into a code review.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={copy}
          className="rounded-full border border-zinc-300 px-4 py-2 text-sm font-semibold hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
        >
          Copy Markdown
        </button>
        <button
          type="button"
          onClick={download}
          className="rounded-full bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500"
        >
          Download .md
        </button>
      </div>
      <p role="status" className="w-full text-xs text-zinc-600 dark:text-zinc-400">
        {state === "copied" ? "Report copied to the clipboard." : null}
        {state === "downloaded" ? `Downloaded ${reportFileName(generatedAt)}.` : null}
        {state === "copy-failed" ? "Could not copy. Use Download .md instead." : null}
      </p>
    </section>
  );
}
