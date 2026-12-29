import { describe, expect, it } from "vitest";
import type { PackageRisk, RiskLevel } from "../risk/types";
import {
  applyResultView,
  countByLevel,
  filterByLevel,
  isSortKey,
  sortPackages,
  toggleLevel,
} from "./filter";

function pkg(name: string, score: number, level: RiskLevel, ecosystem: "npm" | "pypi" = "npm"): PackageRisk {
  return {
    ecosystem,
    name,
    normalizedName: name.toLowerCase(),
    specifier: null,
    specifierKind: "unpinned",
    lookupStatus: "found",
    metadata: null,
    findings: [],
    score,
    level,
  };
}

const sample: PackageRisk[] = [
  pkg("zeta", 10, "low"),
  pkg("Alpha", 80, "critical"),
  pkg("mid", 30, "medium"),
  pkg("beta", 80, "critical", "pypi"),
  pkg("gamma", 50, "high"),
];

const names = (packages: PackageRisk[]) => packages.map((item) => item.name);

describe("filterByLevel", () => {
  it("keeps everything when no level is selected", () => {
    expect(filterByLevel(sample, [])).toEqual(sample);
  });

  it("keeps only the selected levels", () => {
    expect(names(filterByLevel(sample, ["critical"]))).toEqual(["Alpha", "beta"]);
    expect(names(filterByLevel(sample, ["low", "high"]))).toEqual(["zeta", "gamma"]);
  });

  it("does not mutate the input", () => {
    const copy = [...sample];
    filterByLevel(sample, ["low"]);
    expect(sample).toEqual(copy);
  });
});

describe("sortPackages", () => {
  it("sorts by score, highest first, and breaks ties by name", () => {
    expect(names(sortPackages(sample, "score"))).toEqual(["Alpha", "beta", "gamma", "mid", "zeta"]);
  });

  it("sorts by name, ignoring case", () => {
    expect(names(sortPackages(sample, "name"))).toEqual(["Alpha", "beta", "gamma", "mid", "zeta"].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase())));
  });

  it("does not mutate the input", () => {
    const copy = [...sample];
    sortPackages(sample, "name");
    expect(sample).toEqual(copy);
  });
});

describe("applyResultView", () => {
  it("filters and then sorts", () => {
    expect(names(applyResultView(sample, { levels: ["critical", "low"], sort: "name" }))).toEqual([
      "Alpha",
      "beta",
      "zeta",
    ]);
  });
});

describe("countByLevel", () => {
  it("counts packages at each level", () => {
    expect(countByLevel(sample)).toEqual({ low: 1, medium: 1, high: 1, critical: 2 });
    expect(countByLevel([])).toEqual({ low: 0, medium: 0, high: 0, critical: 0 });
  });
});

describe("toggleLevel", () => {
  it("adds and removes levels in canonical order", () => {
    expect(toggleLevel([], "low")).toEqual(["low"]);
    expect(toggleLevel(["low"], "critical")).toEqual(["critical", "low"]);
    expect(toggleLevel(["critical", "low"], "low")).toEqual(["critical"]);
  });
});

describe("isSortKey", () => {
  it("accepts only known sort keys", () => {
    expect(isSortKey("score")).toBe(true);
    expect(isSortKey("name")).toBe(true);
    expect(isSortKey("date")).toBe(false);
  });
});
