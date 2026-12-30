import { describe, expect, it } from "vitest";
import type { PackageMetadata } from "../registry/types";
import type { AnalyzeResult } from "../risk/analyze";
import type { PackageRisk } from "../risk/types";
import { escapeMarkdown, reportFileName, toMarkdownReport } from "./report";

const AT = new Date("2026-12-30T09:15:30.123Z");

function metadata(name: string, latestVersion: string | null, status: PackageMetadata["status"] = "found"): PackageMetadata {
  return {
    ecosystem: "npm",
    name,
    normalizedName: name,
    status,
    latestVersion,
    firstPublishedAt: null,
    lastPublishedAt: null,
    ageDays: null,
    releaseCount: null,
    deprecated: false,
    deprecationMessage: null,
    yankedRatio: null,
    license: null,
    repositoryUrl: null,
    homepageUrl: null,
    registryUrl: null,
    error: null,
  };
}

function pkg(overrides: Partial<PackageRisk> = {}): PackageRisk {
  const name = overrides.name ?? "react";
  return {
    ecosystem: "npm",
    name,
    normalizedName: name,
    specifier: "^19.0.0",
    specifierKind: "range",
    lookupStatus: "found",
    metadata: metadata(name, "19.2.0"),
    findings: [],
    score: 0,
    level: "low",
    ...overrides,
  };
}

function result(packages: PackageRisk[], overrides: Partial<AnalyzeResult> = {}): AnalyzeResult {
  const byLevel = { low: 0, medium: 0, high: 0, critical: 0 };
  for (const item of packages) byLevel[item.level]++;
  return {
    kind: "npm-command",
    warnings: [],
    duplicatesRemoved: 0,
    packages,
    summary: {
      packages: packages.length,
      byLevel,
      highestLevel: packages.some((p) => p.level === "critical") ? "critical" : "low",
      highestScore: Math.max(0, ...packages.map((p) => p.score)),
      findings: packages.reduce((sum, p) => sum + p.findings.length, 0),
    },
    lookupStats: null,
    ...overrides,
  };
}

const missing = pkg({
  name: "pkgguard-made-up-name",
  specifier: null,
  specifierKind: "unpinned",
  lookupStatus: "missing",
  metadata: metadata("pkgguard-made-up-name", null, "missing"),
  score: 80,
  level: "critical",
  findings: [
    {
      check: "missing-package",
      severity: "critical",
      title: "Package not found",
      message: "This name is not registered on npm.",
    },
  ],
});

describe("toMarkdownReport", () => {
  it("starts with the title and a UTC timestamp", () => {
    const md = toMarkdownReport(result([pkg()]), { generatedAt: AT });
    expect(md.startsWith("# PkgGuard report\n\nGenerated: 2026-12-30T09:15:30Z\n")).toBe(true);
  });

  it("summarizes the input, counts and overall risk", () => {
    const md = toMarkdownReport(result([pkg(), missing], { duplicatesRemoved: 1 }), { generatedAt: AT });
    expect(md).toContain("## Summary");
    expect(md).toContain("- Input read as: npm / pnpm / yarn command");
    expect(md).toContain("- Packages checked: 2");
    expect(md).toContain("- Findings: 1");
    expect(md).toContain("- Overall risk: **Critical**");
    expect(md).toContain("- By level: Critical 1, High 0, Medium 0, Low 1");
    expect(md).toContain("- Duplicate mentions merged: 1");
  });

  it("lists each package with its risk, versions and findings", () => {
    const md = toMarkdownReport(result([pkg(), missing]), { generatedAt: AT });
    expect(md).toContain("### react (npm)");
    expect(md).toContain("- Requested version: `^19.0.0` (range)");
    expect(md).toContain("- Latest version on the registry: `19.2.0`");
    expect(md).toContain("- Findings: none");
    expect(md).toContain("### pkgguard-made-up-name (npm)");
    expect(md).toContain("- Registry status: not found");
    expect(md).toContain("  - **Critical** Package not found: This name is not registered on npm.");
  });

  it("includes the pinned command and lists missing packages left out", () => {
    const md = toMarkdownReport(result([pkg(), missing]), { generatedAt: AT });
    expect(md).toContain("## Pinned install command (npm)\n\n```sh\nnpm install react@19.2.0\n```");
    expect(md).toContain("1 package left out:");
    expect(md).toContain("- pkgguard-made-up-name was left out because it does not exist on npm.");
  });

  it("writes the pinned command for a chosen package manager", () => {
    const md = toMarkdownReport(result([pkg()]), { generatedAt: AT, manager: "pnpm" });
    expect(md).toContain("## Pinned install command (pnpm)\n\n```sh\npnpm add react@19.2.0\n```");
  });

  it("uses pip for a requirements.txt", () => {
    const requests = pkg({
      ecosystem: "pypi",
      name: "requests",
      normalizedName: "requests",
      extras: ["socks"],
      metadata: { ...metadata("requests", "2.32.3"), ecosystem: "pypi" },
    });
    const md = toMarkdownReport(result([requests], { kind: "requirements" }), { generatedAt: AT });
    expect(md).toContain("### requests (PyPI)");
    expect(md).toContain("```sh\npip install 'requests[socks]==2.32.3'\n```");
  });

  it("says when nothing could be pinned", () => {
    const md = toMarkdownReport(result([missing]), { generatedAt: AT });
    expect(md).toContain("No package could be pinned to a verified version.");
  });

  it("includes parser warnings", () => {
    const md = toMarkdownReport(result([pkg()], { warnings: ["Skipped line 3: -r base.txt"] }), { generatedAt: AT });
    expect(md).toContain("## Notes from reading the input\n\n- Skipped line 3: -r base.txt");
  });

  it("handles an input with no packages", () => {
    const md = toMarkdownReport(result([], { kind: "unknown" }), { generatedAt: AT });
    expect(md).toContain("No packages were found in the input.");
    expect(md).not.toContain("## Pinned install command");
  });

  it("escapes Markdown in package names and messages", () => {
    const md = toMarkdownReport(result([pkg({ name: "odd*name_x" })]), { generatedAt: AT });
    expect(md).toContain("### odd\\*name\\_x (npm)");
  });
});

describe("helpers", () => {
  it("escapes inline Markdown characters", () => {
    expect(escapeMarkdown("a|b[c]")).toBe("a\\|b\\[c\\]");
    expect(escapeMarkdown("line\nbreak")).toBe("line break");
  });

  it("names the downloaded file by date", () => {
    expect(reportFileName(AT)).toBe("pkgguard-report-2026-12-30.md");
  });
});
