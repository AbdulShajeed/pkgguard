import { describe, expect, it, vi } from "vitest";
import { isAllowedRegistryUrl, safeFetch, USER_AGENT } from "./http";

const URL_OK = "https://registry.npmjs.org/react";

function jsonResponse(body: string, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(body, { status, headers: { "content-type": "application/json", ...headers } });
}

describe("isAllowedRegistryUrl", () => {
  it("allows https npm and PyPI registry URLs", () => {
    expect(isAllowedRegistryUrl("https://registry.npmjs.org/react")).toBe(true);
    expect(isAllowedRegistryUrl("https://pypi.org/pypi/requests/json")).toBe(true);
  });

  it("rejects other hosts, http, and credentials", () => {
    expect(isAllowedRegistryUrl("https://example.com/react")).toBe(false);
    expect(isAllowedRegistryUrl("http://registry.npmjs.org/react")).toBe(false);
    expect(isAllowedRegistryUrl("https://user:pass@registry.npmjs.org/react")).toBe(false);
    expect(isAllowedRegistryUrl("not a url")).toBe(false);
  });
});

describe("safeFetch", () => {
  it("returns the body and sends a GET with an explicit User-Agent", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse('{"name":"react"}'));
    const result = await safeFetch(URL_OK, { fetchImpl: fetchImpl as unknown as typeof fetch });
    expect(result).toMatchObject({ ok: true, status: 200, body: '{"name":"react"}' });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const init = (fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect(init.method).toBe("GET");
    expect(init.redirect).toBe("error");
    expect((init.headers as Record<string, string>)["User-Agent"]).toBe(USER_AGENT);
  });

  it("returns 404 responses without retrying", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse("Not found", 404));
    const result = await safeFetch(URL_OK, { fetchImpl: fetchImpl as unknown as typeof fetch });
    expect(result).toMatchObject({ ok: true, status: 404 });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("retries once on 429 and succeeds", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse("slow down", 429, { "retry-after": "0" }))
      .mockResolvedValueOnce(jsonResponse('{"ok":true}'));
    const sleep = vi.fn(async () => undefined);
    const result = await safeFetch(URL_OK, { fetchImpl: fetchImpl as unknown as typeof fetch, sleep });
    expect(result).toMatchObject({ ok: true, status: 200 });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledTimes(1);
  });

  it("retries once on 503 and reports the failure if it persists", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse("unavailable", 503));
    const sleep = vi.fn(async () => undefined);
    const result = await safeFetch(URL_OK, { fetchImpl: fetchImpl as unknown as typeof fetch, sleep });
    expect(result).toMatchObject({ ok: false, status: 503, code: "upstream" });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("reports rate limiting when the retry is also 429", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse("nope", 429));
    const result = await safeFetch(URL_OK, {
      fetchImpl: fetchImpl as unknown as typeof fetch,
      sleep: async () => undefined,
    });
    expect(result).toMatchObject({ ok: false, status: 429, code: "rate-limited" });
  });

  it("rejects bodies larger than the byte cap, including streamed bodies", async () => {
    const big = "x".repeat(64);
    const fetchImpl = vi.fn(async () => jsonResponse(big));
    const result = await safeFetch(URL_OK, { fetchImpl: fetchImpl as unknown as typeof fetch, maxBytes: 16 });
    expect(result).toMatchObject({ ok: false, code: "too-large" });
  });

  it("rejects a declared content-length above the cap before reading", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse("{}", 200, { "content-length": "9999" }));
    const result = await safeFetch(URL_OK, { fetchImpl: fetchImpl as unknown as typeof fetch, maxBytes: 16 });
    expect(result).toMatchObject({ ok: false, code: "too-large" });
  });

  it("times out slow requests", async () => {
    const fetchImpl = vi.fn((_url: string, init?: RequestInit) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          const error = new Error("aborted");
          error.name = "AbortError";
          reject(error);
        });
      });
    });
    const result = await safeFetch(URL_OK, {
      fetchImpl: fetchImpl as unknown as typeof fetch,
      timeoutMs: 20,
    });
    expect(result).toMatchObject({ ok: false, code: "timeout" });
  });

  it("maps network failures", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    const result = await safeFetch(URL_OK, { fetchImpl: fetchImpl as unknown as typeof fetch });
    expect(result).toMatchObject({ ok: false, code: "network", status: null });
  });

  it("does not fetch disallowed URLs", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse("{}"));
    const result = await safeFetch("https://example.com/secret", { fetchImpl: fetchImpl as unknown as typeof fetch });
    expect(result.ok).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
