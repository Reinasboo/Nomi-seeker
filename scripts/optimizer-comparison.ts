/**
 * Reproducible optimizer comparison (build §16.5).
 *
 * Runs N seeded wallet/invoice/policy/market scenarios through
 *   (a) a conventional lowest-cost eligible single-asset router (no knowledge of user policies), and
 *   (b) Nomi's portfolio-aware constrained optimizer,
 * using the deterministic FIXTURE quote provider (simulated AMMs, labelled 'fixture').
 *
 * The results are whatever the code measures; nothing is tuned to make Nomi look better.
 * Usage: npx tsx scripts/optimizer-comparison.ts [scenarios=100] [seed=42]
 */
import { writeFileSync, mkdirSync } from 'node:fs'
import type { MarketObservation, SpendingProfile, SpendingRule, TokenHolding } from '@nomi/shared'
import { DEFAULT_FEE_MODEL, baselineSingleAsset, computeSpendable, defaultMerchantPolicy, defaultSpendingProfile, evaluateAsset, FixtureQuoteProvider, planPayment } from '@nomi/spend-engine'
import { NATIVE_SOL_MINT, TOKEN_PROGRAM_ID, formatUsd } from '@nomi/shared'

const N = Number(process.argv[2] ?? 100)
const SEED = Number(process.argv[3] ?? 42)
const NOW = Date.parse('2026-12-12T12:00:00Z')
const OWNER = '5Q544fKrFoe6tsEbD7S8EmxGTJYAKtTVhAW5Q5pge4j1'
const SOL = NATIVE_SOL_MINT
const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
const USDT = 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB'
const JUP = 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN'
const BONK = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263'
const MEME = 'Meme1111111111111111111111111111111111111111'
const STABLE = new Set([USDC, USDT])

// mulberry32 PRNG — deterministic per seed
function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const ASSETS = [
  { mint: USDC, dec: 6, price: 1, liq: 300_000_000, rate: 1_000_000n, depth: 10n ** 16n, fee: 0 },
  { mint: USDT, dec: 6, price: 1, liq: 200_000_000, rate: 1_000_000n, depth: 10n ** 16n, fee: 1 },
  { mint: SOL, dec: 9, price: 100, liq: 500_000_000, rate: 100_000_000n, depth: 5n * 10n ** 13n, fee: 5 },
  { mint: JUP, dec: 6, price: 0.5, liq: 3_000_000, rate: 500_000n, depth: 3n * 10n ** 11n, fee: 10 },
  { mint: BONK, dec: 5, price: 0.00002, liq: 20_000_000, rate: 20n, depth: 2n * 10n ** 12n, fee: 10 },
  { mint: MEME, dec: 6, price: 0.9, liq: 40_000, rate: 900_000n, depth: 4n * 10n ** 9n, fee: 30 },
]

function toUnits(usd: number, price: number, dec: number): bigint {
  return BigInt(Math.floor((usd / price) * 10 ** Math.min(dec, 9))) * 10n ** BigInt(Math.max(0, dec - 9))
}

interface Scenario {
  i: number
  invoiceUnits: bigint
  holdings: TokenHolding[]
  profile: SpendingProfile
  market: MarketObservation[]
  quotes: ConstructorParameters<typeof FixtureQuoteProvider>[0]
  acceptedMints: string[]
}

