import type { Cluster } from '@nomi/shared'
import { findKnownToken, formatUsd, fromBaseUnits, NATIVE_SOL_MINT } from '@nomi/shared'

export function tokenLabel(cluster: Cluster, mint: string, symbol?: string | null) {
  return findKnownToken(cluster, mint)?.symbol ?? symbol ?? shortAddr(mint)
}

/** Display a base-unit amount with grouping and a bounded number of fraction digits (display only). */
export function amount(baseUnits: string | bigint, decimals: number, maxFraction = decimals > 6 ? 6 : decimals) {
  const s = fromBaseUnits(BigInt(baseUnits), decimals)
  const [w, f = ''] = s.split('.')
  const frac = f.slice(0, maxFraction).replace(/0+$/, '')
  return w!.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (frac ? '.' + frac : '')
}

export function usd(microUsd: string | bigint | null | undefined) {
  if (microUsd === null || microUsd === undefined) return '—'
  return formatUsd(BigInt(microUsd))
}

export function fiat(amountStr: string, currency: string) {
  const sym = currency === 'USD' ? '$' : currency === 'EUR' ? '€' : currency === 'GBP' ? '£' : ''
  const [w, f = '00'] = amountStr.split('.')
  return `${sym}${w!.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${(f + '00').slice(0, 2)}${sym ? '' : ' ' + currency}`
}

export function shortAddr(a: string, n = 4) {
  return a.length > n * 2 + 1 ? `${a.slice(0, n)}…${a.slice(-n)}` : a
}

export function bps(v: number) {
  return v < 100 ? `${v} bps` : `${(v / 100).toFixed(2)}%`
}

export function timeLeft(iso: string, now = Date.now()) {
  const ms = Date.parse(iso) - now
  if (ms <= 0) return 'expired'
  const m = Math.floor(ms / 60_000)
  const s = Math.floor((ms % 60_000) / 1000)
  return m > 0 ? `${m}m ${s}s` : `${s}s`
}

export function when(iso: string) {
  const d = new Date(iso)
  return d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}

export function isSol(mint: string) {
  return mint === NATIVE_SOL_MINT
}

export function stateLabel(s: string): { label: string; tone: 'neutral' | 'positive' | 'warning' | 'danger' | 'info' | 'accent' } {
  switch (s) {
    case 'SETTLED':
      return { label: 'Paid', tone: 'positive' }
    case 'SUBMITTED':
    case 'CONFIRMING':
      return { label: 'Confirming', tone: 'info' }
    case 'RECONCILIATION_REQUIRED':
      return { label: 'Checking chain', tone: 'warning' }
    case 'FAILED':
      return { label: 'Failed', tone: 'danger' }
    case 'REJECTED':
      return { label: 'Not payable', tone: 'danger' }
    case 'QUOTE_EXPIRED':
      return { label: 'Quote expired', tone: 'warning' }
    case 'CANCELLED':
      return { label: 'Cancelled', tone: 'neutral' }
    case 'AWAITING_APPROVAL':
      return { label: 'Awaiting approval', tone: 'accent' }
    case 'OPEN':
      return { label: 'Open', tone: 'accent' }
    case 'PAID':
      return { label: 'Paid', tone: 'positive' }
    case 'EXPIRED':
      return { label: 'Expired', tone: 'neutral' }
    default:
      return { label: s.toLowerCase().replace(/_/g, ' '), tone: 'neutral' }
  }
}
