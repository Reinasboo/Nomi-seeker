import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { getBase58Decoder } from '@solana/kit'
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { api, ApiError, setApiToken, type MerchantRecord, type ServerConfig } from './api'
import { API_URL, EXPECTED_CLUSTER } from './config'
import { clearToken, loadToken, prefs, saveToken } from './storage'

interface SessionState {
  ready: boolean
  config: ServerConfig | null
  configError: string | null
  wallet: string | null
  signedIn: boolean
  merchant: MerchantRecord | null
  role: 'customer' | 'merchant'
  setRole: (r: 'customer' | 'merchant') => void
  /** Connect via MWA and sign a one-time login message. Never requests keys or seed phrases. */
  signIn: () => Promise<void>
  signOut: () => Promise<void>
  /** Sign a merchant-wallet verification message with the connected wallet. */
  walletProof: () => Promise<{ address: string; message: string; signature: string }>
  refreshProfile: () => Promise<void>
  /** The wallet app now exposes a different account than the signed-in one. */
  accountMismatch: boolean
}

const Ctx = createContext<SessionState | null>(null)

export function SessionProvider({ children }: { children: ReactNode }) {
  const mwa = useMobileWallet()
  const [ready, setReady] = useState(false)
  const [config, setConfig] = useState<ServerConfig | null>(null)
  const [configError, setConfigError] = useState<string | null>(null)
  const [wallet, setWallet] = useState<string | null>(prefs.wallet())
  const [signedIn, setSignedIn] = useState(false)
  const [merchant, setMerchant] = useState<MerchantRecord | null>(null)
  const [role, setRoleState] = useState(prefs.role())

  const refreshProfile = useCallback(async () => {
    const p = await api.profile()
    setMerchant(p.merchant)
  }, [])

  useEffect(() => {
    ;(async () => {
      if (!__DEV__ && !API_URL.startsWith('https://')) {
        setConfigError('This build is configured with a non-https Nomi server. Payments are disabled.')
        setReady(true)
        return
      }
      try {
        const c = await api.config()
        if (c.cluster !== EXPECTED_CLUSTER) {
          setConfigError(`This build expects ${EXPECTED_CLUSTER} but the Nomi server runs ${c.cluster}. Payments are disabled to prevent cross-network mistakes.`)
        }
        setConfig(c)
      } catch (e) {
        setConfigError((e as Error).message)
      }
      const t = await loadToken()
      if (t) {
        setApiToken(t)
        try {
          await refreshProfile()
          setSignedIn(true)
        } catch (e) {
          if (e instanceof ApiError && e.status === 401) {
            await clearToken()
            setApiToken(null)
          }
        }
      }
      setReady(true)
    })()
  }, [refreshProfile])

  const signMessage = useCallback(
    async (address: string, purpose: 'login' | 'merchant_wallet') => {
      const { message } = await api.nonce(address, purpose)
      const sig = await mwa.signMessages(new TextEncoder().encode(message))
      return { address, message, signature: getBase58Decoder().decode(sig) }
    },
    [mwa],
  )

  const signIn = useCallback(async () => {
    const account = mwa.account ?? (await mwa.connect())
    const address = String(account.address)
    const proof = await signMessage(address, 'login')
    const r = await api.verify(proof.address, proof.message, proof.signature)
    await saveToken(r.token)
    setApiToken(r.token)
    prefs.setWallet(address)
    setWallet(address)
    setSignedIn(true)
    await refreshProfile()
  }, [mwa, signMessage, refreshProfile])

  const signOut = useCallback(async () => {
    await clearToken()
    setApiToken(null)
    prefs.setWallet(null)
    prefs.setPendingPayment(null)
    setWallet(null)
    setSignedIn(false)
    setMerchant(null)
    try {
      await mwa.disconnect()
    } catch {
      // Wallet may already be disconnected.
    }
  }, [mwa])

  const walletProof = useCallback(async () => {
    const account = mwa.account ?? (await mwa.connect())
    return signMessage(String(account.address), 'merchant_wallet')
  }, [mwa, signMessage])

  const setRole = useCallback((r: 'customer' | 'merchant') => {
    prefs.setRole(r)
    setRoleState(r)
  }, [])

  // If the wallet app switched accounts, the session no longer matches: payments are blocked until a fresh sign-in.
  const accountMismatch = !!(signedIn && mwa.account && wallet && String(mwa.account.address) !== wallet)

  const value = useMemo(
    () => ({ ready, config, configError, wallet, signedIn, merchant, role, setRole, signIn, signOut, walletProof, refreshProfile, accountMismatch }),
    [ready, config, configError, wallet, signedIn, merchant, role, setRole, signIn, signOut, walletProof, refreshProfile, accountMismatch],
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useSession() {
  const v = useContext(Ctx)
  if (!v) throw new Error('useSession outside SessionProvider')
  return v
}
