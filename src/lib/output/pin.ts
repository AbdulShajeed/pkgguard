import type { Ecosystem, InputKind, SpecifierKind } from "../parse/types";
import type { LookupStatus } from "../registry/types";

/** Package managers the pinned command can be written for. */
export const PACKAGE_MANAGERS = ["npm", "pnpm", "yarn", "pip", "uv"] as const;
export type PackageManager = (typeof PACKAGE_MANAGERS)[number];

export const PACKAGE_MANAGER_LABELS: Record<PackageManager, string> = {
  npm: "npm",
  pnpm: "pnpm",
  yarn: "yarn",
  pip: "pip",
  uv: "uv",
};

const MANAGER_ECOSYSTEM: Record<PackageManager, Ecosystem> = {
  npm: "npm",
  pnpm: "npm",
  yarn: "npm",
  pip: "pypi",
  uv: "pypi",
};

const INSTALL_PREFIX: Record<PackageManager, string> = {
  npm: "npm install",
  pnpm: "pnpm add",
  yarn: "yarn add",
  pip: "pip install",
  uv: "uv pip install",
};

/** The parts of an analyzed package the generator needs. `PackageRisk` satisfies this. */
export interface PinnablePackage {
  ecosystem: Ecosystem;
  name: string;
  specifierKind: SpecifierKind;
  lookupStatus: LookupStatus;
  metadata: { latestVersion: string | null } | null;
  /** Python extras, e.g. `["socks"]` for `requests[socks]`. */
  extras?: readonly string[];
  /** Parser notes; environment markers are read from these. */
  notes?: readonly string[];
}

export type SkipReason = "missing" | "lookup-failed" | "no-version" | "not-from-registry" | "other-ecosystem";

export interface SkippedPackage {
  ecosystem: Ecosystem;
  name: string;
  reason: SkipReason;
  /** Human-readable explanation. */
  note: string;
}

export interface PinnedPackage {
  ecosystem: Ecosystem;
  name: string;
  version: string;
  /** The package as written in the command, e.g. `react@19.0.0` or `'requests[socks]==2.32.3'`. */
  spec: string;
}

export interface PinnedCommand {
  manager: PackageManager;
  /** The full command, or null when no package could be pinned for this manager. */
  command: string | null;
  included: PinnedPackage[];
  skipped: SkippedPackage[];
  /** Notes about the command as a whole. */
  notes: string[];
}

