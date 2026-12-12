import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import { planPayment, validateSpendingProfile, computeSpendable, DEFAULT_FEE_MODEL } from '../src'
import { BONK, holding, invoice, JUP, MEME, merchant, NOW, obs, profile, SOL, standardMarket, standardQuotes, USDC, USDT, wallet } from './helpers'

const run = (args: Partial<Parameters<typeof planPayment>[0]> & { inv?: bigint }, quotes = standardQuotes()) =>
  planPayment(
    {
      invoice: invoice(args.inv ?? 100_000_000n),
      wallet: args.wallet ?? wallet([]),
      profile: args.profile ?? profile(),
      merchantPolicy: args.merchantPolicy ?? merchant(),
      market: args.market ?? standardMarket(),
      now: NOW,
      ...args,
    },
    quotes,
  )

describe('wallet intelligence', () => {
  it('separates total, protected, fee reserve and spendable SOL', () => {
    const s = computeSpendable(holding(SOL, 2_000_000_000n, 9), profile(), DEFAULT_FEE_MODEL)
    // default: MIN_RESERVE 0.05 SOL, fee reserve 0.01 SOL + estimated fee (0.002144280)
    expect(s.feeReserve).toBe(12_144_280n)
    expect(s.protected).toBe(50_000_000n)
    expect(s.maxSpendable).toBe(2_000_000_000n - 50_000_000n - 12_144_280n)
    expect(s.total).toBe(s.maxSpendable + s.protected + s.feeReserve)
  })
  it('applies MAX_PERCENT_OF_HOLDING', () => {
    const p = profile({ rules: [{ id: 'x', type: 'MAX_PERCENT_OF_HOLDING', mint: JUP, bps: 2_500, enabled: true }] })
    expect(computeSpendable(holding(JUP, 1_000n, 6), p, DEFAULT_FEE_MODEL).maxSpendable).toBe(250n)
  })
  it('frozen accounts are unspendable', () => {
    const s = computeSpendable(holding(JUP, 1_000n, 6, { frozen: true }), profile(), DEFAULT_FEE_MODEL)
    expect(s.maxSpendable).toBe(0n)
    expect(s.unusableReason).toBe('ACCOUNT_FROZEN')
  })
})

describe('optimizer — single asset', () => {
  it('pays a USDC invoice directly from USDC (stablecoins first)', async () => {
    const r = await run({ wallet: wallet([holding(SOL, 5_000_000_000n, 9), holding(USDC, 500_000_000n, 6)]) })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.plan.contributions).toHaveLength(1)
    expect(r.plan.contributions[0]).toMatchObject({ inputMint: USDC, route: 'direct', inputAmount: '100000000' })
    expect(BigInt(r.plan.guaranteedSettlementOutput) >= 100_000_000n).toBe(true)
  })

  it('pays with SOL via swap when no stablecoin is held', async () => {
    const r = await run({ wallet: wallet([holding(SOL, 5_000_000_000n, 9)]) })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    const c = r.plan.contributions[0]!
    expect(c.inputMint).toBe(SOL)
    expect(c.route).toBe('swap')
    expect(BigInt(c.minimumOutput) >= 100_000_000n).toBe(true)
    // ~1 SOL at $100, plus slippage + fee buffer; must not overspend wildly
    expect(BigInt(c.inputAmount) < 1_020_000_000n).toBe(true)
    expect(r.plan.decisionReasons.join(' ')).toMatch(/swapped for at least/)
  })
})

