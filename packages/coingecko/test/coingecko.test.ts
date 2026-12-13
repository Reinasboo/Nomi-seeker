/**
 * Unit tests with MOCKED HTTP responses (clearly labelled fixtures shaped like real GeckoTerminal JSON,
 * captured 2026-12-12). Live behaviour is covered by coingecko.live.test.ts.
 */
import { NomiError } from '@nomi/shared'
import { describe, expect, it, vi } from 'vitest'
import {
  CoinGeckoClient,
  CoinGeckoMarketIntelligence,
  compareDecimal,
  normalizeDecimal,
  realizedVolatilityPct,
  resolveCoinGeckoConfig,
  RateLimiter,
} from '../src'

const JUP = 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN'
const MOCK_TOKEN = {
  data: {
    id: `solana_${JUP}`,
    type: 'token',
    attributes: {
      address: JUP,
      name: 'Jupiter',
      symbol: 'JUP',
      decimals: 6,
      coingecko_coin_id: 'jupiter-exchange-solana',
      price_usd: '0.1938670152',
      total_reserve_in_usd: '3110965.05440580550923183830193639',
      volume_usd: { h24: '2698475.78602886' },
    },
    relationships: { top_pools: { data: [{ id: 'solana_C8Gr6AUuq9hEdSYJzoEpNcdjpojPZwqG5MtQbeouNNwg' }] } },
  },
}

const SOL = 'So11111111111111111111111111111111111111112'
const FAKE = 'Fake111111111111111111111111111111111111111'
const pool = (address: string, base: string, quote: string, sides: [string, string] | null) => ({
  id: `solana_${address}`,
  type: 'pool',
  attributes: { address, name: 'X / Y', reserve_in_usd: '1700000000', ...(sides ? { base_token_liquidity_usd: sides[0], quote_token_liquidity_usd: sides[1] } : {}) },
  relationships: { base_token: { data: { id: `solana_${base}` } }, quote_token: { data: { id: `solana_${quote}` } } },
})
const P1 = 'C8Gr6AUuq9hEdSYJzoEpNcdjpojPZwqG5MtQbeouNNwg'
const P2 = 'Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE'
/** MOCK GeckoTerminal: token data, pool list, and per-side pool composition. */
const market = (token: unknown, list: unknown[], composition: unknown[]) => (url: string) => ({ status: 200, body: url.includes('/pools/multi/') ? { data: composition } : url.includes('/pools?') ? { data: list } : token })

function mockFetch(handler: (url: string, init?: RequestInit) => { status: number; body: unknown; headers?: Record<string, string> }) {
  return vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const r = handler(String(url), init)
    return new Response(JSON.stringify(r.body), { status: r.status, headers: { 'content-type': 'application/json', ...(r.headers ?? {}) } })
  }) as unknown as typeof fetch
}

describe('config', () => {
  it('uses plan-specific hosts and auth headers', () => {
    expect(resolveCoinGeckoConfig({ plan: 'public' }).onchainBaseUrl).toBe('https://api.geckoterminal.com/api/v2')
    const demo = resolveCoinGeckoConfig({ plan: 'demo', apiKey: 'k' })
    expect(demo.headers['x-cg-demo-api-key']).toBe('k')
    expect(demo.onchainBaseUrl).toBe('https://api.coingecko.com/api/v3/onchain')
    const pro = resolveCoinGeckoConfig({ plan: 'analyst', apiKey: 'k' })
    expect(pro.headers['x-cg-pro-api-key']).toBe('k')
    expect(pro.coinsBaseUrl).toBe('https://pro-api.coingecko.com/api/v3')
  })
  it('refuses keyed plans without a key', () => {
    expect(() => resolveCoinGeckoConfig({ plan: 'pro' })).toThrow(NomiError)
  })
})

describe('client', () => {
  it('validates and returns token data', async () => {
    const f = mockFetch(() => ({ status: 200, body: MOCK_TOKEN }))
    const c = new CoinGeckoClient({ plan: 'public', fetchImpl: f })
    const [t] = await c.getOnchainTokens([JUP])
    expect(t!.attributes.symbol).toBe('JUP')
    expect(c.usage.requests).toBe(1)
  })
  it('rejects malformed provider responses', async () => {
    const f = mockFetch(() => ({ status: 200, body: { data: { foo: 1 } } }))
    const c = new CoinGeckoClient({ plan: 'public', fetchImpl: f })
    await expect(c.getOnchainTokens([JUP])).rejects.toMatchObject({ code: 'PROVIDER_BAD_RESPONSE' })
  })
  it('retries 429 then succeeds', async () => {
    let n = 0
    const f = mockFetch(() => (n++ === 0 ? { status: 429, body: {}, headers: { 'retry-after': '0' } } : { status: 200, body: MOCK_TOKEN }))
    const c = new CoinGeckoClient({ plan: 'public', fetchImpl: f })
    await c.getOnchainTokens([JUP])
    expect(c.usage.rateLimited).toBe(1)
    expect(c.usage.retries).toBe(1)
  })
  it('surfaces persistent rate limiting as PROVIDER_RATE_LIMITED', async () => {
    const f = mockFetch(() => ({ status: 429, body: {}, headers: { 'retry-after': '0' } }))
    const c = new CoinGeckoClient({ plan: 'public', fetchImpl: f, maxRetries: 1 })
    await expect(c.getOnchainTokens([JUP])).rejects.toMatchObject({ code: 'PROVIDER_RATE_LIMITED' })
  })
  it('rejects invalid mint input (path injection) before any request', async () => {
    const f = mockFetch(() => ({ status: 200, body: MOCK_TOKEN }))
    const c = new CoinGeckoClient({ plan: 'public', fetchImpl: f })
    await expect(c.getOnchainTokens(['not/a-mint?x=1'])).rejects.toMatchObject({ code: 'VALIDATION' })
    expect(f).not.toHaveBeenCalled()
  })
  it('sends the api key header to the keyed CoinGecko host', async () => {
    let seen: Record<string, string> = {}
    const f = mockFetch((_u, init) => {
      seen = init?.headers as Record<string, string>
      return { status: 200, body: MOCK_TOKEN }
    })
    const c = new CoinGeckoClient({ plan: 'demo', apiKey: 'secret', fetchImpl: f })
    await c.getOnchainTokens([JUP])
    expect(seen['x-cg-demo-api-key']).toBe('secret')
    expect((f as any).mock.calls[0][0]).toContain('api.coingecko.com/api/v3/onchain/')
  })
})

