"use client";

import { useId } from "react";
import { EXAMPLES, type ExampleId } from "@/lib/examples";
import type { InputKind } from "@/lib/parse/types";

export const INPUT_KIND_LABELS: Record<InputKind, string> = {
  "npm-command": "npm / pnpm / yarn install command",
  "python-command": "pip / uv install command",
  "package-json": "package.json",
  requirements: "requirements.txt",
  unknown: "Not recognised yet",
};

export interface InputPanelProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onCancel: () => void;
  onPickExample: (id: ExampleId) => void;
  /** Kind detected from the current text, shown as a hint under the paste box. */
  detectedKind: InputKind;
  loading: boolean;
  maxLength: number;
}

export function InputPanel({
  value,
  onChange,
  onSubmit,
  onCancel,
  onPickExample,
  detectedKind,
  loading,
  maxLength,
}: InputPanelProps) {
  const textareaId = useId();
  const hintId = useId();
  const canSubmit = value.trim().length > 0 && !loading;

  return (
    <form
      className="rounded-2xl border border-zinc-200 p-5 dark:border-zinc-800"
      onSubmit={(event) => {
        event.preventDefault();
        if (canSubmit) onSubmit();
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label htmlFor={textareaId} className="font-semibold">
          Paste an install command or manifest
        </label>
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Load an example">
          <span className="text-xs text-zinc-600 dark:text-zinc-400">Try an example:</span>
          {EXAMPLES.map((example) => (
            <button
              key={example.id}
              type="button"
              onClick={() => onPickExample(example.id)}
              title={example.description}
              className="rounded-full border border-zinc-300 px-3 py-1 text-xs font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
            >
              {example.label}
            </button>
          ))}
        </div>
      </div>

      <textarea
        id={textareaId}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-describedby={hintId}
        maxLength={maxLength}
        rows={9}
        spellCheck={false}
        placeholder={"npm install some-package@1.2.3\n\nor paste a package.json or requirements.txt"}
        className="mt-3 w-full resize-y rounded-xl border border-zinc-300 bg-white p-3 font-mono text-sm outline-none focus:border-indigo-500 dark:border-zinc-700 dark:bg-zinc-950"
      />

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <p id={hintId} className="text-sm text-zinc-600 dark:text-zinc-400" aria-live="polite">
          {value.trim() ? (
            <>
              Detected: <span className="font-medium text-zinc-800 dark:text-zinc-200">{INPUT_KIND_LABELS[detectedKind]}</span>
            </>
          ) : (
            "Accepts npm, pnpm, yarn, pip and uv commands, package.json, and requirements.txt."
          )}
          <span className="ml-2 text-xs">
            {value.length.toLocaleString("en-US")} / {maxLength.toLocaleString("en-US")}
          </span>
        </p>
        <div className="flex items-center gap-2">
          {loading ? (
            <button
              type="button"
              onClick={onCancel}
              className="rounded-full border border-zinc-300 px-4 py-2 text-sm font-semibold hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
            >
              Cancel
            </button>
          ) : null}
          <button
            type="submit"
            disabled={!canSubmit}
            className="rounded-full bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? "Checking…" : "Check packages"}
          </button>
        </div>
      </div>
    </form>
  );
}
