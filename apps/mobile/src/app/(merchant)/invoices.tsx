import { useQuery } from '@tanstack/react-query'
import { router } from 'expo-router'
import { useState } from 'react'
import { Pressable, View } from 'react-native'
import { api } from '@/lib/api'
import { fiat, stateLabel, when } from '@/lib/format'
import { Button, Card, Empty, ErrorView, Header, Loading, Pill, Screen, Segmented, Text } from '@/ui/components'
import { color, space } from '@/ui/theme'

type F = 'OPEN' | 'PAID' | 'EXPIRED' | 'CANCELLED'

export default function Invoices() {
  const [f, setF] = useState<F>('OPEN')
  const q = useQuery({ queryKey: ['invoices', f], queryFn: () => api.invoices(f) })
  return (
    <Screen>
      <Header title="Invoices" right={<Button label="New" icon="add" onPress={() => router.push('/merchant/new-invoice')} />} />
      <Segmented<F> value={f} onChange={setF} options={[{ value: 'OPEN', label: 'Active' }, { value: 'PAID', label: 'Paid' }, { value: 'EXPIRED', label: 'Expired' }, { value: 'CANCELLED', label: 'Cancelled' }]} />
      {q.isLoading ? <Loading label="Loading invoices" /> : q.error ? <ErrorView error={q.error} onRetry={() => void q.refetch()} /> : null}
      {q.data && q.data.invoices.length === 0 ? <Empty icon="document-text-outline" title="No invoices" /> : null}
      {q.data?.invoices.length ? (
        <Card>
          {q.data.invoices.map((inv) => {
            const st = stateLabel(inv.status)
            return (
              <Pressable key={inv.id} accessibilityRole="button" onPress={() => router.push({ pathname: '/merchant/invoice/[id]', params: { id: inv.id } })} style={{ paddingVertical: space.sm }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <View style={{ gap: 2, flex: 1 }}>
                    <Text v="bodyStrong">{inv.reference}</Text>
                    <Text v="caption" c={color.faint}>{inv.description || 'No description'} · {when(inv.createdAt)}</Text>
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 4 }}>
                    <Text v="bodyStrong" tabular>{fiat(inv.fiatAmount, inv.fiatCurrency)}</Text>
                    <Pill label={st.label} tone={st.tone} />
                  </View>
                </View>
              </Pressable>
            )
          })}
        </Card>
      ) : null}
    </Screen>
  )
}
