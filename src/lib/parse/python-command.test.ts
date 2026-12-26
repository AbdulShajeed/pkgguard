import { describe, expect, it } from "vitest";
import { looksLikePythonCommand, parsePythonCommands, parsePythonRequirement } from "./python-command";
import { classifyPythonSpecifier, normalizePypiName } from "./types";

const names = (input: string) => parsePythonCommands(input).packages.map((p) => p.name);

describe("classifyPythonSpecifier", () => {
  it.each([
    [null, "unpinned"],
    ["", "unpinned"],
    ["==2.32.3", "pinned"],
    ["===1.0", "pinned"],
    ["==1.0rc1", "pinned"],
    ["==1.2.*", "range"],
    [">=1.0", "range"],
    [">=1.0,<2.0", "range"],
    ["~=1.4.2", "range"],
    ["!=1.3", "range"],
    ["(>=1.0)", "range"],
  ])("classifies %j as %s", (spec, kind) => {
    expect(classifyPythonSpecifier(spec)).toBe(kind);
  });

  it("normalizes PyPI names per PEP 503", () => {
    expect(normalizePypiName("Foo_Bar.baz")).toBe("foo-bar-baz");
    expect(normalizePypiName("typing__extensions")).toBe("typing-extensions");
  });
});

describe("parsePythonRequirement", () => {
  it("reads name, extras, specifier, and marker", () => {
    expect(parsePythonRequirement('requests[socks,security]>=2.0,<3; python_version >= "3.8"')).toEqual({
      name: "requests",
      extras: ["socks", "security"],
      specifier: ">=2.0,<3",
      marker: 'python_version >= "3.8"',
      url: null,
    });
  });

  it("reads direct references", () => {
    expect(parsePythonRequirement("pkg @ https://example.com/pkg-1.0.whl")?.url).toBe(
      "https://example.com/pkg-1.0.whl",
    );
  });

  it("rejects text that is not a requirement", () => {
    expect(parsePythonRequirement("!!nope")).toBeNull();
    expect(parsePythonRequirement("pkg something")).toBeNull();
  });
});

describe("parsePythonCommands", () => {
  it("reads pip install packages and specifiers", () => {
    const result = parsePythonCommands("pip install requests==2.32.3 flask 'django>=4.2,<5' rich");
    expect(result.kind).toBe("python-command");
    expect(result.packages.map((p) => [p.name, p.specifier, p.specifierKind])).toEqual([
      ["requests", "==2.32.3", "pinned"],
      ["flask", null, "unpinned"],
      ["django", ">=4.2,<5", "range"],
      ["rich", null, "unpinned"],
    ]);
  });

  it("keeps extras", () => {
    const pkg = parsePythonCommands("pip install 'uvicorn[standard]==0.30.0'").packages[0];
    expect(pkg.name).toBe("uvicorn");
    expect(pkg.extras).toEqual(["standard"]);
    expect(pkg.specifierKind).toBe("pinned");
  });

  it("supports pip3, python -m pip, uv pip install, and uv add", () => {
    expect(names("pip3 install httpx")).toEqual(["httpx"]);
    expect(names("python -m pip install httpx")).toEqual(["httpx"]);
    expect(names("python3.12 -m pip install httpx")).toEqual(["httpx"]);
    expect(names("uv pip install httpx")).toEqual(["httpx"]);
    expect(names("uv add httpx pydantic")).toEqual(["httpx", "pydantic"]);
  });

  it("skips options and their values", () => {
    expect(names("pip install --index-url https://pypi.org/simple --upgrade numpy")).toEqual(["numpy"]);
    expect(names("pip install -i https://pypi.org/simple -U numpy")).toEqual(["numpy"]);
    expect(names("uv add --group dev pytest")).toEqual(["pytest"]);
  });

  it("warns about requirement and constraint files", () => {
    const result = parsePythonCommands("pip install -r requirements.txt -c constraints.txt");
    expect(result.packages).toEqual([]);
    expect(result.warnings[0]).toContain("requirements.txt");
    expect(result.warnings[1]).toContain("constraints.txt");
    expect(parsePythonCommands("pip install -rrequirements-dev.txt").warnings[0]).toContain(
      "requirements-dev.txt",
    );
  });

  it("notes editable installs and skips local paths", () => {
    const editable = parsePythonCommands("pip install -e 'mypkg[dev]'");
    expect(editable.packages[0].notes).toContain("Editable install.");
    expect(editable.packages[0].extras).toEqual(["dev"]);

    const local = parsePythonCommands("pip install -e . ./libs/tool");
    expect(local.packages).toEqual([]);
    expect(local.warnings[0]).toContain("Editable install of local path");
    expect(local.warnings[1]).toContain("local path");
  });

  it("keeps VCS and URL installs with a note", () => {
    const result = parsePythonCommands("pip install git+https://github.com/user/repo.git");
    expect(result.packages[0].specifierKind).toBe("url");
    expect(result.packages[0].notes[0]).toMatch(/URL or VCS/);
  });

  it("records environment markers", () => {
    const pkg = parsePythonCommands(`pip install "tomli>=2; python_version < '3.11'"`).packages[0];
    expect(pkg.name).toBe("tomli");
    expect(pkg.specifier).toBe(">=2");
    expect(pkg.notes[0]).toContain("python_version < '3.11'");
  });

  it("handles chained commands and prompts", () => {
    expect(names("$ pip install a && python -m pip install b; uv add c")).toEqual(["a", "b", "c"]);
  });

  it("ignores commands that are not installs", () => {
    expect(looksLikePythonCommand("pip freeze")).toBe(false);
    expect(looksLikePythonCommand("uv sync")).toBe(false);
    expect(looksLikePythonCommand("npm install react")).toBe(false);
    expect(looksLikePythonCommand("pip install requests")).toBe(true);
    const result = parsePythonCommands("pip list");
    expect(result.kind).toBe("unknown");
    expect(result.warnings).toEqual(["No pip or uv install command was found."]);
  });
});
