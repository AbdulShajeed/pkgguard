import { describe, expect, it } from "vitest";
import { highestLevel, levelForScore, scoreFindings, SEVERITY_POINTS } from "./score";
import type { RiskFinding, Severity } from "./types";

function finding(severity: Severity): RiskFinding {
  return { check: "low-signal", severity, title: severity, message: severity };
}

describe("levelForScore", () => {
  it("maps score bands to levels", () => {
    expect(levelForScore(0)).toBe("low");
    expect(levelForScore(19)).toBe("low");
    expect(levelForScore(20)).toBe("medium");
    expect(levelForScore(44)).toBe("medium");
    expect(levelForScore(45)).toBe("high");
    expect(levelForScore(74)).toBe("high");
    expect(levelForScore(75)).toBe("critical");
    expect(levelForScore(100)).toBe("critical");
  });
});

describe("scoreFindings", () => {
  it("scores a package with no findings as 0 and low", () => {
    expect(scoreFindings([])).toEqual({ score: 0, level: "low" });
  });

  it("adds the points for each severity", () => {
    expect(SEVERITY_POINTS).toEqual({ info: 0, low: 10, medium: 25, high: 50, critical: 80 });
    expect(scoreFindings([finding("low")])).toEqual({ score: 10, level: "low" });
    expect(scoreFindings([finding("medium")])).toEqual({ score: 25, level: "medium" });
    expect(scoreFindings([finding("high")])).toEqual({ score: 50, level: "high" });
    expect(scoreFindings([finding("critical")])).toEqual({ score: 80, level: "critical" });
  });

  it("ignores info findings", () => {
    expect(scoreFindings([finding("info"), finding("info")])).toEqual({ score: 0, level: "low" });
  });

  it("sums several findings", () => {
    expect(scoreFindings([finding("low"), finding("low"), finding("medium")])).toEqual({ score: 45, level: "high" });
  });

  it("caps the score at 100", () => {
    expect(scoreFindings([finding("critical"), finding("critical")]).score).toBe(100);
  });

  it("raises the level to match the most serious finding", () => {
    // A single high finding is 50 points, which is already high.
    expect(scoreFindings([finding("high")]).level).toBe("high");
    // Two low findings are 20 points, medium by score, and stay medium.
    expect(scoreFindings([finding("low"), finding("low")]).level).toBe("medium");
  });
});

describe("highestLevel", () => {
  it("returns the most serious level", () => {
    expect(highestLevel([])).toBe("low");
    expect(highestLevel(["low", "medium", "high"])).toBe("high");
    expect(highestLevel(["critical", "low"])).toBe("critical");
  });
});