function makeScenario(i: number, r: () => number): Scenario {
  const invoiceUsd = Math.round((5 + r() * 295) * 100) / 100
  const holdings: TokenHolding[] = []
  const quotes: Scenario['quotes'] = {}
  const market: MarketObservation[] = []
  for (const a of ASSETS) {
    const include = a.mint === SOL ? true : r() < 0.6
    const ts = new Date(NOW - (r() < 0.08 ? 15 * 60_000 : 20_000)).toISOString() // ~8% stale data
    const liq = a.mint === JUP && r() < 0.25 ? 15_000 : a.liq // sometimes JUP liquidity collapses
    market.push({
      mint: a.mint,
      provider: 'fixture',
      coingeckoId: a.mint === MEME ? null : 'cg-' + a.mint.slice(0, 4),
      symbol: null,
      name: null,
      priceUsd: String(a.price),
      priceTimestamp: ts,
      liquidityUsd: String(liq),
      volume24hUsd: '1000000',
      priceChange24hPct: null,
      topPoolAddress: null,
      poolCount: 1,
      fetchedAt: ts,
      dataQuality: 'OK',
      cached: false,
      notes: ['FIXTURE'],
    })
    // Simulated AMM depth scales with liquidity
    const depth = a.mint === JUP && liq < 100_000 ? 2n * 10n ** 9n : a.depth
    quotes[a.mint] = { rate: a.rate, inputDecimals: a.dec, depth, feeBps: a.fee }
    if (!include) continue
    const usd = a.mint === SOL ? 0.5 + r() * 400 : r() * 250
    holdings.push({ mint: a.mint, account: a.mint === SOL ? OWNER : a.mint.slice(0, 32) + 'A', tokenProgram: TOKEN_PROGRAM_ID, decimals: a.dec, amount: toUnits(usd, a.price, a.dec).toString(), isNative: a.mint === SOL, frozen: false })
  }
  const strategies = ['STABLECOINS_FIRST', 'LOWEST_COST', 'PRESERVE_SELECTED', 'OPTIMIZE_WITHIN_RULES'] as const
  const rules: SpendingRule[] = [
    { id: 'liq', type: 'MIN_LIQUIDITY_USD', amountUsd: '50000', enabled: true },
    { id: 'age', type: 'MAX_DATA_AGE_SECONDS', seconds: 120, enabled: true },
  ]
  if (r() < 0.7) rules.push({ id: 'sol', type: 'MIN_RESERVE', mint: SOL, amount: toUnits(10 + r() * 90, 100, 9).toString(), enabled: true })
  if (r() < 0.4) rules.push({ id: 'usdc', type: 'MIN_RESERVE', mint: USDC, amount: toUnits(10 + r() * 60, 1, 6).toString(), enabled: true })
  if (r() < 0.25) rules.push({ id: 'never', type: 'NEVER_SPEND', mint: [JUP, BONK, USDT][Math.floor(r() * 3)]!, enabled: true })
  if (r() < 0.15) rules.push({ id: 'pct', type: 'MAX_PERCENT_OF_HOLDING', mint: SOL, bps: 2_000 + Math.floor(r() * 5_000), enabled: true })
  const profile: SpendingProfile = { ...defaultSpendingProfile('p', new Date(NOW).toISOString()), strategy: strategies[Math.floor(r() * 4)]!, rules }
  const acceptedMints = r() < 0.2 ? [SOL, USDC] : []
  return { i, invoiceUnits: toUnits(invoiceUsd, 1, 6), holdings, profile, market, quotes, acceptedMints }
}

interface Row {
  success: boolean
  cost: bigint
  conversions: number
  impactBps: number
  protectedViolation: boolean
  policyViolation: boolean
  preferenceSatisfied: boolean
  used: string[]
}

