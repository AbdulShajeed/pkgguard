import { describe, expect, it } from "vitest";
import { looksLikeNpmCommand, parseNpmCommands, splitShellCommands, tokenize } from "./npm-command";
import { classifyNpmSpecifier } from "./types";

const names = (input: string) => parseNpmCommands(input).packages.map((p) => p.name);

describe("classifyNpmSpecifier", () => {
  it.each([
    [null, "unpinned"],
    ["", "unpinned"],
    ["*", "unpinned"],
    ["latest", "tag"],
    ["next", "tag"],
    ["1.2.3", "pinned"],
    ["v1.2.3", "pinned"],
    ["1.2.3-beta.1", "pinned"],
    ["^1.2.3", "range"],
    ["~1.2", "range"],
    [">=1.0.0 <2.0.0", "range"],
    ["1.x", "range"],
    ["1.2", "range"],
    ["1 || 2", "range"],
    ["github:user/repo", "url"],
    ["https://example.com/pkg.tgz", "url"],
    ["file:../local", "url"],
    ["npm:other-pkg@1.0.0", "alias"],
    ["workspace:*", "path"],
  ])("classifies %j as %s", (spec, kind) => {
    expect(classifyNpmSpecifier(spec)).toBe(kind);
  });
});

describe("shell helpers", () => {
  it("splits chained commands but not separators inside quotes", () => {
    expect(splitShellCommands('npm i a && pnpm add b; yarn add "c;d" || echo done')).toEqual([
      "npm i a",
      "pnpm add b",
      'yarn add "c;d"',
      "echo done",
    ]);
  });

  it("joins backslash line continuations", () => {
    expect(splitShellCommands("npm install \\\n  react")).toEqual(["npm install    react"]);
  });

  it("tokenizes quoted arguments", () => {
    expect(tokenize(`npm install "@scope/pkg@^1.0.0" 'left-pad'`)).toEqual([
      "npm",
      "install",
      "@scope/pkg@^1.0.0",
      "left-pad",
    ]);
  });
});

describe("parseNpmCommands", () => {
  it("reads plain npm install packages", () => {
    const result = parseNpmCommands("npm install react react-dom");
    expect(result.kind).toBe("npm-command");
    expect(result.packages.map((p) => [p.name, p.specifier, p.specifierKind])).toEqual([
      ["react", null, "unpinned"],
      ["react-dom", null, "unpinned"],
    ]);
    expect(result.packages.every((p) => p.section === "dependencies")).toBe(true);
  });

  it("handles scoped packages with and without versions", () => {
    const result = parseNpmCommands("npm i @tanstack/react-query @types/node@22.10.0 @scope/pkg@^1.2.0");
    expect(result.packages.map((p) => [p.name, p.specifier, p.specifierKind])).toEqual([
      ["@tanstack/react-query", null, "unpinned"],
      ["@types/node", "22.10.0", "pinned"],
      ["@scope/pkg", "^1.2.0", "range"],
    ]);
  });

  it("records dev, optional, and peer flags", () => {
    expect(parseNpmCommands("npm install -D vitest").packages[0].section).toBe("devDependencies");
    expect(parseNpmCommands("npm install --save-dev typescript").packages[0].section).toBe("devDependencies");
    expect(parseNpmCommands("pnpm add -O fsevents").packages[0].section).toBe("optionalDependencies");
    expect(parseNpmCommands("npm i --save-peer react").packages[0].section).toBe("peerDependencies");
  });

  it("skips flags that take a value", () => {
    expect(names("npm install --registry https://registry.npmjs.org lodash")).toEqual(["lodash"]);
    expect(names("npm install --tag=next some-lib")).toEqual(["some-lib"]);
    expect(names("pnpm --filter web add zod")).toEqual(["zod"]);
  });

  it("notes global installs", () => {
    const pkg = parseNpmCommands("npm install -g typescript").packages[0];
    expect(pkg.notes).toContain("Installed globally.");
  });

  it("supports pnpm and yarn verbs", () => {
    expect(names("pnpm add zustand")).toEqual(["zustand"]);
    expect(names("pnpm i axios")).toEqual(["axios"]);
    expect(names("yarn add dayjs")).toEqual(["dayjs"]);
    expect(names("yarn add -D prettier")).toEqual(["prettier"]);
  });

  it("ignores prompts, sudo, env assignments, and runners", () => {
    expect(names("$ npm install chalk")).toEqual(["chalk"]);
    expect(names("sudo npm i -g serve")).toEqual(["serve"]);
    expect(names("NODE_ENV=development npm install")).toEqual([]);
    expect(names("npx pnpm add clsx")).toEqual(["clsx"]);
  });

  it("collects packages across chained commands and skips other commands", () => {
    const result = parseNpmCommands("git clone repo && cd repo && npm install && npm i left-pad; yarn add nanoid");
    expect(result.packages.map((p) => p.name)).toEqual(["left-pad", "nanoid"]);
    expect(result.warnings.some((w) => w.includes("installs from the manifest"))).toBe(true);
  });

  it("keeps URL and git installs with a note", () => {
    const pkg = parseNpmCommands("npm install github:user/repo").packages[0];
    expect(pkg.specifierKind).toBe("url");
    expect(pkg.notes[0]).toMatch(/URL or git/);
  });

  it("describes npm aliases", () => {
    const pkg = parseNpmCommands("npm i my-react@npm:react@18.3.1").packages[0];
    expect(pkg.name).toBe("my-react");
    expect(pkg.specifierKind).toBe("alias");
    expect(pkg.notes).toContain("Alias for `react@18.3.1`.");
  });

  it("warns about invalid names and local paths", () => {
    const result = parseNpmCommands("npm install ./local ../other bad!name ok-pkg");
    expect(result.packages.map((p) => p.name)).toEqual(["ok-pkg"]);
    expect(result.warnings).toHaveLength(3);
  });

  it("does not treat non-install commands as installs", () => {
    expect(looksLikeNpmCommand("npm run build")).toBe(false);
    expect(looksLikeNpmCommand("yarn install")).toBe(false);
    expect(looksLikeNpmCommand("pip install requests")).toBe(false);
    const result = parseNpmCommands("npm ci");
    expect(result.kind).toBe("unknown");
    expect(result.warnings).toEqual(["No npm, pnpm, or yarn install command was found."]);
  });

  it("detects install commands", () => {
    expect(looksLikeNpmCommand("npm install")).toBe(true);
    expect(looksLikeNpmCommand("echo hi && pnpm add zod")).toBe(true);
  });
});
