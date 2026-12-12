import type {
  AssetDecision,
  Contribution,
  MarketObservation,
  MerchantAcceptancePolicy,
  PaymentPlan,
  PlanFailure,
  PlanResult,
  SpendingProfile,
  SwapQuote,
  WalletSnapshot,
} from '@nomi/shared'
import {
  amountForMicroUsd,
  applyBps,
  findKnownToken,
  formatUsd,
  fromBaseUnits,
  minBig,
  mulDivCeil,
  mulDivFloor,
  NATIVE_SOL_MINT,
  priceToMicroUsd,
  randomId,
  SOL_DECIMALS,
  valueMicroUsd,
} from '@nomi/shared'
import type { QuoteProvider } from '@nomi/jupiter'
import { DEFAULT_TUNING, type EngineTuning } from './defaults'
import { evaluateAsset, excludeAfterRouting, isUsable, markRouteOk, type EvaluatedAsset } from './eligibility'
import { assertUniqueMints, DEFAULT_FEE_MODEL, estimatedNetworkFeeLamports, type FeeModel } from './wallet-intelligence'

export interface PlanInvoice {
  id: string
  settlementMint: string
  settlementAmount: bigint
  settlementDecimals: number
  expiresAt: string
}

export interface PlanRequest {
  invoice: PlanInvoice
  wallet: WalletSnapshot
  profile: SpendingProfile
  merchantPolicy: MerchantAcceptancePolicy
  market: MarketObservation[]
  fee?: FeeModel
  now?: number
  /** AUTO: let Nomi decide. SINGLE_ASSET: one input only. CUSTOM: only `selectedMints` (may include RESTRICTED). */
  mode?: 'AUTO' | 'SINGLE_ASSET' | 'CUSTOM'
  selectedMints?: string[]
  /** Also compute a firm single-asset alternative when the best plan uses several assets. */
  includeAlternatives?: boolean
  tuning?: Partial<EngineTuning>
}

interface Candidate {
  e: EvaluatedAsset
  mint: string
  decimals: number
  direct: boolean
  /** Reference price (micro-USD per whole token). */
  priceMicroUsd: bigint
  /** Settlement units this asset can produce at most (conservative, from minimum output). */
  capacityOut: bigint
  probe: SwapQuote | null
  /** Signed execution cost vs. CoinGecko reference, bps of input value. */
  costBps: number
  prefBps: number
}

interface Allocation {
  members: Candidate[]
  takes: bigint[]
  score: bigint
}

/**
 * Portfolio-aware basket optimizer (vision §5 Module 4). Deterministic: identical inputs and quotes yield an
 * identical plan. Token amounts are bigint base units end-to-end. No LLM is involved in any amount or decision.
 */
