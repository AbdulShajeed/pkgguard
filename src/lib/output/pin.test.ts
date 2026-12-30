import { describe, expect, it } from "vitest";
import { parseInput } from "../parse";
import {
  generatePinnedCommand,
  managersForKind,
  markerFromNotes,
  shellQuote,
  type PinnablePackage,
} from "./pin";

function npmPkg(name: string, latestVersion: string | null, overrides: Partial<PinnablePackage> = {}): PinnablePackage {
  return {
    ecosystem: "npm",
    name,
    specifierKind: "unpinned",
    lookupStatus: latestVersion === null ? "missing" : "found",
    metadata: { latestVersion },
    ...overrides,
  };
}

function pypiPkg(name: string, latestVersion: string | null, overrides: Partial<PinnablePackage> = {}): PinnablePackage {
  return { ...npmPkg(name, latestVersion, overrides), ecosystem: "pypi" };
}

describe("generatePinnedCommand", () => {
  it("pins npm packages to the latest verified version", () => {
    const result = generatePinnedCommand([npmPkg("react", "19.2.0"), npmPkg("zod", "4.6.7")], "npm");
    expect(result.command).toBe("npm install react@19.2.0 zod@4.6.7");
    expect(result.included.map((item) => item.version)).toEqual(["19.2.0", "4.6.7"]);
    expect(result.skipped).toEqual([]);
  });

  it("writes pnpm and yarn commands", () => {
    const packages = [npmPkg("react", "19.2.0")];
    expect(generatePinnedCommand(packages, "pnpm").command).toBe("pnpm add react@19.2.0");
    expect(generatePinnedCommand(packages, "yarn").command).toBe("yarn add react@19.2.0");
  });

  it("keeps scoped npm names", () => {
    const result = generatePinnedCommand([npmPkg("@tanstack/react-query", "5.90.2")], "npm");
    expect(result.command).toBe("npm install @tanstack/react-query@5.90.2");
  });

  it("pins pip and uv packages with ==", () => {
    const packages = [pypiPkg("requests", "2.32.3")];
    expect(generatePinnedCommand(packages, "pip").command).toBe("pip install requests==2.32.3");
    expect(generatePinnedCommand(packages, "uv").command).toBe("uv pip install requests==2.32.3");
  });

  it("keeps Python extras and quotes the requirement", () => {
    const result = generatePinnedCommand([pypiPkg("requests", "2.32.3", { extras: ["socks"] })], "pip");
    expect(result.command).toBe("pip install 'requests[socks]==2.32.3'");
  });

  it("keeps an environment marker from the parser notes", () => {
    const result = generatePinnedCommand(
      [pypiPkg("tomli", "2.2.1", { notes: ['Only installed when `python_version < "3.11"`.'] })],
      "pip",
    );
    expect(result.command).toBe(`pip install 'tomli==2.2.1; python_version < "3.11"'`);
  });

  it("leaves missing packages out and adds a note", () => {
    const result = generatePinnedCommand([npmPkg("react", "19.2.0"), npmPkg("pkgguard-made-up-name", null)], "npm");
    expect(result.command).toBe("npm install react@19.2.0");
    expect(result.skipped).toHaveLength(1);
    expect(result.skipped[0]).toMatchObject({ name: "pkgguard-made-up-name", reason: "missing" });
    expect(result.notes[0]).toBe("1 package that does not exist on the registry was left out.");
  });

  it("leaves out packages whose lookup failed or that have no latest version", () => {
    const result = generatePinnedCommand(
      [
        npmPkg("left-pad", "1.3.0", { lookupStatus: "error" }),
        npmPkg("no-version-pkg", "1.0.0", { metadata: { latestVersion: null } }),
        npmPkg("react", "19.2.0"),
      ],
      "npm",
    );
    expect(result.command).toBe("npm install react@19.2.0");
    expect(result.skipped.map((item) => item.reason)).toEqual(["lookup-failed", "no-version"]);
    expect(result.notes).toContain("2 packages could not be verified, so they were left out. Check them by hand.");
  });

  it("leaves out packages installed from a URL, path, or alias", () => {
    const result = generatePinnedCommand(
      [npmPkg("local-lib", "1.0.0", { specifierKind: "path" }), npmPkg("git-lib", "1.0.0", { specifierKind: "url" })],
      "npm",
    );
    expect(result.command).toBeNull();
    expect(result.skipped.map((item) => item.reason)).toEqual(["not-from-registry", "not-from-registry"]);
  });

  it("does not put packages from the other ecosystem in the command", () => {
    const result = generatePinnedCommand([npmPkg("react", "19.2.0"), pypiPkg("requests", "2.32.3")], "pip");
    expect(result.command).toBe("pip install requests==2.32.3");
    expect(result.skipped[0]).toMatchObject({ name: "react", reason: "other-ecosystem" });
  });

  it("returns no command when every package is missing", () => {
    const result = generatePinnedCommand([npmPkg("ghost-one", null), npmPkg("ghost-two", null)], "npm");
    expect(result.command).toBeNull();
    expect(result.notes[0]).toBe("2 packages that do not exist on the registry were left out.");
  });

  it("rejects a latest version with shell characters", () => {
    const result = generatePinnedCommand([npmPkg("react", "1.0.0; rm -rf /")], "npm");
    expect(result.command).toBeNull();
    expect(result.skipped[0].reason).toBe("no-version");
  });

  it("uses extras and markers parsed from a real requirements.txt", () => {
    const parsed = parseInput('requests[socks]==2.32.0\ntomli==2.0.1 ; python_version < "3.11"');
    const packages: PinnablePackage[] = parsed.packages.map((pkg) => ({
      ...pkg,
      lookupStatus: "found",
      metadata: { latestVersion: pkg.name === "requests" ? "2.32.3" : "2.2.1" },
    }));
    const result = generatePinnedCommand(packages, "pip");
    expect(result.command).toBe(`pip install 'requests[socks]==2.32.3' 'tomli==2.2.1; python_version < "3.11"'`);
  });
});

describe("helpers", () => {
  it("quotes only when needed", () => {
    expect(shellQuote("react@19.2.0")).toBe("react@19.2.0");
    expect(shellQuote("a b")).toBe("'a b'");
    expect(shellQuote("it's")).toBe(`'it'"'"'s'`);
  });

  it("reads markers only from marker notes", () => {
    expect(markerFromNotes(["Editable install."])).toBeNull();
    expect(markerFromNotes(undefined)).toBeNull();
    expect(markerFromNotes(['Only installed when `sys_platform == "win32"`.'])).toBe('sys_platform == "win32"');
  });

  it("offers managers for the detected input kind", () => {
    expect(managersForKind("npm-command")).toEqual(["npm", "pnpm", "yarn"]);
    expect(managersForKind("package-json")).toEqual(["npm", "pnpm", "yarn"]);
    expect(managersForKind("requirements")).toEqual(["pip", "uv"]);
    expect(managersForKind("python-command")).toEqual(["pip", "uv"]);
    expect(managersForKind("unknown", [pypiPkg("requests", "2.32.3")])).toEqual(["pip", "uv"]);
  });
});
