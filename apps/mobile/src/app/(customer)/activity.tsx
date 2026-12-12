import { useQuery } from '@tanstack/react-query'
import { router } from 'expo-router'
import { useState } from 'react'
import { Pressable, RefreshControl, ScrollView, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { api } from '@/lib/api'
import { fiat, stateLabel, when } from '@/lib/format'
import { Card, Empty, ErrorView, Header, Loading, Pill, Segmented, Text } from '@/ui/components'
import { color, space } from '@/ui/theme'

type Filter = 'all' | 'pending' | 'paid' | 'failed'

export default function Activity() {
  const q = useQuery({ queryKey: ['payments'], queryFn: api.payments })
  const [filter, setFilter] = useState<Filter>('all')
  const rows = (q.data?.payments ?? []).filter((p) => {
    if (filter === 'paid') return p.state === 'SETTLED'
    if (filter === 'failed') return ['FAILED', 'REJECTED', 'QUOTE_EXPIRED', 'CANCELLED'].includes(p.state)
    if (filter === 'pending') return !['SETTLED', 'FAILED', 'REJECTED', 'QUOTE_EXPIRED', 'CANCELLED'].includes(p.state)
    return true
  })
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: color.bg }}>
      <ScrollView contentContainerStyle={{ padding: space.xl, gap: space.lg }} refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} />}>
        <Header title="Activity" subtitle="Payments, receipts and their verified status." />
        <Segmented<Filter> value={filter} onChange={setFilter} options={[{ value: 'all', label: 'All' }, { value: 'pending', label: 'Pending' }, { value: 'paid', label: 'Paid' }, { value: 'failed', label: 'Failed' }]} />
        {q.isLoading ? <Loading label="Loading payments" /> : q.error ? <ErrorView error={q.error} onRetry={() => void q.refetch()} /> : null}
        {q.data && rows.length === 0 ? <Empty icon="time-outline" title="Nothing here yet" /> : null}
        {rows.length ? (
          <Card>
            {rows.map((p) => {
              const st = stateLabel(p.state)
              return (
                <Pressable key={p.id} accessibilityRole="button" onPress={() => router.push({ pathname: '/receipt/[intentId]', params: { intentId: p.id } })} style={{ paddingVertical: space.sm }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <View style={{ gap: 2, flex: 1 }}>
                      <Text v="bodyStrong">{p.merchant_name}</Text>
                      <Text v="caption" c={color.faint}>{p.invoice_reference} · {when(p.created_at)}</Text>
                    </View>
                    <View style={{ alignItems: 'flex-end', gap: 4 }}>
                      <Text v="bodyStrong" tabular>{fiat(p.fiat_amount, p.fiat_currency)}</Text>
                      <Pill label={st.label} tone={st.tone} />
                    </View>
                  </View>
                </Pressable>
              )
            })}
          </Card>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  )
}
