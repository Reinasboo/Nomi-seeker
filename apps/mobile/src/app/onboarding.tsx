import Ionicons from '@expo/vector-icons/Ionicons'
import { router } from 'expo-router'
import { useState } from 'react'
import { View } from 'react-native'
import { useSession } from '@/lib/session'
import { prefs } from '@/lib/storage'
import { NomiMark, NomiWordmark } from '@/ui/brand'
import { Banner, Button, Card, ClusterBadge, Screen, Text } from '@/ui/components'
import { color, space } from '@/ui/theme'

const POINTS: { icon: any; title: string; body: string }[] = [
  { icon: 'lock-closed-outline', title: 'Nomi never holds your funds', body: 'Your wallet keeps your keys. Nomi never asks for a seed phrase or private key.' },
  { icon: 'finger-print-outline', title: 'You approve every payment', body: 'Scanning an invoice never moves money. Your wallet asks you to authorize each transaction.' },
  { icon: 'options-outline', title: 'Your rules decide what is spent', body: 'Protect balances, exclude tokens and set limits. Nomi will not override them.' },
  { icon: 'analytics-outline', title: 'Market data informs, it does not promise', body: 'Nomi uses CoinGecko data to judge liquidity and freshness. Prices and swap execution are never guaranteed.' },
  { icon: 'receipt-outline', title: 'Costs are shown before you sign', body: 'Network fees, swap costs, slippage and what you keep are displayed up front.' },
]

export default function Onboarding() {
  const s = useSession()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const connect = async () => {
    setBusy(true)
    setError(null)
    try {
      await s.signIn()
      prefs.setOnboarded(true)
      router.replace('/')
    } catch (e) {
      const msg = (e as Error).message ?? String(e)
      setError(/cancel/i.test(msg) ? 'The wallet request was dismissed. You can try again when ready.' : msg)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Screen
      footer={
        <>
          <Button label={s.signedIn ? 'Continue' : 'Connect wallet'} icon="wallet-outline" onPress={s.signedIn ? () => (prefs.setOnboarded(true), router.replace('/')) : connect} loading={busy} disabled={!!s.configError} />
          <Text v="caption" c={color.faint} style={{ textAlign: 'center' }}>
            Connecting asks your wallet to sign a one-time message. It does not authorize any payment.
          </Text>
        </>
      }
    >
      <View style={{ gap: space.sm, paddingTop: space.xl }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.md, marginBottom: space.md }}>
          <NomiMark size={44} />
          <NomiWordmark height={30} />
        </View>
        <Text v="display">Your wallet can do more than hold crypto.</Text>
        <Text v="body" c={color.muted}>Pay merchants with the assets you already own — built around your rules.</Text>
        {s.config ? <ClusterBadge cluster={s.config.cluster} /> : null}
      </View>
      {s.configError ? <Banner tone="danger" title="Nomi server unavailable" body={s.configError} /> : null}
      <Card>
        {POINTS.map((p) => (
          <View key={p.title} style={{ flexDirection: 'row', gap: space.md, paddingVertical: space.xs }}>
            <Ionicons name={p.icon} size={22} color={color.accent} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text v="bodyStrong">{p.title}</Text>
              <Text v="small" c={color.muted}>{p.body}</Text>
            </View>
          </View>
        ))}
      </Card>
      {error ? <Banner tone="warning" title="Not connected" body={error} /> : null}
    </Screen>
  )
}
