"use client";

import { useState } from "react";
import { findExample, type ExampleId } from "@/lib/examples";
import { detectInputKind } from "@/lib/parse";
import { InputPanel } from "./InputPanel";
import { ResultsList } from "./ResultsList";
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

  return (
    <div className="mt-8 space-y-6">
      <InputPanel
        value={input}
        onChange={setInput}
        onSubmit={() => void analyze(input)}
        onCancel={cancel}
        onPickExample={pickExample}
        detectedKind={detectedKind}
        loading={loading}
        maxLength={MAX_INPUT_CHARS}
      />

      <div aria-live="polite" className="text-sm text-zinc-600 dark:text-zinc-400">
        {loading ? <p>Checking packages…</p> : null}
        {status === "cancelled" ? <p>Check cancelled.</p> : null}
        {status === "error" && error ? (
          <p role="alert" className="text-red-700 dark:text-red-300">
            {error}
          </p>
        ) : null}
        {status === "success" && result ? (
          <p>
            Checked {result.summary.packages} {result.summary.packages === 1 ? "package" : "packages"}. Overall
            level: {result.summary.highestLevel}.
          </p>
        ) : null}
      </div>

      {result ? (
        <>
          <SummaryBar result={result} />
          {result.packages.length > 0 ? <ResultsList packages={result.packages} /> : null}
        </>
      ) : null}
    </div>
  );
}
