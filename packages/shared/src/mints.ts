import type { Cluster } from './cluster'

/** Native SOL is represented by the wrapped-SOL mint address throughout Nomi (as Jupiter does). */
export const NATIVE_SOL_MINT = 'So11111111111111111111111111111111111111112'
export const SOL_DECIMALS = 9

export const TOKEN_PROGRAM_ID = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'
export const TOKEN_2022_PROGRAM_ID = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'
export const ASSOCIATED_TOKEN_PROGRAM_ID = 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL'
export const SYSTEM_PROGRAM_ID = '11111111111111111111111111111111'
export const COMPUTE_BUDGET_PROGRAM_ID = 'ComputeBudget111111111111111111111111111111'
export const MEMO_PROGRAM_ID = 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr'
export const JUPITER_V6_PROGRAM_ID = 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4'

export interface KnownToken {
  mint: string
  symbol: string
  name: string
  decimals: number
  /** CoinGecko coin id, used only for enrichment; the mint is canonical. */
  coingeckoId?: string
  isStablecoin: boolean
  tokenProgram: string
}

/**
 * Curated, verified mint registry. A symbol is never proof of identity: only these mint addresses
 * are treated as "verified" without additional on-chain/market evidence.
 */
export const KNOWN_TOKENS: Record<Cluster, KnownToken[]> = {
  'mainnet-beta': [
    { mint: NATIVE_SOL_MINT, symbol: 'SOL', name: 'Solana', decimals: 9, coingeckoId: 'solana', isStablecoin: false, tokenProgram: TOKEN_PROGRAM_ID },
    { mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', symbol: 'USDC', name: 'USD Coin', decimals: 6, coingeckoId: 'usd-coin', isStablecoin: true, tokenProgram: TOKEN_PROGRAM_ID },
    { mint: 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', symbol: 'USDT', name: 'Tether USD', decimals: 6, coingeckoId: 'tether', isStablecoin: true, tokenProgram: TOKEN_PROGRAM_ID },
    { mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN', symbol: 'JUP', name: 'Jupiter', decimals: 6, coingeckoId: 'jupiter-exchange-solana', isStablecoin: false, tokenProgram: TOKEN_PROGRAM_ID },
    { mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', symbol: 'BONK', name: 'Bonk', decimals: 5, coingeckoId: 'bonk', isStablecoin: false, tokenProgram: TOKEN_PROGRAM_ID },
    { mint: 'mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So', symbol: 'mSOL', name: 'Marinade staked SOL', decimals: 9, coingeckoId: 'msol', isStablecoin: false, tokenProgram: TOKEN_PROGRAM_ID },
  ],
  devnet: [
    { mint: NATIVE_SOL_MINT, symbol: 'SOL', name: 'Solana (devnet)', decimals: 9, coingeckoId: 'solana', isStablecoin: false, tokenProgram: TOKEN_PROGRAM_ID },
    // Circle's official devnet USDC mint.
    { mint: '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU', symbol: 'USDC', name: 'USD Coin (devnet)', decimals: 6, coingeckoId: 'usd-coin', isStablecoin: true, tokenProgram: TOKEN_PROGRAM_ID },
  ],
}

export function usdcMint(cluster: Cluster): string {
  return cluster === 'mainnet-beta' ? 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v' : '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU'
}

export function findKnownToken(cluster: Cluster, mint: string): KnownToken | undefined {
  return KNOWN_TOKENS[cluster].find((t) => t.mint === mint)
}

/** Base58 alphabet check plus length; full curve validation lives in @nomi/solana. */
export function looksLikeSolanaAddress(v: string): boolean {
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(v)
}
