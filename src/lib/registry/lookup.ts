import { TtlCache } from "./cache";
import { lookupNpmPackage, type NpmLookupOptions } from "./npm";
import { lookupPypiPackage } from "./pypi";
import {
  errorMetadata,
  isValidPackageName,
  registryCacheKey,
  type Ecosystem,
  type LookupRequest,
  type PackageMetadata,
} from "./types";

export const DEFAULT_CONCURRENCY = 4;
export const MAX_CONCURRENCY = 8;
/** Maximum packages accepted by one batch lookup. */
export const MAX_BATCH_SIZE = 50;

/** Process-wide cache shared by lookup calls and API routes. */
export const registryCache = new TtlCache<PackageMetadata>();

export interface BatchLookupStats {
  requested: number;
  unique: number;
  duplicatesRemoved: number;
  cacheHits: number;
  found: number;
  missing: number;
  errors: number;
}

export interface BatchLookupResult {
  results: PackageMetadata[];
  stats: BatchLookupStats;
}

export interface BatchLookupOptions extends NpmLookupOptions {
  concurrency?: number;
  cache?: TtlCache<PackageMetadata>;
  lookupNpm?: (name: string, options?: NpmLookupOptions) => Promise<PackageMetadata>;
  lookupPypi?: (name: string, options?: NpmLookupOptions) => Promise<PackageMetadata>;
}

interface UniqueLookup {
  ecosystem: Ecosystem;
  name: string;
  key: string;
}

function dedupeRequests(requests: LookupRequest[]): { unique: UniqueLookup[]; duplicatesRemoved: number } {
  const seen = new Set<string>();
  const unique: UniqueLookup[] = [];
  for (const request of requests) {
    const name = request.name.trim();
    const key = isValidPackageName(request.ecosystem, name)
      ? registryCacheKey(request.ecosystem, name)
      : `${request.ecosystem}:invalid:${name.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push({ ecosystem: request.ecosystem, name, key });
  }
  return { unique, duplicatesRemoved: requests.length - unique.length };
}

async function mapPool<T, R>(items: T[], concurrency: number, worker: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  async function run(): Promise<void> {
    while (next < items.length) {
      const index = next++;
      results[index] = await worker(items[index]);
    }
  }
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, () => run());
  await Promise.all(workers);
  return results;
}

function countStatuses(results: PackageMetadata[]): Pick<BatchLookupStats, "found" | "missing" | "errors"> {
  return {
    found: results.filter((item) => item.status === "found").length,
    missing: results.filter((item) => item.status === "missing").length,
    errors: results.filter((item) => item.status === "error").length,
  };
}

/**
 * Look up many packages. Duplicates (by ecosystem and normalized name) are removed,
 * lookups run with a concurrency cap, and one failure does not fail the batch.
 * Found and missing results are cached; errors are not.
 */
export async function lookupPackages(
  requests: LookupRequest[],
  options: BatchLookupOptions = {},
): Promise<BatchLookupResult> {
  const cache = options.cache ?? registryCache;
  const concurrency = Math.min(MAX_CONCURRENCY, Math.max(1, options.concurrency ?? DEFAULT_CONCURRENCY));
  const lookupNpm = options.lookupNpm ?? lookupNpmPackage;
  const lookupPypi = options.lookupPypi ?? lookupPypiPackage;
  const { unique, duplicatesRemoved } = dedupeRequests(requests);

  let cacheHits = 0;
  const results = await mapPool(unique, concurrency, async (item) => {
    if (!isValidPackageName(item.ecosystem, item.name)) {
      return errorMetadata(
        item.ecosystem,
        item.name,
        "invalid-name",
        item.ecosystem === "npm" ? "Not a valid npm package name." : "Not a valid PyPI project name.",
      );
    }
    try {
      const loaded = await cache.getOrLoad(
        item.key,
        () =>
          item.ecosystem === "npm"
            ? lookupNpm(item.name, options)
            : lookupPypi(item.name, options),
        (value) => value.status !== "error",
      );
      if (loaded.hit) cacheHits++;
      return loaded.value;
    } catch {
      return errorMetadata(item.ecosystem, item.name, "network", "The registry lookup failed.");
    }
  });

  return {
    results,
    stats: {
      requested: requests.length,
      unique: unique.length,
      duplicatesRemoved,
      cacheHits,
      ...countStatuses(results),
    },
  };
}

/** Look up a single package through the same cache and error handling as a batch. */
export async function lookupPackage(
  ecosystem: Ecosystem,
  name: string,
  options: BatchLookupOptions = {},
): Promise<PackageMetadata> {
  const batch = await lookupPackages([{ ecosystem, name }], options);
  return batch.results[0];
}
