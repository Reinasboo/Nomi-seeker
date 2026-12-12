import type {
  AssetDecision,
  Cluster,
  EligibilityReason,
  EligibilityStatus,
  MarketObservation,
  MerchantAcceptancePolicy,
  SpendingProfile,
  TokenHolding,
} from '@nomi/shared'
import { findKnownToken } from '@nomi/shared'
import { DEFAULT_TUNING, type EngineTuning } from './defaults'
import { explainDecision } from './explanations'
import { computeSpendable, type FeeModel, type SpendableBalance } from './wallet-intelligence'

export interface EligibilityInput {
  holding: TokenHolding
  observation: MarketObservation | undefined
  profile: SpendingProfile
  merchantPolicy: MerchantAcceptancePolicy
  cluster: Cluster
  fee: FeeModel
  now: number
  tuning?: EngineTuning
}

export interface EvaluatedAsset {
  decision: AssetDecision
  spendable: SpendableBalance
  observation: MarketObservation | undefined
  isSettlementAsset: boolean
  isStablecoin: boolean
  symbol: string | null
}

/**
 * Deterministic asset eligibility (vision §2 G, build §6.5).
 * Order follows policy priority: protocol safety → customer hard restrictions → merchant acceptance →
 * data quality / market conditions → soft flags. A hard exclusion is final; no later rule can re-admit it.
 */
export function evaluateAsset(input: EligibilityInput): EvaluatedAsset {
  const { holding, observation: obs, profile, merchantPolicy, cluster, fee, now } = input
  const tuning = input.tuning ?? DEFAULT_TUNING
  const rules = profile.rules.filter((r) => r.enabled)
  const known = findKnownToken(cluster, holding.mint)
  const spendable = computeSpendable(holding, profile, fee)
  const isSettlementAsset = holding.mint === merchantPolicy.settlementMint
  const symbol = known?.symbol ?? obs?.symbol ?? null
  const reasons: EligibilityReason[] = []
  let status = 'ELIGIBLE' as EligibilityStatus

  const exclude = (r: EligibilityReason, s: EligibilityStatus = 'EXCLUDED') => {
    reasons.push(r)
    if (rank(s) > rank(status)) status = s
  }

  // 1. Protocol-level
  if (spendable.unusableReason) exclude(spendable.unusableReason)

  // 2. Customer hard restrictions
  if (rules.some((r) => r.type === 'NEVER_SPEND' && r.mint === holding.mint)) exclude('USER_PROHIBITED')
  const allow = rules.filter((r) => r.type === 'ALLOW_ONLY')
  if (allow.length && !allow.every((r) => r.type === 'ALLOW_ONLY' && r.mints.includes(holding.mint))) exclude('NOT_IN_USER_ALLOWLIST')

  // 3. Merchant acceptance (the settlement asset itself is always accepted)
  if (!isSettlementAsset && merchantPolicy.acceptedMints.length > 0 && !merchantPolicy.acceptedMints.includes(holding.mint)) {
    exclude('MERCHANT_NOT_ACCEPTED')
  }

  // 4. Balance after reserves
  if (spendable.usable && spendable.maxSpendable === 0n) exclude('NO_SPENDABLE_BALANCE')

  if (isSettlementAsset) {
    reasons.unshift('SETTLEMENT_ASSET')
  } else if (status !== 'EXCLUDED') {
    // 5. Identity: the mint is canonical; a symbol alone never verifies a token.
    if (!known && !obs?.coingeckoId) exclude('IDENTITY_UNVERIFIED')

    // 6. Market data quality & freshness (CoinGecko / GeckoTerminal)
    const maxAge = rules.reduce<number>(
      (a, r) => (r.type === 'MAX_DATA_AGE_SECONDS' ? Math.min(a, r.seconds) : a),
      tuning.defaultMaxDataAgeSeconds,
    )
    if (!obs || obs.dataQuality === 'MISSING' || !obs.priceUsd) {
      exclude('MARKET_DATA_MISSING', 'DATA_UNAVAILABLE')
    } else {
      const ts = Date.parse(obs.priceTimestamp ?? obs.fetchedAt)
      if (!Number.isFinite(ts) || now - ts > maxAge * 1000 || obs.dataQuality === 'STALE') exclude('MARKET_DATA_STALE', 'DATA_UNAVAILABLE')
    }

    // 7. Liquidity: max(customer threshold, merchant threshold). Thresholds are configuration, not universal truths.
    const userLiq = rules.reduce<string | null>((a, r) => (r.type === 'MIN_LIQUIDITY_USD' ? maxDec(a, r.amountUsd) : a), null)
    const required = maxDec(userLiq, merchantPolicy.minLiquidityUsd)
    if (obs && obs.dataQuality !== 'MISSING') {
      if (obs.liquidityUsd === null) exclude('LIQUIDITY_UNKNOWN', 'RESTRICTED')
      else if (required && cmpDec(obs.liquidityUsd, required) < 0) exclude('LIQUIDITY_INSUFFICIENT')
    }
  }

  // 8. Soft flag: user asked for additional confirmation
  if (status === 'ELIGIBLE' && rules.some((r) => r.type === 'REQUIRE_CONFIRMATION' && r.mint === holding.mint)) {
    reasons.push('REQUIRES_CONFIRMATION')
    status = 'ELIGIBLE_WITH_WARNING'
  }

  const decision: AssetDecision = {
    mint: holding.mint,
    symbol,
    status,
    reasons,
    explanation: '',
    evidence: {
      coingeckoId: obs?.coingeckoId ?? known?.coingeckoId ?? null,
      referencePriceUsd: obs?.priceUsd ?? null,
      priceTimestamp: obs?.priceTimestamp ?? null,
      liquidityUsd: obs?.liquidityUsd ?? null,
      volume24hUsd: obs?.volume24hUsd ?? null,
      dataQuality: obs?.dataQuality ?? 'MISSING',
      provider: obs?.provider ?? 'none',
    },
    balance: {
      total: spendable.total.toString(),
      protected: spendable.protected.toString(),
      feeReserve: spendable.feeReserve.toString(),
      maxSpendable: spendable.maxSpendable.toString(),
    },
    policyVersion: profile.version,
    merchantPolicyVersion: merchantPolicy.version,
    decidedAt: new Date(now).toISOString(),
  }
  decision.explanation = explainDecision(decision, {
    requiredLiquidityUsd: maxDec(
      rules.reduce<string | null>((a, r) => (r.type === 'MIN_LIQUIDITY_USD' ? maxDec(a, r.amountUsd) : a), null),
      merchantPolicy.minLiquidityUsd,
    ),
  })
  return { decision, spendable, observation: obs, isSettlementAsset, isStablecoin: known?.isStablecoin ?? false, symbol }
}

