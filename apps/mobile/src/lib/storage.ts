import * as SecureStore from 'expo-secure-store'
import { createMMKV } from 'react-native-mmkv'

/** Non-sensitive presentation state (role, onboarding, pending payment id) — MMKV. */
export const kv = createMMKV({ id: 'nomi' })

/** Session token — Android Keystore-backed secure storage. Wallet keys are never stored by Nomi. */
const TOKEN_KEY = 'nomi.session'

export async function saveToken(token: string) {
  await SecureStore.setItemAsync(TOKEN_KEY, token)
}
export async function loadToken() {
  return SecureStore.getItemAsync(TOKEN_KEY)
}
export async function clearToken() {
  await SecureStore.deleteItemAsync(TOKEN_KEY)
}

export const prefs = {
  onboarded: () => kv.getBoolean('onboarded') ?? false,
  setOnboarded: (v: boolean) => kv.set('onboarded', v),
  role: () => (kv.getString('role') as 'customer' | 'merchant' | undefined) ?? 'customer',
  setRole: (r: 'customer' | 'merchant') => kv.set('role', r),
  wallet: () => kv.getString('wallet') ?? null,
  setWallet: (w: string | null) => (w ? kv.set('wallet', w) : kv.remove('wallet')),
  /** In-flight payment to resume after app interruption / wallet foreground switch. */
  pendingPayment: () => {
    const s = kv.getString('pendingPayment')
    return s ? (JSON.parse(s) as { intentId: string; reference: string; at: number }) : null
  },
  setPendingPayment: (p: { intentId: string; reference: string } | null) => (p ? kv.set('pendingPayment', JSON.stringify({ ...p, at: Date.now() })) : kv.remove('pendingPayment')),
}
