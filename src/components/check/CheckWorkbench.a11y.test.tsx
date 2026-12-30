// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AnalyzeResult } from "@/lib/risk/analyze";
import type { PackageRisk } from "@/lib/risk/types";
import { announcementFor, CheckWorkbench } from "./CheckWorkbench";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function pkg(name: string, level: PackageRisk["level"], score: number): PackageRisk {
  return {
    ecosystem: "npm",
    name,
    normalizedName: name,
    specifier: null,
    specifierKind: "unpinned",
    lookupStatus: level === "critical" ? "missing" : "found",
    metadata: null,
    findings:
      level === "critical"
        ? [{ check: "missing-package", severity: "critical", title: "Package not found", message: "Not registered." }]
        : [],
    score,
    level,
  };
}

function result(packages: PackageRisk[]): AnalyzeResult {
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
      highestLevel: byLevel.critical ? "critical" : "low",
      highestScore: Math.max(0, ...packages.map((p) => p.score)),
      findings: packages.reduce((sum, p) => sum + p.findings.length, 0),
    },
    lookupStats: null,
  };
}

function stubAnalyze(body: unknown, status = 200) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })),
  );
}

async function runCheck(text = "npm install react pkgguard-made-up-name") {
  fireEvent.change(screen.getByLabelText("Paste an install command or manifest"), { target: { value: text } });
  fireEvent.click(screen.getByRole("button", { name: "Check packages" }));
}

describe("/check accessibility", () => {
  it("labels the paste box and describes it with the detection hint", () => {
    render(<CheckWorkbench />);
    const box = screen.getByLabelText("Paste an install command or manifest");
    expect(box.tagName).toBe("TEXTAREA");
    const hintId = box.getAttribute("aria-describedby");
    expect(hintId).toBeTruthy();
    expect(document.getElementById(hintId as string)?.textContent).toContain("Accepts npm");
  });

  it("has an empty polite live region before the first check", () => {
    render(<CheckWorkbench />);
    const announcer = screen.getByTestId("results-announcer");
    expect(announcer.getAttribute("aria-live")).toBe("polite");
    expect(announcer.textContent).toBe("");
  });

  it("labels the filters and sort control, announces counts, and moves focus to the results", async () => {
    stubAnalyze(result([pkg("react", "low", 0), pkg("pkgguard-made-up-name", "critical", 80)]));
    render(<CheckWorkbench />);
    await runCheck();

    const heading = await screen.findByRole("heading", { name: "Results" });
    await waitFor(() => expect(document.activeElement).toBe(heading));
    expect(heading.getAttribute("tabindex")).toBe("-1");

    expect(screen.getByRole("group", { name: "Filter by risk level" })).toBeTruthy();
    expect(screen.getByLabelText("Sort by")).toBeTruthy();

    const announcer = screen.getByTestId("results-announcer");
    expect(announcer.textContent).toBe(
      "Check finished. 2 packages checked, 1 finding. Overall risk critical. By level: 1 critical, 1 low.",
    );
  });

  it("moves focus to the summary when the check finds no packages", async () => {
    stubAnalyze(result([]));
    render(<CheckWorkbench />);
    await runCheck("hello there");
    const summary = await screen.findByRole("heading", { name: "Summary" });
    await waitFor(() => expect(document.activeElement).toBe(summary));
    expect(screen.getByTestId("results-announcer").textContent).toBe(
      "Check finished. No packages were found in the input.",
    );
  });

  it("announces a failed check", async () => {
    stubAnalyze({ error: "Input is too long." }, 413);
    render(<CheckWorkbench />);
    await runCheck();
    await waitFor(() =>
      expect(screen.getByTestId("results-announcer").textContent).toBe(
        "The check could not be completed. Input is too long.",
      ),
    );
  });

  it("shows a distinct shape icon next to every severity label", async () => {
    stubAnalyze(result([pkg("react", "low", 0), pkg("pkgguard-made-up-name", "critical", 80)]));
    render(<CheckWorkbench />);
    await runCheck();
    await screen.findByRole("heading", { name: "Results" });
    const icons = [...document.querySelectorAll("[data-severity-icon]")];
    expect(icons.length).toBeGreaterThan(0);
    for (const icon of icons) expect(icon.getAttribute("aria-hidden")).toBe("true");
    const shapes = new Set(icons.map((icon) => `${icon.getAttribute("data-severity-icon")}:${icon.innerHTML}`));
    const byLevel = new Map<string, Set<string>>();
    for (const entry of shapes) {
      const [level, shape] = [entry.slice(0, entry.indexOf(":")), entry.slice(entry.indexOf(":") + 1)];
      byLevel.set(level, (byLevel.get(level) ?? new Set()).add(shape));
    }
    expect(byLevel.has("critical")).toBe(true);
    expect(byLevel.has("low")).toBe(true);
    const criticalShape = [...(byLevel.get("critical") ?? [])][0];
    const lowShape = [...(byLevel.get("low") ?? [])][0];
    expect(criticalShape).not.toBe(lowShape);
  });

  it("links each finding to its /rules entry", async () => {
    stubAnalyze(result([pkg("pkgguard-made-up-name", "critical", 80)]));
    render(<CheckWorkbench />);
    await runCheck();
    const link = await screen.findByRole("link", { name: /About this check/ });
    expect(link.getAttribute("href")).toBe("/rules#missing-package");
  });
});

describe("announcementFor", () => {
  it("describes loading and cancelled states", () => {
    expect(announcementFor("loading", null, null)).toBe("Checking packages.");
    expect(announcementFor("cancelled", null, null)).toBe("Check cancelled.");
    expect(announcementFor("idle", null, null)).toBe("");
  });

  it("uses the singular for one package", () => {
    expect(announcementFor("success", result([pkg("react", "low", 0)]), null)).toBe(
      "Check finished. 1 package checked, 0 findings. Overall risk low. By level: 1 low.",
    );
  });
});
