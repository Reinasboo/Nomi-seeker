import type { MerchantAcceptancePolicy, SpendingProfile, SpendingRule } from '@nomi/shared'
import { looksLikeSolanaAddress } from '@nomi/shared'

export interface PolicyIssue {
  path: string
  message: string
}

/** Validate a spending profile before it is saved. Hard constraints must be internally consistent. */
export function validateSpendingProfile(p: SpendingProfile): PolicyIssue[] {
  const issues: PolicyIssue[] = []
  const bps = (v: number, path: string, max = 10_000) => {
    if (!Number.isInteger(v) || v < 0 || v > max) issues.push({ path, message: `must be an integer between 0 and ${max}` })
  }
  bps(p.maxSlippageBps, 'maxSlippageBps', 5_000)
  bps(p.maxPriceImpactBps, 'maxPriceImpactBps', 5_000)
  bps(p.maxPriceDiscrepancyBps, 'maxPriceDiscrepancyBps', 5_000)
  if (!/^\d+$/.test(p.solFeeReserveLamports)) issues.push({ path: 'solFeeReserveLamports', message: 'must be a non-negative integer' })
  if (p.maxNetworkFeeLamports !== null && !/^\d+$/.test(p.maxNetworkFeeLamports))
    issues.push({ path: 'maxNetworkFeeLamports', message: 'must be a non-negative integer or null' })
  const ids = new Set<string>()
  p.rules.forEach((r, i) => {
    const path = `rules[${i}]`
    if (ids.has(r.id)) issues.push({ path, message: 'duplicate rule id' })
    ids.add(r.id)
    issues.push(...validateRule(r).map((x) => ({ path: `${path}.${x.path}`, message: x.message })))
  })
  const never = new Set(p.rules.filter((r) => r.enabled && r.type === 'NEVER_SPEND').map((r) => (r as any).mint))
  for (const r of p.rules) {
    if (r.enabled && r.type === 'SPEND_FIRST' && never.has(r.mint)) issues.push({ path: `rules.${r.id}`, message: 'an asset cannot be both "never spend" and "spend first"' })
  }
  return issues
}

function validateRule(r: SpendingRule): PolicyIssue[] {
  const out: PolicyIssue[] = []
  const mint = (m: string, path = 'mint') => {
    if (!looksLikeSolanaAddress(m)) out.push({ path, message: 'must be a Solana mint address' })
  }
  switch (r.type) {
    case 'MIN_RESERVE':
      mint(r.mint)
      if (!/^\d+$/.test(r.amount)) out.push({ path: 'amount', message: 'must be base units (integer)' })
      break
    case 'MAX_PERCENT_OF_HOLDING':
      mint(r.mint)
      if (!Number.isInteger(r.bps) || r.bps < 0 || r.bps > 10_000) out.push({ path: 'bps', message: '0..10000' })
      break
    case 'NEVER_SPEND':
    case 'SPEND_FIRST':
    case 'REQUIRE_CONFIRMATION':
      mint(r.mint)
      break
    case 'ALLOW_ONLY':
      if (r.mints.length === 0) out.push({ path: 'mints', message: 'allow-list cannot be empty' })
      r.mints.forEach((m, i) => mint(m, `mints[${i}]`))
      break
    case 'MIN_LIQUIDITY_USD':
      if (!/^\d+(\.\d+)?$/.test(r.amountUsd)) out.push({ path: 'amountUsd', message: 'must be a decimal USD amount' })
      break
    case 'MAX_DATA_AGE_SECONDS':
      if (!Number.isInteger(r.seconds) || r.seconds < 10 || r.seconds > 3_600) out.push({ path: 'seconds', message: '10..3600' })
      break
  }
  return out
}

export function validateMerchantPolicy(p: MerchantAcceptancePolicy): PolicyIssue[] {
  const out: PolicyIssue[] = []
  if (!looksLikeSolanaAddress(p.settlementMint)) out.push({ path: 'settlementMint', message: 'invalid mint' })
  p.acceptedMints.forEach((m, i) => {
    if (!looksLikeSolanaAddress(m)) out.push({ path: `acceptedMints[${i}]`, message: 'invalid mint' })
  })
  if (!/^\d+(\.\d+)?$/.test(p.minLiquidityUsd)) out.push({ path: 'minLiquidityUsd', message: 'decimal USD' })
  for (const k of ['maxPriceImpactBps', 'maxSlippageBps'] as const) {
    if (!Number.isInteger(p[k]) || p[k] < 0 || p[k] > 5_000) out.push({ path: k, message: '0..5000' })
  }
  return out
}

/**
 * A plan is only valid for the exact policy versions it was built under (build §7.4).
 */
export function planPolicyIsCurrent(plan: { spendingProfileVersion: number; merchantPolicyVersion: number }, profileVersion: number, merchantVersion: number): boolean {
  return plan.spendingProfileVersion === profileVersion && plan.merchantPolicyVersion === merchantVersion
}
