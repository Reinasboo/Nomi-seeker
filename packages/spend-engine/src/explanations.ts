import type { AssetDecision, EligibilityReason } from '@nomi/shared'

/**
 * Human explanations are rendered ONLY from machine-readable reason codes and recorded evidence
 * (vision §4.3, build §8.4). No free-form or model-generated text.
 */
export function explainDecision(d: AssetDecision, extra: Record<string, string | null>): string {
  const name = d.symbol ?? short(d.mint)
  const parts = d.reasons.map((r) => sentence(r, name, d, extra)).filter(Boolean)
  if (parts.length === 0) return `${name} is eligible under your spending rules.`
  return parts.join(' ')
}

function sentence(r: EligibilityReason, name: string, d: AssetDecision, extra: Record<string, string | null>): string {
  const ev = d.evidence
  switch (r) {
    case 'SETTLEMENT_ASSET':
      return `${name} is the merchant's settlement asset, so it can be paid directly without a swap.`
    case 'USER_PROHIBITED':
      return `${name} is excluded because your rules say never to spend it.`
    case 'NOT_IN_USER_ALLOWLIST':
      return `${name} is excluded because it is not on your list of approved assets.`
    case 'MERCHANT_NOT_ACCEPTED':
      return `${name} is excluded because this merchant does not accept it.`
    case 'IDENTITY_UNVERIFIED':
      return `${name} is excluded because its mint could not be matched to a verified token identity.`
    case 'MARKET_DATA_MISSING':
      return `${name} is unavailable because no reference market data was returned for its mint.`
    case 'MARKET_DATA_STALE':
      return `${name} is unavailable because its market data (${ev.priceTimestamp ?? 'unknown time'}) is older than your freshness limit.`
    case 'LIQUIDITY_INSUFFICIENT':
      return `${name} is excluded because its on-chain liquidity ($${fmt(ev.liquidityUsd)}) is below the required $${fmt(extra['requiredLiquidityUsd'] ?? null)}.`
    case 'LIQUIDITY_UNKNOWN':
      return `${name} is restricted because its on-chain liquidity could not be determined; it is only used if you select it explicitly.`
    case 'PRICE_DISCREPANCY':
      return `${name} is excluded because the executable quote differs from the CoinGecko reference value by ${extra['discrepancyBps'] ?? '?'} bps (limit ${extra['limitBps'] ?? '?'} bps).`
    case 'ACCOUNT_FROZEN':
      return `${name} cannot be spent because its token account is frozen.`
    case 'UNSUPPORTED_TOKEN_PROGRAM':
      return `${name} cannot be spent because it uses an unsupported token program.`
    case 'NO_SPENDABLE_BALANCE':
      return `${name} has no spendable balance after your protected reserve${d.mint.startsWith('So111') ? ' and network-fee reserve' : ''}.`
    case 'REQUIRES_CONFIRMATION':
      return `You asked to confirm separately before ${name} is used.`
    case 'HIGH_VOLATILITY':
      return `${name} has shown high recent volatility.`
    case 'NO_ROUTE':
      return `${name} is excluded because no executable route to the settlement asset was found.`
    case 'PRICE_IMPACT_EXCEEDED':
      return `${name} is excluded because the swap's price impact (${extra['impactBps'] ?? '?'} bps) exceeds the limit (${extra['limitBps'] ?? '?'} bps).`
    case 'ROUTE_OK':
      return `${name} has an executable route within your slippage and price-impact limits.`
  }
}

function fmt(v: string | null): string {
  if (v === null) return '?'
  const [w, f] = v.split('.')
  return w!.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (f ? '.' + f.slice(0, 2) : '')
}

function short(m: string) {
  return `${m.slice(0, 4)}…${m.slice(-4)}`
}
