import type { PackageMetadata } from "../../registry/types";
import type { RiskFinding } from "../types";

/**
 * Flag a package name the registry does not know.
 *
 * A missing name is the main slopsquatting signal: an AI assistant may have invented it,
 * and anyone can register an unclaimed name and publish malicious code under it.
 * Lookup errors are reported separately so a failed request is never treated as "missing"
 * and never treated as safe.
 */
export function checkMissingPackage(metadata: PackageMetadata | null): RiskFinding[] {
  if (!metadata) {
    return [
      {
        check: "lookup-error",
        severity: "info",
        title: "Not checked",
        message: "This package was not looked up, so its registry status is unknown.",
      },
    ];
  }

  if (metadata.status === "missing") {
    const registry = metadata.ecosystem === "npm" ? "npm" : "PyPI";
    return [
      {
        check: "missing-package",
        severity: "critical",
        title: "Package not found",
        message: `\`${metadata.name}\` does not exist on ${registry}. It may be a hallucinated name, and an unclaimed name can be registered by anyone, which is how slopsquatting works. Do not install it.`,
        evidence: metadata.registryUrl ?? undefined,
      },
    ];
  }

  if (metadata.status === "error") {
    const invalid = metadata.error?.code === "invalid-name";
    return [
      {
        check: invalid ? "missing-package" : "lookup-error",
        severity: invalid ? "high" : "info",
        title: invalid ? "Invalid package name" : "Lookup failed",
        message: invalid
          ? `\`${metadata.name}\` is not a valid ${metadata.ecosystem === "npm" ? "npm" : "PyPI"} package name, so it cannot be a real package.`
          : `The registry lookup for \`${metadata.name}\` failed${metadata.error ? ` (${metadata.error.code})` : ""}. Its status is unknown, so review it manually.`,
        evidence: metadata.error?.message,
      },
    ];
  }

  return [];
}