export async function planPayment(req: PlanRequest, quotes: QuoteProvider): Promise<PlanResult> {
  const now = req.now ?? Date.now()
  const tuning: EngineTuning = { ...DEFAULT_TUNING, ...req.tuning }
  const fee = req.fee ?? DEFAULT_FEE_MODEL
  const { invoice, wallet, profile, merchantPolicy } = req
  const mode = req.mode ?? 'AUTO'
  const T = invoice.settlementAmount

  if (merchantPolicy.settlementMint !== invoice.settlementMint) {
    return fail('MERCHANT_POLICY_UNSATISFIABLE', 'Invoice settlement asset does not match the merchant policy.', [], [])
  }
  if (Date.parse(invoice.expiresAt) <= now) return fail('INVOICE_EXPIRED', 'This invoice has expired.', [], [])
  assertUniqueMints(wallet.holdings)

  const obsByMint = new Map(req.market.map((o) => [o.mint, o]))
  let evaluated = wallet.holdings.map((h) =>
    evaluateAsset({ holding: h, observation: obsByMint.get(h.mint), profile, merchantPolicy, cluster: wallet.cluster, fee, now, tuning }),
  )

  // Network fee feasibility: the wallet must hold enough SOL to pay fees regardless of which assets are spent.
  const feeLamports = estimatedNetworkFeeLamports(fee)
  const solHolding = wallet.holdings.find((h) => h.mint === NATIVE_SOL_MINT)
  const blocking: string[] = []
  if (!solHolding || BigInt(solHolding.amount) < feeLamports) {
    blocking.push(`Your wallet needs at least ${fromBaseUnits(feeLamports, SOL_DECIMALS)} SOL to pay network fees and account rent.`)
  }
  if (profile.maxNetworkFeeLamports !== null && feeLamports > BigInt(profile.maxNetworkFeeLamports)) {
    blocking.push(
      `The estimated network fee (${fromBaseUnits(feeLamports, SOL_DECIMALS)} SOL) exceeds your maximum (${fromBaseUnits(BigInt(profile.maxNetworkFeeLamports), SOL_DECIMALS)} SOL).`,
    )
  }
  if (blocking.length) return fail('TRANSACTION_CONSTRAINTS', blocking[0]!, evaluated.map((e) => e.decision), blocking)

  const includeRestricted = new Set(mode === 'CUSTOM' ? (req.selectedMints ?? []) : [])
  const selected = mode === 'CUSTOM' ? new Set(req.selectedMints ?? []) : null

  const settlementObs = obsByMint.get(invoice.settlementMint)
  const settlementPrice = settlementObs?.priceUsd ? priceToMicroUsd(settlementObs.priceUsd) : null
  const solPrice = obsByMint.get(NATIVE_SOL_MINT)?.priceUsd ? priceToMicroUsd(obsByMint.get(NATIVE_SOL_MINT)!.priceUsd!) : null
  const slippageBps = Math.min(profile.maxSlippageBps, merchantPolicy.maxSlippageBps)
  const maxImpactBps = Math.min(profile.maxPriceImpactBps, merchantPolicy.maxPriceImpactBps)
  const targetUsd = settlementPrice ? valueMicroUsd(T, invoice.settlementDecimals, settlementPrice) : null

  // ── Phase A: probe executable quotes (Jupiter) for every usable swap candidate ──
  const candidates: Candidate[] = []
  const sorted = [...evaluated].sort((a, b) => (a.decision.mint < b.decision.mint ? -1 : 1))
  for (const e of sorted) {
    if (!isUsable(e, includeRestricted)) continue
    if (selected && !selected.has(e.decision.mint)) continue
    const holding = wallet.holdings.find((h) => h.mint === e.decision.mint)!
    const price = e.observation?.priceUsd ? priceToMicroUsd(e.observation.priceUsd) : 0n
    const pref = preferenceBps(e, profile, tuning)
    if (e.isSettlementAsset) {
      candidates.push({ e, mint: e.decision.mint, decimals: holding.decimals, direct: true, priceMicroUsd: price, capacityOut: e.spendable.maxSpendable, probe: null, costBps: 0, prefBps: pref })
      continue
    }
    if (!settlementPrice || !targetUsd || price <= 0n) {
      evaluated = replace(evaluated, excludeAfterRouting(e, 'MARKET_DATA_MISSING'))
      continue
    }
    const wanted = amountForMicroUsd(targetUsd + applyBps(targetUsd, 200), holding.decimals, price)
    const probeIn = minBig(wanted, e.spendable.maxSpendable)
    if (probeIn <= 0n) continue
    const q = await quotes.quoteExactIn({ inputMint: e.decision.mint, outputMint: invoice.settlementMint, amount: probeIn, slippageBps, taker: wallet.owner })
    if (!q || BigInt(q.otherAmountThreshold) <= 0n) {
      evaluated = replace(evaluated, excludeAfterRouting(e, 'NO_ROUTE'))
      continue
    }
    if (q.priceImpactBps > maxImpactBps) {
      evaluated = replace(evaluated, excludeAfterRouting(e, 'PRICE_IMPACT_EXCEEDED', { impactBps: String(q.priceImpactBps), limitBps: String(maxImpactBps) }))
      continue
    }
    const inUsd = valueMicroUsd(probeIn, holding.decimals, price)
    const outUsd = valueMicroUsd(BigInt(q.outAmount), invoice.settlementDecimals, settlementPrice)
    const discBps = inUsd > 0n ? Number(mulDivFloor(abs(inUsd - outUsd), 10_000n, inUsd)) : 10_000
    if (discBps > profile.maxPriceDiscrepancyBps) {
      evaluated = replace(evaluated, excludeAfterRouting(e, 'PRICE_DISCREPANCY', { discrepancyBps: String(discBps), limitBps: String(profile.maxPriceDiscrepancyBps) }))
      continue
    }
    const ok = markRouteOk(e)
    evaluated = replace(evaluated, ok)
    const costBps = inUsd > 0n ? Number(((inUsd - outUsd) * 10_000n) / inUsd) : 0
    candidates.push({
      e: ok,
      mint: e.decision.mint,
      decimals: holding.decimals,
      direct: false,
      priceMicroUsd: price,
      capacityOut: mulDivFloor(e.spendable.maxSpendable, BigInt(q.otherAmountThreshold), probeIn),
      probe: q,
      costBps,
      prefBps: pref,
    })
  }

  const decisionsNow = () => evaluated.map((e) => e.decision)
  if (candidates.length === 0) {
    const routed = evaluated.some((e) => e.decision.reasons.some((r) => r === 'NO_ROUTE' || r === 'PRICE_IMPACT_EXCEEDED' || r === 'PRICE_DISCREPANCY'))
    return fail(
      routed ? 'NO_EXECUTABLE_ROUTES' : 'NO_ELIGIBLE_ASSETS',
      routed ? 'None of your eligible assets has an executable route within your limits.' : 'None of your assets is eligible under your spending rules and this merchant’s policy.',
      decisionsNow(),
      blockingFrom(evaluated),
      T,
    )
  }

  const totalCapacity = candidates.reduce((a, c) => a + c.capacityOut, 0n)
  if (totalCapacity < T) {
    return fail(
      'INSUFFICIENT_SPENDABLE_BALANCE',
      `Your spendable balance under current rules covers ${fromBaseUnits(totalCapacity, invoice.settlementDecimals)} of the ${fromBaseUnits(T, invoice.settlementDecimals)} required. Nomi will not weaken your rules automatically.`,
      decisionsNow(),
      blockingFrom(evaluated),
      T - totalCapacity,
    )
  }

  // ── Phase B: deterministic subset search on probe rates ──
  const ranked = rankAllocations(candidates, T, invoice.settlementDecimals, settlementPrice ?? 0n, mode, tuning, profile)
  if (ranked.length === 0) {
    return fail(
      'TRANSACTION_CONSTRAINTS',
      mode === 'SINGLE_ASSET'
        ? 'No single eligible asset can cover this invoice on its own.'
        : `Covering this invoice would need more than ${tuning.maxSwapsPerTransaction} swaps in one transaction.`,
      decisionsNow(),
      [`At most ${tuning.maxSwapsPerTransaction} swaps fit in one atomic transaction.`],
      null,
    )
  }

  // ── Phase C: firm quotes at exact amounts; fall back to the next-best allocation if a firm quote falls short ──
  const ctx: FirmCtx = { req, quotes, tuning, slippageBps, maxImpactBps, now, feeLamports, settlementPrice, solPrice }
  for (const alloc of ranked.slice(0, 4)) {
    const plan = await firmPlan(alloc, ctx, () => evaluated)
    if (plan) {
      const alternatives: PaymentPlan[] = []
      if (req.includeAlternatives && plan.contributions.length > 1) {
        const single = ranked.find((a) => a.members.length === 1)
        if (single) {
          const alt = await firmPlan(single, ctx, () => evaluated)
          if (alt) alternatives.push(alt)
        }
      }
      return { ok: true, plan, alternatives }
    }
  }
  return fail('NO_EXECUTABLE_ROUTES', 'Executable quotes changed and no plan could guarantee the full settlement amount. Please retry.', decisionsNow(), [], null)
}

