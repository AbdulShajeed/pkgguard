export interface ParseWarningsProps {
  warnings: string[];
}

/** Lists the lines or specifiers the parser skipped or could not read. Renders nothing when there are none. */
export function ParseWarnings({ warnings }: ParseWarningsProps) {
  if (warnings.length === 0) return null;
  return (
    <section
      aria-labelledby="parse-warnings-heading"
      className="rounded-2xl border border-amber-500/35 bg-amber-500/5 p-5"
    >
      <h2 id="parse-warnings-heading" className="font-semibold text-amber-800 dark:text-amber-300">
        {warnings.length === 1 ? "1 note from reading the input" : `${warnings.length} notes from reading the input`}
      </h2>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-zinc-700 dark:text-zinc-300">
        {warnings.map((warning, index) => (
          <li key={`${index}-${warning}`} className="break-words">
            {warning}
          </li>
        ))}
      </ul>
    </section>
  );
}