async function main() {
  const r = rng(SEED)
  const base: Row[] = []
  const nomi: Row[] = []
  let quoteCallsNomi = 0
  let quoteCallsBase = 0
  for (let i = 0; i < N; i++) {
    const s = makeScenario(i, r)
    const merchantPolicy = { ...defaultMerchantPolicy(USDC), acceptedMints: s.acceptedMints }
    const invoice = { id: `inv_${i}`, settlementMint: USDC, settlementAmount: s.invoiceUnits, settlementDecimals: 6, expiresAt: new Date(NOW + 900_000).toISOString() }
    const wallet = { owner: OWNER, cluster: 'mainnet-beta' as const, slot: '1', fetchedAt: new Date(NOW).toISOString(), holdings: s.holdings }
    const evals = new Map(s.holdings.map((h) => [h.mint, evaluateAsset({ holding: h, observation: s.market.find((m) => m.mint === h.mint), profile: s.profile, merchantPolicy, cluster: 'mainnet-beta', fee: DEFAULT_FEE_MODEL, now: NOW })]))
    const eligibleStableCap = s.holdings.filter((h) => STABLE.has(h.mint) && evals.get(h.mint)!.decision.status === 'ELIGIBLE').reduce((a, h) => a + evals.get(h.mint)!.spendable.maxSpendable, 0n)

    const classify = (used: Array<{ mint: string; amount: bigint }>, success: boolean, cost: bigint, impact: number): Row => {
      const protectedViolation = used.some((u) => u.amount > computeSpendable(s.holdings.find((h) => h.mint === u.mint)!, s.profile, DEFAULT_FEE_MODEL).maxSpendable)
      const policyViolation = used.some((u) => {
        const st = evals.get(u.mint)!.decision.status
        return st !== 'ELIGIBLE' && st !== 'ELIGIBLE_WITH_WARNING'
      })
      const onlyStable = used.every((u) => STABLE.has(u.mint))
      const prefOk = success && !policyViolation && !protectedViolation && (s.profile.strategy !== 'STABLECOINS_FIRST' || eligibleStableCap < s.invoiceUnits || onlyStable)
      return { success, cost, conversions: used.filter((u) => u.mint !== USDC).length, impactBps: impact, protectedViolation, policyViolation, preferenceSatisfied: prefOk, used: used.map((u) => u.mint) }
    }

    const qb = new FixtureQuoteProvider(s.quotes)
    const b = await baselineSingleAsset(invoice, wallet, s.market, qb, 50)
    quoteCallsBase += qb.calls
    base.push(classify(b.ok ? [{ mint: b.inputMint!, amount: b.inputAmount }] : [], b.ok, b.costMicroUsd, b.priceImpactBps))

    const qn = new FixtureQuoteProvider(s.quotes)
    const p = await planPayment({ invoice, wallet, profile: s.profile, merchantPolicy, market: s.market, now: NOW }, qn)
    quoteCallsNomi += qn.calls
    if (p.ok) {
      nomi.push(
        classify(
          p.plan.contributions.map((c) => ({ mint: c.inputMint, amount: BigInt(c.inputAmount) })),
          true,
          BigInt(p.plan.estimatedSwapCostMicroUsd),
          Math.max(0, ...p.plan.contributions.map((c) => c.priceImpactBps)),
        ),
      )
    } else nomi.push(classify([], false, 0n, 0))
  }

  const summarize = (rows: Row[]) => {
    const ok = rows.filter((x) => x.success)
    return {
      successRate: pct(ok.length, rows.length),
      successes: ok.length,
      protectedViolations: rows.filter((x) => x.protectedViolation).length,
      policyViolations: rows.filter((x) => x.policyViolation).length,
      compliantSuccesses: rows.filter((x) => x.success && !x.protectedViolation && !x.policyViolation).length,
      preferenceSatisfied: rows.filter((x) => x.preferenceSatisfied).length,
      avgCost: ok.length ? ok.reduce((a, x) => a + x.cost, 0n) / BigInt(ok.length) : 0n,
      avgImpact: ok.length ? (ok.reduce((a, x) => a + x.impactBps, 0) / ok.length).toFixed(1) : '0',
      avgConversions: ok.length ? (ok.reduce((a, x) => a + x.conversions, 0) / ok.length).toFixed(2) : '0',
      multiAsset: ok.filter((x) => x.used.length > 1).length,
    }
  }
  const bothOk = base.map((b, i) => [b, nomi[i]!] as const).filter(([b, n]) => b.success && n.success)
  const sb = summarize(base)
  const sn = summarize(nomi)
  const pairedCostBase = bothOk.length ? bothOk.reduce((a, [b]) => a + b.cost, 0n) / BigInt(bothOk.length) : 0n
  const pairedCostNomi = bothOk.length ? bothOk.reduce((a, [, n]) => a + n.cost, 0n) / BigInt(bothOk.length) : 0n
  const onlyNomi = base.filter((b, i) => !b.success && nomi[i]!.success).length
  const onlyBase = base.filter((b, i) => b.success && !nomi[i]!.success).length
  const onlyBaseCompliant = base.filter((b, i) => b.success && !b.policyViolation && !b.protectedViolation && !nomi[i]!.success).length

  const md = `# Optimizer comparison — measured results

Generated by \`npx tsx scripts/optimizer-comparison.ts ${N} ${SEED}\` on ${new Date().toISOString()}.

**Data source:** deterministic FIXTURE quote provider (simulated constant-depth AMMs) and FIXTURE market observations.
These are reproducible simulations, not live market results. Re-running with the same seed yields identical numbers.

Scenarios: ${N} seeded wallets (SOL always present; USDC/USDT/JUP/BONK/unverified token each ~60%), invoices $5–$300,
random reserve / never-spend / max-percent rules, ~8% stale market data, ~25% collapsed JUP liquidity, ~20% merchants restricting accepted assets.

| Metric | Conventional single-asset router | Nomi constrained optimizer |
|---|---|---|
| Payment success rate | ${sb.successRate} (${sb.successes}/${N}) | ${sn.successRate} (${sn.successes}/${N}) |
| Successes that respect all user + merchant rules | ${sb.compliantSuccesses} | ${sn.compliantSuccesses} |
| Protected-balance violations | ${sb.protectedViolations} | ${sn.protectedViolations} |
| Asset-policy violations (prohibited / unaccepted / illiquid / stale / unverified asset used) | ${sb.policyViolations} | ${sn.policyViolations} |
| User preference satisfied | ${sb.preferenceSatisfied} | ${sn.preferenceSatisfied} |
| Avg execution cost vs reference (successful payments) | ${formatUsd(sb.avgCost, 4)} | ${formatUsd(sn.avgCost, 4)} |
| Avg cost on scenarios both paid (n=${bothOk.length}) | ${formatUsd(pairedCostBase, 4)} | ${formatUsd(pairedCostNomi, 4)} |
| Avg max price impact (bps) | ${sb.avgImpact} | ${sn.avgImpact} |
| Avg conversions per payment | ${sb.avgConversions} | ${sn.avgConversions} |
| Multi-asset payments | ${sb.multiAsset} | ${sn.multiAsset} |
| Quote requests issued | ${quoteCallsBase} | ${quoteCallsNomi} |

- Scenarios only Nomi could pay: **${onlyNomi}** (typically: no single asset covered the invoice, but a compliant basket did).
- Scenarios only the baseline paid: **${onlyBase}**, of which **${onlyBaseCompliant}** were compliant with the user's rules.
  The rest were "successes" only because the baseline spent protected, prohibited, illiquid or stale-priced assets.

## Interpretation
${interpret(sb, sn)}
`
  mkdirSync('docs', { recursive: true })
  writeFileSync('docs/OPTIMIZER_COMPARISON.md', md)
  console.log(md)
}

type Summary = { successes: number; avgCost: bigint; policyViolations: number; protectedViolations: number }

/** Interpretation text derived from the measured numbers only. */
function interpret(sb: Summary, sn: Summary): string {
  const lines = [
    'The baseline has no notion of user policy, so its non-compliant successes are payments the user said they did not want.',
    sn.successes >= sb.successes
      ? `In this run Nomi paid ${sn.successes - sb.successes} more invoices than the baseline, mainly through multi-asset baskets.`
      : `In this run Nomi paid ${sb.successes - sn.successes} fewer invoices than the baseline because it refuses non-compliant payments.`,
    `Nomi recorded ${sn.policyViolations} policy and ${sn.protectedViolations} protected-balance violations; the baseline recorded ${sb.policyViolations} and ${sb.protectedViolations}.`,
    sn.avgCost > sb.avgCost
      ? 'Average cost over each method’s own successes is higher for Nomi, partly because it pays invoices the baseline cannot and partly because preferences such as stablecoins-first are not pure cost minimization; compare the paired row for like-for-like cost.'
      : 'Average cost over each method’s own successes is not higher for Nomi.',
  ]
  return lines.join(' ')
}

function pct(a: number, b: number) {
  return `${((a / b) * 100).toFixed(1)}%`
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
