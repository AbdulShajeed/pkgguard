import { z } from "zod";
import { ecosystemSchema, normalizeNpmName, normalizePypiName, type Ecosystem } from "../parse/types";

export { ecosystemSchema, normalizeNpmName, normalizePypiName };
export type { Ecosystem };

/** Outcome of one registry lookup. */
export const lookupStatusSchema = z.enum(["found", "missing", "error"]);
export type LookupStatus = z.infer<typeof lookupStatusSchema>;

export const registryErrorCodeSchema = z.enum([
  "invalid-name",
  "timeout",
  "network",
  "rate-limited",
  "upstream",
  "too-large",
  "invalid-response",
]);
export type RegistryErrorCode = z.infer<typeof registryErrorCodeSchema>;

export const registryErrorSchema = z.object({
  code: registryErrorCodeSchema,
  message: z.string(),
});
export type RegistryError = z.infer<typeof registryErrorSchema>;

/** Normalized, registry-agnostic metadata for one package. */
export const packageMetadataSchema = z.object({
  ecosystem: ecosystemSchema,
  /** Name as requested, trimmed. */
  name: z.string().min(1),
  /** Normalized name used for cache keys and comparisons. */
  normalizedName: z.string().min(1),
  status: lookupStatusSchema,
  latestVersion: z.string().nullable(),
  /** ISO timestamp of the first publish, or null when unknown. */
  firstPublishedAt: z.string().nullable(),
  /** ISO timestamp of the most recent publish, or null when unknown. */
  lastPublishedAt: z.string().nullable(),
  /** Whole days since the first publish, or null when unknown. */
  ageDays: z.number().int().nonnegative().nullable(),
  releaseCount: z.number().int().nonnegative().nullable(),
  deprecated: z.boolean(),
  deprecationMessage: z.string().nullable(),
  /** Share of PyPI releases whose files are all yanked, from 0 to 1. Null for npm or when unknown. */
  yankedRatio: z.number().min(0).max(1).nullable(),
  license: z.string().nullable(),
  repositoryUrl: z.string().nullable(),
  homepageUrl: z.string().nullable(),
  /** Public registry page for the package, or null when the name is invalid. */
  registryUrl: z.string().nullable(),
  error: registryErrorSchema.nullable(),
});
export type PackageMetadata = z.infer<typeof packageMetadataSchema>;

export const lookupRequestSchema = z.object({
  ecosystem: ecosystemSchema,
  name: z.string().trim().min(1).max(214),
});
export type LookupRequest = z.infer<typeof lookupRequestSchema>;

/** npm allows up to 214 characters, including an optional scope. */
export const MAX_PACKAGE_NAME_LENGTH = 214;

// New npm names are lowercase; older packages may contain uppercase letters.
const NPM_UNSCOPED = /^(?![._])[A-Za-z0-9][A-Za-z0-9._~-]*$/;
const NPM_SCOPE = /^[A-Za-z0-9][A-Za-z0-9._~-]*$/;
// PEP 508 project names: letters, digits, and . _ - between alphanumerics.
const PYPI_NAME = /^[A-Za-z0-9](?:[A-Za-z0-9._-]*[A-Za-z0-9])?$/;

/** True when `name` is a syntactically valid npm package name, scoped or unscoped. */
export function isValidNpmName(name: string): boolean {
  const value = name.trim();
  if (!value || value.length > MAX_PACKAGE_NAME_LENGTH) return false;
  if (value.includes("%") || value.includes("\\") || /\s/.test(value)) return false;
  if (value.startsWith("@")) {
    const slash = value.indexOf("/");
    if (slash <= 1) return false;
    const scope = value.slice(1, slash);
    const pkg = value.slice(slash + 1);
    if (!scope || !pkg || pkg.includes("/")) return false;
    return NPM_SCOPE.test(scope) && NPM_UNSCOPED.test(pkg);
  }
  if (value.includes("/")) return false;
  return NPM_UNSCOPED.test(value);
}

/** True when `name` is a syntactically valid PyPI project name (PEP 508). */
export function isValidPypiName(name: string): boolean {
  const value = name.trim();
  if (!value || value.length > MAX_PACKAGE_NAME_LENGTH) return false;
  return PYPI_NAME.test(value);
}

export function isValidPackageName(ecosystem: Ecosystem, name: string): boolean {
  return ecosystem === "npm" ? isValidNpmName(name) : isValidPypiName(name);
}

/** Normalized name for comparisons and cache keys. */
export function normalizePackageName(ecosystem: Ecosystem, name: string): string {
  const trimmed = name.trim();
  return ecosystem === "pypi" ? normalizePypiName(trimmed) : normalizeNpmName(trimmed);
}

/** Cache key for one package lookup. */
export function registryCacheKey(ecosystem: Ecosystem, name: string): string {
  return `${ecosystem}:${normalizePackageName(ecosystem, name)}`;
}

