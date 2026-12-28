import { describe, expect, it } from "vitest";
import { checkTyposquat, findTyposquatMatch } from "./typosquat";

describe("findTyposquatMatch", () => {
  it("skips exact matches of popular packages", () => {
    expect(findTyposquatMatch("npm", "react")).toBeNull();
    expect(findTyposquatMatch("npm", "React")).toBeNull();
    expect(findTyposquatMatch("pypi", "requests")).toBeNull();
    expect(findTyposquatMatch("pypi", "Typing_Extensions")).toBeNull();
    expect(findTyposquatMatch("npm", "@types/node")).toBeNull();
  });

  it("finds a one-edit typo of a popular package", () => {
    expect(findTyposquatMatch("pypi", "reqeusts")).toMatchObject({ popular: "requests", distance: 1 });
    expect(findTyposquatMatch("npm", "expres")).toMatchObject({ popular: "express", distance: 1 });
  });

  it("finds a separator-only variant", () => {
    expect(findTyposquatMatch("npm", "react_dom")).toMatchObject({
      popular: "react-dom",
      distance: 0,
      sameAfterNormalization: true,
    });
  });

  it("returns null for an unrelated name", () => {
    expect(findTyposquatMatch("npm", "my-company-internal-widget")).toBeNull();
    expect(findTyposquatMatch("pypi", "totally-unrelated-library-xyz")).toBeNull();
  });
});

describe("checkTyposquat", () => {
  it("returns no findings for popular packages", () => {
    expect(checkTyposquat("npm", "lodash")).toEqual([]);
    expect(checkTyposquat("pypi", "django")).toEqual([]);
  });

  it("flags a one-edit near-miss as high", () => {
    const findings = checkTyposquat("npm", "lodahs");
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ check: "typosquat", severity: "high", evidence: "lodash" });
    expect(findings[0].message).toContain("1 edit");
  });

  it("flags a separator variant as medium", () => {
    const findings = checkTyposquat("pypi", "python_dateutil");
    // python-dateutil is popular, and PEP 503 treats underscores as hyphens, so this is the popular package.
    expect(findings).toEqual([]);
    const npmVariant = checkTyposquat("npm", "react.dom");
    expect(npmVariant[0]).toMatchObject({ severity: "medium", title: "Looks like a popular package", evidence: "react-dom" });
  });

  it("flags a scoped name whose unscoped part matches a popular package", () => {
    const findings = checkTyposquat("npm", "@evil/lodash");
    expect(findings[0]).toMatchObject({ check: "typosquat", evidence: "lodash" });
  });

  it("allows distance 2 only for longer names", () => {
    // "beautifulsoup4" is long; two edits can still be a typosquat.
    const long = findTyposquatMatch("pypi", "beautifulsop4");
    expect(long?.popular).toBe("beautifulsoup4");
    expect(long && long.distance <= 2).toBe(true);
    // Short names: two edits away from "koa" should not match on distance 2 alone.
    const short = findTyposquatMatch("npm", "kzz");
    expect(short === null || short.distance <= 1).toBe(true);
  });

  it("does not flag unrelated packages", () => {
    expect(checkTyposquat("npm", "fieldsync-offline-store")).toEqual([]);
  });
});
