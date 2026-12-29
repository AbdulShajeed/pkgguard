import type { PackageMetadata } from "@/lib/registry/types";

/** Human-readable package age from whole days. */
export function formatAge(days: number | null): string {
  if (days === null) return "Unknown";
  if (days < 1) return "Today";
  if (days === 1) return "1 day";
  if (days < 60) return `${days} days`;
  if (days < 730) return `${Math.floor(days / 30)} months`;
  const years = days / 365;
  return `${years < 10 ? years.toFixed(1).replace(/\.0$/, "") : Math.floor(years)} years`;
}

/** Only link to http(s) URLs, even though registry values are already sanitized. */
export function safeHttpUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

function statusText(metadata: PackageMetadata | null, lookupStatus: string): string | null {
  const status = metadata?.status ?? lookupStatus;
  if (status === "missing") return "Not found on the registry";
  if (status === "error") return metadata?.error?.message ? `Lookup failed: ${metadata.error.message}` : "Lookup failed";
  return null;
}

export interface PackageMetaProps {
  metadata: PackageMetadata | null;
  lookupStatus: string;
  name: string;
}

/** Registry details for one package: age, release count, latest version, and repository and registry links. */
export function PackageMeta({ metadata, lookupStatus, name }: PackageMetaProps) {
  const note = statusText(metadata, lookupStatus);
  const registryUrl = safeHttpUrl(metadata?.registryUrl);
  const repositoryUrl = safeHttpUrl(metadata?.repositoryUrl);
  const found = metadata?.status === "found";

  return (
    <div className="mt-4 border-t border-zinc-200 pt-3 text-xs text-zinc-600 dark:border-zinc-800 dark:text-zinc-400">
      {note ? <p className="mb-2 font-medium text-zinc-700 dark:text-zinc-300">{note}</p> : null}
      <dl className="flex flex-wrap gap-x-5 gap-y-1">
        {found ? (
          <>
            <div className="flex gap-1">
              <dt>Age:</dt>
              <dd className="font-medium text-zinc-800 dark:text-zinc-200">{formatAge(metadata.ageDays)}</dd>
            </div>
            <div className="flex gap-1">
              <dt>Releases:</dt>
              <dd className="font-medium text-zinc-800 dark:text-zinc-200">
                {metadata.releaseCount === null ? "Unknown" : metadata.releaseCount.toLocaleString("en-US")}
              </dd>
            </div>
            <div className="flex gap-1">
              <dt>Latest:</dt>
              <dd className="font-mono font-medium text-zinc-800 dark:text-zinc-200">
                {metadata.latestVersion ?? "Unknown"}
              </dd>
            </div>
            {metadata.license ? (
              <div className="flex gap-1">
                <dt>License:</dt>
                <dd className="font-medium text-zinc-800 dark:text-zinc-200">{metadata.license}</dd>
              </div>
            ) : null}
          </>
        ) : null}
        {repositoryUrl ? (
          <div>
            <a
              href={repositoryUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-indigo-600 underline-offset-2 hover:underline dark:text-indigo-400"
            >
              Repository<span className="sr-only"> for {name} (opens in a new tab)</span>
            </a>
          </div>
        ) : null}
        {registryUrl ? (
          <div>
            <a
              href={registryUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-indigo-600 underline-offset-2 hover:underline dark:text-indigo-400"
            >
              Registry page<span className="sr-only"> for {name} (opens in a new tab)</span>
            </a>
          </div>
        ) : null}
      </dl>
    </div>
  );
}