/** Public registry page for a package, or null when the name is not valid. */
export function registryPageUrl(ecosystem: Ecosystem, name: string): string | null {
  if (!isValidPackageName(ecosystem, name)) return null;
  if (ecosystem === "npm") {
    const normalized = normalizeNpmName(name.trim());
    if (normalized.startsWith("@")) {
      const [scope, pkg] = normalized.split("/");
      return `https://www.npmjs.com/package/${scope}/${pkg}`;
    }
    return `https://www.npmjs.com/package/${encodeURIComponent(normalized)}`;
  }
  return `https://pypi.org/project/${normalizePypiName(name.trim())}/`;
}

function stripGitSuffix(url: string): string {
  return url.replace(/\.git$/i, "").replace(/\/$/, "");
}

function fromGithubShorthand(value: string): string | null {
  const match = /^github:([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:#.*)?$/i.exec(value);
  if (!match) return null;
  return `https://github.com/${match[1]}/${match[2]}`;
}

function rewriteGitUrl(value: string): string {
  let next = value.trim();
  if (next.startsWith("git+")) next = next.slice(4);
  if (next.startsWith("git://")) next = "https://" + next.slice("git://".length);
  const ssh = /^(?:ssh:\/\/)?git@([^:/]+)[:/](.+)$/i.exec(next);
  if (ssh) next = `https://${ssh[1]}/${ssh[2]}`;
  return next;
}

/**
 * Turn a registry-provided repository or homepage value into a safe https/http URL.
 * Drops credentials, non-http schemes, and values that are not URLs.
 * Accepts npm's string or `{ url }` repository shapes, `git+` URLs, and `github:owner/repo`.
 */
export function sanitizeRegistryUrl(value: unknown): string | null {
  let raw: unknown = value;
  if (raw && typeof raw === "object" && "url" in raw) {
    raw = (raw as { url: unknown }).url;
  }
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;

  const shorthand = fromGithubShorthand(trimmed);
  const candidate = shorthand ?? rewriteGitUrl(trimmed);
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
  if (!parsed.hostname) return null;
  parsed.username = "";
  parsed.password = "";
  parsed.hash = "";
  const cleaned = stripGitSuffix(parsed.toString());
  // URL#toString keeps a trailing slash on bare origins; drop it for consistency.
  return cleaned;
}

/** Prefer a short license id; ignore license texts pasted into the license field. */
export function normalizeLicense(value: unknown): string | null {
  if (typeof value === "string") {
    const text = value.trim();
    if (!text || text.length > 80 || text.includes("\n")) return null;
    return text;
  }
  if (value && typeof value === "object") {
    const record = value as { type?: unknown; name?: unknown };
    if (typeof record.type === "string") return normalizeLicense(record.type);
    if (typeof record.name === "string") return normalizeLicense(record.name);
  }
  if (Array.isArray(value)) {
    const parts = value.map((item) => normalizeLicense(item)).filter((item): item is string => item !== null);
    return parts.length ? parts.join(", ") : null;
  }
  return null;
}

/** Whole days between an ISO timestamp and `now`, or null when the timestamp is invalid. */
export function ageInDays(iso: string | null, now: Date = new Date()): number | null {
  if (!iso) return null;
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return null;
  const diff = now.getTime() - then;
  if (diff < 0) return 0;
  return Math.floor(diff / 86_400_000);
}

/** Build an error result for a lookup that could not be completed. */
export function errorMetadata(
  ecosystem: Ecosystem,
  name: string,
  code: RegistryErrorCode,
  message: string,
): PackageMetadata {
  const trimmed = name.trim() || name;
  const valid = isValidPackageName(ecosystem, trimmed);
  return {
    ecosystem,
    name: trimmed || "(empty)",
    normalizedName: valid ? normalizePackageName(ecosystem, trimmed) : trimmed.toLowerCase() || "(empty)",
    status: "error",
    latestVersion: null,
    firstPublishedAt: null,
    lastPublishedAt: null,
    ageDays: null,
    releaseCount: null,
    deprecated: false,
    deprecationMessage: null,
    yankedRatio: null,
    license: null,
    repositoryUrl: null,
    homepageUrl: null,
    registryUrl: valid ? registryPageUrl(ecosystem, trimmed) : null,
    error: { code, message },
  };
}

/** Build a "not found" result for a package the registry does not know. */
export function missingMetadata(ecosystem: Ecosystem, name: string): PackageMetadata {
  const trimmed = name.trim();
  return {
    ecosystem,
    name: trimmed,
    normalizedName: normalizePackageName(ecosystem, trimmed),
    status: "missing",
    latestVersion: null,
    firstPublishedAt: null,
    lastPublishedAt: null,
    ageDays: null,
    releaseCount: null,
    deprecated: false,
    deprecationMessage: null,
    yankedRatio: null,
    license: null,
    repositoryUrl: null,
    homepageUrl: null,
    registryUrl: registryPageUrl(ecosystem, trimmed),
    error: null,
  };
}
