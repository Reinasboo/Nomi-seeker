/** TTL cache with in-flight request de-duplication. Entries are never served past their TTL. */
export class TtlCache<V> {
  private store = new Map<string, { value: V; expiresAt: number; storedAt: number }>()
  private inflight = new Map<string, Promise<V>>()
  constructor(
    private readonly maxEntries = 2_000,
    private readonly now: () => number = Date.now,
  ) {}

  get(key: string): { value: V; storedAt: number } | undefined {
    const e = this.store.get(key)
    if (!e) return undefined
    if (e.expiresAt <= this.now()) {
      this.store.delete(key)
      return undefined
    }
    return { value: e.value, storedAt: e.storedAt }
  }

  set(key: string, value: V, ttlMs: number): void {
    if (this.store.size >= this.maxEntries) {
      const first = this.store.keys().next().value
      if (first !== undefined) this.store.delete(first)
    }
    const t = this.now()
    this.store.set(key, { value, expiresAt: t + ttlMs, storedAt: t })
  }

  async getOrLoad(key: string, ttlMs: number, load: () => Promise<V>): Promise<{ value: V; cached: boolean; storedAt: number }> {
    const hit = this.get(key)
    if (hit) return { ...hit, cached: true }
    const pending = this.inflight.get(key)
    if (pending) return { value: await pending, cached: true, storedAt: this.now() }
    const p = load()
    this.inflight.set(key, p)
    try {
      const value = await p
      this.set(key, value, ttlMs)
      return { value, cached: false, storedAt: this.now() }
    } finally {
      this.inflight.delete(key)
    }
  }

  clear() {
    this.store.clear()
  }
}