// ───────────────────────────── internals ─────────────────────────────

function preferenceBps(e: EvaluatedAsset, profile: SpendingProfile, t: EngineTuning): number {
  const rules = profile.rules.filter((r) => r.enabled)
  let p = 0
  if (rules.some((r) => r.type === 'SPEND_FIRST' && r.mint === e.decision.mint)) p -= t.spendFirstBonusBps
  switch (profile.strategy) {
    case 'STABLECOINS_FIRST':
      if (!e.isStablecoin) p += t.stablecoinPreferenceBps
      break
    case 'PRESERVE_SELECTED':
      if (rules.some((r) => (r.type === 'MIN_RESERVE' || r.type === 'MAX_PERCENT_OF_HOLDING') && r.mint === e.decision.mint)) p += t.preserveSelectedBps
      break
    case 'OPTIMIZE_WITHIN_RULES':
      if (!e.isStablecoin) p += 10
      break
    case 'LOWEST_COST':
      break
  }
  return p
}

function rankAllocations(
  cands: Candidate[],
  T: bigint,
  settlementDecimals: number,
  settlementPrice: bigint,
  mode: 'AUTO' | 'SINGLE_ASSET' | 'CUSTOM',
  t: EngineTuning,
  profile: SpendingProfile,
): Allocation[] {
  const out: Allocation[] = []
  const n = cands.length
  const conversionPenalty = profile.preferFewerConversions ? t.fewerConversionsPenaltyMicroUsd : t.complexityPenaltyMicroUsd
  for (let mask = 1; mask < 1 << n; mask++) {
    const members = cands.filter((_, i) => mask & (1 << i))
    if (mode === 'SINGLE_ASSET' && members.length !== 1) continue
    if (members.filter((m) => !m.direct).length > t.maxSwapsPerTransaction) continue
    // Fill cheapest-marginal-cost first (optimal for linear costs); every member must contribute.
    const order = [...members].sort((a, b) => a.costBps + a.prefBps - (b.costBps + b.prefBps) || (a.mint < b.mint ? -1 : 1))
    let remaining = T
    const takes: bigint[] = []
    let valid = true
    for (const c of order) {
      const take = minBig(c.capacityOut, remaining)
      if (take <= 0n) {
        valid = false
        break
      }
      takes.push(take)
      remaining -= take
    }
    if (!valid || remaining > 0n) continue
    let score = 0n
    order.forEach((c, i) => {
      const usd = settlementPrice > 0n ? valueMicroUsd(takes[i]!, settlementDecimals, settlementPrice) : takes[i]!
      score += (usd * BigInt(c.costBps + c.prefBps)) / 10_000n
      if (!c.direct) score += conversionPenalty
    })
    out.push({ members: order, takes, score })
  }
  out.sort((a, b) => cmpBig(a.score, b.score) || a.members.length - b.members.length || key(a).localeCompare(key(b)))
  return out
}

