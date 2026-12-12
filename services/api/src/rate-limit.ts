import { NomiError } from '@nomi/shared'

/**
 * In-process token-bucket rate limiter. Sufficient for a single API instance; a multi-instance deployment should
 * move buckets to a shared store (documented in KNOWN_LIMITATIONS.md).
 */
export class RateLimiter {
  private buckets = new Map<string, { tokens: number; at: number }>()
  constructor(
    private readonly capacity: number,
    private readonly refillPerSec: number,
    private readonly now: () => number = Date.now,
    private readonly maxKeys = 50_000,
  ) {}

  take(key: string, cost = 1): void {
    const t = this.now()
    let b = this.buckets.get(key)
    if (!b) {
      if (this.buckets.size >= this.maxKeys) this.sweep(t)
      b = { tokens: this.capacity, at: t }
      this.buckets.set(key, b)
    }
    b.tokens = Math.min(this.capacity, b.tokens + ((t - b.at) / 1000) * this.refillPerSec)
    b.at = t
    if (b.tokens < cost) {
      const retry = Math.ceil(((cost - b.tokens) / this.refillPerSec) * 1000)
      throw new NomiError('PROVIDER_RATE_LIMITED', 'Too many requests. Please slow down.', { retryAfterMs: retry }, 429)
    }
    b.tokens -= cost
  }

  private sweep(t: number) {
    for (const [k, b] of this.buckets) if (t - b.at > 10 * 60_000) this.buckets.delete(k)
    if (this.buckets.size >= this.maxKeys) this.buckets.clear()
  }
}
