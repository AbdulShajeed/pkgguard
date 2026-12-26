export default function Home() {
  return (
    <main id="main" tabIndex={-1} className="mx-auto w-full max-w-5xl flex-1 px-6 py-16 outline-none">
      <h1 className="text-4xl font-semibold tracking-tight">PkgGuard</h1>
      <p className="mt-4 text-lg text-zinc-600 dark:text-zinc-400">
        Check AI-suggested packages before you install them.
      </p>
    </main>
  );
}