interface FirmCtx {
  req: PlanRequest
  quotes: QuoteProvider
  tuning: EngineTuning
  slippageBps: number
  maxImpactBps: number
  now: number
  feeLamports: bigint
  settlementPrice: bigint | null
  solPrice: bigint | null
}

async function firmPlan(alloc: Allocation, ctx: FirmCtx, getEvaluated: () => EvaluatedAsset[]): Promise<PaymentPlan | null> {
  const { req, quotes, tuning } = ctx
  const T = req.invoice.settlementAmount
  const swaps = alloc.members.map((c, i) => ({ c, need: alloc.takes[i]! })).filter((x) => !x.c.direct)
  const direct = alloc.members.find((c) => c.direct)
  const firm = new Map<string, { quote: SwapQuote; amountIn: bigint }>()
  const maxAccounts = swaps.length > 1 ? tuning.basketMaxAccountsPerSwap : undefined

  for (const s of swaps) {
    const probe = s.c.probe!
    let amountIn = mulDivCeil(s.need, BigInt(probe.inAmount), BigInt(probe.otherAmountThreshold))
    amountIn = minBig(amountIn + applyBps(amountIn, tuning.amountBufferBps) + 1n, s.c.e.spendable.maxSpendable)
    let quote: SwapQuote | null = null
    for (let i = 0; i < tuning.maxFirmQuoteIterations; i++) {
      quote = await quotes.quoteExactIn({ inputMint: s.c.mint, outputMint: req.invoice.settlementMint, amount: amountIn, slippageBps: ctx.slippageBps, taker: req.wallet.owner, maxAccounts })
      if (!quote || quote.priceImpactBps > ctx.maxImpactBps) return null
      const minOut = BigInt(quote.otherAmountThreshold)
      if (minOut >= s.need) break
      if (amountIn >= s.c.e.spendable.maxSpendable) break
      // Scale input by the observed shortfall (+buffer), never beyond the spendable maximum.
      const next = mulDivCeil(amountIn, s.need, minOut > 0n ? minOut : 1n)
      amountIn = minBig(next + applyBps(next, tuning.amountBufferBps) + 1n, s.c.e.spendable.maxSpendable)
    }
    if (!quote) return null
    firm.set(s.c.mint, { quote, amountIn })
  }

  const swapMinOut = [...firm.values()].reduce((a, f) => a + BigInt(f.quote.otherAmountThreshold), 0n)
  const swapExpOut = [...firm.values()].reduce((a, f) => a + BigInt(f.quote.outAmount), 0n)
  const directNeeded = T > swapMinOut ? T - swapMinOut : 0n
  const directAvail = direct ? direct.e.spendable.maxSpendable : 0n
  if (directNeeded > directAvail) return null
  const directUsed = direct ? directNeeded : 0n
  const guaranteed = swapMinOut + directUsed
  if (guaranteed < T) return null

  const sp = ctx.settlementPrice
  const sd = req.invoice.settlementDecimals
  const contributions: Contribution[] = []
  let swapCost = 0n
  for (const c of alloc.members) {
    if (c.direct) {
      if (directUsed === 0n) continue
      contributions.push({
        inputMint: c.mint,
        symbol: c.e.symbol,
        inputAmount: directUsed.toString(),
        decimals: c.decimals,
        expectedOutput: directUsed.toString(),
        minimumOutput: directUsed.toString(),
        referenceValueMicroUsd: (c.priceMicroUsd > 0n ? valueMicroUsd(directUsed, c.decimals, c.priceMicroUsd) : 0n).toString(),
        priceImpactBps: 0,
        route: 'direct',
        quoteId: 'direct',
        maxAccounts: null,
      })
      continue
    }
    const f = firm.get(c.mint)!
    const inUsd = valueMicroUsd(f.amountIn, c.decimals, c.priceMicroUsd)
    const outUsd = sp ? valueMicroUsd(BigInt(f.quote.outAmount), sd, sp) : 0n
    swapCost += inUsd - outUsd
    contributions.push({
      inputMint: c.mint,
      symbol: c.e.symbol,
      inputAmount: f.amountIn.toString(),
      decimals: c.decimals,
      expectedOutput: f.quote.outAmount,
      minimumOutput: f.quote.otherAmountThreshold,
      referenceValueMicroUsd: inUsd.toString(),
      priceImpactBps: f.quote.priceImpactBps,
      route: 'swap',
      quoteId: f.quote.quoteId,
      maxAccounts: maxAccounts ?? null,
    })
  }
  if (contributions.length === 0) return null

  const feeUsd = ctx.solPrice ? valueMicroUsd(ctx.feeLamports, SOL_DECIMALS, ctx.solPrice) : 0n
  const used = new Map(contributions.map((c) => [c.inputMint, BigInt(c.inputAmount)]))
  const evaluated = getEvaluated()
  const remainingBalances = req.wallet.holdings.map((h) => {
    let left = BigInt(h.amount) - (used.get(h.mint) ?? 0n)
    if (h.mint === NATIVE_SOL_MINT) left -= ctx.feeLamports
    const ev = evaluated.find((e) => e.decision.mint === h.mint)
    return { mint: h.mint, amount: (left < 0n ? 0n : left).toString(), protected: ev ? ev.spendable.protected.toString() : '0' }
  })
  const protectedOk = req.wallet.holdings.every((h) => {
    const ev = evaluated.find((e) => e.decision.mint === h.mint)!
    return (used.get(h.mint) ?? 0n) <= ev.spendable.maxSpendable
  })
  const decisions: AssetDecision[] = evaluated.map((e) => e.decision)
  const requiresConfirmation = contributions.some((c) => {
    const d = decisions.find((x) => x.mint === c.inputMint)
    return d?.status === 'ELIGIBLE_WITH_WARNING' || d?.status === 'RESTRICTED'
  })
  const marketTs = req.market
    .map((m) => m.priceTimestamp)
    .filter((x): x is string => !!x)
    .sort()[0] ?? null
  const quoteExpiry = new Date(Math.min(ctx.now + ctx.tuning.quoteTtlMs, Date.parse(req.invoice.expiresAt))).toISOString()

  const plan: PaymentPlan = {
    planId: randomId('plan'),
    invoiceId: req.invoice.id,
    walletAddress: req.wallet.owner,
    cluster: req.wallet.cluster,
    settlementMint: req.invoice.settlementMint,
    requiredSettlementAmount: T.toString(),
    contributions,
    guaranteedSettlementOutput: guaranteed.toString(),
    expectedSettlementOutput: (swapExpOut + directUsed).toString(),
    estimatedNetworkFeeLamports: ctx.feeLamports.toString(),
    estimatedSwapCostMicroUsd: swapCost.toString(),
    totalExpectedCostMicroUsd: (swapCost + feeUsd).toString(),
    remainingBalances,
    protectedBalancesSatisfied: protectedOk,
    merchantPolicySatisfied: true,
    executionFeasible: true,
    requiresAdditionalConfirmation: requiresConfirmation,
    decisions,
    decisionReasons: [],
    objectiveScore: alloc.score.toString(),
    spendingProfileVersion: req.profile.version,
    merchantPolicyVersion: req.merchantPolicy.version,
    marketDataTimestamp: marketTs,
    quoteExpiry,
    createdAt: new Date(ctx.now).toISOString(),
  }
  plan.decisionReasons = explainPlan(plan, req.profile, sd)
  if (!protectedOk) throw new Error('Invariant violated: plan spends beyond a protected balance')
  return plan
}

