import type { SpendingProfile, TokenHolding } from '@nomi/shared'
import { applyBps, clampNonNegative, minBig, NATIVE_SOL_MINT, TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID } from '@nomi/shared'

export interface FeeModel {
  /** Base fee per signature (lamports). */
  baseFeeLamports: bigint
  /** Priority fee estimate for the whole transaction (lamports). */
  priorityFeeLamports: bigint
  /** Rent for ATAs the transaction may need to create (merchant / customer settlement ATA, wSOL). */
  ataRentLamports: bigint
}

export const DEFAULT_FEE_MODEL: FeeModel = {
  baseFeeLamports: 5_000n,
  priorityFeeLamports: 100_000n,
  ataRentLamports: 2_039_280n,
}

export function estimatedNetworkFeeLamports(fee: FeeModel): bigint {
  return fee.baseFeeLamports + fee.priorityFeeLamports + fee.ataRentLamports
}

export interface SpendableBalance {
  mint: string
  total: bigint
  /** Held back by MIN_RESERVE / MAX_PERCENT_OF_HOLDING user rules. */
  protected: bigint
  /** SOL held back for network fees and rent (native SOL only). */
  feeReserve: bigint
  maxSpendable: bigint
  usable: boolean
  unusableReason: 'ACCOUNT_FROZEN' | 'UNSUPPORTED_TOKEN_PROGRAM' | null
}

const SUPPORTED_PROGRAMS = new Set([TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID])

/**
 * Spendable balance under the user's rules (vision §5 Module 1). Authoritative balances come from Solana RPC,
 * never from market data. Total = available + protected + fee reserve.
 */
export function computeSpendable(h: TokenHolding, profile: SpendingProfile, fee: FeeModel): SpendableBalance {
  const total = BigInt(h.amount)
  const base = { mint: h.mint, total }
  if (h.frozen) return { ...base, protected: total, feeReserve: 0n, maxSpendable: 0n, usable: false, unusableReason: 'ACCOUNT_FROZEN' }
  if (!h.isNative && !SUPPORTED_PROGRAMS.has(h.tokenProgram)) {
    return { ...base, protected: total, feeReserve: 0n, maxSpendable: 0n, usable: false, unusableReason: 'UNSUPPORTED_TOKEN_PROGRAM' }
  }
  const rules = profile.rules.filter((r) => r.enabled)
  let reserve = 0n
  for (const r of rules) if (r.type === 'MIN_RESERVE' && r.mint === h.mint) reserve = reserve > BigInt(r.amount) ? reserve : BigInt(r.amount)

  let percentCap = total
  for (const r of rules) if (r.type === 'MAX_PERCENT_OF_HOLDING' && r.mint === h.mint) percentCap = minBig(percentCap, applyBps(total, r.bps))

  const feeReserve = h.mint === NATIVE_SOL_MINT ? BigInt(profile.solFeeReserveLamports) + estimatedNetworkFeeLamports(fee) : 0n
  const afterReserves = clampNonNegative(total - reserve - feeReserve)
  const maxSpendable = minBig(afterReserves, percentCap)
  const feeHeld = minBig(feeReserve, total)
  return {
    ...base,
    protected: clampNonNegative(total - maxSpendable - feeHeld),
    feeReserve: feeHeld,
    maxSpendable,
    usable: true,
    unusableReason: null,
  }
}

/**
 * Spendable positions are native SOL plus associated token accounts only (what Jupiter actually spends).
 * The wallet reader filters other accounts; this guard rejects ambiguous snapshots.
 */
export function assertUniqueMints(holdings: TokenHolding[]): void {
  const seen = new Set<string>()
  for (const h of holdings) {
    if (seen.has(h.mint)) throw new Error(`Duplicate holding for mint ${h.mint}: one spendable account per mint expected`)
    seen.add(h.mint)
  }
}
