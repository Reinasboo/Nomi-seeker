import type { CoinGeckoClient, MarketDataProvider } from '@nomi/coingecko'
import type { SigningKeyPair, PublicKeyRecord } from '@nomi/invoice-signing'
import type { QuoteProvider } from '@nomi/jupiter'
import type { ChainGateway } from './chain'
import type { Db } from './db'
import type { AppEnv } from './env'

export interface FiatRateSource {
  /** Units of `currency` per 1 USDC, with timestamp + source description. */
  usdcRate(currency: 'USD' | 'EUR' | 'GBP'): Promise<{ rate: string; source: string; timestamp: string }>
}

export interface AppContext {
  env: AppEnv
  db: Db
  chain: ChainGateway
  market: MarketDataProvider
  quotes: QuoteProvider
  fiat: FiatRateSource
  coingecko: CoinGeckoClient | null
  signingKey: SigningKeyPair | null
  publicKeys: PublicKeyRecord[]
  sessionSecret: string
  domain: string
  now: () => number
  metrics: Metrics
}

export class Metrics {
  readonly counters: Record<string, number> = {}
  readonly timings: Record<string, { count: number; totalMs: number; maxMs: number }> = {}
  inc(name: string, by = 1) {
    this.counters[name] = (this.counters[name] ?? 0) + by
  }
  time(name: string, ms: number) {
    const t = (this.timings[name] ??= { count: 0, totalMs: 0, maxMs: 0 })
    t.count++
    t.totalMs += ms
    t.maxMs = Math.max(t.maxMs, ms)
  }
  async measure<T>(name: string, fn: () => Promise<T>): Promise<T> {
    const s = Date.now()
    try {
      return await fn()
    } finally {
      this.time(name, Date.now() - s)
    }
  }
}
