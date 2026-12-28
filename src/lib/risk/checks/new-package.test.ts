import { describe, expect, it } from "vitest";
import { errorMetadata, missingMetadata, type PackageMetadata } from "../../registry/types";
import { checkNewlyPublished, DEFAULT_NEW_PACKAGE_THRESHOLDS } from "./new-package";

function found(ageDays: number | null, overrides: Partial<PackageMetadata> = {}): PackageMetadata {
  return {
    ...missingMetadata("npm", "fresh-helper"),
    status: "found",
    latestVersion: "0.0.1",
    ageDays,
    firstPublishedAt: ageDays === null ? null : "2026-12-20T00:00:00.000Z",
    releaseCount: 1,
    ...overrides,
  };
}

describe("checkNewlyPublished", () => {
  it("uses 7 and 30 day defaults", () => {
    expect(DEFAULT_NEW_PACKAGE_THRESHOLDS).toEqual({ highUnderDays: 7, mediumUnderDays: 30 });
  });

  it("flags a package younger than 7 days as high", () => {
    const findings = checkNewlyPublished(found(2));
    expect(findings).toHaveLength(1);
    expect(findings[0].check).toBe("newly-published");
    expect(findings[0].severity).toBe("high");
    expect(findings[0].message).toContain("2 days ago");
  });

  it("describes a package published today", () => {
    expect(checkNewlyPublished(found(0))[0].message).toContain("today");
    expect(checkNewlyPublished(found(1))[0].message).toContain("1 day ago");
  });

  it("flags a package between 7 and 30 days old as medium", () => {
    expect(checkNewlyPublished(found(7))[0].severity).toBe("medium");
    expect(checkNewlyPublished(found(29))[0].severity).toBe("medium");
  });

  it("does not flag a package that is 30 days old or older", () => {
    expect(checkNewlyPublished(found(30))).toEqual([]);
    expect(checkNewlyPublished(found(400))).toEqual([]);
  });

  it("respects custom thresholds", () => {
    expect(checkNewlyPublished(found(10), { highUnderDays: 14 })[0].severity).toBe("high");
    expect(checkNewlyPublished(found(40), { mediumUnderDays: 60 })[0].severity).toBe("medium");
    expect(checkNewlyPublished(found(3), { highUnderDays: 0, mediumUnderDays: 2 })).toEqual([]);
  });

  it("keeps the medium threshold at least as large as the high threshold", () => {
    // mediumUnderDays below highUnderDays is raised, so a 5-day-old package is still high.
    expect(checkNewlyPublished(found(5), { highUnderDays: 7, mediumUnderDays: 3 })[0].severity).toBe("high");
  });

  it("skips missing packages, lookup errors, and unknown ages", () => {
    expect(checkNewlyPublished(missingMetadata("npm", "ghost-pkg"))).toEqual([]);
    expect(checkNewlyPublished(errorMetadata("pypi", "requests", "network", "offline"))).toEqual([]);
    expect(checkNewlyPublished(found(null))).toEqual([]);
    expect(checkNewlyPublished(null)).toEqual([]);
  });
});
