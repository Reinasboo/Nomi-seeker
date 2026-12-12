import { createSolanaRpc } from '@solana/kit'
import type { Cluster } from '@nomi/shared'

export type SolanaRpc = ReturnType<typeof createSolanaRpc>

export function defaultRpcUrl(cluster: Cluster): string {
  return cluster === 'mainnet-beta' ? 'https://api.mainnet-beta.solana.com' : 'https://api.devnet.solana.com'
}

export function createRpc(url: string): SolanaRpc {
  return createSolanaRpc(url)
}
