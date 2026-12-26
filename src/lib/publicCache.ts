export interface CacheEnvelope<T> {
  value: T
  storedAt: number
  expiresAt: number
}

export interface StorageLike {
  getItem: (key: string) => string | null
  setItem: (key: string, value: string) => void
  removeItem: (key: string) => void
}

export const PUBLIC_CACHE_TTL_MS = 5 * 60 * 1000 // 5 minutes

export interface TtlCacheOptions {
  ttlMs?: number
  storage?: StorageLike | null
  now?: () => number
}

function defaultBrowserStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage
    }
  } catch {
    return null
  }
  return null
}

/**
 * Lightweight TTL cache for strictly NON-SENSITIVE public catalog data
 * (active tours, hero slides, site media settings).
 * Features: in-memory fast path, optional localStorage persistence,
 * in-flight request deduplication, and stale fallback if Firestore errors/rate-limits.
 */
export class PublicTtlCache {
  private readonly ttlMs: number
  private readonly storage: StorageLike | null
  private readonly now: () => number
  private readonly memory = new Map<string, CacheEnvelope<unknown>>()
  private readonly inflight = new Map<string, Promise<unknown>>()

  constructor(options: TtlCacheOptions = {}) {
    this.ttlMs = options.ttlMs ?? PUBLIC_CACHE_TTL_MS
    this.storage = options.storage === undefined ? defaultBrowserStorage() : options.storage
    this.now = options.now ?? (() => Date.now())
  }

  private readEnvelope<T>(key: string): CacheEnvelope<T> | null {
    const inMem = this.memory.get(key)
    if (inMem) return inMem as CacheEnvelope<T>

    if (!this.storage) return null
    try {
      const raw = this.storage.getItem(key)
      if (!raw) return null
      const parsed = JSON.parse(raw) as Partial<CacheEnvelope<T>>
      if (
        !parsed ||
        typeof parsed !== 'object' ||
        typeof parsed.storedAt !== 'number' ||
        typeof parsed.expiresAt !== 'number' ||
        !('value' in parsed)
      ) {
        this.storage.removeItem(key)
        return null
      }
      const envelope = parsed as CacheEnvelope<T>
      this.memory.set(key, envelope)
      return envelope
    } catch {
      return null
    }
  }

  private writeEnvelope<T>(key: string, value: T): CacheEnvelope<T> {
    const ts = this.now()
    const envelope: CacheEnvelope<T> = {
      value,
      storedAt: ts,
      expiresAt: ts + this.ttlMs,
    }
    this.memory.set(key, envelope)
    if (this.storage) {
      try {
        this.storage.setItem(key, JSON.stringify(envelope))
      } catch {
        // Storage quota full or unavailable — in-memory cache still protects this session.
      }
    }
    return envelope
  }

  getFresh<T>(key: string): T | null {
    const env = this.readEnvelope<T>(key)
    if (!env) return null
    if (this.now() >= env.expiresAt) return null
    return env.value
  }

  getStale<T>(key: string): T | null {
    const env = this.readEnvelope<T>(key)
    return env ? env.value : null
  }

  set<T>(key: string, value: T): void {
    this.writeEnvelope(key, value)
  }

  invalidate(key: string): void {
    this.memory.delete(key)
    this.inflight.delete(key)
    if (this.storage) {
      try {
        this.storage.removeItem(key)
      } catch {
        // Ignore storage errors.
      }
    }
  }

  invalidatePrefix(prefix: string): void {
    for (const key of Array.from(this.memory.keys())) {
      if (key.startsWith(prefix)) this.memory.delete(key)
    }
    for (const key of Array.from(this.inflight.keys())) {
      if (key.startsWith(prefix)) this.inflight.delete(key)
    }
    if (this.storage && typeof window !== 'undefined' && this.storage === window.localStorage) {
      try {
        for (let i = window.localStorage.length - 1; i >= 0; i--) {
          const k = window.localStorage.key(i)
          if (k && k.startsWith(prefix)) window.localStorage.removeItem(k)
        }
      } catch {
        // Ignore storage errors.
      }
    }
  }

  async getOrLoad<T>(
    key: string,
    loader: () => Promise<T>,
    options: { force?: boolean; shouldCache?: (value: T) => boolean } = {}
  ): Promise<T> {
    if (!options.force) {
      const fresh = this.getFresh<T>(key)
      if (fresh !== null) return fresh
    }

    const active = this.inflight.get(key)
    if (active && !options.force) {
      return active as Promise<T>
    }

    let promise!: Promise<T>
    promise = (async () => {
      try {
        const loaded = await loader()
        const cacheable = options.shouldCache ? options.shouldCache(loaded) : loaded !== null && loaded !== undefined
        if (cacheable) {
          this.writeEnvelope(key, loaded)
        }
        return loaded
      } catch (err) {
        // Serve last good cached public catalog data if Firestore is throttled or temporarily unreachable.
        const stale = this.getStale<T>(key)
        if (stale !== null) return stale
        throw err
      } finally {
        if (this.inflight.get(key) === promise) {
          this.inflight.delete(key)
        }
      }
    })()

    this.inflight.set(key, promise)
    return promise
  }
}

export const PUBLIC_CACHE_PREFIX = 'zenvora.public.v1:'
export const PUBLIC_CACHE_KEYS = {
  heroSlides: `${PUBLIC_CACHE_PREFIX}heroSlides`,
  tours: `${PUBLIC_CACHE_PREFIX}tours`,
  siteMedia: `${PUBLIC_CACHE_PREFIX}siteMedia`,
} as const

export const publicCache = new PublicTtlCache()
