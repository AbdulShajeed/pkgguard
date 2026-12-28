import { describe, expect, it } from "vitest";
import { classifyNpmSpecifier, classifyPythonSpecifier } from "../../parse/types";
import { checkUnpinnedVersion, isOpenEndedRange } from "./unpinned";

function npm(specifier: string | null) {
  return checkUnpinnedVersion({
    ecosystem: "npm",
    specifier,
    specifierKind: classifyNpmSpecifier(specifier),
  });
}

function pip(specifier: string | null) {
  return checkUnpinnedVersion({
    ecosystem: "pypi",
    specifier,
    specifierKind: classifyPythonSpecifier(specifier),
  });
}

describe("checkUnpinnedVersion", () => {
  it("does not flag exact npm or pip versions", () => {
    expect(npm("1.2.3")).toEqual([]);
    expect(npm("1.2.3-beta.1")).toEqual([]);
    expect(pip("==2.32.3")).toEqual([]);
    expect(pip("===1.0")).toEqual([]);
  });

  it("flags a missing npm version", () => {
    const findings = npm(null);
    expect(findings[0]).toMatchObject({ check: "unpinned-version", severity: "medium", title: "No version specified" });
  });

  it("flags a missing pip specifier", () => {
    expect(pip(null)[0].title).toBe("No version specified");
    expect(pip("")[0].title).toBe("No version specified");
  });

  it("flags npm wildcards", () => {
    expect(npm("*")[0].title).toMatch(/Wildcard|No version/);
    expect(npm("x")[0].severity).toBe("medium");
  });

  it("flags the latest tag", () => {
    const findings = npm("latest");
    expect(findings[0]).toMatchObject({ severity: "medium", title: "Dist-tag instead of a version" });
    expect(npm("next")[0].title).toBe("Dist-tag instead of a version");
  });

  it("flags open-ended npm ranges", () => {
    expect(npm(">=1.0.0")[0]).toMatchObject({ severity: "low", title: "Open-ended version range" });
    expect(npm(">2")[0].title).toBe("Open-ended version range");
  });

  it("flags open-ended pip ranges", () => {
    expect(pip(">=1.0")[0]).toMatchObject({ severity: "low", title: "Open-ended version range" });
    expect(pip(">1.0")[0].title).toBe("Open-ended version range");
  });

  it("does not flag bounded ranges", () => {
    expect(npm("^1.2.3")).toEqual([]);
    expect(npm("~1.2.0")).toEqual([]);
    expect(npm(">=1.0.0 <2.0.0")).toEqual([]);
    expect(pip("~=1.4")).toEqual([]);
    expect(pip(">=1.0,<2")).toEqual([]);
  });

  it("does not flag git, alias, or path specifiers", () => {
    expect(npm("github:user/repo")).toEqual([]);
    expect(npm("npm:other-pkg@1.0.0")).toEqual([]);
    expect(npm("workspace:*")).toEqual([]);
    expect(pip("git+https://github.com/example/pkg.git")).toEqual([]);
  });
});

describe("isOpenEndedRange", () => {
  it("detects npm ranges without an upper bound", () => {
    expect(isOpenEndedRange("npm", ">=1.2.0")).toBe(true);
    expect(isOpenEndedRange("npm", ">=1.2.0 <2.0.0")).toBe(false);
    expect(isOpenEndedRange("npm", "^1.2.0")).toBe(false);
  });

  it("detects pip ranges without an upper bound", () => {
    expect(isOpenEndedRange("pypi", ">=1.0")).toBe(true);
    expect(isOpenEndedRange("pypi", ">=1.0,<2.0")).toBe(false);
    expect(isOpenEndedRange("pypi", "~=1.4")).toBe(false);
  });
});
