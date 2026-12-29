// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { PackageMetadata } from "@/lib/registry/types";
import type { PackageRisk } from "@/lib/risk/types";
import { PackageCard } from "./PackageCard";

afterEach(cleanup);

const metadata: PackageMetadata = {
  ecosystem: "npm",
  name: "pkgguard-example-router",
  normalizedName: "pkgguard-example-router",
  status: "found",
  latestVersion: "2.1.0",
  firstPublishedAt: "2024-01-01T00:00:00.000Z",
  lastPublishedAt: "2026-10-01T00:00:00.000Z",
  ageDays: 800,
  releaseCount: 12,
  deprecated: false,
  deprecationMessage: null,
  yankedRatio: null,
  license: "MIT",
  repositoryUrl: "https://github.com/example/pkgguard-example-router",
  homepageUrl: null,
  registryUrl: "https://www.npmjs.com/package/pkgguard-example-router",
  error: null,
};

function risk(overrides: Partial<PackageRisk> = {}): PackageRisk {
  return {
    ecosystem: "npm",
    name: "pkgguard-example-router",
    normalizedName: "pkgguard-example-router",
    specifier: "2.1.0",
    specifierKind: "pinned",
    lookupStatus: "found",
    metadata,
    findings: [],
    score: 0,
    level: "low",
    ...overrides,
  };
}

describe("PackageCard", () => {
  it("shows the name, ecosystem, requested version, score and level", () => {
    render(<PackageCard pkg={risk({ score: 25, level: "medium" })} />);
    expect(screen.getByRole("heading", { name: "pkgguard-example-router" })).toBeTruthy();
    expect(screen.getByText("npm")).toBeTruthy();
    expect(screen.getAllByText("2.1.0").length).toBeGreaterThan(0);
    expect(screen.getByText(/\(pinned\)/)).toBeTruthy();
    expect(screen.getByText("25")).toBeTruthy();
    expect(screen.getByText("Medium")).toBeTruthy();
  });

  it("says when no issues were found", () => {
    render(<PackageCard pkg={risk()} />);
    expect(screen.getByText("No issues found for this package.")).toBeTruthy();
  });

  it("lists each finding with its severity, message and evidence", () => {
    render(
      <PackageCard
        pkg={risk({
          name: "pkgguard-example-requets",
          normalizedName: "pkgguard-example-requets",
          score: 80,
          level: "critical",
          findings: [
            {
              check: "missing-package",
              severity: "critical",
              title: "Package not found",
              message: "This name is not registered.",
            },
            {
              check: "typosquat",
              severity: "high",
              title: "Close to a popular package",
              message: "The name is one edit away.",
              evidence: "requests",
            },
          ],
        })}
      />,
    );
    const list = screen.getByRole("list", { name: "Findings for pkgguard-example-requets" });
    const items = within(list).getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(within(items[0]).getByText("Package not found")).toBeTruthy();
    expect(within(items[0]).getByText("Critical")).toBeTruthy();
    expect(within(items[1]).getByText("requests")).toBeTruthy();
    expect(screen.queryByText("No issues found for this package.")).toBeNull();
  });

  it("shows registry details and safe links", () => {
    render(<PackageCard pkg={risk()} />);
    expect(screen.getByText("2.2 years")).toBeTruthy();
    expect(screen.getByText("12")).toBeTruthy();
    const repo = screen.getByRole("link", { name: /Repository/ });
    expect(repo.getAttribute("href")).toBe("https://github.com/example/pkgguard-example-router");
    expect(repo.getAttribute("rel")).toBe("noopener noreferrer");
    expect(screen.getByRole("link", { name: /Registry page/ }).getAttribute("href")).toBe(
      "https://www.npmjs.com/package/pkgguard-example-router",
    );
  });

  it("does not link a repository URL that is not http(s)", () => {
    render(<PackageCard pkg={risk({ metadata: { ...metadata, repositoryUrl: "javascript:alert(1)" } })} />);
    expect(screen.queryByRole("link", { name: /Repository/ })).toBeNull();
  });

  it("notes a missing package", () => {
    render(
      <PackageCard
        pkg={risk({
          lookupStatus: "missing",
          metadata: { ...metadata, status: "missing", latestVersion: null, repositoryUrl: null },
          level: "critical",
          score: 80,
        })}
      />,
    );
    expect(screen.getByText("Not found on the registry")).toBeTruthy();
    expect(screen.queryByText("Releases:")).toBeNull();
  });
});