describe('market intelligence', () => {
  it('normalizes observations and caches them within TTL only', async () => {
    let t = 1_000_000
    const f = mockFetch(market(MOCK_TOKEN, [pool(P1, JUP, SOL, null)], [pool(P1, JUP, SOL, ['5000000', '4000000'])]))
    const c = new CoinGeckoClient({ plan: 'public', fetchImpl: f })
    const mi = new CoinGeckoMarketIntelligence(c, { observationTtlMs: 60_000, now: () => t })
    const [o] = await mi.observe([JUP])
    expect(o).toMatchObject({
      priceUsd: '0.1938670152',
      liquidityUsd: '3110965.05',
      volume24hUsd: '2698475.78',
      coingeckoId: 'jupiter-exchange-solana',
      dataQuality: 'OK',
      cached: false,
    })
    expect(o!.topPoolAddress).toBe('C8Gr6AUuq9hEdSYJzoEpNcdjpojPZwqG5MtQbeouNNwg')
    t += 30_000
    expect((await mi.observe([JUP]))[0]!.cached).toBe(true)
    t += 31_000
    expect((await mi.observe([JUP]))[0]!.cached).toBe(false)
    expect(f).toHaveBeenCalledTimes(6) // token + pool list + composition, twice (the cached read made none)
  })
  it('a fake pool reporting billions counts only the real SOL in it', async () => {
    const token = { data: { ...MOCK_TOKEN.data, attributes: { ...MOCK_TOKEN.data.attributes, total_reserve_in_usd: '1700000000' } } }
    const f = mockFetch(market(token, [pool(P1, JUP, SOL, null)], [pool(P1, JUP, SOL, ['1699999000', '1000.55'])]))
    const [o] = await new CoinGeckoMarketIntelligence(new CoinGeckoClient({ plan: 'public', fetchImpl: f })).observe([JUP])
    expect(o!.liquidityUsd).toBe('1000.55')
  })
  it('pools paired with an untrusted token add no liquidity', async () => {
    const f = mockFetch(market(MOCK_TOKEN, [pool(P1, JUP, FAKE, null), pool(P2, SOL, JUP, null)], [pool(P2, SOL, JUP, ['250', '900000'])]))
    const [o] = await new CoinGeckoMarketIntelligence(new CoinGeckoClient({ plan: 'public', fetchImpl: f })).observe([JUP])
    expect(o!.liquidityUsd).toBe('250')
  })
  it('liquidity is unknown (not trusted, not cached) when pool composition is unavailable', async () => {
    const f = mockFetch(market(MOCK_TOKEN, [pool(P1, JUP, SOL, null)], [pool(P1, JUP, SOL, null)]))
    const mi = new CoinGeckoMarketIntelligence(new CoinGeckoClient({ plan: 'public', fetchImpl: f }))
    expect((await mi.observe([JUP]))[0]).toMatchObject({ liquidityUsd: null, dataQuality: 'PARTIAL' })
    expect((await mi.observe([JUP]))[0]!.cached).toBe(false)
  })
  it('reports MISSING (never fabricates) when the provider fails', async () => {
    const f = mockFetch(() => ({ status: 503, body: {} }))
    const c = new CoinGeckoClient({ plan: 'public', fetchImpl: f, maxRetries: 0 })
    const mi = new CoinGeckoMarketIntelligence(c)
    const [o] = await mi.observe([JUP])
    expect(o!.dataQuality).toBe('MISSING')
    expect(o!.priceUsd).toBeNull()
    expect(o!.notes.join(' ')).toMatch(/PROVIDER_UNAVAILABLE/)
  })
})

describe('helpers', () => {
  it('normalizeDecimal', () => {
    expect(normalizeDecimal('0012.500')).toBe('12.5')
    expect(normalizeDecimal(1e-7)).toBe('0.0000001')
    expect(normalizeDecimal('-1')).toBeNull()
    expect(normalizeDecimal('abc')).toBeNull()
    expect(normalizeDecimal(null)).toBeNull()
  })
  it('compareDecimal', () => {
    expect(compareDecimal('10.5', '9.99')).toBe(1)
    expect(compareDecimal('0.1', '0.10')).toBe(0)
  })
  it('volatility needs enough candles', () => {
    expect(realizedVolatilityPct([])).toBeNull()
    const flat = Array.from({ length: 10 }, (_, i) => ({ t: i, o: 1, h: 1, l: 1, c: 1, v: 1 }))
    expect(realizedVolatilityPct(flat)).toBe('0.00')
  })
  it('rate limiter waits when the window is full', async () => {
    let t = 0
    const sleeps: number[] = []
    const rl = new RateLimiter(
      2,
      () => t,
      async (ms) => {
        sleeps.push(ms)
        t += ms
      },
    )
    await rl.acquire()
    await rl.acquire()
    await rl.acquire()
    expect(sleeps.length).toBe(1)
  })
})