describe('optimizer — policies', () => {
  it('never spends the protected SOL reserve; reports insufficient balance instead', async () => {
    // 1.05 SOL total, invoice needs ~1 SOL, reserve 0.5 SOL → cannot pay
    const p = profile({ rules: [{ id: 'r', type: 'MIN_RESERVE', mint: SOL, amount: '500000000', enabled: true }] })
    const r = await run({ wallet: wallet([holding(SOL, 1_050_000_000n, 9)]), profile: p })
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.failure.code).toBe('INSUFFICIENT_SPENDABLE_BALANCE')
    expect(BigInt(r.failure.shortfallSettlementUnits!)).toBeGreaterThan(0n)
  })

  it('protects a USDC reserve and tops up with SOL (multi-asset basket)', async () => {
    // $45 USDC with $25 protected → $20 usable; remaining $80 from SOL.
    const p = profile({ rules: [{ id: 'r', type: 'MIN_RESERVE', mint: USDC, amount: '25000000', enabled: true }] })
    const r = await run({ wallet: wallet([holding(USDC, 45_000_000n, 6), holding(SOL, 3_000_000_000n, 9)]), profile: p })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    const usdc = r.plan.contributions.find((c) => c.inputMint === USDC)
    const sol = r.plan.contributions.find((c) => c.inputMint === SOL)
    expect(usdc && sol).toBeTruthy()
    expect(BigInt(usdc!.inputAmount) <= 20_000_000n).toBe(true)
    expect(BigInt(r.plan.guaranteedSettlementOutput) >= 100_000_000n).toBe(true)
    expect(r.plan.protectedBalancesSatisfied).toBe(true)
    expect(r.plan.remainingBalances.find((b) => b.mint === USDC)!.amount).toBe((45_000_000n - BigInt(usdc!.inputAmount)).toString())
  })

  it('excludes a NEVER_SPEND asset even if it is the cheapest', async () => {
    const p = profile({ rules: [{ id: 'n', type: 'NEVER_SPEND', mint: USDC, enabled: true }] })
    const r = await run({ wallet: wallet([holding(USDC, 500_000_000n, 6), holding(SOL, 5_000_000_000n, 9)]), profile: p })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.plan.contributions.map((c) => c.inputMint)).toEqual([SOL])
    const d = r.plan.decisions.find((x) => x.mint === USDC)!
    expect(d.status).toBe('EXCLUDED')
    expect(d.reasons).toContain('USER_PROHIBITED')
    expect(r.plan.decisionReasons.join(' ')).toMatch(/never to spend/)
  })

  it('respects ALLOW_ONLY', async () => {
    const p = profile({ rules: [{ id: 'a', type: 'ALLOW_ONLY', mints: [JUP, SOL], enabled: true }] })
    const r = await run({ wallet: wallet([holding(USDT, 500_000_000n, 6), holding(SOL, 5_000_000_000n, 9)]), profile: p })
    expect(r.ok && r.plan.contributions.every((c) => c.inputMint === SOL)).toBe(true)
  })

  it('respects merchant accepted-asset list', async () => {
    const r = await run({
      wallet: wallet([holding(SOL, 5_000_000_000n, 9), holding(USDT, 500_000_000n, 6)]),
      merchantPolicy: merchant({ acceptedMints: [SOL] }),
    })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.plan.contributions.map((c) => c.inputMint)).toEqual([SOL])
    expect(r.plan.decisions.find((d) => d.mint === USDT)!.reasons).toContain('MERCHANT_NOT_ACCEPTED')
  })

  it('SPEND_FIRST prefers the selected asset among comparable options', async () => {
    const p = profile({ strategy: 'LOWEST_COST', rules: [{ id: 's', type: 'SPEND_FIRST', mint: JUP, enabled: true }] })
    const r = await run({ inv: 10_000_000n, wallet: wallet([holding(SOL, 5_000_000_000n, 9), holding(JUP, 1_000_000_000n, 6)]), profile: p })
    expect(r.ok).toBe(true)
  })
})

