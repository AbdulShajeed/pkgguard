import { describe, expect, it } from "vitest";
import { errorMetadata, missingMetadata, type PackageMetadata } from "../../registry/types";
import { checkMissingPackage } from "./missing";

function found(overrides: Partial<PackageMetadata> = {}): PackageMetadata {
  return {
    ...missingMetadata("npm", "react"),
    status: "found",
    latestVersion: "19.2.0",
    ageDays: 4000,
    releaseCount: 2000,
    license: "MIT",
    repositoryUrl: "https://github.com/facebook/react",
    ...overrides,
  };
}

describe("checkMissingPackage", () => {
  it("returns no findings for a package that exists", () => {
    expect(checkMissingPackage(found())).toEqual([]);
  });

  it("flags an npm name that does not exist as critical", () => {
    const findings = checkMissingPackage(missingMetadata("npm", "react-codeshift-helper"));
    expect(findings).toHaveLength(1);
    expect(findings[0].check).toBe("missing-package");
    expect(findings[0].severity).toBe("critical");
    expect(findings[0].message).toContain("react-codeshift-helper");
    expect(findings[0].message).toContain("npm");
    expect(findings[0].message).toContain("slopsquatting");
    expect(findings[0].evidence).toBe("https://www.npmjs.com/package/react-codeshift-helper");
  });

  it("flags a PyPI name that does not exist and names PyPI", () => {
    const findings = checkMissingPackage(missingMetadata("pypi", "reqeusts-async"));
    expect(findings[0].severity).toBe("critical");
    expect(findings[0].message).toContain("PyPI");
  });

  it("flags an invalid name as high rather than critical", () => {
    const findings = checkMissingPackage(errorMetadata("npm", "not a name", "invalid-name", "Not a valid npm package name."));
    expect(findings).toHaveLength(1);
    expect(findings[0].check).toBe("missing-package");
    expect(findings[0].severity).toBe("high");
    expect(findings[0].title).toBe("Invalid package name");
  });

  it("reports a failed lookup as info, not as missing", () => {
    const findings = checkMissingPackage(errorMetadata("pypi", "requests", "timeout", "The request timed out."));
    expect(findings).toHaveLength(1);
    expect(findings[0].check).toBe("lookup-error");
    expect(findings[0].severity).toBe("info");
    expect(findings[0].message).toContain("timeout");
  });

  it("reports a package that was never looked up", () => {
    const findings = checkMissingPackage(null);
    expect(findings[0].check).toBe("lookup-error");
    expect(findings[0].severity).toBe("info");
  });
});
