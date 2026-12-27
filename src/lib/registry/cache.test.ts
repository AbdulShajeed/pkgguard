import { describe, expect, it, vi } from "vitest";
import { TtlCache } from "./cache";

function clock(start = 1_000) {
  let now = start;
  return {
    now: () => now,
    advance(ms: number) {
      now += ms;
    },
  };
}

describe("TtlCache", () => {
  it("stores and returns values until they expire", () => {
    const time = clock();
    const cache = new TtlCache<string>({ ttlMs: 100, now: time.now });
    cache.set("a", "one");
    expect(cache.get("a")).toBe("one");
    time.advance(99);
    expect(cache.get("a")).toBe("one");
    time.advance(1);
    expect(cache.get("a")).toBeUndefined();
    expect(cache.size).toBe(0);
  });

  it("honors a per-entry TTL", () => {
    const time = clock();
    const cache = new TtlCache<number>({ ttlMs: 1_000, now: time.now });
    cache.set("short", 1, 10);
    cache.set("long", 2);
    time.advance(10);
    expect(cache.get("short")).toBeUndefined();
    expect(cache.get("long")).toBe(2);
  });

  it("evicts the least recently used entry when full", () => {
    const cache = new TtlCache<string>({ maxEntries: 2, ttlMs: 10_000 });
    cache.set("a", "A");
    cache.set("b", "B");
    expect(cache.get("a")).toBe("A"); // a becomes most recently used
    cache.set("c", "C"); // evicts b
    expect(cache.get("b")).toBeUndefined();
    expect(cache.get("a")).toBe("A");
    expect(cache.get("c")).toBe("C");
    expect(cache.size).toBe(2);
  });

  it("replacing a key does not grow the cache", () => {
    const cache = new TtlCache<string>({ maxEntries: 2 });
    cache.set("a", "1");
    cache.set("a", "2");
    expect(cache.get("a")).toBe("2");
    expect(cache.size).toBe(1);
  });

  it("deletes and clears entries", () => {
    const cache = new TtlCache<string>();
    cache.set("a", "A");
    expect(cache.has("a")).toBe(true);
    expect(cache.delete("a")).toBe(true);
    expect(cache.has("a")).toBe(false);
    cache.set("b", "B");
    cache.clear();
    expect(cache.size).toBe(0);
  });

  it("loads once and then serves the cached value", async () => {
    const cache = new TtlCache<string>({ ttlMs: 1_000 });
    const loader = vi.fn(async () => "loaded");
    const first = await cache.getOrLoad("k", loader);
    const second = await cache.getOrLoad("k", loader);
    expect(first).toEqual({ value: "loaded", hit: false });
    expect(second).toEqual({ value: "loaded", hit: true });
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it("deduplicates concurrent loads for the same key", async () => {
    const cache = new TtlCache<string>();
    let resolveLoad: (value: string) => void = () => {};
    const loader = vi.fn(
      () =>
        new Promise<string>((resolve) => {
          resolveLoad = resolve;
        }),
    );
    const a = cache.getOrLoad("k", loader);
    const b = cache.getOrLoad("k", loader);
    resolveLoad("shared");
    await expect(a).resolves.toEqual({ value: "shared", hit: false });
    await expect(b).resolves.toEqual({ value: "shared", hit: false });
    expect(loader).toHaveBeenCalledTimes(1);
    expect(cache.get("k")).toBe("shared");
  });

  it("does not cache failed loads and allows a retry", async () => {
    const cache = new TtlCache<string>();
    const loader = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValueOnce("ok");
    await expect(cache.getOrLoad("k", loader)).rejects.toThrow("boom");
    expect(cache.get("k")).toBeUndefined();
    await expect(cache.getOrLoad("k", loader)).resolves.toEqual({ value: "ok", hit: false });
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it("can skip caching a loaded value", async () => {
    const cache = new TtlCache<{ ok: boolean }>();
    const loader = vi.fn(async () => ({ ok: false }));
    await cache.getOrLoad("k", loader, (value) => value.ok);
    expect(cache.get("k")).toBeUndefined();
    await cache.getOrLoad("k", loader, (value) => value.ok);
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it("reloads after the cached value expires", async () => {
    const time = clock();
    const cache = new TtlCache<string>({ ttlMs: 50, now: time.now });
    const loader = vi.fn(async () => "v");
    await cache.getOrLoad("k", loader);
    time.advance(50);
    const again = await cache.getOrLoad("k", loader);
    expect(again.hit).toBe(false);
    expect(loader).toHaveBeenCalledTimes(2);
  });
});
