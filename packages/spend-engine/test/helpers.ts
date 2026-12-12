/** Test helpers. All market data and quotes here are FIXTURES, labelled provider: 'fixture'. */
import type { MarketObservation, SpendingProfile, TokenHolding, WalletSnapshot } from '@nomi/shared'
import { NATIVE_SOL_MINT, TOKEN_PROGRAM_ID } from '@nomi/shared'
import { defaultMerchantPolicy, defaultSpendingProfile, FixtureQuoteProvider, type PlanInvoice } from '../src'

export const NOW = Date.parse('2026-12-12T12:00:00Z')
export const SOL = NATIVE_SOL_MINT
export const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
export const USDT = 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB'
export const JUP = 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN'
export const BONK = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263'
/** An arbitrary unverified mint (not in the registry, no CoinGecko id). */
export const MEME = 'Meme1111111111111111111111111111111111111111'
export const OWNER = '5Q544fKrFoe6tsEbD7S8EmxGTJYAKtTVhAW5Q5pge4j1'

export function holding(mint: string, amount: bigint, decimals: number, extra: Partial<TokenHolding> = {}): TokenHolding {
  return { mint, account: mint === SOL ? OWNER : `${mint.slice(0, 30)}Acct`, tokenProgram: TOKEN_PROGRAM_ID, decimals, amount: amount.toString(), isNative: mint === SOL, frozen: false, ...extra }
}

export function wallet(holdings: TokenHolding[]): WalletSnapshot {
  return { owner: OWNER, cluster: 'mainnet-beta', slot: '1', fetchedAt: new Date(NOW).toISOString(), holdings }
}

export function obs(mint: string, priceUsd: string | null, liquidityUsd: string | null, extra: Partial<MarketObservation> = {}): MarketObservation {
  return {
    mint,
    provider: 'fixture',
    coingeckoId: extra.coingeckoId ?? null,
    symbol: null,
    name: null,
    priceUsd,
    priceTimestamp: priceUsd ? new Date(NOW - 10_000).toISOString() : null,
    liquidityUsd,
    volume24hUsd: '1000000',
    priceChange24hPct: null,
    topPoolAddress: null,
    poolCount: 1,
    fetchedAt: new Date(NOW - 10_000).toISOString(),
    dataQuality: priceUsd ? 'OK' : 'MISSING',
    cached: false,
    notes: ['FIXTURE'],
    ...extra,
  }
}

/** SOL $100, JUP $0.50, BONK $0.00002, USDC/USDT $1. Deep markets unless overridden. */
export function standardMarket(): MarketObservation[] {
  return [obs(SOL, '100', '500000000'), obs(USDC, '1', '300000000'), obs(USDT, '1', '200000000'), obs(JUP, '0.5', '3000000'), obs(BONK, '0.00002', '20000000')]
}

export function standardQuotes(overrides: Record<string, Partial<ConstructorParameters<typeof FixtureQuoteProvider>[0][string]>> = {}) {
  const base = {
    [SOL]: { rate: 100_000_000n, inputDecimals: 9, depth: 50_000_000_000_000n, feeBps: 5 },
    [USDT]: { rate: 1_000_000n, inputDecimals: 6, depth: 50_000_000_000_000n, feeBps: 1 },
    [JUP]: { rate: 500_000n, inputDecimals: 6, depth: 300_000_000_000n, feeBps: 10 },
    [BONK]: { rate: 20n, inputDecimals: 5, depth: 2_000_000_000_000n, feeBps: 10 },
  }
  for (const [k, v] of Object.entries(overrides)) (base as any)[k] = { ...(base as any)[k], ...v }
  return new FixtureQuoteProvider(base as any)
}

export function invoice(usdc: bigint): PlanInvoice {
  return { id: 'inv_1', settlementMint: USDC, settlementAmount: usdc, settlementDecimals: 6, expiresAt: new Date(NOW + 15 * 60_000).toISOString() }
}

export function profile(p: Partial<SpendingProfile> = {}): SpendingProfile {
  return { ...defaultSpendingProfile('p1', new Date(NOW).toISOString()), ...p }
}

export const merchant = (p: Partial<ReturnType<typeof defaultMerchantPolicy>> = {}) => ({ ...defaultMerchantPolicy(USDC), ...p })
