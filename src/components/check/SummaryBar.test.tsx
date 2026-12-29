// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { AnalyzeResult } from "@/lib/risk/analyze";
import { SummaryBar } from "./SummaryBar";

afterEach(cleanup);

function result(overrides: Partial<AnalyzeResult> = {}): AnalyzeResult {
  return {
    kind: "requirements",
    warnings: [],
    duplicatesRemoved: 0,
    packages: [],
    summary: {
      packages: 4,
      byLevel: { low: 1, medium: 1, high: 1, critical: 1 },
      highestLevel: "critical",
      highestScore: 80,
      findings: 5,
    },
    lookupStats: null,
    ...overrides,
  };
}

describe("SummaryBar", () => {
  it("shows the detected input kind, package count and findings", () => {
    render(<SummaryBar result={result()} />);
    expect(screen.getByRole("heading", { name: "Summary" })).toBeTruthy();
    expect(screen.getByText(/Read as requirements\.txt\./)).toBeTruthy();
    expect(screen.getByText("4 packages")).toBeTruthy();
    expect(screen.getByText(/5 findings/)).toBeTruthy();
  });

  it("shows the count at each risk level", () => {
    render(
      <SummaryBar
        result={result({
          summary: {
            packages: 6,
            byLevel: { low: 3, medium: 2, high: 0, critical: 1 },
            highestLevel: "critical",
            highestScore: 90,
            findings: 3,
          },
        })}
      />,
    );
    const value = (label: string) => {
      const term = screen.getByText(label, { selector: "dt" });
      return within(term.parentElement as HTMLElement).getByRole("definition").textContent;
    };
    expect(value("Critical")).toBe("1");
    expect(value("High")).toBe("0");
    expect(value("Medium")).toBe("2");
    expect(value("Low")).toBe("3");
  });

  it("shows the overall level", () => {
    render(<SummaryBar result={result()} />);
    expect(screen.getByText("Overall")).toBeTruthy();
    expect(screen.getByText(/Overall risk/)).toBeTruthy();
  });

  it("mentions merged duplicates", () => {
    render(<SummaryBar result={result({ duplicatesRemoved: 2 })} />);
    expect(screen.getByText(/2 duplicate mentions merged/)).toBeTruthy();
  });

  it("uses the singular for one package", () => {
    render(
      <SummaryBar
        result={result({
          summary: { packages: 1, byLevel: { low: 1, medium: 0, high: 0, critical: 0 }, highestLevel: "low", highestScore: 0, findings: 0 },
        })}
      />,
    );
    expect(screen.getByText("1 package")).toBeTruthy();
  });
});
