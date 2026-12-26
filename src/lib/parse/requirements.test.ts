import { describe, expect, it } from "vitest";
import { looksLikeRequirements, parseRequirements } from "./requirements";

describe("parseRequirements", () => {
  it("reads names, extras, and specifiers", () => {
    const result = parseRequirements("requests==2.32.3\nuvicorn[standard]>=0.30\nflask\n");
    expect(result.kind).toBe("requirements");
    expect(result.packages.map((p) => [p.name, p.specifier, p.specifierKind, p.extras])).toEqual([
      ["requests", "==2.32.3", "pinned", []],
      ["uvicorn", ">=0.30", "range", ["standard"]],
      ["flask", null, "unpinned", []],
    ]);
  });

  it("ignores comments and blank lines, including inline comments", () => {
    const result = parseRequirements("# base deps\n\nrequests==2.32.3  # pinned\n   # indented comment\n");
    expect(result.packages.map((p) => p.name)).toEqual(["requests"]);
  });

  it("keeps environment markers as notes", () => {
    const pkg = parseRequirements('tomli>=2.0.1; python_version < "3.11"').packages[0];
    expect(pkg.name).toBe("tomli");
    expect(pkg.specifier).toBe(">=2.0.1");
    expect(pkg.notes[0]).toContain('python_version < "3.11"');
  });

  it("joins backslash continuations", () => {
    const result = parseRequirements("django>=4.2," + "\\" + "\n  <5.0\n");
    expect(result.packages).toHaveLength(1);
    expect(result.packages[0].name).toBe("django");
    expect(result.packages[0].specifier?.replace(/\s+/g, "")).toBe(">=4.2,<5.0");
    expect(result.packages[0].specifierKind).toBe("range");
  });

  it("warns about included requirement and constraint files", () => {
    const result = parseRequirements("-r base.txt\n--constraint constraints.txt\n-cdev.txt\nrequests\n");
    expect(result.packages.map((p) => p.name)).toEqual(["requests"]);
    expect(result.warnings).toHaveLength(3);
    expect(result.warnings[0]).toContain("base.txt");
    expect(result.warnings[1]).toContain("constraint");
    expect(result.warnings[2]).toContain("dev.txt");
  });

  it("notes editable installs and skips local paths", () => {
    const result = parseRequirements("-e git+https://github.com/user/repo.git#egg=repo\n-e .\nmypkg @ file:///tmp/mypkg\n");
    expect(result.packages.map((p) => [p.name, p.specifierKind])).toEqual([
      ["repo", "url"],
      ["mypkg", "url"],
    ]);
    expect(result.packages[0].notes).toContain("Editable install.");
    expect(result.warnings[0]).toContain("local path");
  });

  it("skips global index options and per-requirement hashes", () => {
    const result = parseRequirements(
      "--index-url https://pypi.org/simple\n--extra-index-url https://example.com/simple\nrequests==2.32.3 --hash=sha256:abc\n",
    );
    expect(result.packages.map((p) => [p.name, p.specifier])).toEqual([["requests", "==2.32.3"]]);
    expect(result.warnings).toEqual([]);
  });

  it("warns about invalid lines", () => {
    const result = parseRequirements("requests==2.32.3\n???\n--unknown-option\n");
    expect(result.packages).toHaveLength(1);
    expect(result.warnings).toHaveLength(2);
    expect(result.warnings[0]).toContain("Line 2");
  });

  it("reports an empty file", () => {
    expect(parseRequirements("# nothing\n").warnings).toEqual(["No requirements were found."]);
  });

  it("detects requirements-style text", () => {
    expect(looksLikeRequirements("requests==2.32.3\nflask>=3\n# comment")).toBe(true);
    expect(looksLikeRequirements("pip install requests")).toBe(false);
    expect(looksLikeRequirements("npm install react")).toBe(false);
    expect(looksLikeRequirements("")).toBe(false);
  });
});
