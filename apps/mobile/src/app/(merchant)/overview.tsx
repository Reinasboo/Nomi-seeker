import { useQuery } from '@tanstack/react-query'
import { router } from 'expo-router'
import { View } from 'react-native'
import { api } from '@/lib/api'
import { amount, fiat, shortAddr, when } from '@/lib/format'
import { Button, Card, ClusterBadge, Empty, ErrorView, Header, Loading, Row, Screen, Section, Text } from '@/ui/components'
import { color, space } from '@/ui/theme'

export default function Overview() {
  const q = useQuery({ queryKey: ['dashboard'], queryFn: api.dashboard, refetchInterval: 15_000 })
  if (q.isLoading) return <Screen><Loading label="Loading dashboard" /></Screen>
  if (q.error) return <Screen><ErrorView error={q.error} onRetry={() => void q.refetch()} /></Screen>
  const d = q.data!.dashboard
  return (
    <Screen>
      <Header title={q.data!.merchant.businessName} subtitle="Overview" right={<ClusterBadge cluster={q.data!.cluster} />} />
      <Card>
        <Text v="small" c={color.muted}>Total received (verified on-chain)</Text>
        <Text v="display" tabular>{amount(d.totalReceived, 6, 2)} USDC</Text>
        <View style={{ flexDirection: 'row', gap: space.lg }}>
          <Stat label="Payments" value={String(d.paymentsCompleted)} />
          <Stat label="Open invoices" value={String(d.pendingInvoices)} />
          <Stat label="Failed" value={String(d.failedPayments)} />
          <Stat label="Expired" value={String(d.expiredInvoices)} />
        </View>
      </Card>
      <Button label="New invoice" icon="add" onPress={() => router.push('/merchant/new-invoice')} />
      <Section title="Recent settlements">
        {d.recent.length === 0 ? (
          <Empty icon="cash-outline" title="No settlements yet" body="Create an invoice and show its QR code to a customer." />
        ) : (
          <Card>
            {d.recent.map((r) => (
              <Row key={r.receipt_reference} label={`${r.invoice_reference} · ${fiat(r.fiat_amount, r.fiat_currency)}`} sub={`${when(r.verified_at)} · from ${shortAddr(r.customer_wallet)}`} value={`+${amount(r.settlement_amount, 6, 2)} USDC`} />
            ))}
          </Card>
        )}
      </Section>
    </Screen>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ gap: 2 }}>
      <Text v="heading" tabular>{value}</Text>
      <Text v="caption" c={color.muted}>{label}</Text>
    </View>
  )
}
