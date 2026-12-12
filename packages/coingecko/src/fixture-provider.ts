import type { MarketObservation } from '@nomi/shared'
import type { MarketContext, MarketDataProvider } from './market-intelligence'

/**
 * FIXTURE provider — clearly labelled test/demo data (provider: 'fixture').
 * Used only in unit tests and when explicitly configured with MARKET_DATA_PROVIDER=fixture.
 * Never presented as live CoinGecko data: the API and UI surface provider = 'fixture'.
 */
export class FixtureMarketProvider implements MarketDataProvider {
  readonly name = 'fixture'
  constructor(
    private readonly data: Record<string, Partial<MarketObservation>>,
    private readonly now: () => number = Date.now,
  ) {}
  async observe(mints: string[]): Promise<MarketObservation[]> {
    const fetchedAt = new Date(this.now()).toISOString()
    return mints.map((mint) => {
      const d = this.data[mint]
      return {
        mint,
        provider: 'fixture',
        coingeckoId: d?.coingeckoId ?? null,
        symbol: d?.symbol ?? null,
        name: d?.name ?? null,
        priceUsd: d?.priceUsd ?? null,
        priceTimestamp: d?.priceTimestamp ?? (d?.priceUsd ? fetchedAt : null),
        liquidityUsd: d?.liquidityUsd ?? null,
        volume24hUsd: d?.volume24hUsd ?? null,
        priceChange24hPct: d?.priceChange24hPct ?? null,
        topPoolAddress: d?.topPoolAddress ?? null,
        poolCount: d?.poolCount ?? null,
        fetchedAt,
        dataQuality: d?.dataQuality ?? (d?.priceUsd ? 'OK' : 'MISSING'),
        cached: false,
        notes: ['FIXTURE DATA — not live market data', ...(d?.notes ?? [])],
      }
    })
  }
  async context(mint: string): Promise<MarketContext> {
    return {
      mint,
      fetchedAt: new Date(this.now()).toISOString(),
      pools: [],
      dailyVolatilityPct: null,
      priceChange24hPct: null,
      trades24h: null,
      holders: null,
      mintAuthority: null,
      freezeAuthority: null,
      gtScore: null,
      gtVerified: null,
      notes: ['FIXTURE DATA — no market context'],
    }
  }
}
