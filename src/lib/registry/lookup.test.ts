import { describe, expect, it, vi } from "vitest";
import { TtlCache } from "./cache";
import { lookupPackage, lookupPackages } from "./lookup";
import { missingMetadata, type PackageMetadata } from "./types";

function found(ecosystem: "npm" | "pypi", name: string): PackageMetadata {
  return { ...missingMetadata(ecosystem, name), status: "found", latestVersion: "1.0.0", releaseCount: 1 };
}

describe("lookupPackages", () => {
  it("deduplicates by ecosystem and normalized name", async () => {
    const lookupNpm = vi.fn(async (name: string) => found("npm", name));
    const lookupPypi = vi.fn(async (name: string) => found("pypi", name));
    const result = await lookupPackages(
      [
        { ecosystem: "npm", name: "React" },
        { ecosystem: "npm", name: "react" },
        { ecosystem: "pypi", name: "Typing_Extensions" },
        { ecosystem: "pypi", name: "typing.extensions" },
      ],
      { cache: new TtlCache(), lookupNpm, lookupPypi },
    );
    expect(result.results.map((item) => item.normalizedName)).toEqual(["react", "typing-extensions"]);
    expect(result.stats).toMatchObject({ requested: 4, unique: 2, duplicatesRemoved: 2, found: 2 });
    expect(lookupNpm).toHaveBeenCalledTimes(1);
    expect(lookupPypi).toHaveBeenCalledTimes(1);
  });

  it("counts cache hits on a later lookup", async () => {
    const cache = new TtlCache<PackageMetadata>();
    const lookupNpm = vi.fn(async (name: string) => found("npm", name));
    await lookupPackages([{ ecosystem: "npm", name: "zod" }], { cache, lookupNpm });
    const second = await lookupPackages([{ ecosystem: "npm", name: "zod" }], { cache, lookupNpm });
    expect(second.stats.cacheHits).toBe(1);
    expect(lookupNpm).toHaveBeenCalledTimes(1);
  });

  it("keeps going when one lookup fails", async () => {
    const lookupNpm = vi.fn(async (name: string) => {
      if (name === "broken") throw new Error("boom");
      if (name === "ghost") return missingMetadata("npm", name);
      return found("npm", name);
    });
    const result = await lookupPackages(
      [
        { ecosystem: "npm", name: "react" },
        { ecosystem: "npm", name: "broken" },
        { ecosystem: "npm", name: "ghost" },
      ],
      { cache: new TtlCache(), lookupNpm, concurrency: 2 },
    );
    expect(result.results.map((item) => item.status)).toEqual(["found", "error", "missing"]);
    expect(result.stats).toMatchObject({ found: 1, missing: 1, errors: 1 });
  });

  it("does not cache errors, so a later lookup retries", async () => {
    const cache = new TtlCache<PackageMetadata>();
    const lookupNpm = vi
      .fn<(name: string) => Promise<PackageMetadata>>()
      .mockResolvedValueOnce({
        ...missingMetadata("npm", "flaky"),
        status: "error",
        error: { code: "timeout", message: "timed out" },
      })
      .mockResolvedValueOnce(found("npm", "flaky"));
    const first = await lookupPackages([{ ecosystem: "npm", name: "flaky" }], { cache, lookupNpm });
    const second = await lookupPackages([{ ecosystem: "npm", name: "flaky" }], { cache, lookupNpm });
    expect(first.results[0].status).toBe("error");
    expect(second.results[0].status).toBe("found");
    expect(lookupNpm).toHaveBeenCalledTimes(2);
  });

  it("returns invalid-name without calling a client", async () => {
    const lookupNpm = vi.fn(async (name: string) => found("npm", name));
    const result = await lookupPackages([{ ecosystem: "npm", name: "bad name" }], {
      cache: new TtlCache(),
      lookupNpm,
    });
    expect(result.results[0].error?.code).toBe("invalid-name");
    expect(lookupNpm).not.toHaveBeenCalled();
  });

  it("limits concurrent lookups", async () => {
    let active = 0;
    let peak = 0;
    const lookupNpm = vi.fn(async (name: string) => {
      active++;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, 15));
      active--;
      return found("npm", name);
    });
    const names = ["a", "b", "c", "d", "e", "f"];
    await lookupPackages(
      names.map((name) => ({ ecosystem: "npm" as const, name })),
      { cache: new TtlCache(), lookupNpm, concurrency: 2 },
    );
    expect(peak).toBeLessThanOrEqual(2);
    expect(lookupNpm).toHaveBeenCalledTimes(6);
  });

  it("returns an empty result for an empty batch", async () => {
    const result = await lookupPackages([], { cache: new TtlCache() });
    expect(result.results).toEqual([]);
    expect(result.stats.requested).toBe(0);
  });
});

describe("lookupPackage", () => {
  it("returns the single result", async () => {
    const lookupPypi = vi.fn(async (name: string) => found("pypi", name));
    const meta = await lookupPackage("pypi", "requests", { cache: new TtlCache(), lookupPypi });
    expect(meta.status).toBe("found");
    expect(meta.normalizedName).toBe("requests");
  });
});
