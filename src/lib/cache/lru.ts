interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

export class TTLLRUCache<T> {
  private readonly maxEntries: number;
  private readonly defaultTtlMs: number;
  private readonly store = new Map<string, CacheEntry<T>>();

  constructor(maxEntries = 200, defaultTtlMs = 30 * 60 * 1000) {
    this.maxEntries = maxEntries;
    this.defaultTtlMs = defaultTtlMs;
  }

  get(key: string): T | undefined {
    const entry = this.store.get(key);
    if (!entry) return undefined;

    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return undefined;
    }

    // Refresh recency
    this.store.delete(key);
    this.store.set(key, entry);
    return entry.value;
  }

  set(key: string, value: T, ttlMs?: number): void {
    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
      }
    }

    this.store.set(key, {
      value,
      expiresAt: Date.now() + (ttlMs ?? this.defaultTtlMs),
    });
  }

  has(key: string): boolean {
    return this.get(key) !== undefined;
  }

  delete(key: string): boolean {
    return this.store.delete(key);
  }

  clear(): void {
    this.store.clear();
  }

  size(): number {
    return this.store.size;
  }
}

const globalForCaches = globalThis as unknown as {
  __resumeAnalyzerCaches?: {
    parsedResumes: TTLLRUCache<unknown>;
    parsedJobs: TTLLRUCache<unknown>;
    semanticMatches: TTLLRUCache<unknown>;
    rewrites: TTLLRUCache<unknown>;
  };
};

export function getCaches() {
  if (!globalForCaches.__resumeAnalyzerCaches) {
    globalForCaches.__resumeAnalyzerCaches = {
      parsedResumes: new TTLLRUCache(150),
      parsedJobs: new TTLLRUCache(150),
      semanticMatches: new TTLLRUCache(200),
      rewrites: new TTLLRUCache(100),
    };
  }
  return globalForCaches.__resumeAnalyzerCaches;
}
