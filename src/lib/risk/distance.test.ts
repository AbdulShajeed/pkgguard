import { describe, expect, it } from "vitest";
import { damerauLevenshtein, normalizeForTyposquat, packageNameDistance } from "./distance";

describe("damerauLevenshtein", () => {
  it("returns 0 for equal strings", () => {
    expect(damerauLevenshtein("react", "react")).toBe(0);
    expect(damerauLevenshtein("", "")).toBe(0);
  });

  it("counts insertions, deletions, and substitutions", () => {
    expect(damerauLevenshtein("", "abc")).toBe(3);
    expect(damerauLevenshtein("abc", "")).toBe(3);
    expect(damerauLevenshtein("kitten", "sitting")).toBe(3);
    expect(damerauLevenshtein("express", "expres")).toBe(1);
  });

  it("counts an adjacent transposition as one edit", () => {
    expect(damerauLevenshtein("requests", "reqeusts")).toBe(1);
    expect(damerauLevenshtein("lodash", "lodahs")).toBe(1);
    expect(damerauLevenshtein("ab", "ba")).toBe(1);
  });

  it("is symmetric", () => {
    expect(damerauLevenshtein("axios", "axois")).toBe(damerauLevenshtein("axois", "axios"));
  });
});

describe("normalizeForTyposquat", () => {
  it("lowercases names", () => {
    expect(normalizeForTyposquat("npm", "React").compact).toBe("react");
  });

  it("treats separators as equivalent", () => {
    const dashed = normalizeForTyposquat("npm", "react-dom");
    const underscored = normalizeForTyposquat("npm", "react_dom");
    const dotted = normalizeForTyposquat("pypi", "typing.extensions");
    expect(dashed.canonical).toBe("react-dom");
    expect(underscored.compact).toBe(dashed.compact);
    expect(dotted.canonical).toBe("typing-extensions");
    expect(dotted.compact).toBe("typingextensions");
  });

  it("separates an npm scope from the package name", () => {
    expect(normalizeForTyposquat("npm", "@types/react")).toEqual({
      canonical: "react",
      compact: "react",
      scope: "types",
    });
    expect(normalizeForTyposquat("npm", "@Types/React-Dom").scope).toBe("types");
  });

  it("does not treat a PyPI name as scoped", () => {
    expect(normalizeForTyposquat("pypi", "requests").scope).toBeNull();
  });
});

describe("packageNameDistance", () => {
  it("is 0 when names differ only by separators or case", () => {
    expect(packageNameDistance("npm", "React_Dom", "react-dom")).toBe(0);
    expect(packageNameDistance("pypi", "typing_extensions", "typing-extensions")).toBe(0);
  });

  it("compares the unscoped part of scoped npm names", () => {
    expect(packageNameDistance("npm", "@types/reqeusts", "requests")).toBe(1);
  });

  it("measures a one-character typo", () => {
    expect(packageNameDistance("npm", "expres", "express")).toBe(1);
    expect(packageNameDistance("pypi", "reqests", "requests")).toBe(1);
  });
});
