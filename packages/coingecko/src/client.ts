import { NomiError } from '@nomi/shared'
import type { z } from 'zod'
import { resolveCoinGeckoConfig, type CoinGeckoConfig, type ResolvedCoinGeckoConfig } from './config'
import { emptyUsage, getJson, RateLimiter, type UsageStats } from './http'
import {
  OhlcvResponse,
  OnchainPoolsResponse,
  OnchainTokenInfoResponse,
  OnchainTokenResponse,
  OnchainTokensResponse,
  SimplePriceResponse,
} from './schemas'

export type OnchainToken = z.infer<typeof OnchainTokenResponse>['data']
export type OnchainPool = z.infer<typeof OnchainPoolsResponse>['data'][number]
export type OnchainTokenInfo = z.infer<typeof OnchainTokenInfoResponse>['data']['attributes']
export type OhlcvCandle = { t: number; o: number; h: number; l: number; c: number; v: number }

const NETWORK = 'solana'
const MINT_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/

/**
 * Thin, validated CoinGecko / GeckoTerminal client. Server-side only: it carries the API key.
 * Every response is schema-validated; invalid payloads raise PROVIDER_BAD_RESPONSE.
 */
export class CoinGeckoClient {
  readonly config: ResolvedCoinGeckoConfig
  readonly usage: UsageStats = emptyUsage()
  private readonly limiter: RateLimiter

  constructor(cfg: CoinGeckoConfig) {
    this.config = resolveCoinGeckoConfig(cfg)
    this.limiter = new RateLimiter(this.config.requestsPerMinute)
  }

  private async get<S extends z.ZodTypeAny>(base: 'coins' | 'onchain', path: string, schema: S, endpoint: string): Promise<z.infer<S>> {
    const root = base === 'coins' ? this.config.coinsBaseUrl : this.config.onchainBaseUrl
    const json = await getJson({
      url: `${root}${path}`,
      headers: this.config.headers,
      endpoint,
      timeoutMs: this.config.timeoutMs,
      maxRetries: this.config.maxRetries,
      fetchImpl: this.config.fetchImpl,
      limiter: this.limiter,
      usage: this.usage,
    })
    const parsed = schema.safeParse(json)
    if (!parsed.success) {
      throw new NomiError('PROVIDER_BAD_RESPONSE', `CoinGecko ${endpoint}: unexpected response shape`, parsed.error.issues.slice(0, 5))
    }
    return parsed.data
  }

  /** On-chain token data (price, total reserve, 24h volume, coingecko id) for up to 30 mints per call. */
  async getOnchainTokens(mints: string[]): Promise<OnchainToken[]> {
    mints.forEach(assertMint)
    const out: OnchainToken[] = []
    for (let i = 0; i < mints.length; i += 30) {
      const chunk = mints.slice(i, i + 30)
      if (chunk.length === 1) {
        try {
          const r = await this.get('onchain', `/networks/${NETWORK}/tokens/${chunk[0]}`, OnchainTokenResponse, 'onchain/token')
          out.push(r.data)
        } catch (e) {
          if (!(e instanceof NomiError && e.code === 'NOT_FOUND')) throw e
        }
      } else {
        const r = await this.get('onchain', `/networks/${NETWORK}/tokens/multi/${chunk.join(',')}`, OnchainTokensResponse, 'onchain/tokens-multi')
        out.push(...r.data)
      }
    }
    return out
  }

  async getTokenPools(mint: string): Promise<OnchainPool[]> {
    assertMint(mint)
    const r = await this.get('onchain', `/networks/${NETWORK}/tokens/${mint}/pools?page=1`, OnchainPoolsResponse, 'onchain/token-pools')
    return r.data
  }

  /** Pools by address with per-side composition (how many dollars of each token the pool really holds). */
  async getPoolsComposition(pools: string[]): Promise<OnchainPool[]> {
    pools.forEach(assertMint)
    const out: OnchainPool[] = []
    for (let i = 0; i < pools.length; i += 30) {
      const r = await this.get('onchain', `/networks/${NETWORK}/pools/multi/${pools.slice(i, i + 30).join(',')}?include_composition=true`, OnchainPoolsResponse, 'onchain/pools-multi')
      out.push(...r.data)
    }
    return out
  }

  /** Token info: holder distribution, mint/freeze authority, GT score (risk *signals*, not guarantees). */
  async getTokenInfo(mint: string): Promise<OnchainTokenInfo> {
    assertMint(mint)
    const r = await this.get('onchain', `/networks/${NETWORK}/tokens/${mint}/info`, OnchainTokenInfoResponse, 'onchain/token-info')
    return r.data.attributes
  }

  async getPoolOhlcv(pool: string, timeframe: 'day' | 'hour' = 'day', limit = 30): Promise<OhlcvCandle[]> {
    assertMint(pool)
    const r = await this.get(
      'onchain',
      `/networks/${NETWORK}/pools/${pool}/ohlcv/${timeframe}?limit=${Math.min(Math.max(limit, 1), 1000)}`,
      OhlcvResponse,
      'onchain/pool-ohlcv',
    )
    return r.data.attributes.ohlcv_list.map(([t, o, h, l, c, v]) => ({ t, o, h, l, c, v }))
  }

  /**
   * Price of one unit of `coinId` in a fiat currency, with the provider timestamp (used for EUR/GBP invoices).
   */
  async getFiatPrice(coinId: string, currency: 'usd' | 'eur' | 'gbp'): Promise<{ price: number; lastUpdatedAt: number | null }> {
    if (!/^[a-z0-9-]+$/.test(coinId)) throw new NomiError('VALIDATION', 'Invalid coin id')
    const r = await this.get(
      'coins',
      `/simple/price?ids=${coinId}&vs_currencies=${currency}&include_last_updated_at=true`,
      SimplePriceResponse,
      'coins/simple-price',
    )
    const row = r[coinId] as Record<string, unknown> | undefined
    const price = row?.[currency]
    if (typeof price !== 'number' || !(price > 0)) throw new NomiError('PROVIDER_BAD_RESPONSE', `No ${currency} price for ${coinId}`)
    return { price, lastUpdatedAt: typeof row?.['last_updated_at'] === 'number' ? (row['last_updated_at'] as number) : null }
  }

  /** Coin reference price with provider timestamp (coins API). */
  async getSimplePrices(coinIds: string[]): Promise<Record<string, { usd?: number; lastUpdatedAt?: number }>> {
    const ids = coinIds.filter((id) => /^[a-z0-9-]+$/.test(id))
    if (ids.length === 0) return {}
    const r = await this.get(
      'coins',
      `/simple/price?ids=${ids.join(',')}&vs_currencies=usd&include_last_updated_at=true`,
      SimplePriceResponse,
      'coins/simple-price',
    )
    const out: Record<string, { usd?: number; lastUpdatedAt?: number }> = {}
    for (const [k, v] of Object.entries(r)) out[k] = { usd: v.usd, lastUpdatedAt: v.last_updated_at }
    return out
  }
}

function assertMint(m: string) {
  if (!MINT_RE.test(m)) throw new NomiError('VALIDATION', `Invalid Solana address: ${m}`)
}