const MARKER_NOTE = /^Only installed when `(.+)`\.$/;
const SAFE_NPM_VERSION = /^[0-9A-Za-z][0-9A-Za-z.+-]*$/;
const SAFE_PYPI_VERSION = /^[0-9A-Za-z][0-9A-Za-z.!+_-]*$/;
const SAFE_EXTRA = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const SAFE_MARKER = /^[A-Za-z0-9_. ()<>=!~'"-]+$/;

/** Environment marker recorded by the parser, or null. */
export function markerFromNotes(notes: readonly string[] | undefined): string | null {
  for (const note of notes ?? []) {
    const match = MARKER_NOTE.exec(note);
    if (match && SAFE_MARKER.test(match[1])) return match[1];
  }
  return null;
}

/** Single-quote a shell word when it contains characters the shell would treat specially. */
export function shellQuote(word: string): string {
  if (/^[A-Za-z0-9@%_+=:,./-]+$/.test(word)) return word;
  return `'${word.replace(/'/g, `'"'"'`)}'`;
}

function skip(pkg: PinnablePackage, reason: SkipReason, note: string): SkippedPackage {
  return { ecosystem: pkg.ecosystem, name: pkg.name, reason, note };
}

function classify(pkg: PinnablePackage, manager: PackageManager): PinnedPackage | SkippedPackage {
  const registry = pkg.ecosystem === "npm" ? "npm" : "PyPI";
  if (pkg.specifierKind === "url" || pkg.specifierKind === "path" || pkg.specifierKind === "alias") {
    return skip(
      pkg,
      "not-from-registry",
      `${pkg.name} is installed from a URL, path, or alias, so it is not pinned to a registry release.`,
    );
  }
  if (pkg.lookupStatus === "missing") {
    return skip(pkg, "missing", `${pkg.name} was left out because it does not exist on ${registry}.`);
  }
  if (pkg.lookupStatus !== "found") {
    return skip(pkg, "lookup-failed", `${pkg.name} was left out because its ${registry} lookup did not succeed.`);
  }
  const version = pkg.metadata?.latestVersion?.trim() ?? "";
  const safe = pkg.ecosystem === "npm" ? SAFE_NPM_VERSION : SAFE_PYPI_VERSION;
  if (!version || !safe.test(version)) {
    return skip(pkg, "no-version", `${pkg.name} was left out because ${registry} did not report a usable latest version.`);
  }
  if (pkg.ecosystem !== MANAGER_ECOSYSTEM[manager]) {
    return skip(
      pkg,
      "other-ecosystem",
      `${pkg.name} is a ${registry} package, so it is not part of the ${PACKAGE_MANAGER_LABELS[manager]} command.`,
    );
  }

  if (pkg.ecosystem === "npm") {
    return { ecosystem: "npm", name: pkg.name, version, spec: shellQuote(`${pkg.name}@${version}`) };
  }
  const extras = (pkg.extras ?? []).filter((extra) => SAFE_EXTRA.test(extra));
  const marker = markerFromNotes(pkg.notes);
  let spec = `${pkg.name}${extras.length ? `[${extras.join(",")}]` : ""}==${version}`;
  if (marker) spec += `; ${marker}`;
  return { ecosystem: "pypi", name: pkg.name, version, spec: shellQuote(spec) };
}

function isSkipped(value: PinnedPackage | SkippedPackage): value is SkippedPackage {
  return "reason" in value;
}

/**
 * Build an install command that pins every verified package to the latest version
 * the registry reported. Missing packages, failed lookups, and packages that do not
 * come from the registry are left out and listed in `skipped`.
 */
export function generatePinnedCommand(packages: readonly PinnablePackage[], manager: PackageManager): PinnedCommand {
  const included: PinnedPackage[] = [];
  const skipped: SkippedPackage[] = [];
  for (const pkg of packages) {
    const outcome = classify(pkg, manager);
    if (isSkipped(outcome)) skipped.push(outcome);
    else included.push(outcome);
  }

  const notes: string[] = [];
  const missing = skipped.filter((item) => item.reason === "missing").length;
  if (missing > 0) {
    notes.push(
      missing === 1
        ? "1 package that does not exist on the registry was left out."
        : `${missing} packages that do not exist on the registry were left out.`,
    );
  }
  const failed = skipped.filter((item) => item.reason === "lookup-failed" || item.reason === "no-version").length;
  if (failed > 0) {
    notes.push(
      `${failed} ${failed === 1 ? "package" : "packages"} could not be verified, so ${failed === 1 ? "it was" : "they were"} left out. Check ${failed === 1 ? "it" : "them"} by hand.`,
    );
  }
  if (included.length > 0) {
    notes.push("Versions are the latest release each registry reported at check time. Review them before installing.");
  }

  return {
    manager,
    command: included.length > 0 ? `${INSTALL_PREFIX[manager]} ${included.map((item) => item.spec).join(" ")}` : null,
    included,
    skipped,
    notes,
  };
}

/** Managers that make sense for the detected input kind, in display order. */
export function managersForKind(kind: InputKind, packages: readonly PinnablePackage[] = []): PackageManager[] {
  if (kind === "npm-command" || kind === "package-json") return ["npm", "pnpm", "yarn"];
  if (kind === "python-command" || kind === "requirements") return ["pip", "uv"];
  const managers: PackageManager[] = [];
  if (packages.some((pkg) => pkg.ecosystem === "npm")) managers.push("npm", "pnpm", "yarn");
  if (packages.some((pkg) => pkg.ecosystem === "pypi")) managers.push("pip", "uv");
  return managers;
}
