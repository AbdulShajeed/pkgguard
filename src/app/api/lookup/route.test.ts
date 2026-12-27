import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "./[ecosystem]/[...name]/route";
import { POST } from "./route";
import { registryCache } from "@/lib/registry/lookup";

const npmDoc = {
  "dist-tags": { latest: "19.2.0" },
  versions: { "19.2.0": { license: "MIT" } },
  time: { created: "2013-05-24T00:00:00.000Z", "19.2.0": "2026-10-01T00:00:00.000Z" },
};

const pypiDoc = {
  info: { name: "requests", version: "2.32.3", license: "Apache-2.0" },
  releases: { "2.32.3": [{ upload_time_iso_8601: "2024-05-29T00:00:00.000Z", yanked: false }] },
};

afterEach(() => {
  vi.unstubAllGlobals();
  registryCache.clear();
});

function stubFetch(handler: (url: string) => Response | Promise<Response>) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => handler(String(input)));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function get(ecosystem: string, name: string[]) {
  return GET(new Request("http://localhost/api/lookup"), {
    params: Promise.resolve({ ecosystem, name }),
  });
}

function post(body: unknown) {
  return POST(
    new Request("http://localhost/api/lookup", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
}

describe("GET /api/lookup/[ecosystem]/[...name]", () => {
  it("returns npm metadata and a cache header", async () => {
    const fetchMock = stubFetch(() => new Response(JSON.stringify(npmDoc), { status: 200 }));
    const response = await get("npm", ["react"]);
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("public, max-age=300");
    const body = await response.json();
    expect(body).toMatchObject({ ecosystem: "npm", name: "react", status: "found", latestVersion: "19.2.0" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toBe("https://registry.npmjs.org/react");
  });

  it("joins scoped npm names from the catch-all segments", async () => {
    const fetchMock = stubFetch(() => new Response(JSON.stringify(npmDoc), { status: 200 }));
    const response = await get("npm", ["@types", "node"]);
    expect(response.status).toBe(200);
    expect(String(fetchMock.mock.calls[0][0])).toBe("https://registry.npmjs.org/@types%2Fnode");
  });

  it("looks up PyPI packages", async () => {
    stubFetch(() => new Response(JSON.stringify(pypiDoc), { status: 200 }));
    const response = await get("pypi", ["requests"]);
    const body = await response.json();
    expect(body.status).toBe("found");
    expect(body.latestVersion).toBe("2.32.3");
  });

  it("returns missing packages with status 200", async () => {
    stubFetch(() => new Response("Not found", { status: 404 }));
    const response = await get("npm", ["no-such-pkg-xyz"]);
    expect(response.status).toBe(200);
    expect((await response.json()).status).toBe("missing");
  });

  it("rejects unknown ecosystems and invalid names without fetching", async () => {
    const fetchMock = stubFetch(() => new Response("{}", { status: 200 }));
    expect((await get("cargo", ["serde"])).status).toBe(400);
    expect((await get("npm", ["bad name"])).status).toBe(400);
    expect((await get("pypi", ["bad name"])).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns 502 when the registry fails", async () => {
    stubFetch(() => new Response("nope", { status: 403 }));
    const response = await get("npm", ["react"]);
    expect(response.status).toBe(502);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect((await response.json()).error.code).toBe("upstream");
  });
});

describe("POST /api/lookup", () => {
  it("looks up a batch and reports stats", async () => {
    stubFetch((url) => {
      if (url.includes("pypi.org")) return new Response(JSON.stringify(pypiDoc), { status: 200 });
      if (url.includes("ghost")) return new Response("Not found", { status: 404 });
      return new Response(JSON.stringify(npmDoc), { status: 200 });
    });
    const response = await post({
      packages: [
        { ecosystem: "npm", name: "react" },
        { ecosystem: "npm", name: "React" },
        { ecosystem: "pypi", name: "requests" },
        { ecosystem: "npm", name: "ghost" },
      ],
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const body = await response.json();
    expect(body.stats).toMatchObject({ requested: 4, unique: 3, duplicatesRemoved: 1, found: 2, missing: 1 });
    expect(body.results).toHaveLength(3);
  });

  it("rejects invalid JSON, empty batches, and unknown ecosystems", async () => {
    const fetchMock = stubFetch(() => new Response("{}", { status: 200 }));
    expect((await post("{")).status).toBe(400);
    expect((await post({ packages: [] })).status).toBe(400);
    expect((await post({ packages: [{ ecosystem: "cargo", name: "serde" }] })).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects batches larger than 50 packages", async () => {
    const fetchMock = stubFetch(() => new Response("{}", { status: 200 }));
    const packages = Array.from({ length: 51 }, (_, index) => ({ ecosystem: "npm", name: "pkg" + index }));
    const response = await post({ packages });
    expect(response.status).toBe(400);
    expect((await response.json()).error).toContain("50");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("keeps partial failures inside the batch response", async () => {
    stubFetch((url) => {
      if (url.endsWith("/broken")) return new Response("nope", { status: 403 });
      return new Response(JSON.stringify(npmDoc), { status: 200 });
    });
    const response = await post({
      packages: [
        { ecosystem: "npm", name: "react" },
        { ecosystem: "npm", name: "broken" },
      ],
    });
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.results.map((item: { status: string }) => item.status)).toEqual(["found", "error"]);
    expect(body.stats.errors).toBe(1);
  });
});
