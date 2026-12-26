import { z } from "zod";

export const ecosystemSchema = z.enum(["npm", "pypi"]);
export type Ecosystem = z.infer<typeof ecosystemSchema>;

export const inputKindSchema = z.enum([
  "npm-command",
  "python-command",
  "package-json",
  "requirements",
  "unknown",
]);
export type InputKind = z.infer<typeof inputKindSchema>;

/** Where a package came from inside a manifest or command. */
export const packageSectionSchema = z.enum([
  "dependencies",
  "devDependencies",
  "peerDependencies",
  "optionalDependencies",
  "install",
  "requirement",
  "constraint",
]);
export type PackageSection = z.infer<typeof packageSectionSchema>;

/**
 * How tightly a version specifier pins what gets installed.
 * - pinned: one exact release (`1.2.3`, `==1.2.3`)
 * - range: a set of releases (`^1.2.0`, `>=1.0,<2`, `1.x`)
 * - tag: a dist-tag such as `latest` or `next`
 * - unpinned: no specifier at all
 * - url: a git, http, file, or tarball source
 * - alias: an npm alias (`npm:other-package@1.0.0`)
 * - path: a local or workspace path
 */
export const specifierKindSchema = z.enum([
  "pinned",
  "range",
  "tag",
  "unpinned",
  "url",
  "alias",
  "path",
]);
export type SpecifierKind = z.infer<typeof specifierKindSchema>;

export const parsedPackageSchema = z.object({
  ecosystem: ecosystemSchema,
  /** Package name as written, trimmed. */
  name: z.string().min(1),
  /** Version specifier as written, without a leading `@` for npm. `null` when none was given. */
  specifier: z.string().nullable(),
  specifierKind: specifierKindSchema,
  section: packageSectionSchema,
  /** Extras requested for a Python package, e.g. `requests[socks]`. */
  extras: z.array(z.string()),
  /** The original text this package was read from. */
  raw: z.string(),
  /** Notes about this package, such as an editable install or an environment marker. */
  notes: z.array(z.string()),
});
export type ParsedPackage = z.infer<typeof parsedPackageSchema>;

export const parseResultSchema = z.object({
  kind: inputKindSchema,
  packages: z.array(parsedPackageSchema),
  /** Notes about the input as a whole, such as skipped lines or unsupported options. */
  warnings: z.array(z.string()),
});
export type ParseResult = z.infer<typeof parseResultSchema>;

const SEMVER_EXACT =
  /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
const NPM_PARTIAL = /^v?(?:\d+|[xX*])(?:\.(?:\d+|[xX*])){0,2}$/;
const NPM_URL = /^(?:git(?:\+\w+)?:|github:|gitlab:|bitbucket:|gist:|https?:|file:|link:|portal:)/i;
const NPM_SHORTHAND = /^[\w.-]+\/[\w.-]+(?:#.*)?$/;

/** Classify an npm version specifier (the part after `@`, or a manifest value). */
export function classifyNpmSpecifier(specifier: string | null | undefined): SpecifierKind {
  const spec = (specifier ?? "").trim();
  if (spec === "" || spec === "*" || spec === "x" || spec === "X" || spec === "latest") {
    return spec === "latest" ? "tag" : "unpinned";
  }
  if (spec.startsWith("npm:")) return "alias";
  if (spec.startsWith("workspace:")) return "path";
  if (NPM_URL.test(spec)) return "url";
  if (spec.startsWith("npm:")) return "alias";
  if (spec.startsWith("./") || spec.startsWith("../") || spec.startsWith("/") || spec.startsWith("~/")) {
    return "path";
  }
  if (NPM_SHORTHAND.test(spec) && !/^\d/.test(spec)) return "url";
  if (SEMVER_EXACT.test(spec)) return "pinned";
  if (/^[\^~<>=]/.test(spec) || spec.includes("||") || /\s-\s/.test(spec) || /[xX*]/.test(spec)) {
    return "range";
  }
  if (NPM_PARTIAL.test(spec)) return "range";
  if (/^[A-Za-z][\w.-]*$/.test(spec)) return "tag";
  return "range";
}

const PEP440_VERSION =
  /^v?(?:\d+!)?\d+(?:\.\d+)*(?:[-_.]?(?:a|b|c|rc|alpha|beta|pre|preview)[-_.]?\d*)?(?:(?:-\d+)|(?:[-_.]?(?:post|rev|r)[-_.]?\d*))?(?:[-_.]?dev[-_.]?\d*)?(?:\+[a-z0-9]+(?:[-_.][a-z0-9]+)*)?$/i;

/**
 * Classify a PEP 508 version specifier list (the part after the name and extras),
 * e.g. `==2.32.3`, `>=1.0,<2`, `~=1.4`.
 */
export function classifyPythonSpecifier(specifier: string | null | undefined): SpecifierKind {
  let spec = (specifier ?? "").trim();
  if (spec.startsWith("(") && spec.endsWith(")")) spec = spec.slice(1, -1).trim();
  if (spec === "") return "unpinned";
  if (/^(?:git\+|hg\+|svn\+|bzr\+|https?:|file:)/i.test(spec)) return "url";
  if (spec.startsWith("@")) return "url";

  const clauses = spec
    .split(",")
    .map((clause) => clause.trim())
    .filter(Boolean);
  if (clauses.length === 0) return "unpinned";

  if (clauses.length === 1) {
    const match = /^(===|==)\s*(.+)$/.exec(clauses[0]);
    if (match) {
      const version = match[2].trim();
      if (version.endsWith(".*")) return "range";
      if (match[1] === "===" || PEP440_VERSION.test(version)) return "pinned";
      return "range";
    }
  }
  return "range";
}

/** Normalize a PyPI name per PEP 503 so `Foo_Bar` and `foo-bar` compare equal. */
export function normalizePypiName(name: string): string {
  return name.toLowerCase().replace(/[-_.]+/g, "-");
}

/** npm names are case-sensitive for old packages but must be lowercase for new ones; compare lowercase. */
export function normalizeNpmName(name: string): string {
  return name.toLowerCase();
}