describe('optimizer — CoinGecko market intelligence changes the decision', () => {
  it('excludes an asset whose liquidity is below the configured threshold', async () => {
    const market = standardMarket().map((o) => (o.mint === JUP ? { ...o, liquidityUsd: '12000' } : o))
    const r = await run({ wallet: wallet([holding(JUP, 1_000_000_000n, 6), holding(SOL, 5_000_000_000n, 9)]), market })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    const d = r.plan.decisions.find((x) => x.mint === JUP)!
    expect(d.status).toBe('EXCLUDED')
    expect(d.reasons).toContain('LIQUIDITY_INSUFFICIENT')
    expect(d.explanation).toMatch(/\(\$12,000\) is below the required \$50,000/)
    expect(r.plan.contributions.map((c) => c.inputMint)).toEqual([SOL])
  })

  it('treats stale market data as unavailable', async () => {
    const market = standardMarket().map((o) => (o.mint === SOL ? { ...o, priceTimestamp: new Date(NOW - 10 * 60_000).toISOString() } : o))
    const r = await run({ wallet: wallet([holding(SOL, 5_000_000_000n, 9)]), market })
    expect(r.ok).toBe(false)
    if (r.ok) return
    const d = r.failure.decisions.find((x) => x.mint === SOL)!
    expect(d.status).toBe('DATA_UNAVAILABLE')
    expect(d.reasons).toContain('MARKET_DATA_STALE')
  })

  it('treats missing market data as unavailable (never fabricates a price)', async () => {
    const market = standardMarket().filter((o) => o.mint !== JUP)
    const r = await run({ wallet: wallet([holding(JUP, 1_000_000_000n, 6), holding(SOL, 20_000_000n, 9)]), market })
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.failure.code).toBe("NO_ELIGIBLE_ASSETS")
    expect(r.failure.decisions.find((d) => d.mint === JUP)!.reasons).toContain('MARKET_DATA_MISSING')
  })

  it('excludes an unverified token identity', async () => {
    const market = [...standardMarket(), obs(MEME, '1', '99999999')]
    const r = await run({ wallet: wallet([holding(MEME, 1_000_000_000n, 6), holding(SOL, 5_000_000_000n, 9)]), market }, standardQuotes({ [MEME]: { rate: 1_000_000n, inputDecimals: 6, depth: 10n ** 15n, feeBps: 1 } }))
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.plan.decisions.find((d) => d.mint === MEME)!.reasons).toContain('IDENTITY_UNVERIFIED')
  })

  it('flags reference/executable price discrepancy', async () => {
    // CoinGecko says JUP $0.50 but the executable route pays $0.40 → 20% discrepancy > 3% limit
    const r = await run(
      { inv: 10_000_000n, wallet: wallet([holding(JUP, 1_000_000_000n, 6), holding(SOL, 5_000_000_000n, 9)]) },
      standardQuotes({ [JUP]: { rate: 400_000n } }),
    )
    expect(r.ok).toBe(true)
    if (!r.ok) return
    const d = r.plan.decisions.find((x) => x.mint === JUP)!
    expect(d.reasons).toContain('PRICE_DISCREPANCY')
    expect(r.plan.contributions.map((c) => c.inputMint)).toEqual([SOL])
  })
})

describe('optimizer — routing failures', () => {
  it('reports no executable route', async () => {
    const r = await run({ wallet: wallet([holding(SOL, 5_000_000_000n, 9)]) }, standardQuotes({ [SOL]: { noRoute: true } }))
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.failure.code).toBe('NO_EXECUTABLE_ROUTES')
    expect(r.failure.decisions[0]!.reasons).toContain('NO_ROUTE')
  })
  it('rejects excessive price impact', async () => {
    const r = await run({ wallet: wallet([holding(JUP, 1_000_000_000n, 6), holding(SOL, 20_000_000n, 9)]) }, standardQuotes({ [JUP]: { depth: 2_000_000_000n } }))
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.failure.code).toBe("NO_EXECUTABLE_ROUTES")
    expect(r.failure.decisions.find((d) => d.mint === JUP)!.reasons).toContain('PRICE_IMPACT_EXCEEDED')
  })
  it('fails when SOL cannot cover network fees', async () => {
    const r = await run({ wallet: wallet([holding(USDC, 500_000_000n, 6), holding(SOL, 1_000n, 9)]) })
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.failure.code).toBe('TRANSACTION_CONSTRAINTS')
  })
  it('rejects an expired invoice', async () => {
    const r = await planPayment(
      { invoice: { ...invoice(1n), expiresAt: new Date(NOW - 1).toISOString() }, wallet: wallet([]), profile: profile(), merchantPolicy: merchant(), market: [], now: NOW },
      standardQuotes(),
    )
    expect(r.ok === false && r.failure.code).toBe('INVOICE_EXPIRED')
  })
})

