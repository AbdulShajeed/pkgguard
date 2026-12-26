import { describe, expect, it } from "vitest";
import { looksLikePackageJson, parsePackageJson, stripCodeFence } from "./package-json";

describe("parsePackageJson", () => {
  it("reads all four dependency sections", () => {
    const result = parsePackageJson(
      JSON.stringify({
        name: "demo",
        dependencies: { react: "^19.0.0" },
        devDependencies: { vitest: "5.1.2" },
        peerDependencies: { typescript: ">=5" },
        optionalDependencies: { fsevents: "~2.3.3" },
      }),
    );
    expect(result.kind).toBe("package-json");
    expect(result.packages.map((p) => [p.name, p.section, p.specifier, p.specifierKind])).toEqual([
      ["react", "dependencies", "^19.0.0", "range"],
      ["vitest", "devDependencies", "5.1.2", "pinned"],
      ["typescript", "peerDependencies", ">=5", "range"],
      ["fsevents", "optionalDependencies", "~2.3.3", "range"],
    ]);
    expect(result.warnings).toEqual([]);
  });

  it("classifies tags, wildcards, aliases, workspace links, and git sources", () => {
    const result = parsePackageJson(
      JSON.stringify({
        dependencies: {
          a: "latest",
          b: "*",
          c: "npm:real-b@1.0.0",
          d: "workspace:*",
          e: "github:user/repo",
          f: "",
        },
      }),
    );
    expect(result.packages.map((p) => p.specifierKind)).toEqual([
      "tag",
      "unpinned",
      "alias",
      "path",
      "url",
      "unpinned",
    ]);
    expect(result.packages[2].notes).toContain("Alias for `real-b@1.0.0`.");
    expect(result.packages[5].specifier).toBeNull();
  });

  it("keeps scoped package names", () => {
    const result = parsePackageJson('{ "dependencies": { "@types/node": "^24.0.0" } }');
    expect(result.packages[0].name).toBe("@types/node");
  });

  it("accepts a fenced code block", () => {
    const fenced = '```json\n{ "dependencies": { "zod": "^4.6.7" } }\n```';
    expect(stripCodeFence(fenced)).toBe('{ "dependencies": { "zod": "^4.6.7" } }');
    expect(parsePackageJson(fenced).packages.map((p) => p.name)).toEqual(["zod"]);
  });

  it("warns when a version is not a string", () => {
    const result = parsePackageJson('{ "dependencies": { "bad": 1, "good": "1.0.0" } }');
    expect(result.packages.map((p) => p.name)).toEqual(["good"]);
    expect(result.warnings[0]).toContain("bad");
  });

  it("reports invalid JSON", () => {
    const result = parsePackageJson('{ "dependencies": { ');
    expect(result.packages).toEqual([]);
    expect(result.warnings[0]).toMatch(/^Could not parse package.json/);
  });

  it("reports a manifest without dependencies", () => {
    expect(parsePackageJson('{ "name": "empty" }').warnings).toEqual([
      "No dependencies were found in package.json.",
    ]);
  });

  it("rejects dependency fields that are not objects", () => {
    const result = parsePackageJson('{ "dependencies": ["react"] }');
    expect(result.packages).toEqual([]);
    expect(result.warnings[0]).toContain("must be a JSON object");
  });

  it("detects JSON-looking input", () => {
    expect(looksLikePackageJson('  { "a": 1 }')).toBe(true);
    expect(looksLikePackageJson("npm install react")).toBe(false);
  });
});
