import { describe, expect, it } from "vitest";
import { errorMetadata, missingMetadata, type PackageMetadata } from "../../registry/types";
import { checkLowSignal } from "./low-signal";

function healthy(overrides: Partial<PackageMetadata> = {}): PackageMetadata {
  return {
    ...missingMetadata("npm", "healthy-pkg"),
    status: "found",
    latestVersion: "2.0.0",
    ageDays: 900,
    releaseCount: 12,
    license: "MIT",
    repositoryUrl: "https://github.com/example/healthy-pkg",
    ...overrides,
  };
}

const titles = (metadata: PackageMetadata | null) => checkLowSignal(metadata).map((f) => f.title);

describe("checkLowSignal", () => {
  it("returns nothing for a well-described package", () => {
    expect(checkLowSignal(healthy())).toEqual([]);
  });

  it("flags a single release", () => {
    const findings = checkLowSignal(healthy({ releaseCount: 1 }));
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ check: "low-signal", severity: "low", title: "Only one release" });
  });

  it("flags a package with no releases as medium", () => {
    expect(checkLowSignal(healthy({ releaseCount: 0 }))[0]).toMatchObject({ severity: "medium", title: "No releases" });
  });

  it("does not flag an unknown release count", () => {
    expect(checkLowSignal(healthy({ releaseCount: null }))).toEqual([]);
  });

  it("flags a missing repository link and a missing license separately", () => {
    expect(titles(healthy({ repositoryUrl: null }))).toEqual(["No repository link"]);
    expect(titles(healthy({ license: null }))).toEqual(["No license"]);
    expect(titles(healthy({ repositoryUrl: null, license: null }))).toEqual(["No repository link", "No license"]);
  });

  it("flags deprecation and includes the deprecation message", () => {
    const findings = checkLowSignal(healthy({ deprecated: true, deprecationMessage: "Use healthy-pkg-next." }));
    expect(findings[0]).toMatchObject({ severity: "medium", title: "Deprecated" });
    expect(findings[0].message).toContain("Use healthy-pkg-next.");
  });

  it("flags mostly yanked PyPI releases", () => {
    const half = checkLowSignal(healthy({ ecosystem: "pypi", yankedRatio: 0.5 }));
    expect(half[0]).toMatchObject({ severity: "medium", title: "Most releases yanked", evidence: "50% yanked" });
    const all = checkLowSignal(healthy({ ecosystem: "pypi", yankedRatio: 1 }));
    expect(all[0]).toMatchObject({ severity: "high", title: "All releases yanked" });
  });

  it("ignores a small yanked share", () => {
    expect(checkLowSignal(healthy({ ecosystem: "pypi", yankedRatio: 0.2 }))).toEqual([]);
    expect(checkLowSignal(healthy({ yankedRatio: null }))).toEqual([]);
  });

  it("collects several weak signals together", () => {
    expect(titles(healthy({ releaseCount: 1, repositoryUrl: null, license: null, deprecated: true }))).toEqual([
      "Only one release",
      "No repository link",
      "No license",
      "Deprecated",
    ]);
  });

  it("skips packages that were not found", () => {
    expect(checkLowSignal(missingMetadata("npm", "ghost"))).toEqual([]);
    expect(checkLowSignal(errorMetadata("npm", "ghost", "timeout", "timed out"))).toEqual([]);
    expect(checkLowSignal(null)).toEqual([]);
  });
});
