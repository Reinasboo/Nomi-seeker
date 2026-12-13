import type { MerchantAcceptancePolicy, SpendingProfile } from '@nomi/shared'

/** Conservative, understandable default profile (vision §6.2). Every value is user-editable. */
export function defaultSpendingProfile(id = 'default', now = new Date().toISOString()): SpendingProfile {
  return {
    id,
    version: 1,
    name: 'Balanced (default)',
    strategy: 'STABLECOINS_FIRST',
    maxSlippageBps: 50,
    maxPriceImpactBps: 100,
    maxPriceDiscrepancyBps: 300,
    solFeeReserveLamports: '10000000', // 0.01 SOL kept for future fees / rent
    maxNetworkFeeLamports: null,
    preferFewerConversions: true,
    rules: [
      { id: 'r-min-sol', type: 'MIN_RESERVE', mint: 'So11111111111111111111111111111111111111112', amount: '50000000', enabled: true },
      { id: 'r-liq', type: 'MIN_LIQUIDITY_USD', amountUsd: '50000', enabled: true },
      { id: 'r-age', type: 'MAX_DATA_AGE_SECONDS', seconds: 120, enabled: true },
    ],
    updatedAt: now,
  }
}

export function defaultMerchantPolicy(settlementMint: string): MerchantAcceptancePolicy {
  return {
    version: 1,
    settlementMint,
    acceptedMints: [],
    minLiquidityUsd: '25000',
    maxPriceImpactBps: 150,
    maxSlippageBps: 100,
    minInvoiceUsd: null,
    maxInvoiceUsd: null,
  }
}

/** Engine tunables. Soft-preference weights only affect ranking; they never override hard rules. */
export interface EngineTuning {
  defaultMaxDataAgeSeconds: number
  /** Max swaps composed into one transaction (validated again by the transaction builder). */
  maxSwapsPerTransaction: number
  /** Extra input added on top of the quote-derived amount to absorb quote drift (bps). */
  amountBufferBps: number
  complexityPenaltyMicroUsd: bigint
  fewerConversionsPenaltyMicroUsd: bigint
  /** Preference penalties in bps of contributed value. */
  stablecoinPreferenceBps: number
  preserveSelectedBps: number
  spendFirstBonusBps: number
  quoteTtlMs: number
  maxFirmQuoteIterations: number
  /** Jupiter maxAccounts per swap when a plan composes several swaps (64-account transaction limit). */
  basketMaxAccountsPerSwap: number
}

export const DEFAULT_TUNING: EngineTuning = {
  defaultMaxDataAgeSeconds: 120,
  maxSwapsPerTransaction: 2,
  amountBufferBps: 20,
  complexityPenaltyMicroUsd: 20_000n, // $0.02 per conversion
  fewerConversionsPenaltyMicroUsd: 250_000n, // $0.25 per conversion when the user prefers fewer
  stablecoinPreferenceBps: 100,
  preserveSelectedBps: 200,
  spendFirstBonusBps: 50,
  quoteTtlMs: 60_000, // time to review the plan; validation re-quotes and opens a fresh approval window
  maxFirmQuoteIterations: 3,
  basketMaxAccountsPerSwap: 26,
}
