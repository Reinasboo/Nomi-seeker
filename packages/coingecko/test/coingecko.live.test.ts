/** LIVE: real CoinGecko / GeckoTerminal requests. Run with `npm run test:integration`. */
import { describe, expect, it } from 'vitest'
import { CoinGeckoClient, CoinGeckoMarketIntelligence, type CoinGeckoPlan } from '../src'

try {
  process.loadEnvFile('.env')
} catch {
  // no local .env: run on the public plan
}
const plan = (process.env.COINGECKO_API_PLAN as CoinGeckoPlan | undefined) || 'public'
const client = new CoinGeckoClient({ plan, apiKey: process.env.COINGECKO_API_KEY })
const SOL = 'So11111111111111111111111111111111111111112'
const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
const JUP = 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN'

describe(`CoinGecko live (${plan})`, () => {
  it('observes SOL, USDC, JUP with real prices and liquidity', async () => {
    const mi = new CoinGeckoMarketIntelligence(client)
    const obs = await mi.observe([SOL, USDC, JUP])
    for (const o of obs) {
      expect(Number(o.priceUsd)).toBeGreaterThan(0)
      // Verified liquidity needs pool composition, which only paid plans return.
      if (o.mint === JUP && plan === 'public') expect(o.liquidityUsd).toBeNull()
      else expect(Number(o.liquidityUsd)).toBeGreaterThan(0)
    }
    expect(obs.find((o) => o.mint === USDC)!.coingeckoId).toBe('usd-coin')
    console.log(obs.map((o) => `${o.symbol} $${o.priceUsd} liq $${o.liquidityUsd}`).join('\n'))
  })
  it('loads market context (pools, OHLCV volatility, holders)', async () => {
    const mi = new CoinGeckoMarketIntelligence(client)
    const ctx = await mi.context(JUP)
    expect(ctx.pools.length).toBeGreaterThan(0)
    expect(ctx.holders?.count).toBeGreaterThan(0)
    console.log(JSON.stringify({ vol: ctx.dailyVolatilityPct, holders: ctx.holders, mintAuth: ctx.mintAuthority, notes: ctx.notes }))
  })
  it('gets a coin reference price with provider timestamp', async () => {
    const p = await client.getSimplePrices(['solana'])
    expect(p['solana']!.usd).toBeGreaterThan(0)
    expect(p['solana']!.lastUpdatedAt).toBeGreaterThan(1_700_000_000)
  })
})
