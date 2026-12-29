import { EXAMPLES, type ExampleId } from "@/lib/examples";

/** Shown before the first check. */
export function EmptyState({ onPickExample }: { onPickExample: (id: ExampleId) => void }) {
  return (
    <section
      aria-labelledby="empty-heading"
      className="rounded-2xl border border-dashed border-zinc-300 p-6 text-center dark:border-zinc-700"
    >
      <h2 id="empty-heading" className="font-semibold">
        No results yet
      </h2>
      <p className="mx-auto mt-2 max-w-xl text-sm text-zinc-600 dark:text-zinc-400">
        Paste an install command or manifest above and choose <span className="font-medium">Check packages</span>,
        or start with one of the labelled examples.
      </p>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        {EXAMPLES.map((example) => (
          <button
            key={example.id}
            type="button"
            onClick={() => onPickExample(example.id)}
            className="rounded-full border border-zinc-300 px-3 py-1 text-xs font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
          >
            {example.label}
          </button>
        ))}
      </div>
    </section>
  );
}

/** Placeholder cards shown while a check is running. */
export function LoadingSkeleton() {
  return (
    <div role="status" aria-live="polite" className="space-y-4">
      <span className="sr-only">Checking packages…</span>
      <div aria-hidden="true" className="h-28 animate-pulse rounded-2xl bg-zinc-200/70 dark:bg-zinc-800/70" />
      {[0, 1, 2].map((index) => (
        <div
          key={index}
          aria-hidden="true"
          className="space-y-3 rounded-2xl border border-zinc-200 p-5 dark:border-zinc-800"
        >
          <div className="h-4 w-1/3 animate-pulse rounded bg-zinc-200 dark:bg-zinc-800" />
          <div className="h-3 w-2/3 animate-pulse rounded bg-zinc-200 dark:bg-zinc-800" />
          <div className="h-3 w-1/2 animate-pulse rounded bg-zinc-200 dark:bg-zinc-800" />
        </div>
      ))}
    </div>
  );
}

/** Shown when the request to /api/analyze fails. */
export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <section
      role="alert"
      className="rounded-2xl border border-red-500/30 bg-red-500/5 p-5"
    >
      <h2 className="font-semibold text-red-700 dark:text-red-300">The check could not be completed</h2>
      <p className="mt-1 text-sm text-zinc-700 dark:text-zinc-300">{message}</p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-3 rounded-full border border-red-500/40 px-4 py-1.5 text-sm font-semibold text-red-700 hover:bg-red-500/10 dark:text-red-300"
      >
        Try again
      </button>
    </section>
  );
}

/** Shown when a check finishes but the parser found no packages. */
export function NoPackagesState() {
  return (
    <section className="rounded-2xl border border-dashed border-zinc-300 p-6 text-center dark:border-zinc-700">
      <h2 className="font-semibold">No packages found</h2>
      <p className="mx-auto mt-2 max-w-xl text-sm text-zinc-600 dark:text-zinc-400">
        PkgGuard could not find any package names in that text. Try an npm, pnpm, yarn, pip or uv install
        command, a package.json, or a requirements.txt.
      </p>
    </section>
  );
}

/** Shown after the user cancels a check. */
export function CancelledState() {
  return (
    <p role="status" className="rounded-xl border border-zinc-300 p-4 text-sm text-zinc-600 dark:border-zinc-700 dark:text-zinc-400">
      Check cancelled. Edit the text or choose <span className="font-medium">Check packages</span> to run it again.
    </p>
  );
}