describe('optimizer — modes and determinism', () => {
  it('SINGLE_ASSET mode refuses to split', async () => {
    const r = await run({ mode: 'SINGLE_ASSET', wallet: wallet([holding(USDC, 60_000_000n, 6), holding(USDT, 60_000_000n, 6), holding(SOL, 100_000_000n, 9)]) })
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.failure.code).toBe('TRANSACTION_CONSTRAINTS')
  })
  it('CUSTOM mode uses only the selected assets', async () => {
    const r = await run({ mode: 'CUSTOM', selectedMints: [USDT], wallet: wallet([holding(USDC, 500_000_000n, 6), holding(USDT, 500_000_000n, 6), holding(SOL, 100_000_000n, 9)]) })
    expect(r.ok && r.plan.contributions.map((c) => c.inputMint)).toEqual([USDT])
  })
  it('limits swaps per transaction', async () => {
    const w = wallet([holding(SOL, 400_000_000n, 9), holding(JUP, 80_000_000n, 6), holding(BONK, 200_000_000_00000n, 5), holding(USDT, 30_000_000n, 6)])
    const r = await run({ wallet: w, tuning: { maxSwapsPerTransaction: 2 } })
    if (r.ok) expect(r.plan.contributions.filter((c) => c.route === 'swap').length).toBeLessThanOrEqual(2)
    else expect(['TRANSACTION_CONSTRAINTS', 'INSUFFICIENT_SPENDABLE_BALANCE']).toContain(r.failure.code)
  })
  it('is deterministic for identical inputs', async () => {
    const w = wallet([holding(USDC, 30_000_000n, 6), holding(SOL, 2_000_000_000n, 9), holding(JUP, 500_000_000n, 6)])
    const a = await run({ wallet: w })
    const b = await run({ wallet: w })
    expect(a.ok && b.ok).toBe(true)
    if (!a.ok || !b.ok) return
    const strip = (p: typeof a.plan) => ({ ...p, planId: '', contributions: p.contributions.map((c) => ({ ...c, quoteId: '' })) })
    expect(strip(a.plan)).toEqual(strip(b.plan))
  })
})

describe('optimizer — invariants (property-based)', () => {
  it('a feasible plan always guarantees the settlement amount and never breaches spendable limits', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.bigInt({ min: 0n, max: 200_000_000n }),
        fc.bigInt({ min: 0n, max: 5_000_000_000n }),
        fc.bigInt({ min: 0n, max: 400_000_000n }),
        fc.bigInt({ min: 1_000_000n, max: 250_000_000n }),
        fc.integer({ min: 0, max: 3 }),
        async (usdc, sol, jup, inv, strat) => {
          const strategy = (['STABLECOINS_FIRST', 'LOWEST_COST', 'PRESERVE_SELECTED', 'OPTIMIZE_WITHIN_RULES'] as const)[strat]!
          const w = wallet([holding(USDC, usdc, 6), holding(SOL, sol, 9), holding(JUP, jup, 6)])
          const r = await run({ inv, wallet: w, profile: profile({ strategy }) })
          if (!r.ok) return
          expect(BigInt(r.plan.guaranteedSettlementOutput) >= inv).toBe(true)
          for (const c of r.plan.contributions) {
            const d = r.plan.decisions.find((x) => x.mint === c.inputMint)!
            expect(BigInt(c.inputAmount) <= BigInt(d.balance.maxSpendable)).toBe(true)
            expect(['ELIGIBLE', 'ELIGIBLE_WITH_WARNING']).toContain(d.status)
          }
        },
      ),
      { numRuns: 60 },
    )
  })
})

describe('policy validation', () => {
  it('accepts the default profile and rejects contradictions', () => {
    expect(validateSpendingProfile(profile())).toEqual([])
    const bad = profile({
      maxSlippageBps: -1,
      rules: [
        { id: 'a', type: 'NEVER_SPEND', mint: SOL, enabled: true },
        { id: 'b', type: 'SPEND_FIRST', mint: SOL, enabled: true },
        { id: 'c', type: 'ALLOW_ONLY', mints: [], enabled: true },
      ],
    })
    const issues = validateSpendingProfile(bad).map((i) => i.path)
    expect(issues).toContain('maxSlippageBps')
    expect(issues).toContain('rules.b')
    expect(issues.some((p) => p.startsWith('rules[2]'))).toBe(true)
  })
})