/** Route-stage exclusion (no executable route, price impact, price discrepancy) appended to an existing decision. */
export function excludeAfterRouting(e: EvaluatedAsset, reason: EligibilityReason, extra: Record<string, string> = {}): EvaluatedAsset {
  const decision: AssetDecision = { ...e.decision, status: 'EXCLUDED', reasons: [...e.decision.reasons, reason] }
  decision.explanation = explainDecision(decision, extra)
  return { ...e, decision }
}

export function markRouteOk(e: EvaluatedAsset): EvaluatedAsset {
  if (e.decision.reasons.includes('ROUTE_OK')) return e
  const decision: AssetDecision = { ...e.decision, reasons: [...e.decision.reasons, 'ROUTE_OK'] }
  decision.explanation = explainDecision(decision, {})
  return { ...e, decision }
}

export function isUsable(e: EvaluatedAsset, includeRestricted: ReadonlySet<string>): boolean {
  const s = e.decision.status
  if (s === 'ELIGIBLE' || s === 'ELIGIBLE_WITH_WARNING') return true
  return s === 'RESTRICTED' && includeRestricted.has(e.decision.mint)
}

function rank(s: EligibilityStatus): number {
  return { ELIGIBLE: 0, ELIGIBLE_WITH_WARNING: 1, RESTRICTED: 2, DATA_UNAVAILABLE: 3, EXCLUDED: 4 }[s]
}

export function cmpDec(a: string, b: string): number {
  const [aw = '0', af = ''] = a.split('.')
  const [bw = '0', bf = ''] = b.split('.')
  const n = Math.max(af.length, bf.length)
  const x = BigInt(aw + af.padEnd(n, '0'))
  const y = BigInt(bw + bf.padEnd(n, '0'))
  return x < y ? -1 : x > y ? 1 : 0
}

function maxDec(a: string | null, b: string | null): string | null {
  if (a === null) return b
  if (b === null) return a
  return cmpDec(a, b) >= 0 ? a : b
}
