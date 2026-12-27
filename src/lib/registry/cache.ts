/** Default time-to-live for cached registry metadata: 10 minutes. */
export const DEFAULT_TTL_MS = 10 * 60 * 1000;
/** Default maximum number of cached entries. */
export const DEFAULT_MAX_ENTRIES = 500;

export interface TtlCacheOptions {
  /** Maximum entries kept before the least recently used one is evicted. */
  maxEntries?: number;
  /** How long an entry stays valid, in milliseconds. */
  ttlMs?: number;
  /** Clock, injectable for tests. */
  now?: () => number;
}

interface CacheEntry<V> {
  value: V;
  expiresAt: number;
}

export interface LoadResult<V> {
  value: V;
  /** True when the value came from the cache instead of the loader. */
  hit: boolean;
}

/**
 * Bounded in-memory cache with a time-to-live and least-recently-used eviction.
 * Concurrent loads for the same key share one in-flight promise.
 */
export class TtlCache<V> {
  private readonly entries = new Map<string, CacheEntry<V>>();
  private readonly inflight = new Map<string, Promise<V>>();
  private readonly maxEntries: number;
  private readonly ttlMs: number;
  private readonly now: () => number;

  constructor(options: TtlCacheOptions = {}) {
    this.maxEntries = Math.max(1, options.maxEntries ?? DEFAULT_MAX_ENTRIES);
    this.ttlMs = Math.max(0, options.ttlMs ?? DEFAULT_TTL_MS);
    this.now = options.now ?? (() => Date.now());
  }

  get size(): number {
    this.evictExpired();
    return this.entries.size;
  }

  /** Return a cached value, or undefined when it is missing or expired. */
  get(key: string): V | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= this.now()) {
      this.entries.delete(key);
      return undefined;
    }
    // Refresh recency.
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry.value;
  }

  has(key: string): boolean {
    return this.get(key) !== undefined;
  }

  set(key: string, value: V, ttlMs: number = this.ttlMs): void {
    if (this.entries.has(key)) this.entries.delete(key);
    this.entries.set(key, { value, expiresAt: this.now() + Math.max(0, ttlMs) });
    this.evictOverflow();
  }

  delete(key: string): boolean {
    return this.entries.delete(key);
  }

  clear(): void {
    this.entries.clear();
    this.inflight.clear();
  }

  /**
   * Return the cached value for `key`, or run `loader` once.
   * Callers that arrive while a load is in flight wait for the same promise.
   * Failed loads are not cached. `shouldCache` can skip storing a result.
   */
  async getOrLoad(
    key: string,
    loader: () => Promise<V>,
    shouldCache: (value: V) => boolean = () => true,
  ): Promise<LoadResult<V>> {
    const cached = this.get(key);
    if (cached !== undefined) return { value: cached, hit: true };

    const pending = this.inflight.get(key);
    if (pending) {
      const value = await pending;
      return { value, hit: false };
    }

    const load = (async () => {
      const value = await loader();
      if (shouldCache(value)) this.set(key, value);
      return value;
    })();
    this.inflight.set(key, load);
    try {
      const value = await load;
      return { value, hit: false };
    } finally {
      this.inflight.delete(key);
    }
  }

  private evictExpired(): void {
    const now = this.now();
    for (const [key, entry] of this.entries) {
      if (entry.expiresAt <= now) this.entries.delete(key);
    }
  }

  private evictOverflow(): void {
    while (this.entries.size > this.maxEntries) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) break;
      this.entries.delete(oldest);
    }
  }
}
