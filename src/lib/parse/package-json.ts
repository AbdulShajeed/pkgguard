import { z } from "zod";
import { classifyNpmSpecifier, type PackageSection, type ParsedPackage, type ParseResult } from "./types";

const SECTIONS: PackageSection[] = [
  "dependencies",
  "devDependencies",
  "peerDependencies",
  "optionalDependencies",
];

const dependencyMapSchema = z.record(z.string(), z.unknown());

const manifestSchema = z
  .object({
    name: z.string().optional(),
    dependencies: dependencyMapSchema.optional(),
    devDependencies: dependencyMapSchema.optional(),
    peerDependencies: dependencyMapSchema.optional(),
    optionalDependencies: dependencyMapSchema.optional(),
  })
  .loose();

/** Strip a leading ```json fence and surrounding whitespace. */
export function stripCodeFence(input: string): string {
  const trimmed = input.trim();
  const match = /^```[\w-]*\s*\n([\s\S]*?)\n?```$/.exec(trimmed);
  return match ? match[1].trim() : trimmed;
}

/** True when the text looks like a JSON object, even if it is malformed. */
export function looksLikePackageJson(input: string): boolean {
  return stripCodeFence(input).startsWith("{");
}

function describeSpecifier(section: PackageSection, value: string): { specifier: string | null; kind: ReturnType<typeof classifyNpmSpecifier> } {
  const specifier = value.trim();
  return { specifier: specifier === "" ? null : specifier, kind: classifyNpmSpecifier(specifier) };
}

/** Parse a `package.json` manifest into its declared dependencies. */
export function parsePackageJson(input: string): ParseResult {
  const text = stripCodeFence(input);
  const warnings: string[] = [];
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (error) {
    const detail = error instanceof Error ? error.message : "invalid JSON";
    return { kind: "package-json", packages: [], warnings: [`Could not parse package.json: ${detail}`] };
  }

  const manifest = manifestSchema.safeParse(json);
  if (!manifest.success) {
    return {
      kind: "package-json",
      packages: [],
      warnings: ["package.json must be a JSON object whose dependency fields are objects."],
    };
  }

  const packages: ParsedPackage[] = [];
  for (const section of SECTIONS) {
    const deps = manifest.data[section as keyof typeof manifest.data] as Record<string, unknown> | undefined;
    if (!deps) continue;
    for (const [rawName, value] of Object.entries(deps)) {
      const name = rawName.trim();
      if (!name) continue;
      if (typeof value !== "string") {
        warnings.push(`Skipped \`${name}\` in ${section}: the version must be a string.`);
        continue;
      }
      const { specifier, kind } = describeSpecifier(section, value);
      const notes: string[] = [];
      if (kind === "alias" && specifier) {
        const target = specifier.slice(4);
        notes.push(`Alias for \`${target}\`.`);
      }
      if (kind === "path") notes.push("Local or workspace dependency; there is no registry release to check.");
      if (kind === "url") notes.push("Installed from a URL or git source; the registry name cannot be checked directly.");
      packages.push({
        ecosystem: "npm",
        name,
        specifier,
        specifierKind: kind,
        section,
        extras: [],
        raw: `"${rawName}": "${value}"`,
        notes,
      });
    }
  }

  if (packages.length === 0 && warnings.length === 0) {
    warnings.push("No dependencies were found in package.json.");
  }
  return { kind: "package-json", packages, warnings };
}
