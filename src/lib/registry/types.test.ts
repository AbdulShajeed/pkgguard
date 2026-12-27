import { describe, expect, it } from "vitest";
import {
  ageInDays,
  errorMetadata,
  isValidNpmName,
  isValidPackageName,
  isValidPypiName,
  missingMetadata,
  normalizeLicense,
  normalizePackageName,
  packageMetadataSchema,
  registryCacheKey,
  registryPageUrl,
  sanitizeRegistryUrl,
} from "./types";

describe("npm name validation", () => {
  it.each([
    "react",
    "lodash",
    "@types/node",
    "@scope/pkg.name",
    "JSONStream",
    "left-pad",
    "a",
  ])("accepts %s", (name) => {
    expect(isValidNpmName(name)).toBe(true);
  });

  it.each([
    "",
    "   ",
    ".hidden",
    "_private",
    "@scope",
    "@/name",
    "@scope/",
    "foo/bar",
    "foo bar",
    "foo%2fbar",
    "../etc",
    "a".repeat(215),
  ])("rejects %j", (name) => {
    expect(isValidNpmName(name)).toBe(false);
  });
});

describe("PyPI name validation", () => {
  it.each(["requests", "Typing_Extensions", "zope.interface", "a", "ruamel.yaml"])("accepts %s", (name) => {
    expect(isValidPypiName(name)).toBe(true);
  });

  it.each(["", "-leading", "trailing-", "has space", "pkg/name", "@scope/name", "a".repeat(215)])(
    "rejects %j",
    (name) => {
      expect(isValidPypiName(name)).toBe(false);
    },
  );

  it("routes validation by ecosystem", () => {
    expect(isValidPackageName("npm", "@types/node")).toBe(true);
    expect(isValidPackageName("pypi", "@types/node")).toBe(false);
    expect(isValidPackageName("pypi", "typing_extensions")).toBe(true);
  });
});

describe("name normalization", () => {
  it("normalizes PyPI names per PEP 503", () => {
    expect(normalizePackageName("pypi", "Typing_Extensions")).toBe("typing-extensions");
    expect(normalizePackageName("pypi", "zope.interface")).toBe("zope-interface");
    expect(normalizePackageName("pypi", "a__b..c")).toBe("a-b-c");
  });

  it("lowercases npm names, including scopes", () => {
    expect(normalizePackageName("npm", "JSONStream")).toBe("jsonstream");
    expect(normalizePackageName("npm", "@Types/Node")).toBe("@types/node");
  });

  it("builds cache keys from the ecosystem and normalized name", () => {
    expect(registryCacheKey("pypi", "Typing_Extensions")).toBe("pypi:typing-extensions");
    expect(registryCacheKey("npm", "React")).toBe("npm:react");
  });
});

describe("registry page URLs", () => {
  it("builds npm and scoped npm pages", () => {
    expect(registryPageUrl("npm", "react")).toBe("https://www.npmjs.com/package/react");
    expect(registryPageUrl("npm", "@types/node")).toBe("https://www.npmjs.com/package/@types/node");
  });

  it("builds PyPI pages from the PEP 503 name", () => {
    expect(registryPageUrl("pypi", "Typing_Extensions")).toBe("https://pypi.org/project/typing-extensions/");
  });

  it("returns null for invalid names", () => {
    expect(registryPageUrl("npm", "../x")).toBeNull();
    expect(registryPageUrl("pypi", "bad name")).toBeNull();
  });
});

describe("sanitizeRegistryUrl", () => {
  it("keeps http and https URLs and strips credentials, hashes, and .git", () => {
    expect(sanitizeRegistryUrl("https://github.com/user/repo.git")).toBe("https://github.com/user/repo");
    expect(sanitizeRegistryUrl("https://user:secret@github.com/user/repo")).toBe("https://github.com/user/repo");
    expect(sanitizeRegistryUrl("http://example.com/pkg#readme")).toBe("http://example.com/pkg");
  });

  it("rewrites git URLs and GitHub shorthand", () => {
    expect(sanitizeRegistryUrl("git+https://github.com/user/repo.git")).toBe("https://github.com/user/repo");
    expect(sanitizeRegistryUrl("git://github.com/user/repo.git")).toBe("https://github.com/user/repo");
    expect(sanitizeRegistryUrl("git@github.com:user/repo.git")).toBe("https://github.com/user/repo");
    expect(sanitizeRegistryUrl("github:user/repo")).toBe("https://github.com/user/repo");
  });

  it("reads npm repository objects", () => {
    expect(sanitizeRegistryUrl({ type: "git", url: "git+https://github.com/user/repo.git" })).toBe(
      "https://github.com/user/repo",
    );
  });

  it("rejects unsafe or non-URL values", () => {
    expect(sanitizeRegistryUrl("javascript:alert(1)")).toBeNull();
    expect(sanitizeRegistryUrl("file:///etc/passwd")).toBeNull();
    expect(sanitizeRegistryUrl("data:text/html,hi")).toBeNull();
    expect(sanitizeRegistryUrl("not a url")).toBeNull();
    expect(sanitizeRegistryUrl("")).toBeNull();
    expect(sanitizeRegistryUrl(null)).toBeNull();
    expect(sanitizeRegistryUrl(42)).toBeNull();
  });
});

describe("normalizeLicense", () => {
  it("keeps short license identifiers", () => {
    expect(normalizeLicense("MIT")).toBe("MIT");
    expect(normalizeLicense({ type: "Apache-2.0" })).toBe("Apache-2.0");
    expect(normalizeLicense(["MIT", "Apache-2.0"])).toBe("MIT, Apache-2.0");
  });

  it("drops license texts and empty values", () => {
    expect(normalizeLicense("MIT\nCopyright ...")).toBeNull();
    expect(normalizeLicense("x".repeat(81))).toBeNull();
    expect(normalizeLicense("")).toBeNull();
    expect(normalizeLicense(null)).toBeNull();
  });
});

describe("ageInDays", () => {
  const now = new Date("2026-12-27T00:00:00.000Z");

  it("counts whole days", () => {
    expect(ageInDays("2026-12-20T00:00:00.000Z", now)).toBe(7);
    expect(ageInDays("2026-12-26T12:00:00.000Z", now)).toBe(0);
  });

  it("returns null for missing or invalid timestamps and 0 for future dates", () => {
    expect(ageInDays(null, now)).toBeNull();
    expect(ageInDays("not-a-date", now)).toBeNull();
    expect(ageInDays("2027-01-01T00:00:00.000Z", now)).toBe(0);
  });
});

describe("metadata helpers", () => {
  it("builds a missing result that matches the schema", () => {
    const meta = missingMetadata("pypi", "Typing_Extensions");
    expect(packageMetadataSchema.parse(meta)).toEqual(meta);
    expect(meta.status).toBe("missing");
    expect(meta.normalizedName).toBe("typing-extensions");
    expect(meta.registryUrl).toBe("https://pypi.org/project/typing-extensions/");
  });

  it("builds an error result and omits the registry page for invalid names", () => {
    const meta = errorMetadata("npm", "bad name", "invalid-name", "Not a valid npm package name.");
    expect(packageMetadataSchema.parse(meta).error).toEqual({
      code: "invalid-name",
      message: "Not a valid npm package name.",
    });
    expect(meta.registryUrl).toBeNull();
  });

  it("rejects metadata with an unknown status", () => {
    const meta = missingMetadata("npm", "react");
    expect(packageMetadataSchema.safeParse({ ...meta, status: "unknown" }).success).toBe(false);
  });
});
