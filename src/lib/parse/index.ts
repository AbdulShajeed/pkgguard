import { looksLikeNpmCommand, parseNpmCommands } from "./npm-command";
import { looksLikePackageJson, parsePackageJson, stripCodeFence } from "./package-json";
import { looksLikePythonCommand, parsePythonCommands } from "./python-command";
import { looksLikeRequirements, parseRequirements } from "./requirements";
import {
  normalizeNpmName,
  normalizePypiName,
  type Ecosystem,
  type InputKind,
  type ParsedPackage,
  type ParseResult,
} from "./types";

export * from "./types";
export { parseNpmCommands, looksLikeNpmCommand } from "./npm-command";
export { parsePythonCommands, looksLikePythonCommand, parsePythonRequirement } from "./python-command";
export { parsePackageJson, looksLikePackageJson } from "./package-json";
export { parseRequirements, looksLikeRequirements } from "./requirements";

/** A parsed package plus every place it was mentioned. */
export interface DedupedPackage extends ParsedPackage {
  /** Number of times this package appeared in the input. */
  occurrences: number;
  /** Distinct raw snippets that mentioned this package. */
  sources: string[];
}

export interface ParsedInput extends Omit<ParseResult, "packages"> {
  packages: DedupedPackage[];
  /** Packages removed by deduplication. */
  duplicatesRemoved: number;
}

function dedupeKey(pkg: ParsedPackage): string {
  const name = pkg.ecosystem === "pypi" ? normalizePypiName(pkg.name) : normalizeNpmName(pkg.name);
  return `${pkg.ecosystem}:${name}`;
}

/**
 * Merge repeated packages. The first mention is kept, unless a later mention is pinned
 * and the first is not, in which case the pinned specifier is kept.
 */
export function dedupePackages(packages: ParsedPackage[]): { packages: DedupedPackage[]; removed: number } {
  const byKey = new Map<string, DedupedPackage>();
  for (const pkg of packages) {
    const key = dedupeKey(pkg);
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, { ...pkg, extras: [...pkg.extras], notes: [...pkg.notes], occurrences: 1, sources: [pkg.raw] });
      continue;
    }
    existing.occurrences++;
    if (!existing.sources.includes(pkg.raw)) existing.sources.push(pkg.raw);
    for (const extra of pkg.extras) if (!existing.extras.includes(extra)) existing.extras.push(extra);
    if (existing.specifierKind !== "pinned" && pkg.specifierKind === "pinned") {
      existing.specifier = pkg.specifier;
      existing.specifierKind = "pinned";
    } else if (
      existing.specifier !== pkg.specifier &&
      pkg.specifier !== null &&
      existing.specifierKind === pkg.specifierKind
    ) {
      const note = `Also requested as \`${pkg.raw}\`.`;
      if (!existing.notes.includes(note)) existing.notes.push(note);
    }
  }
  const merged = [...byKey.values()];
  return { packages: merged, removed: packages.length - merged.length };
}

/** Detect which supported input format the text uses. */
export function detectInputKind(input: string): InputKind {
  const text = stripCodeFence(input);
  if (!text) return "unknown";
  if (looksLikePackageJson(text)) return "package-json";
  if (looksLikeNpmCommand(text)) return "npm-command";
  if (looksLikePythonCommand(text)) return "python-command";
  if (looksLikeRequirements(text)) return "requirements";
  return "unknown";
}

/**
 * Parse pasted text of any supported kind: npm/pnpm/yarn or pip/uv install commands,
 * `package.json`, or `requirements.txt`. Repeated packages are merged.
 */
export function parseInput(input: string): ParsedInput {
  const kind = detectInputKind(input);
  let result: ParseResult;
  switch (kind) {
    case "package-json":
      result = parsePackageJson(input);
      break;
    case "npm-command":
      result = parseNpmCommands(input);
      break;
    case "python-command":
      result = parsePythonCommands(input);
      break;
    case "requirements":
      result = parseRequirements(input);
      break;
    default:
      result = {
        kind: "unknown",
        packages: [],
        warnings: [
          input.trim()
            ? "Could not tell whether this is an install command, a package.json, or a requirements.txt."
            : "Paste an install command, a package.json, or a requirements.txt.",
        ],
      };
  }
  const { packages, removed } = dedupePackages(result.packages);
  return { ...result, packages, duplicatesRemoved: removed };
}

/** Group parsed packages by ecosystem. */
export function groupByEcosystem(packages: ParsedPackage[]): Record<Ecosystem, ParsedPackage[]> {
  return {
    npm: packages.filter((p) => p.ecosystem === "npm"),
    pypi: packages.filter((p) => p.ecosystem === "pypi"),
  };
}
