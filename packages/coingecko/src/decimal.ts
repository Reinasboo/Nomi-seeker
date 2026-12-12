import { numberToPlainString } from '@nomi/shared'

/**
 * Normalize an untrusted numeric value from provider JSON into a plain non-negative decimal string
 * (max `dp` fraction digits, truncated). Returns null for missing / invalid / negative values.
 */
export function normalizeDecimal(v: unknown, dp = 12): string | null {
  if (v === null || v === undefined) return null
  let s: string
  if (typeof v === 'number') {
    if (!Number.isFinite(v) || v < 0) return null
    s = numberToPlainString(v)
  } else if (typeof v === 'string') {
    s = v.trim()
  } else return null
  const m = /^(\d+)(?:\.(\d+))?$/.exec(s)
  if (!m) return null
  const whole = m[1]!.replace(/^0+(?=\d)/, '')
  const frac = (m[2] ?? '').slice(0, dp).replace(/0+$/, '')
  return frac ? `${whole}.${frac}` : whole
}

/** Compare two non-negative decimal strings. */
export function compareDecimal(a: string, b: string): -1 | 0 | 1 {
  const [aw = '0', af = ''] = a.split('.')
  const [bw = '0', bf = ''] = b.split('.')
  const len = Math.max(af.length, bf.length)
  const ai = BigInt(aw + af.padEnd(len, '0'))
  const bi = BigInt(bw + bf.padEnd(len, '0'))
  return ai < bi ? -1 : ai > bi ? 1 : 0
}
