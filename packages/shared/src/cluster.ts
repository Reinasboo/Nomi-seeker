export type Cluster = 'devnet' | 'mainnet-beta'

export const CLUSTERS: readonly Cluster[] = ['devnet', 'mainnet-beta'] as const

export function isCluster(v: unknown): v is Cluster {
  return v === 'devnet' || v === 'mainnet-beta'
}

export function explorerTxUrl(signature: string, cluster: Cluster): string {
  const q = cluster === 'mainnet-beta' ? '' : `?cluster=${cluster}`
  return `https://explorer.solana.com/tx/${signature}${q}`
}

export function explorerAddressUrl(address: string, cluster: Cluster): string {
  const q = cluster === 'mainnet-beta' ? '' : `?cluster=${cluster}`
  return `https://explorer.solana.com/address/${address}${q}`
}
