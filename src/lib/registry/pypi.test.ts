import { describe, expect, it, vi } from "vitest";
import { lookupPypiPackage, metadataFromPypiDocument, pypiRegistryUrl } from "./pypi";

const now = new Date("2026-12-27T00:00:00.000Z");

const document = {
  info: {
    name: "Requests",
    version: "2.32.3",
    license: "Apache-2.0",
    home_page: "https://requests.readthedocs.io",
    project_urls: {
      Source: "https://github.com/psf/requests",
      Homepage: "https://requests.readthedocs.io",
    },
    yanked: false,
  },
  releases: {
    "2.32.2": [{ upload_time_iso_8601: "2024-05-01T00:00:00.000Z", yanked: false }],
    "2.32.3": [{ upload_time_iso_8601: "2024-05-29T00:00:00.000Z", yanked: false }],
    "0.0.1": [{ upload_time_iso_8601: "2011-02-14T00:00:00.000Z", yanked: true }],
  },
};

function mockFetch(body: unknown, status = 200) {
  return vi.fn(async () => new Response(typeof body === "string" ? body : JSON.stringify(body), { status }));
}

describe("pypiRegistryUrl", () => {
  it("normalizes names per PEP 503", () => {
    expect(pypiRegistryUrl("Typing_Extensions")).toBe("https://pypi.org/pypi/typing-extensions/json");
    expect(pypiRegistryUrl("zope.interface")).toBe("https://pypi.org/pypi/zope-interface/json");
  });
});

describe("metadataFromPypiDocument", () => {
  it("extracts version, age, releases, yanked ratio, license, and links", () => {
    const meta = metadataFromPypiDocument("Requests", document, now);
    expect(meta.status).toBe("found");
    expect(meta.normalizedName).toBe("requests");
    expect(meta.latestVersion).toBe("2.32.3");
    expect(meta.releaseCount).toBe(3);
    expect(meta.firstPublishedAt).toBe("2011-02-14T00:00:00.000Z");
    expect(meta.lastPublishedAt).toBe("2024-05-29T00:00:00.000Z");
    expect(meta.ageDays).toBeGreaterThan(5000);
    expect(meta.yankedRatio).toBeCloseTo(1 / 3);
    expect(meta.license).toBe("Apache-2.0");
    expect(meta.repositoryUrl).toBe("https://github.com/psf/requests");
    expect(meta.homepageUrl).toBe("https://requests.readthedocs.io");
    expect(meta.deprecated).toBe(false);
  });

  it("marks a yanked latest release and prefers license_expression", () => {
    const meta = metadataFromPypiDocument(
      "oldpkg",
      {
        info: {
          version: "1.0.0",
          yanked: true,
          yanked_reason: "Broken build",
          license: "A very long license text\nthat should be ignored",
          license_expression: "MIT",
        },
        releases: {
          "1.0.0": [{ upload_time: "2026-12-20T00:00:00", yanked: true }],
        },
      },
      now,
    );
    expect(meta.deprecated).toBe(true);
    expect(meta.deprecationMessage).toBe("Broken build");
    expect(meta.license).toBe("MIT");
    expect(meta.yankedRatio).toBe(1);
    expect(meta.ageDays).toBe(7);
  });

  it("rejects documents without info", () => {
    expect(metadataFromPypiDocument("requests", {}, now).error?.code).toBe("invalid-response");
  });
});

describe("lookupPypiPackage", () => {
  it("returns found metadata", async () => {
    const fetchImpl = mockFetch(document);
    const meta = await lookupPypiPackage("requests", { fetchImpl: fetchImpl as unknown as typeof fetch, now });
    expect(meta.status).toBe("found");
    expect((fetchImpl.mock.calls[0] as unknown as [string])[0]).toBe("https://pypi.org/pypi/requests/json");
  });

  it("looks up PEP 503 equivalents under the normalized name", async () => {
    const fetchImpl = mockFetch(document);
    await lookupPypiPackage("Typing_Extensions", { fetchImpl: fetchImpl as unknown as typeof fetch, now });
    expect((fetchImpl.mock.calls[0] as unknown as [string])[0]).toBe("https://pypi.org/pypi/typing-extensions/json");
  });

  it("returns missing on 404", async () => {
    const meta = await lookupPypiPackage("no-such-project-xyz", {
      fetchImpl: mockFetch("Not Found", 404) as unknown as typeof fetch,
    });
    expect(meta.status).toBe("missing");
  });

  it("does not call the network for invalid names", async () => {
    const fetchImpl = mockFetch(document);
    const meta = await lookupPypiPackage("bad name", { fetchImpl: fetchImpl as unknown as typeof fetch });
    expect(meta.error?.code).toBe("invalid-name");
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("reports invalid JSON", async () => {
    const meta = await lookupPypiPackage("requests", {
      fetchImpl: mockFetch("{bad", 200) as unknown as typeof fetch,
    });
    expect(meta.error?.code).toBe("invalid-response");
  });
});
