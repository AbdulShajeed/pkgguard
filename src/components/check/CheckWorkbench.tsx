"use client";

import { useState } from "react";
import { findExample, type ExampleId } from "@/lib/examples";
import { detectInputKind } from "@/lib/parse";
import { InputPanel } from "./InputPanel";

/** Maximum characters accepted in the paste box; matches the /api/analyze limit. */
const MAX_INPUT_CHARS = 20_000;

export function CheckWorkbench() {
  const [input, setInput] = useState("");
  const detectedKind = detectInputKind(input);

  function pickExample(id: ExampleId) {
    const example = findExample(id);
    if (example) setInput(example.text);
  }

  return (
    <div className="mt-8 space-y-6">
      <InputPanel
        value={input}
        onChange={setInput}
        onSubmit={() => {}}
        onCancel={() => {}}
        onPickExample={pickExample}
        detectedKind={detectedKind}
        loading={false}
        maxLength={MAX_INPUT_CHARS}
      />
    </div>
  );
}
