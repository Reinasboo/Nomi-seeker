import { explorerTxUrl } from '@nomi/shared'
import { useQuery } from '@tanstack/react-query'
import { Linking, Pressable, View } from 'react-native'
import { api } from '@/lib/api'
import { amount, fiat, shortAddr, when } from '@/lib/format'
import { Card, Empty, ErrorView, Header, Loading, Screen, Text } from '@/ui/components'
import { color, space } from '@/ui/theme'

/** Settlement history: only independently verified settlements appear here. */
export default function Transactions() {
  const q = useQuery({ queryKey: ['dashboard'], queryFn: api.dashboard })
  const cluster = q.data?.cluster ?? 'devnet'
  return (
    <Screen>
      <Header title="Payments" subtitle="Verified settlements, with explorer links." />
      {q.isLoading ? <Loading label="Loading" /> : q.error ? <ErrorView error={q.error} /> : null}
      {q.data && q.data.dashboard.recent.length === 0 ? <Empty icon="swap-vertical-outline" title="No settlements yet" /> : null}
      {q.data?.dashboard.recent.length ? (
        <Card>
          {q.data.dashboard.recent.map((r) => (
            <Pressable key={r.receipt_reference} accessibilityRole="link" onPress={() => void Linking.openURL(explorerTxUrl(r.signature, cluster as any))} style={{ paddingVertical: space.sm, gap: 2 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text v="bodyStrong">{r.invoice_reference}</Text>
                <Text v="bodyStrong" tabular>+{amount(r.settlement_amount, 6, 2)} USDC</Text>
              </View>
              <Text v="caption" c={color.faint}>
                {fiat(r.fiat_amount, r.fiat_currency)} · {when(r.verified_at)} · {r.receipt_reference} · tx {shortAddr(r.signature, 6)}
              </Text>
            </Pressable>
          ))}
        </Card>
      ) : null}
    </Screen>
  )
}
