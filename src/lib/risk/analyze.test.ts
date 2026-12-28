import { describe, expect, it, vi } from "vitest";
import { missingMetadata, type PackageMetadata } from "../registry/types";
import { analyzeInput } from "./analyze";

function found(ecosystem: "npm" | "pypi", name: string, overrides: Partial<PackageMetadata> = {}): PackageMetadata {
  return {
    ...missingMetadata(ecosystem, name),
    status: "found",
    latestVersion: "1.0.0",
    ageDays: 800,
    releaseCount: 20,
    license: "MIT",
    repositoryUrl: "https://github.com/example/pkg",
    ...overrides,
  };
}

function lookupFrom(table: Record<string, PackageMetadata>) {
  return vi.fn(async (requests: { ecosystem: string; name: string }[]) => {
    const results = requests.map((request) => {
      const key = `${request.ecosystem}:${request.name.toLowerCase()}`;
      return table[key] ?? missingMetadata(request.ecosystem as "npm" | "pypi", request.name);
    });
    return {
      results,
      stats: {
        requested: requests.length,
        unique: requests.length,
        duplicatesRemoved: 0,
        cacheHits: 0,
        found: results.filter((item) => item.status === "found").length,
        missing: results.filter((item) => item.status === "missing").length,
        errors: results.filter((item) => item.status === "error").length,
      },
    };
  });
}

describe("analyzeInput", () => {
  it("returns an empty summary when nothing can be parsed", async () => {
    const lookup = lookupFrom({});
    const result = await analyzeInput("hello there", { lookup });
    expect(result.packages).toEqual([]);
    expect(result.summary.packages).toBe(0);
    expect(result.lookupStats).toBeNull();
    expect(lookup).not.toHaveBeenCalled();
  });

  it("scores a healthy pinned package as low", async () => {
    const lookup = lookupFrom({ "npm:react": found("npm", "react") });
    const result = await analyzeInput("npm install react@19.2.0", { lookup });
    expect(result.kind).toBe("npm-command");
    expect(result.packages).toHaveLength(1);
    expect(result.packages[0].name).toBe("react");
    expect(result.packages[0].findings).toEqual([]);
    expect(result.packages[0].score).toBe(0);
    expect(result.packages[0].level).toBe("low");
    expect(result.summary.highestLevel).toBe("low");
  });

  it("marks a missing package as critical", async () => {
    const lookup = lookupFrom({});
    const result = await analyzeInput("npm install totally-invented-slop-pkg@1.0.0", { lookup });
    expect(result.packages[0].lookupStatus).toBe("missing");
    expect(result.packages[0].findings.some((f) => f.check === "missing-package")).toBe(true);
    expect(result.packages[0].level).toBe("critical");
    expect(result.summary.byLevel.critical).toBe(1);
  });

  it("combines newly published, low-signal, typosquat, and unpinned findings", async () => {
    const lookup = lookupFrom({
      "npm:expres": found("npm", "expres", {
        ageDays: 2,
        releaseCount: 1,
        license: null,
        repositoryUrl: null,
      }),
    });
    const result = await analyzeInput("npm install expres", { lookup });
    const checks = result.packages[0].findings.map((f) => f.check);
    expect(checks).toContain("newly-published");
    expect(checks).toContain("low-signal");
    expect(checks).toContain("typosquat");
    expect(checks).toContain("unpinned-version");
    expect(result.packages[0].score).toBeGreaterThanOrEqual(75);
    expect(result.summary.highestScore).toBe(result.packages[0].score);
  });

  it("analyzes a requirements file and summarizes mixed levels", async () => {
    const lookup = lookupFrom({
      "pypi:requests": found("pypi", "requests"),
      "pypi:reqeusts": found("pypi", "reqeusts", { ageDays: 3, releaseCount: 1 }),
    });
    const result = await analyzeInput("requests==2.32.3\nreqeusts\n", { lookup });
    expect(result.kind).toBe("requirements");
    expect(result.packages).toHaveLength(2);
    const requests = result.packages.find((pkg) => pkg.name === "requests");
    const typo = result.packages.find((pkg) => pkg.name === "reqeusts");
    expect(requests?.level).toBe("low");
    expect(typo?.findings.some((f) => f.check === "typosquat")).toBe(true);
    expect(result.summary.packages).toBe(2);
    expect(result.summary.highestLevel).toBe(typo?.level);
  });

  it("passes custom age thresholds through", async () => {
    const lookup = lookupFrom({ "npm:left-pad": found("npm", "left-pad", { ageDays: 10 }) });
    const normal = await analyzeInput("npm install left-pad@1.3.0", { lookup });
    expect(normal.packages[0].findings.some((f) => f.check === "newly-published" && f.severity === "medium")).toBe(true);
    const strict = await analyzeInput("npm install left-pad@1.3.0", {
      lookup,
      newPackageThresholds: { highUnderDays: 14 },
    });
    expect(strict.packages[0].findings.some((f) => f.check === "newly-published" && f.severity === "high")).toBe(true);
  });
});
