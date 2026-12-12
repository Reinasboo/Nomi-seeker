import { NomiError } from '@nomi/shared'

export interface UsageStats {
  requests: number
  failures: number
  rateLimited: number
  retries: number
  cacheHits: number
  cacheMisses: number
  totalLatencyMs: number
  byEndpoint: Record<string, number>
}

export function emptyUsage(): UsageStats {
  return { requests: 0, failures: 0, rateLimited: 0, retries: 0, cacheHits: 0, cacheMisses: 0, totalLatencyMs: 0, byEndpoint: {} }
}

/** Simple sliding-window limiter so we never exceed the plan's per-minute budget. */
export class RateLimiter {
  private stamps: number[] = []
  constructor(
    private readonly perMinute: number,
    private readonly now: () => number = Date.now,
    private readonly sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
  ) {}
  async acquire(): Promise<void> {
    for (;;) {
      const t = this.now()
      this.stamps = this.stamps.filter((s) => t - s < 60_000)
      if (this.stamps.length < this.perMinute) {
        this.stamps.push(t)
        return
      }
      await this.sleep(60_000 - (t - this.stamps[0]!) + 5)
    }
  }
}

export interface JsonRequest {
  url: string
  headers: Record<string, string>
  endpoint: string
  timeoutMs: number
  maxRetries: number
  fetchImpl: typeof fetch
  limiter: RateLimiter
  usage: UsageStats
  sleep?: (ms: number) => Promise<void>
}

/** GET JSON with timeout, bounded retries + exponential backoff for 429/5xx/network errors. */
export async function getJson(req: JsonRequest): Promise<unknown> {
  const sleep = req.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)))
  let attempt = 0
  for (;;) {
    await req.limiter.acquire()
    const started = Date.now()
    req.usage.requests++
    req.usage.byEndpoint[req.endpoint] = (req.usage.byEndpoint[req.endpoint] ?? 0) + 1
    let res: Response
    try {
      res = await req.fetchImpl(req.url, { headers: req.headers, signal: AbortSignal.timeout(req.timeoutMs) })
    } catch (e) {
      req.usage.totalLatencyMs += Date.now() - started
      if (attempt < req.maxRetries) {
        attempt++
        req.usage.retries++
        await sleep(backoff(attempt))
        continue
      }
      req.usage.failures++
      throw new NomiError('PROVIDER_UNAVAILABLE', `CoinGecko request failed (${req.endpoint}): ${(e as Error).message}`)
    }
    req.usage.totalLatencyMs += Date.now() - started
    if (res.ok) {
      try {
        return await res.json()
      } catch {
        req.usage.failures++
        throw new NomiError('PROVIDER_BAD_RESPONSE', `CoinGecko returned non-JSON (${req.endpoint})`)
      }
    }
    if (res.status === 429) req.usage.rateLimited++
    const retryable = res.status === 429 || res.status >= 500
    if (retryable && attempt < req.maxRetries) {
      attempt++
      req.usage.retries++
      const ra = Number(res.headers.get('retry-after'))
      await sleep(Number.isFinite(ra) && ra > 0 ? Math.min(ra * 1000, 10_000) : backoff(attempt))
      continue
    }
    req.usage.failures++
    if (res.status === 404) throw new NomiError('NOT_FOUND', `CoinGecko: not found (${req.endpoint})`)
    if (res.status === 429) throw new NomiError('PROVIDER_RATE_LIMITED', `CoinGecko rate limited (${req.endpoint})`)
    if (res.status === 401 || res.status === 403)
      throw new NomiError('CONFIG', `CoinGecko rejected credentials or plan does not include ${req.endpoint} (HTTP ${res.status})`)
    throw new NomiError('PROVIDER_UNAVAILABLE', `CoinGecko HTTP ${res.status} (${req.endpoint})`)
  }
}

function backoff(attempt: number) {
  return Math.min(250 * 2 ** (attempt - 1), 4_000) + Math.floor(Math.random() * 100)
}
