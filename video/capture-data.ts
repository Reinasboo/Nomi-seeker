/**
 * Runs Nomi's real engine on LIVE CoinGecko/GeckoTerminal data and LIVE Jupiter quotes for a demo wallet,
 * and stores everything the film shows. Nothing in the film's data scenes is typed in by hand.
 * With a paid key: COINGECKO_API_PLAN=pro COINGECKO_API_KEY=... npx tsx video/capture-data.ts
 */
import { writeFileSync } from 'node:fs'
import { CoinGeckoClient, CoinGeckoMarketIntelligence, type CoinGeckoPlan } from '@nomi/coingecko'
import { JupiterClient, JupiterQuoteProvider } from '@nomi/jupiter'
import { NATIVE_SOL_MINT as SOL, TOKEN_PROGRAM_ID, toBaseUnits, usdcMint } from '@nomi/shared'
import { defaultMerchantPolicy, defaultSpendingProfile, planPayment } from '@nomi/spend-engine'

const USDC = usdcMint('mainnet-beta')
const JUP = 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN'
const MNGO = 'MangoCzJ36AjZyKwVj3VnYU4GTonjfVEnJmvvWaxLac'
const OWNER = process.env.PROOF_WALLET ?? 'GDQNsucLLCg37SyTnbVGxDzG1yDkaKP7bExcfHtZf9Kb' // quote "taker" only; balances below are a demo wallet
const plan = (process.env.COINGECKO_API_PLAN as CoinGeckoPlan) || 'public'
const client = new CoinGeckoClient({ plan, apiKey: process.env.COINGECKO_API_KEY })
const cg = new CoinGeckoMarketIntelligence(client)
const h = (mint: string, amount: string, decimals: number) => ({ mint, account: OWNER, tokenProgram: TOKEN_PROGRAM_ID, decimals, amount: toBaseUnits(amount, decimals).toString(), isNative: mint === SOL, frozen: false })
const holdings = [h(SOL, '4.2', 9), h(USDC, '37.5', 6), h(JUP, '240', 6), h(MNGO, '1200', 6)]
const base = defaultSpendingProfile('film')
const profile = { ...base, rules: [...base.rules, { id: 'u', type: 'MIN_RESERVE' as const, mint: USDC, amount: '25000000', enabled: true }, { id: 'j', type: 'NEVER_SPEND' as const, mint: JUP, enabled: true }] }
const market = await cg.observe(holdings.map((x) => x.mint))
const result = await planPayment(
  { invoice: { id: 'film', settlementMint: USDC, settlementAmount: 24_500_000n, settlementDecimals: 6, expiresAt: new Date(Date.now() + 9e5).toISOString() }, wallet: { owner: OWNER, cluster: 'mainnet-beta', slot: '0', fetchedAt: new Date().toISOString(), holdings }, profile, merchantPolicy: defaultMerchantPolicy(USDC), market },
  new JupiterQuoteProvider(new JupiterClient({ apiKey: process.env.JUPITER_API_KEY })),
)
const context = await cg.context(SOL)
const pool = context.pools[0]!
const candles = await client.getPoolOhlcv(pool.address, 'day', 60)
const mngo = await cg.context(MNGO)
writeFileSync('video/data.json', JSON.stringify({ capturedAt: new Date().toISOString(), plan, holdings, market, result, context, candles, mngo, usage: client.usage }, null, 1))
console.log(plan, result.ok ? result.plan.contributions.map((c) => [c.symbol, c.inputAmount, c.minimumOutput, c.priceImpactBps, c.referenceValueMicroUsd]) : result.failure)
const ds = result.ok ? result.plan.decisions : result.failure.decisions
ds.forEach((d) => console.log(d.status, '|', d.explanation, '|', d.evidence.referencePriceUsd, d.evidence.liquidityUsd))
if (result.ok) console.log('guaranteed', result.plan.guaranteedSettlementOutput, result.plan.estimatedSwapCostMicroUsd, result.plan.decisionReasons)
console.log(pool, 'vol', context.dailyVolatilityPct, 'candles', candles.length, JSON.stringify(client.usage.byEndpoint))
