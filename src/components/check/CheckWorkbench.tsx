"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { findExample, isExampleId, type ExampleId } from "@/lib/examples";
import type { PackageManager } from "@/lib/output/pin";
import { detectInputKind } from "@/lib/parse";
import { InputPanel } from "./InputPanel";
import { ExportActions } from "./ExportActions";
import { ParseWarnings } from "./ParseWarnings";
import { PinnedCommand } from "./PinnedCommand";
import { ResultsList } from "./ResultsList";
import { CancelledState, EmptyState, ErrorState, LoadingSkeleton, NoPackagesState } from "./States";
import { SummaryBar } from "./SummaryBar";
import { useAnalyze } from "./useAnalyze";

/** Maximum characters accepted in the paste box; matches the /api/analyze limit. */
const MAX_INPUT_CHARS = 20_000;

const noopSubscribe = () => () => {};

/** Example id from `?example=` in the URL, or null. Read on the client only, so the page stays static. */
function useExampleFromUrl(): ExampleId | null {
  const search = useSyncExternalStore(
    noopSubscribe,
    () => window.location.search,
    () => "",
  );
  const id = new URLSearchParams(search).get("example");
  return isExampleId(id) ? id : null;
}

export function CheckWorkbench() {
  const preloaded = useExampleFromUrl();
  // null means "not edited yet", so a preloaded example shows until the user types or picks one.
  const [edited, setEdited] = useState<string | null>(null);
  const input = edited ?? (preloaded ? (findExample(preloaded)?.text ?? "") : "");
  const setInput = setEdited;
  const { status, result, error, analyze, cancel } = useAnalyze();
  // Package manager picked in the pinned-command panel; the report uses the same one.
  const [manager, setManager] = useState<PackageManager | undefined>(undefined);
  const resultsHeadingRef = useRef<HTMLHeadingElement>(null);
  // Counts finished checks, so focus moves to the results after every completed check.
  const [completedChecks, setCompletedChecks] = useState(0);
  const previousStatus = useRef(status);

  useEffect(() => {
    if (previousStatus.current === "loading" && status === "success") {
      setCompletedChecks((count) => count + 1);
    }
    previousStatus.current = status;
  }, [status]);

  useEffect(() => {
    if (completedChecks === 0) return;
    const target = resultsHeadingRef.current ?? document.getElementById("summary-heading");
    target?.focus();
  }, [completedChecks]);
  const detectedKind = detectInputKind(input);
  const loading = status === "loading";

  function pickExample(id: ExampleId) {
    const example = findExample(id);
    if (example) setInput(example.text);
  }

  function runCheck() {
    if (input.trim()) void analyze(input);
  }

  return (
    <div className="mt-8 space-y-6">
      <ResultsAnnouncer status={status} result={result} error={error} />

      <InputPanel
        value={input}
        onChange={setInput}
        onSubmit={runCheck}
        onCancel={cancel}
        onPickExample={pickExample}
        detectedKind={detectedKind}
        loading={loading}
        maxLength={MAX_INPUT_CHARS}
      />

      {loading ? <LoadingSkeleton /> : null}
      {status === "idle" ? <EmptyState onPickExample={pickExample} /> : null}
      {status === "cancelled" ? <CancelledState /> : null}
      {status === "error" && error ? <ErrorState message={error} onRetry={runCheck} /> : null}

      {!loading && result && (status === "success" || status === "error") ? (
        <>
          <ParseWarnings warnings={result.warnings} />
          <SummaryBar result={result} />
          {result.packages.length > 0 ? <PinnedCommand packages={result.packages} kind={result.kind} onManagerChange={setManager} /> : null}
          {result.packages.length > 0 ? <ResultsList packages={result.packages} headingRef={resultsHeadingRef} /> : <NoPackagesState />}
          {result.packages.length > 0 ? <ExportActions result={result} manager={manager} /> : null}
        </>
      ) : null}
    </div>
  );
}

/** Text announced to screen readers when a check finishes, fails, or is cancelled. */
export function announcementFor(
  status: ReturnType<typeof useAnalyze>["status"],
  result: ReturnType<typeof useAnalyze>["result"],
  error: string | null,
): string {
  if (status === "loading") return "Checking packages.";
  if (status === "cancelled") return "Check cancelled.";
  if (status === "error") return `The check could not be completed. ${error ?? ""}`.trim();
  if (status !== "success" || !result) return "";
  const { summary } = result;
  if (summary.packages === 0) return "Check finished. No packages were found in the input.";
  const counts = (["critical", "high", "medium", "low"] as const)
    .filter((level) => summary.byLevel[level] > 0)
    .map((level) => `${summary.byLevel[level]} ${level}`);
  const packages = `${summary.packages} ${summary.packages === 1 ? "package" : "packages"}`;
  const findings = `${summary.findings} ${summary.findings === 1 ? "finding" : "findings"}`;
  return `Check finished. ${packages} checked, ${findings}. Overall risk ${summary.highestLevel}.${
    counts.length ? ` By level: ${counts.join(", ")}.` : ""
  }`;
}

/** Visually hidden live region that announces result counts after each check. */
function ResultsAnnouncer({
  status,
  result,
  error,
}: {
  status: ReturnType<typeof useAnalyze>["status"];
  result: ReturnType<typeof useAnalyze>["result"];
  error: string | null;
}) {
  return (
    <p role="status" aria-live="polite" aria-atomic="true" className="sr-only" data-testid="results-announcer">
      {announcementFor(status, result, error)}
    </p>
  );
}
