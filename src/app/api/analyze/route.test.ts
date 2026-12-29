import { afterEach, describe, expect, it, vi } from "vitest";
import { registryCache } from "@/lib/registry/lookup";
import { MAX_ANALYZE_BODY_BYTES, MAX_ANALYZE_INPUT_CHARS, POST } from "./route";

const npmDoc = {
  "dist-tags": { latest: "19.2.0" },
  versions: { "19.2.0": { license: "MIT", repository: "https://github.com/facebook/react" } },
  time: { created: "2013-05-24T00:00:00.000Z", "19.2.0": "2026-10-01T00:00:00.000Z" },
};

afterEach(() => {
  vi.unstubAllGlobals();
  registryCache.clear();
});

/** Stub registry requests: known names are found, everything else is a 404. */
function stubRegistry(found: Record<string, unknown> = {}) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    const name = decodeURIComponent(url.split("/").pop() ?? "");
    const doc = found[name];
    if (doc) return new Response(JSON.stringify(doc), { status: 200 });
    return new Response("Not found", { status: 404 });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function post(body: unknown, headers: Record<string, string> = {}) {
  return POST(
    new Request("http://localhost/api/analyze", {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
}

describe("POST /api/analyze", () => {
  it("analyzes a valid npm install command", async () => {
    const fetchMock = stubRegistry({ react: npmDoc });
    const response = await post({ input: "npm install react@19.2.0" });
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const body = await response.json();
    expect(body.kind).toBe("npm-command");
    expect(body.packages).toHaveLength(1);
    expect(body.packages[0].name).toBe("react");
    expect(body.packages[0].lookupStatus).toBe("found");
    expect(body.summary.packages).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("flags a name the registry does not know", async () => {
    stubRegistry();
    const response = await post({ input: "pip install pkgguard-example-missing==1.0.0" });
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.kind).toBe("python-command");
    expect(body.packages[0].lookupStatus).toBe("missing");
    expect(body.packages[0].level).toBe("critical");
  });

  it("returns parser warnings for input it cannot read", async () => {
    const fetchMock = stubRegistry();
    const response = await post({ input: "hello there" });
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.packages).toEqual([]);
    expect(body.warnings.length).toBeGreaterThan(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects bad JSON", async () => {
    const response = await post("{ not json");
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "Request body must be JSON." });
  });

  it("rejects a body without an input string", async () => {
    for (const body of [{}, { input: 42 }, ["npm install react"], null]) {
      const response = await post(body);
      expect(response.status).toBe(400);
      const json = await response.json();
      expect(typeof json.error).toBe("string");
    }
  });

  it("rejects empty or whitespace-only input", async () => {
    for (const input of ["", "   \n  "]) {
      const response = await post({ input });
      expect(response.status).toBe(400);
      expect((await response.json()).error).toMatch(/Paste an install command/);
    }
  });

  it("rejects input longer than the character limit", async () => {
    const fetchMock = stubRegistry();
    const response = await post({ input: "a".repeat(MAX_ANALYZE_INPUT_CHARS + 1) });
    expect(response.status).toBe(413);
    expect((await response.json()).error).toMatch(/too long/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects a request body larger than the byte limit", async () => {
    const big = JSON.stringify({ input: "é".repeat(MAX_ANALYZE_BODY_BYTES / 2) });
    const response = await post(big);
    expect(response.status).toBe(413);
    expect((await response.json()).error).toMatch(/too large/);
  });

  it("rejects a declared content-length above the byte limit before reading", async () => {
    const response = await post(
      { input: "npm install react" },
      { "content-length": String(MAX_ANALYZE_BODY_BYTES + 1) },
    );
    expect(response.status).toBe(413);
  });

  it("rejects more packages than one batch lookup allows", async () => {
    const fetchMock = stubRegistry();
    const lines = Array.from({ length: 51 }, (_, index) => `pkgguard-example-${index}==1.0.0`);
    const response = await post({ input: lines.join("\n") });
    expect(response.status).toBe(400);
    expect((await response.json()).error).toMatch(/Too many packages: 51/);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
