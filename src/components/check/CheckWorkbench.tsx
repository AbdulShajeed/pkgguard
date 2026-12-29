"use client";

import { useState } from "react";
import { findExample, type ExampleId } from "@/lib/examples";
import { detectInputKind } from "@/lib/parse";
import { InputPanel } from "./InputPanel";
import { ParseWarnings } from "./ParseWarnings";
import { ResultsList } from "./ResultsList";
import { CancelledState, EmptyState, ErrorState, LoadingSkeleton, NoPackagesState } from "./States";
import { SummaryBar } from "./SummaryBar";
import { useAnalyze } from "./useAnalyze";

/** Maximum characters accepted in the paste box; matches the /api/analyze limit. */
const MAX_INPUT_CHARS = 20_000;

export function CheckWorkbench() {
  const [input, setInput] = useState("");
  const { status, result, error, analyze, cancel } = useAnalyze();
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
          {result.packages.length > 0 ? <ResultsList packages={result.packages} /> : <NoPackagesState />}
        </>
      ) : null}
    </div>
  );
}
