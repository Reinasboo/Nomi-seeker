import Constants from 'expo-constants'
import type { Cluster } from '@nomi/shared'

/**
 * Mobile-safe configuration only. No API keys or secrets ever ship in the app: CoinGecko, Jupiter and database
 * credentials live on the Nomi backend. EXPO_PUBLIC_* values are public by definition.
 */
const extra = (Constants.expoConfig?.extra ?? {}) as { apiUrl?: string; cluster?: Cluster }

export const API_URL: string = process.env.EXPO_PUBLIC_NOMI_API_URL ?? extra.apiUrl ?? 'http://10.0.2.2:8787'
const cluster: string = process.env.EXPO_PUBLIC_NOMI_CLUSTER ?? extra.cluster ?? 'devnet'
/** `mainnet` is accepted as an alias of `mainnet-beta`. */
export const EXPECTED_CLUSTER: Cluster = cluster === 'mainnet' || cluster === 'mainnet-beta' ? 'mainnet-beta' : 'devnet'

/**
 * Identity shown by the wallet. It must be a domain the project controls: the deployed API origin, or the public
 * repository until one exists. Never a placeholder domain owned by someone else.
 */
export const APP_IDENTITY = { name: 'Nomi', uri: API_URL.startsWith('https://') ? new URL(API_URL).origin : 'https://github.com/Reinasboo/Nomi-seeker' }

export function rpcUrl(cluster: Cluster) {
  return cluster === 'mainnet-beta' ? 'https://api.mainnet-beta.solana.com' : 'https://api.devnet.solana.com'
}