export function explainPlan(plan: PaymentPlan, profile: SpendingProfile, settlementDecimals: number): string[] {
  const out: string[] = []
  const strategyText: Record<SpendingProfile['strategy'], string> = {
    STABLECOINS_FIRST: 'Your “Stablecoins first” strategy was applied: stablecoins are preferred before volatile assets.',
    LOWEST_COST: 'Your “Lowest estimated total cost” strategy was applied.',
    PRESERVE_SELECTED: 'Your “Preserve selected assets” strategy was applied: assets with reserve rules are used last.',
    OPTIMIZE_WITHIN_RULES: 'Nomi optimized cost within your rules.',
  }
  out.push(strategyText[profile.strategy])
  for (const c of plan.contributions) {
    const name = c.symbol ?? c.inputMint.slice(0, 4)
    const amt = fromBaseUnits(BigInt(c.inputAmount), c.decimals)
    if (c.route === 'direct') {
      out.push(`${amt} ${name} is paid directly as the settlement asset (≈${formatUsd(BigInt(c.referenceValueMicroUsd))}).`)
    } else {
      out.push(
        `${amt} ${name} (≈${formatUsd(BigInt(c.referenceValueMicroUsd))} reference) is swapped for at least ${fromBaseUnits(BigInt(c.minimumOutput), settlementDecimals)} of the settlement asset, with ${c.priceImpactBps} bps price impact.`,
      )
    }
  }
  for (const d of plan.decisions) {
    if (BigInt(d.balance.protected) > 0n) {
      const k = findKnownToken(plan.cluster, d.mint)
      const dec = k?.decimals
      out.push(
        dec !== undefined
          ? `Your protected ${d.symbol ?? 'balance'} of ${fromBaseUnits(BigInt(d.balance.protected), dec)} is not touched.`
          : `Your protected ${d.symbol ?? 'balance'} is not touched.`,
      )
    }
    if (d.status !== 'ELIGIBLE' && d.status !== 'ELIGIBLE_WITH_WARNING') out.push(d.explanation)
  }
  return out
}

function blockingFrom(evaluated: EvaluatedAsset[]): string[] {
  return evaluated.filter((e) => e.decision.status !== 'ELIGIBLE' && e.decision.status !== 'ELIGIBLE_WITH_WARNING').map((e) => e.decision.explanation)
}

function fail(code: PlanFailure['code'], message: string, decisions: AssetDecision[], blocking: string[], shortfall: bigint | null = null): PlanResult {
  return { ok: false, failure: { code, message, decisions, blockingConstraints: blocking, shortfallSettlementUnits: shortfall === null ? null : shortfall.toString() } }
}

function replace(list: EvaluatedAsset[], e: EvaluatedAsset): EvaluatedAsset[] {
  return list.map((x) => (x.decision.mint === e.decision.mint ? e : x))
}

function abs(v: bigint) {
  return v < 0n ? -v : v
}
function cmpBig(a: bigint, b: bigint) {
  return a < b ? -1 : a > b ? 1 : 0
}
function key(a: Allocation) {
  return a.members.map((m) => m.mint).join(',')
}
