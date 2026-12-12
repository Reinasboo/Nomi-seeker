/**
 * Exact token-amount arithmetic.
 *
 * All authoritative token quantities in Nomi are bigint base units (lamports, USDC micro-units, ...).
 * Human-readable decimals are parsed/printed as strings. JavaScript floating point is never used to
 * represent a token quantity that ends up in a transaction.
 */

const DECIMAL_RE = /^(\d+)(?:\.(\d+))?$/

/** Parse a non-negative decimal string ("12.345") into base units for the given decimals. Rejects excess precision. */
export function toBaseUnits(decimal: string, decimals: number): bigint {
  assertDecimals(decimals)
  const trimmed = decimal.trim()
  const m = DECIMAL_RE.exec(trimmed)
  if (!m) throw new AmountError(`Invalid decimal amount: "${decimal}"`)
  const whole = m[1]!
  const frac = m[2] ?? ''
  if (frac.length > decimals) {
    // Allow trailing zeros beyond precision, reject meaningful digits.
    if (/[^0]/.test(frac.slice(decimals))) {
      throw new AmountError(`Amount "${decimal}" exceeds ${decimals} decimal places`)
    }
  }
  const fracPadded = (frac + '0'.repeat(decimals)).slice(0, decimals)
  return BigInt(whole) * 10n ** BigInt(decimals) + BigInt(fracPadded || '0')
}

/** Parse with rounding instead of rejecting excess precision. */
export function toBaseUnitsRounded(decimal: string, decimals: number, mode: 'floor' | 'ceil' = 'floor'): bigint {
  assertDecimals(decimals)
  const m = DECIMAL_RE.exec(decimal.trim())
  if (!m) throw new AmountError(`Invalid decimal amount: "${decimal}"`)
  const whole = m[1]!
  const frac = m[2] ?? ''
  const kept = (frac + '0'.repeat(decimals)).slice(0, decimals)
  const rest = frac.slice(decimals)
  let v = BigInt(whole) * 10n ** BigInt(decimals) + BigInt(kept || '0')
  if (mode === 'ceil' && /[^0]/.test(rest)) v += 1n
  return v
}

/** Format base units as a decimal string, trimming trailing zeros (keeps at least `minFraction` digits). */
export function fromBaseUnits(amount: bigint, decimals: number, minFraction = 0): string {
  assertDecimals(decimals)
  const neg = amount < 0n
  const abs = neg ? -amount : amount
  const base = 10n ** BigInt(decimals)
  const whole = abs / base
  let frac = (abs % base).toString().padStart(decimals, '0')
  frac = frac.replace(/0+$/, '')
  if (frac.length < minFraction) frac = frac.padEnd(minFraction, '0')
  return `${neg ? '-' : ''}${whole}${frac ? '.' + frac : ''}`
}

/** floor(a * b / c) with bigint. */
export function mulDivFloor(a: bigint, b: bigint, c: bigint): bigint {
  if (c === 0n) throw new AmountError('Division by zero')
  return (a * b) / c
}

/** ceil(a * b / c) for non-negative operands. */
export function mulDivCeil(a: bigint, b: bigint, c: bigint): bigint {
  if (c === 0n) throw new AmountError('Division by zero')
  const p = a * b
  return p % c === 0n ? p / c : p / c + 1n
}

/** Apply basis points (1 bps = 0.01%), flooring. */
export function applyBps(amount: bigint, bps: number): bigint {
  assertBps(bps)
  return mulDivFloor(amount, BigInt(bps), 10_000n)
}

/** Minimum output after slippage, matching Jupiter's otherAmountThreshold semantics (floor). */
export function minOutAfterSlippage(expectedOut: bigint, slippageBps: number): bigint {
  assertBps(slippageBps)
  return mulDivFloor(expectedOut, BigInt(10_000 - slippageBps), 10_000n)
}

export function minBig(...v: bigint[]): bigint {
  if (v.length === 0) throw new AmountError('minBig of empty list')
  return v.reduce((a, b) => (b < a ? b : a))
}

export function maxBig(...v: bigint[]): bigint {
  if (v.length === 0) throw new AmountError('maxBig of empty list')
  return v.reduce((a, b) => (b > a ? b : a))
}

export function clampNonNegative(v: bigint): bigint {
  return v < 0n ? 0n : v
}

/**
 * Fixed-point USD value. Reference prices are decimal strings from CoinGecko; we keep them as
 * micro-USD (6 dp) bigint so valuation is deterministic. These are *reference* values only.
 */
export const USD_DECIMALS = 6

export function priceToMicroUsd(price: string | number): bigint {
  const s = typeof price === 'number' ? numberToPlainString(price) : price
  return toBaseUnitsRounded(s, USD_DECIMALS, 'floor')
}

/** USD value (micro-USD) of `amount` base units at `priceMicroUsd` per whole token. */
export function valueMicroUsd(amount: bigint, decimals: number, priceMicroUsd: bigint): bigint {
  return mulDivFloor(amount, priceMicroUsd, 10n ** BigInt(decimals))
}

/** Base units purchasable with `microUsd` at `priceMicroUsd` per whole token (ceil, so value >= target). */
export function amountForMicroUsd(microUsd: bigint, decimals: number, priceMicroUsd: bigint): bigint {
  if (priceMicroUsd <= 0n) throw new AmountError('Price must be positive')
  return mulDivCeil(microUsd, 10n ** BigInt(decimals), priceMicroUsd)
}

export function formatUsd(microUsd: bigint, fractionDigits = 2): string {
  const neg = microUsd < 0n
  const abs = neg ? -microUsd : microUsd
  const scale = 10n ** BigInt(USD_DECIMALS - fractionDigits)
  const rounded = (abs + scale / 2n) / scale
  const s = fromBaseUnits(rounded, fractionDigits, fractionDigits)
  const [w, f] = s.split('.')
  const withSep = w!.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return `${neg ? '-' : ''}$${withSep}${f ? '.' + f : ''}`
}

/** Convert a JS number (from external JSON) to a plain decimal string without exponent notation. */
export function numberToPlainString(n: number): string {
  if (!Number.isFinite(n) || n < 0) throw new AmountError(`Invalid numeric value: ${n}`)
  const s = n.toString()
  if (!/e/i.test(s)) return s
  return n.toFixed(20).replace(/0+$/, '').replace(/\.$/, '')
}

function assertDecimals(d: number) {
  if (!Number.isInteger(d) || d < 0 || d > 30) throw new AmountError(`Invalid decimals: ${d}`)
}

function assertBps(bps: number) {
  if (!Number.isInteger(bps) || bps < 0 || bps > 10_000) throw new AmountError(`Invalid bps: ${bps}`)
}

export class AmountError extends Error {
  override name = 'AmountError'
}
