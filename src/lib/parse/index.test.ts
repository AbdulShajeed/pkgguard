import { describe, expect, it } from "vitest";
import { dedupePackages, detectInputKind, groupByEcosystem, parseInput } from "./index";
import type { ParsedPackage } from "./types";

describe("detectInputKind", () => {
  it.each([
    ["npm install react", "npm-command"],
    ["pnpm add zod && yarn add dayjs", "npm-command"],
    ["pip install requests", "python-command"],
    ["uv add httpx", "python-command"],
    ['{ "dependencies": { "react": "^19.0.0" } }', "package-json"],
    ['```json\n{ "devDependencies": { "vitest": "5.1.2" } }\n```', "package-json"],
    ["requests==2.32.3\nflask>=3\n", "requirements"],
    ["hello there, how are you?", "unknown"],
    ["", "unknown"],
  ])("detects %j as %s", (input, kind) => {
    expect(detectInputKind(input)).toBe(kind);
  });
});

describe("parseInput", () => {
  it("parses a chained npm command and merges duplicates", () => {
    const result = parseInput("npm install react react-dom && npm i -D react@18.3.1 typescript");
    expect(result.kind).toBe("npm-command");
    expect(result.packages.map((p) => [p.name, p.specifier, p.specifierKind, p.occurrences])).toEqual([
      ["react", "18.3.1", "pinned", 2],
      ["react-dom", null, "unpinned", 1],
      ["typescript", null, "unpinned", 1],
    ]);
    expect(result.duplicatesRemoved).toBe(1);
    expect(result.packages[0].sources).toEqual(["react", "react@18.3.1"]);
  });

  it("treats npm names that differ only by case as the same package", () => {
    const result = parseInput("npm i Lodash lodash");
    expect(result.packages).toHaveLength(1);
    expect(result.duplicatesRemoved).toBe(1);
  });

  it("merges PyPI names normalized per PEP 503 and unions extras", () => {
    const result = parseInput("pip install Typing_Extensions 'typing.extensions[tests]' requests");
    expect(result.kind).toBe("python-command");
    expect(result.packages.map((p) => p.name)).toEqual(["Typing_Extensions", "requests"]);
    expect(result.packages[0].extras).toEqual(["tests"]);
    expect(result.duplicatesRemoved).toBe(1);
  });

  it("parses a package.json", () => {
    const result = parseInput('{ "dependencies": { "next": "16.4.6" }, "devDependencies": { "next": "^16.0.0" } }');
    expect(result.kind).toBe("package-json");
    expect(result.packages).toHaveLength(1);
    expect(result.packages[0].specifierKind).toBe("pinned");
  });

  it("parses a requirements.txt with markers and comments", () => {
    const result = parseInput("# prod\nrequests==2.32.3\ntomli>=2; python_version < '3.11'\nrequests\n");
    expect(result.kind).toBe("requirements");
    expect(result.packages.map((p) => [p.name, p.specifierKind, p.occurrences])).toEqual([
      ["requests", "pinned", 2],
      ["tomli", "range", 1],
    ]);
  });

  it("notes conflicting specifiers of the same kind", () => {
    const result = parseInput("pip install django==4.2 django==5.0");
    expect(result.packages).toHaveLength(1);
    expect(result.packages[0].specifier).toBe("==4.2");
    expect(result.packages[0].notes).toContain("Also requested as `django==5.0`.");
  });

  it("explains unrecognized and empty input", () => {
    expect(parseInput("just some prose").warnings[0]).toMatch(/Could not tell/);
    expect(parseInput("   ").warnings[0]).toMatch(/^Paste an install command/);
    expect(parseInput("").kind).toBe("unknown");
  });

  it("groups packages by ecosystem", () => {
    const npm = parseInput("npm i react").packages;
    const py = parseInput("pip install requests").packages;
    const grouped = groupByEcosystem([...npm, ...py]);
    expect(grouped.npm.map((p) => p.name)).toEqual(["react"]);
    expect(grouped.pypi.map((p) => p.name)).toEqual(["requests"]);
  });
});

describe("dedupePackages", () => {
  it("returns an empty list unchanged", () => {
    expect(dedupePackages([] as ParsedPackage[])).toEqual({ packages: [], removed: 0 });
  });
});
