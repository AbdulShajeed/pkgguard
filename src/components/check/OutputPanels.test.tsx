// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AnalyzeResult } from "@/lib/risk/analyze";
import type { PackageRisk } from "@/lib/risk/types";
import { ExportActions } from "./ExportActions";
import { PinnedCommand } from "./PinnedCommand";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function pkg(name: string, latestVersion: string | null, overrides: Partial<PackageRisk> = {}): PackageRisk {
  return {
    ecosystem: "npm",
    name,
    normalizedName: name,
    specifier: null,
    specifierKind: "unpinned",
    lookupStatus: latestVersion === null ? "missing" : "found",
    metadata: {
      ecosystem: "npm",
      name,
      normalizedName: name,
      status: latestVersion === null ? "missing" : "found",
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
    },
    findings: [],
    score: 0,
    level: "low",
    ...overrides,
  };
}

function result(packages: PackageRisk[], overrides: Partial<AnalyzeResult> = {}): AnalyzeResult {
  return {
    kind: "npm-command",
    warnings: [],
    duplicatesRemoved: 0,
    packages,
    summary: {
      packages: packages.length,
      byLevel: { low: packages.length, medium: 0, high: 0, critical: 0 },
      highestLevel: "low",
      highestScore: 0,
      findings: 0,
    },
    lookupStats: null,
    ...overrides,
  };
}

function stubClipboard(writeText: (text: string) => Promise<void>) {
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
}

describe("PinnedCommand", () => {
  const packages = [pkg("react", "19.2.0"), pkg("pkgguard-made-up-name", null)];

  it("shows the pinned npm command and lists packages left out", () => {
    render(<PinnedCommand packages={packages} kind="npm-command" />);
    expect(screen.getByRole("heading", { name: "Pinned install command" })).toBeTruthy();
    expect(screen.getByText("npm install react@19.2.0")).toBeTruthy();
    expect(screen.getByText("1 package left out")).toBeTruthy();
    expect(screen.getByText("pkgguard-made-up-name was left out because it does not exist on npm.")).toBeTruthy();
  });

  it("switches between npm, pnpm and yarn and reports the choice", () => {
    const onManagerChange = vi.fn();
    render(<PinnedCommand packages={packages} kind="npm-command" onManagerChange={onManagerChange} />);
    const group = screen.getByRole("group", { name: "Package manager" });
    expect(group).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "pnpm" }));
    expect(screen.getByText("pnpm add react@19.2.0")).toBeTruthy();
    expect(screen.getByRole("button", { name: "pnpm" }).getAttribute("aria-pressed")).toBe("true");
    expect(onManagerChange).toHaveBeenCalledWith("pnpm");
    fireEvent.click(screen.getByRole("button", { name: "yarn" }));
    expect(screen.getByText("yarn add react@19.2.0")).toBeTruthy();
  });

  it("offers pip and uv for Python input", () => {
    const requests = pkg("requests", "2.32.3", { ecosystem: "pypi", extras: ["socks"] });
    render(<PinnedCommand packages={[requests]} kind="requirements" />);
    expect(screen.getByText("pip install 'requests[socks]==2.32.3'")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "uv" }));
    expect(screen.getByText("uv pip install 'requests[socks]==2.32.3'")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "npm" })).toBeNull();
  });

  it("copies the command and confirms it", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    stubClipboard(writeText);
    render(<PinnedCommand packages={packages} kind="npm-command" />);
    fireEvent.click(screen.getByRole("button", { name: "Copy command" }));
    await waitFor(() => expect(screen.getByText("Pinned command copied to the clipboard.")).toBeTruthy());
    expect(writeText).toHaveBeenCalledWith("npm install react@19.2.0");
  });

  it("explains when copying fails", async () => {
    stubClipboard(vi.fn().mockRejectedValue(new Error("denied")));
    render(<PinnedCommand packages={packages} kind="npm-command" />);
    fireEvent.click(screen.getByRole("button", { name: "Copy command" }));
    await waitFor(() =>
      expect(screen.getByText("Could not copy. Select the command and copy it manually.")).toBeTruthy(),
    );
  });

  it("says when nothing can be pinned, and renders nothing without packages", () => {
    const { rerender } = render(<PinnedCommand packages={[pkg("ghost-pkg", null)]} kind="npm-command" />);
    expect(screen.getByText("No package could be pinned to a verified version.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Copy command" })).toBeNull();
    rerender(<PinnedCommand packages={[]} kind="npm-command" />);
    expect(screen.queryByRole("heading", { name: "Pinned install command" })).toBeNull();
  });
});

describe("ExportActions", () => {
  const data = result([pkg("react", "19.2.0")]);
  const now = () => new Date("2026-12-30T09:15:30Z");

  it("copies the Markdown report", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    stubClipboard(writeText);
    render(<ExportActions result={data} now={now} />);
    fireEvent.click(screen.getByRole("button", { name: "Copy Markdown" }));
    await waitFor(() => expect(screen.getByText("Report copied to the clipboard.")).toBeTruthy());
    const markdown = writeText.mock.calls[0][0] as string;
    expect(markdown.startsWith("# PkgGuard report")).toBe(true);
    expect(markdown).toContain("Generated: 2026-12-30T09:15:30Z");
    expect(markdown).toContain("npm install react@19.2.0");
  });

  it("uses the chosen package manager in the report", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    stubClipboard(writeText);
    render(<ExportActions result={data} manager="yarn" now={now} />);
    fireEvent.click(screen.getByRole("button", { name: "Copy Markdown" }));
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    expect(writeText.mock.calls[0][0]).toContain("yarn add react@19.2.0");
  });

  it("reports a failed copy", async () => {
    stubClipboard(vi.fn().mockRejectedValue(new Error("denied")));
    render(<ExportActions result={data} now={now} />);
    fireEvent.click(screen.getByRole("button", { name: "Copy Markdown" }));
    await waitFor(() => expect(screen.getByText("Could not copy. Use Download .md instead.")).toBeTruthy());
  });

  it("downloads the report as a dated .md file", async () => {
    const createObjectURL = vi.fn<(blob: Blob) => string>(() => "blob:pkgguard-report");
    const revokeObjectURL = vi.fn();
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL, revokeObjectURL }));
    const clicked: { download: string; href: string }[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push({ download: this.download, href: this.href });
    });
    render(<ExportActions result={data} now={now} />);
    fireEvent.click(screen.getByRole("button", { name: "Download .md" }));
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    const blob = createObjectURL.mock.calls[0][0] as unknown as Blob;
    expect(blob.type).toBe("text/markdown;charset=utf-8");
    expect(await blob.text()).toContain("# PkgGuard report");
    expect(clicked).toEqual([{ download: "pkgguard-report-2026-12-30.md", href: "blob:pkgguard-report" }]);
    expect(screen.getByText("Downloaded pkgguard-report-2026-12-30.md.")).toBeTruthy();
    expect(document.querySelector("a[download]")).toBeNull();
  });
});
