import { safeFetch, type SafeFetchOptions } from "./http";
import {
  ageInDays,
  errorMetadata,
  isValidPypiName,
  missingMetadata,
  normalizeLicense,
  normalizePackageName,
  registryPageUrl,
  sanitizeRegistryUrl,
  type PackageMetadata,
} from "./types";

export const PYPI_ORIGIN = "https://pypi.org";

export interface PypiLookupOptions extends SafeFetchOptions {
  now?: Date;
}

interface PypiFile {
  upload_time_iso_8601?: unknown;
  upload_time?: unknown;
  yanked?: unknown;
}

/** JSON API URL for a PyPI project, using the PEP 503 normalized name. */
export function pypiRegistryUrl(name: string): string {
  return `${PYPI_ORIGIN}/pypi/${encodeURIComponent(normalizePackageName("pypi", name))}/json`;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>;
  return null;
}

function isoOrNull(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const time = Date.parse(value);
  if (Number.isNaN(time)) return null;
  return new Date(time).toISOString();
}

function fileTime(file: PypiFile): string | null {
  return isoOrNull(file.upload_time_iso_8601) ?? isoOrNull(file.upload_time);
}

function releaseYanked(files: unknown): boolean {
  if (!Array.isArray(files) || files.length === 0) return false;
  return files.every((file) => asRecord(file)?.yanked === true);
}

function projectUrl(urls: unknown, keys: string[]): string | null {
  const record = asRecord(urls);
  if (!record) return null;
  const wanted = new Set(keys.map((key) => key.toLowerCase()));
  for (const [key, value] of Object.entries(record)) {
    if (wanted.has(key.toLowerCase())) {
      const url = sanitizeRegistryUrl(value);
      if (url) return url;
    }
  }
  return null;
}

/** Turn a PyPI JSON API document into normalized metadata. */
export function metadataFromPypiDocument(name: string, doc: unknown, now: Date = new Date()): PackageMetadata {
  const root = asRecord(doc);
  const info = root ? asRecord(root.info) : null;
  if (!root || !info) {
    return errorMetadata("pypi", name, "invalid-response", "PyPI returned an unexpected document.");
  }

  const releases = asRecord(root.releases) ?? {};
  const releaseNames = Object.keys(releases);
  let yankedCount = 0;
  const times: string[] = [];
  for (const release of releaseNames) {
    const files = releases[release];
    if (releaseYanked(files)) yankedCount++;
    if (Array.isArray(files)) {
      for (const file of files) {
        const record = asRecord(file) as PypiFile | null;
        const time = record ? fileTime(record) : null;
        if (time) times.push(time);
      }
    }
  }
  times.sort();
  const firstPublishedAt = times[0] ?? null;
  const lastPublishedAt = times[times.length - 1] ?? null;

  const latestVersion = typeof info.version === "string" ? info.version : null;
  const yanked = info.yanked === true;
  const yankedReason = typeof info.yanked_reason === "string" && info.yanked_reason.trim() ? info.yanked_reason.trim() : null;

  const license =
    normalizeLicense(info.license_expression) ?? normalizeLicense(info.license) ?? null;

  const repositoryUrl =
    projectUrl(info.project_urls, ["Source", "Repository", "Source Code", "Code", "GitHub"]) ??
    sanitizeRegistryUrl(info.home_page);
  const homepageUrl =
    projectUrl(info.project_urls, ["Homepage", "Home"]) ?? sanitizeRegistryUrl(info.home_page);

  return {
    ecosystem: "pypi",
    name: name.trim(),
    normalizedName: normalizePackageName("pypi", name),
    status: "found",
    latestVersion,
    firstPublishedAt,
    lastPublishedAt,
    ageDays: ageInDays(firstPublishedAt, now),
    releaseCount: releaseNames.length,
    deprecated: yanked,
    deprecationMessage: yanked ? yankedReason : null,
    yankedRatio: releaseNames.length === 0 ? null : yankedCount / releaseNames.length,
    license,
    repositoryUrl,
    homepageUrl,
    registryUrl: registryPageUrl("pypi", name),
    error: null,
  };
}

/** Look up one PyPI project. Read-only; sends only the normalized project name. */
export async function lookupPypiPackage(name: string, options: PypiLookupOptions = {}): Promise<PackageMetadata> {
  const trimmed = name.trim();
  if (!isValidPypiName(trimmed)) {
    return errorMetadata("pypi", trimmed, "invalid-name", "Not a valid PyPI project name.");
  }
  const result = await safeFetch(pypiRegistryUrl(trimmed), options);
  if (!result.ok) {
    return errorMetadata("pypi", trimmed, result.code, result.message);
  }
  if (result.status === 404) return missingMetadata("pypi", trimmed);
  if (result.status < 200 || result.status >= 300) {
    return errorMetadata("pypi", trimmed, "upstream", `PyPI returned HTTP ${result.status}.`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(result.body);
  } catch {
    return errorMetadata("pypi", trimmed, "invalid-response", "PyPI returned invalid JSON.");
  }
  return metadataFromPypiDocument(trimmed, parsed, options.now ?? new Date());
}
