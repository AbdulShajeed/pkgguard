import { safeFetch, type SafeFetchOptions } from "./http";
import {
  ageInDays,
  errorMetadata,
  isValidNpmName,
  missingMetadata,
  normalizeLicense,
  normalizePackageName,
  registryPageUrl,
  sanitizeRegistryUrl,
  type PackageMetadata,
} from "./types";

export const NPM_REGISTRY_ORIGIN = "https://registry.npmjs.org";

export interface NpmLookupOptions extends SafeFetchOptions {
  now?: Date;
}

interface NpmVersionDoc {
  deprecated?: unknown;
  license?: unknown;
  licenses?: unknown;
  repository?: unknown;
  homepage?: unknown;
}

interface NpmPackument {
  name?: unknown;
  "dist-tags"?: Record<string, unknown>;
  versions?: Record<string, NpmVersionDoc>;
  time?: Record<string, unknown>;
  license?: unknown;
  repository?: unknown;
  homepage?: unknown;
  deprecated?: unknown;
}

/** Registry URL for an npm package. Scoped names are encoded as `@scope%2Fname`. */
export function npmRegistryUrl(name: string): string {
  const normalized = normalizePackageName("npm", name);
  if (normalized.startsWith("@")) {
    const [scope, pkg] = normalized.split("/");
    return `${NPM_REGISTRY_ORIGIN}/${scope}%2F${pkg}`;
  }
  return `${NPM_REGISTRY_ORIGIN}/${encodeURIComponent(normalized)}`;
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

function deprecationOf(value: unknown): { deprecated: boolean; message: string | null } {
  if (typeof value === "string" && value.trim()) return { deprecated: true, message: value.trim() };
  if (value === true) return { deprecated: true, message: null };
  return { deprecated: false, message: null };
}

function latestPublishedAt(time: Record<string, unknown> | undefined, latest: string | null): string | null {
  if (!time) return null;
  if (latest && typeof time[latest] === "string") return isoOrNull(time[latest]);
  return isoOrNull(time.modified);
}

/** Turn an npm packument into normalized metadata. */
export function metadataFromNpmPackument(name: string, doc: unknown, now: Date = new Date()): PackageMetadata {
  const packument = asRecord(doc) as NpmPackument | null;
  if (!packument) {
    return errorMetadata("npm", name, "invalid-response", "The npm registry returned an unexpected document.");
  }
  const versions = asRecord(packument.versions) ?? {};
  const distTags = asRecord(packument["dist-tags"]) ?? {};
  const latest = typeof distTags.latest === "string" ? distTags.latest : null;
  const latestDoc = latest ? (asRecord(versions[latest]) as NpmVersionDoc | null) : null;
  const time = asRecord(packument.time) ?? undefined;

  const created = isoOrNull(time?.created);
  const published = latestPublishedAt(time, latest);
  const versionDeprecation = deprecationOf(latestDoc?.deprecated);
  const topDeprecation = deprecationOf(packument.deprecated);
  const deprecated = versionDeprecation.deprecated || topDeprecation.deprecated;
  const deprecationMessage = versionDeprecation.message ?? topDeprecation.message;

  const license =
    normalizeLicense(latestDoc?.license) ??
    normalizeLicense(packument.license) ??
    normalizeLicense(latestDoc?.licenses) ??
    null;

  const repositoryUrl =
    sanitizeRegistryUrl(latestDoc?.repository) ?? sanitizeRegistryUrl(packument.repository);
  const homepageUrl = sanitizeRegistryUrl(latestDoc?.homepage) ?? sanitizeRegistryUrl(packument.homepage);

  return {
    ecosystem: "npm",
    name: name.trim(),
    normalizedName: normalizePackageName("npm", name),
    status: "found",
    latestVersion: latest,
    firstPublishedAt: created,
    lastPublishedAt: published,
    ageDays: ageInDays(created, now),
    releaseCount: Object.keys(versions).length,
    deprecated,
    deprecationMessage,
    yankedRatio: null,
    license,
    repositoryUrl,
    homepageUrl,
    registryUrl: registryPageUrl("npm", name),
    error: null,
  };
}

/** Look up one npm package. Read-only; sends only the package name. */
export async function lookupNpmPackage(name: string, options: NpmLookupOptions = {}): Promise<PackageMetadata> {
  const trimmed = name.trim();
  if (!isValidNpmName(trimmed)) {
    return errorMetadata("npm", trimmed, "invalid-name", "Not a valid npm package name.");
  }
  const result = await safeFetch(npmRegistryUrl(trimmed), options);
  if (!result.ok) {
    return errorMetadata("npm", trimmed, result.code, result.message);
  }
  if (result.status === 404) return missingMetadata("npm", trimmed);
  if (result.status < 200 || result.status >= 300) {
    return errorMetadata("npm", trimmed, "upstream", `The npm registry returned HTTP ${result.status}.`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(result.body);
  } catch {
    return errorMetadata("npm", trimmed, "invalid-response", "The npm registry returned invalid JSON.");
  }
  return metadataFromNpmPackument(trimmed, parsed, options.now ?? new Date());
}
