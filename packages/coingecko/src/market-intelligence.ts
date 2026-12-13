import type { DataQuality, MarketObservation } from '@nomi/shared'
import { NATIVE_SOL_MINT, NomiError } from '@nomi/shared'
import { TtlCache } from './cache'
import type { CoinGeckoClient, OhlcvCandle, OnchainPool, OnchainTokenInfo } from './client'
import { compareDecimal, normalizeDecimal } from './decimal'

/** Assets whose pool balances count as real money. Anyone can mint a token; nobody can mint these. */
const TRUSTED_QUOTES = new Set([NATIVE_SOL_MINT, 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB'])
const POOLS_PER_TOKEN = 10
/** Bounds provider usage for wallets stuffed with spam tokens. */
const MAX_OBSERVED = 150
const MAX_VERIFIED = 25

export interface MarketDataProvider {
  readonly name: string
  observe(mints: string[]): Promise<MarketObservation[]>
  context(mint: string): Promise<MarketContext>
}

export interface MarketContext {
  mint: string
  fetchedAt: string
  pools: Array<{ address: string; name: string | null; dex: string | null; reserveUsd: string | null; volume24hUsd: string | null }>
  /** Daily close-to-close realized volatility (stdev of log returns, %), from top-pool OHLCV. A signal, not a forecast. */
  dailyVolatilityPct: string | null
  priceChange24hPct: string | null
  trades24h: { buys: number; sells: number } | null
  holders: { count: number | null; top10Pct: string | null } | null
  mintAuthority: string | null
  freezeAuthority: string | null
  gtScore: number | null
  gtVerified: boolean | null
  notes: string[]
}

export interface MarketIntelligenceOptions {
  /** Cache TTL for token observations. Defaults to 60s; never served past TTL. */
  observationTtlMs?: number
  contextTtlMs?: number
  now?: () => number
}

/**
 * Turns raw CoinGecko / GeckoTerminal data into normalized MarketObservations used by the eligibility engine.
 * Missing values stay null — nothing is fabricated.
 */
export class CoinGeckoMarketIntelligence implements MarketDataProvider {
  readonly name = 'coingecko'
  private readonly obsCache: TtlCache<MarketObservation>
  private readonly ctxCache: TtlCache<MarketContext>
  private readonly ttl: number
  private readonly ctxTtl: number
  private readonly now: () => number

  constructor(
    private readonly client: CoinGeckoClient,
    opts: MarketIntelligenceOptions = {},
  ) {
    this.now = opts.now ?? Date.now
    this.obsCache = new TtlCache(2_000, this.now)
    this.ctxCache = new TtlCache(500, this.now)
    this.ttl = opts.observationTtlMs ?? 60_000
    this.ctxTtl = opts.contextTtlMs ?? 5 * 60_000
  }

  async observe(mints: string[]): Promise<MarketObservation[]> {
    const unique = [...new Set(mints)]
    const result = new Map<string, MarketObservation>()
    const misses: string[] = []
    for (const m of unique) {
      const hit = this.obsCache.get(m)
      if (hit) {
        this.client.usage.cacheHits++
        result.set(m, { ...hit.value, cached: true })
      } else misses.push(m)
    }
    if (misses.length) {
      this.client.usage.cacheMisses += misses.length
      const fetchedAt = new Date(this.now()).toISOString()
      const wanted = misses.slice(0, MAX_OBSERVED)
      let tokens: Awaited<ReturnType<CoinGeckoClient['getOnchainTokens']>> = []
      let providerError: string | null = null
      try {
        tokens = await this.client.getOnchainTokens(wanted)
      } catch (e) {
        providerError = e instanceof NomiError ? `${e.code}: ${e.message}` : String(e)
      }
      const byMint = new Map(tokens.map((t) => [t.attributes.address, t]))
      const depth = await this.verifiedDepth(wanted.filter((m) => byMint.has(m) && !TRUSTED_QUOTES.has(m)).slice(0, MAX_VERIFIED))
      for (const m of misses) {
        const t = byMint.get(m)
        const obs = t ? toObservation(m, t, fetchedAt) : missing(m, fetchedAt, providerError ?? (wanted.includes(m) ? 'Token not indexed by GeckoTerminal' : 'Not evaluated: the wallet holds too many tokens'))
        // SOL, USDC and USDT are the yardstick itself; their own pool lists are flooded with fake pairs.
        if (t && !TRUSTED_QUOTES.has(m)) applyDepth(obs, depth.get(m) ?? null)
        // Only cache complete lookups; failures are retried next time.
        if (t && obs.liquidityUsd !== null) this.obsCache.set(m, obs, this.ttl)
        result.set(m, obs)
      }
    }
    return unique.map((m) => result.get(m)!)
  }

  /**
   * Dollars of SOL / USDC / USDT actually sitting in each token's pools.
   * total_reserve_in_usd values a pool at the token's own price, so a worthless token paired at an invented price can
   * report billions (seen live: "MONERO / SOL", $1.7B, 8 traders). Only the trusted side cannot be faked.
   * A token with no entry could not be verified.
   */
  private async verifiedDepth(mints: string[]): Promise<Map<string, string>> {
    const out = new Map<string, string>()
    const pairs = new Map<string, Array<{ mint: string; side: 'base' | 'quote' }>>()
    const listed: string[] = []
    for (let i = 0; i < mints.length; i += 4) {
      await Promise.all(
        mints.slice(i, i + 4).map(async (mint) => {
          try {
            const pools = await this.client.getTokenPools(mint)
            listed.push(mint)
            let n = 0
            for (const p of pools) {
              const base = p.relationships?.base_token?.data.id.replace(/^solana_/, '')
              const quote = p.relationships?.quote_token?.data.id.replace(/^solana_/, '')
              const other = base === mint ? quote : quote === mint ? base : undefined
              if (!other || !TRUSTED_QUOTES.has(other) || n++ >= POOLS_PER_TOKEN) continue
              const a = p.attributes.address
              pairs.set(a, [...(pairs.get(a) ?? []), { mint, side: base === mint ? 'quote' : 'base' }])
            }
          } catch {
            // Unverified: the eligibility engine treats unknown liquidity as restricted.
          }
        }),
      )
    }
    const sums = new Map(listed.map((m) => [m, 0n]))
    if (pairs.size) {
      let pools: OnchainPool[]
      try {
        pools = await this.client.getPoolsComposition([...pairs.keys()])
      } catch {
        return out
      }
      for (const p of pools) {
        for (const { mint, side } of pairs.get(p.attributes.address) ?? []) {
          const v = normalizeDecimal(side === 'quote' ? p.attributes.quote_token_liquidity_usd : p.attributes.base_token_liquidity_usd, 2)
          if (v === null) sums.delete(mint)
          else if (sums.has(mint)) sums.set(mint, sums.get(mint)! + cents(v))
        }
      }
    }
    for (const [m, c] of sums) out.set(m, normalizeDecimal(`${c / 100n}.${String(c % 100n).padStart(2, '0')}`, 2)!)
    return out
  }

  async context(mint: string): Promise<MarketContext> {
    const { value } = await this.ctxCache.getOrLoad(mint, this.ctxTtl, () => this.loadContext(mint))
    return value
  }

  private async loadContext(mint: string): Promise<MarketContext> {
    const notes: string[] = []
    const [poolsR, infoR] = await Promise.allSettled([this.client.getTokenPools(mint), this.client.getTokenInfo(mint)])
    const pools: OnchainPool[] = poolsR.status === 'fulfilled' ? poolsR.value : []
    if (poolsR.status === 'rejected') notes.push(`Pools unavailable: ${(poolsR.reason as Error).message}`)
    const info: OnchainTokenInfo | null = infoR.status === 'fulfilled' ? infoR.value : null
    if (infoR.status === 'rejected') notes.push(`Token info unavailable: ${(infoR.reason as Error).message}`)

    let candles: OhlcvCandle[] = []
    const top = pools[0]
    if (top) {
      try {
        candles = await this.client.getPoolOhlcv(top.attributes.address, 'day', 31)
      } catch (e) {
        notes.push(`OHLCV unavailable: ${(e as Error).message}`)
      }
    }
    const h24 = top?.attributes.transactions?.['h24']
    return {
      mint,
      fetchedAt: new Date(this.now()).toISOString(),
      pools: pools.slice(0, 5).map((p) => ({
        address: p.attributes.address,
        name: p.attributes.name ?? null,
        dex: p.relationships?.dex?.data.id ?? null,
        reserveUsd: normalizeDecimal(p.attributes.reserve_in_usd, 2),
        volume24hUsd: normalizeDecimal(p.attributes.volume_usd?.['h24'], 2),
      })),
      dailyVolatilityPct: realizedVolatilityPct(candles),
      priceChange24hPct: signedDecimal(top?.attributes.price_change_percentage?.['h24']),
      trades24h: h24 ? { buys: h24.buys ?? 0, sells: h24.sells ?? 0 } : null,
      holders: info?.holders
        ? { count: info.holders.count ?? null, top10Pct: normalizeDecimal(info.holders.distribution_percentage?.['top_10'], 4) }
        : null,
      mintAuthority: info?.mint_authority ?? null,
      freezeAuthority: info?.freeze_authority ?? null,
      gtScore: info?.gt_score ?? null,
      gtVerified: info?.gt_verified ?? null,
      notes,
    }
  }
}

function cents(v: string): bigint {
  const [w, f = ''] = v.split('.')
  return BigInt(w! + f.padEnd(2, '0'))
}

/** Liquidity used for decisions = min(reported, verified trusted side); unknown when it could not be verified. */
function applyDepth(o: MarketObservation, verified: string | null) {
  if (verified === null) {
    o.notes.push('Pool composition could not be verified; liquidity treated as unknown')
    o.liquidityUsd = null
  } else {
    if (o.liquidityUsd === null || compareDecimal(verified, o.liquidityUsd) < 0) o.liquidityUsd = verified
    o.notes.push('Liquidity counts only SOL, USDC and USDT held in the token\'s pools')
  }
  if (o.dataQuality === 'OK' && o.liquidityUsd === null) o.dataQuality = 'PARTIAL'
}

function toObservation(mint: string, t: { attributes: Record<string, any>; relationships?: any }, fetchedAt: string): MarketObservation {
  const a = t.attributes
  const priceUsd = normalizeDecimal(a.price_usd)
  const liquidityUsd = normalizeDecimal(a.total_reserve_in_usd, 2)
  const volume = normalizeDecimal(a.volume_usd?.h24, 2)
  const notes = ['GeckoTerminal does not return a per-price timestamp; priceTimestamp is the observation time.']
  let q: DataQuality = 'OK'
  if (!priceUsd) {
    q = 'MISSING'
    notes.push('No reference price')
  } else if (!liquidityUsd || !volume) {
    q = 'PARTIAL'
  }
  const topPool = t.relationships?.top_pools?.data?.[0]?.id as string | undefined
  return {
    mint,
    provider: 'geckoterminal',
    coingeckoId: a.coingecko_coin_id ?? null,
    symbol: a.symbol ?? null,
    name: a.name ?? null,
    priceUsd,
    priceTimestamp: priceUsd ? fetchedAt : null,
    liquidityUsd,
    volume24hUsd: volume,
    priceChange24hPct: null,
    topPoolAddress: topPool ? topPool.replace(/^solana_/, '') : null,
    poolCount: t.relationships?.top_pools?.data?.length ?? null,
    fetchedAt,
    dataQuality: q,
    cached: false,
    notes,
  }
}

function missing(mint: string, fetchedAt: string, why: string): MarketObservation {
  return {
    mint,
    provider: 'geckoterminal',
    coingeckoId: null,
    symbol: null,
    name: null,
    priceUsd: null,
    priceTimestamp: null,
    liquidityUsd: null,
    volume24hUsd: null,
    priceChange24hPct: null,
    topPoolAddress: null,
    poolCount: null,
    fetchedAt,
    dataQuality: 'MISSING',
    cached: false,
    notes: [why],
  }
}

/** Stdev of daily log returns (%). Market-signal statistics only — never used for token amounts. */
export function realizedVolatilityPct(candles: OhlcvCandle[]): string | null {
  const closes = [...candles].sort((a, b) => a.t - b.t).map((c) => c.c).filter((c) => c > 0)
  if (closes.length < 8) return null
  const r: number[] = []
  for (let i = 1; i < closes.length; i++) r.push(Math.log(closes[i]! / closes[i - 1]!))
  const mean = r.reduce((a, b) => a + b, 0) / r.length
  const variance = r.reduce((a, b) => a + (b - mean) ** 2, 0) / (r.length - 1)
  return (Math.sqrt(variance) * 100).toFixed(2)
}

function signedDecimal(v: unknown): string | null {
  if (v === null || v === undefined) return null
  const s = String(v)
  return /^-?\d+(\.\d+)?$/.test(s) ? s : null
}
