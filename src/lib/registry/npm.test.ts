import { describe, expect, it, vi } from "vitest";
import { lookupNpmPackage, metadataFromNpmPackument, npmRegistryUrl } from "./npm";

const now = new Date("2026-12-27T00:00:00.000Z");

const packument = {
  name: "react",
  "dist-tags": { latest: "19.2.0" },
  versions: {
    "19.1.0": { license: "MIT" },
    "19.2.0": {
      license: "MIT",
      repository: { type: "git", url: "git+https://github.com/facebook/react.git" },
      homepage: "https://react.dev/",
    },
  },
  time: {
    created: "2013-05-24T00:00:00.000Z",
    modified: "2026-12-01T00:00:00.000Z",
    "19.2.0": "2026-10-01T00:00:00.000Z",
  },
};

function mockFetch(body: unknown, status = 200) {
  return vi.fn(async () => new Response(typeof body === "string" ? body : JSON.stringify(body), { status }));
}

describe("npmRegistryUrl", () => {
  it("encodes scoped package names", () => {
    expect(npmRegistryUrl("react")).toBe("https://registry.npmjs.org/react");
    expect(npmRegistryUrl("@types/node")).toBe("https://registry.npmjs.org/@types%2Fnode");
    expect(npmRegistryUrl("@Types/Node")).toBe("https://registry.npmjs.org/@types%2Fnode");
  });
});

describe("metadataFromNpmPackument", () => {
  it("extracts latest version, age, release count, license, and links", () => {
    const meta = metadataFromNpmPackument("react", packument, now);
    expect(meta.status).toBe("found");
    expect(meta.latestVersion).toBe("19.2.0");
    expect(meta.releaseCount).toBe(2);
    expect(meta.firstPublishedAt).toBe("2013-05-24T00:00:00.000Z");
    expect(meta.lastPublishedAt).toBe("2026-10-01T00:00:00.000Z");
    expect(meta.ageDays).toBeGreaterThan(4000);
    expect(meta.license).toBe("MIT");
    expect(meta.repositoryUrl).toBe("https://github.com/facebook/react");
    expect(meta.homepageUrl).toBe("https://react.dev");
    expect(meta.deprecated).toBe(false);
    expect(meta.yankedRatio).toBeNull();
  });

  it("reads deprecation from the latest version", () => {
    const meta = metadataFromNpmPackument(
      "old-pkg",
      {
        "dist-tags": { latest: "1.0.0" },
        versions: { "1.0.0": { deprecated: "Use new-pkg instead." } },
        time: { created: "2026-12-20T00:00:00.000Z" },
      },
      now,
    );
    expect(meta.deprecated).toBe(true);
    expect(meta.deprecationMessage).toBe("Use new-pkg instead.");
    expect(meta.ageDays).toBe(7);
  });

  it("rejects documents that are not objects", () => {
    expect(metadataFromNpmPackument("react", null, now).status).toBe("error");
    expect(metadataFromNpmPackument("react", "nope", now).error?.code).toBe("invalid-response");
  });
});

describe("lookupNpmPackage", () => {
  it("returns found metadata from the registry", async () => {
    const fetchImpl = mockFetch(packument);
    const meta = await lookupNpmPackage("react", { fetchImpl: fetchImpl as unknown as typeof fetch, now });
    expect(meta.status).toBe("found");
    expect(meta.latestVersion).toBe("19.2.0");
    expect(fetchImpl).toHaveBeenCalledWith(
      "https://registry.npmjs.org/react",
      expect.objectContaining({ method: "GET" }),
    );
  });

  it("requests scoped packages with an encoded slash", async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ "dist-tags": { latest: "1.0.0" }, versions: { "1.0.0": {} }, time: {} }), { status: 200 }));
    await lookupNpmPackage("@types/node", { fetchImpl: fetchImpl as unknown as typeof fetch, now });
    expect((fetchImpl.mock.calls[0] as unknown as [string])[0]).toBe("https://registry.npmjs.org/@types%2Fnode");
  });

  it("returns missing on 404", async () => {
    const fetchImpl = mockFetch("Not found", 404);
    const meta = await lookupNpmPackage("definitely-not-a-real-pkg-xyz", {
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(meta.status).toBe("missing");
    expect(meta.error).toBeNull();
  });

  it("does not call the network for invalid names", async () => {
    const fetchImpl = mockFetch(packument);
    const meta = await lookupNpmPackage("../etc/passwd", { fetchImpl: fetchImpl as unknown as typeof fetch });
    expect(meta.status).toBe("error");
    expect(meta.error?.code).toBe("invalid-name");
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("reports invalid JSON", async () => {
    const fetchImpl = mockFetch("{not json", 200);
    const meta = await lookupNpmPackage("react", { fetchImpl: fetchImpl as unknown as typeof fetch });
    expect(meta.error?.code).toBe("invalid-response");
  });

  it("reports upstream errors", async () => {
    const fetchImpl = vi.fn(async () => new Response("nope", { status: 403 }));
    const meta = await lookupNpmPackage("react", { fetchImpl: fetchImpl as unknown as typeof fetch });
    expect(meta.status).toBe("error");
    expect(meta.error?.code).toBe("upstream");
  });
});
