import Constants from 'expo-constants'
import type { Cluster } from '@nomi/shared'

/**
 * Mobile-safe configuration only. No API keys or secrets ever ship in the app: CoinGecko, Jupiter and database
 * credentials live on the Nomi backend. EXPO_PUBLIC_* values are public by definition.
 */
const extra = (Constants.expoConfig?.extra ?? {}) as { apiUrl?: string; cluster?: Cluster }

export const API_URL: string = process.env.EXPO_PUBLIC_NOMI_API_URL ?? extra.apiUrl ?? 'http://10.0.2.2:8787'
export const EXPECTED_CLUSTER: Cluster = (process.env.EXPO_PUBLIC_NOMI_CLUSTER as Cluster | undefined) ?? extra.cluster ?? 'devnet'

export const APP_IDENTITY = { name: 'Nomi', uri: 'https://nomi.app', icon: 'favicon.ico' } as const

export function rpcUrl(cluster: Cluster) {
  return cluster === 'mainnet-beta' ? 'https://api.mainnet-beta.solana.com' : 'https://api.devnet.solana.com'
}
