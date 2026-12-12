import { explorerTxUrl } from '@nomi/shared'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { Linking, Share, View } from 'react-native'
import QRCode from 'react-native-qrcode-svg'
import { api } from '@/lib/api'
import { amount, fiat, shortAddr, stateLabel, timeLeft } from '@/lib/format'
import { Banner, Button, Card, ClusterBadge, ErrorView, Header, IconButton, Loading, Pill, Row, Screen, Section, Text } from '@/ui/components'
import { color, radius, space } from '@/ui/theme'

export default function InvoiceDetail() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const qc = useQueryClient()
  // Controlled polling while the invoice is open so the merchant sees verified settlement promptly.
  const q = useQuery({ queryKey: ['invoice', id], queryFn: () => api.invoice(id), refetchInterval: (query) => (query.state.data?.invoice.status === 'OPEN' ? 4000 : false) })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)
  if (q.isLoading) return <Screen><Loading label="Loading invoice" /></Screen>
  if (q.error) return <Screen><ErrorView error={q.error} /></Screen>
  const { invoice, payments, paymentUrl, qrPayload } = q.data!
  const st = stateLabel(invoice.status)
  const settled = payments.find((p) => p.status === 'SETTLED')
  const inflight = payments.find((p) => ['SUBMITTED', 'CONFIRMING', 'RECONCILIATION_REQUIRED'].includes(p.status))

  return (
    <Screen>
      <Header title={invoice.reference} subtitle={invoice.description || undefined} right={<IconButton icon="close" label="Close" onPress={() => (router.canGoBack() ? router.back() : router.replace('/(merchant)/invoices'))} />} />
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <Pill label={st.label} tone={st.tone} />
        <ClusterBadge cluster={invoice.cluster} />
      </View>
      {invoice.status === 'OPEN' ? (
        <Card style={{ alignItems: 'center' }}>
          <View style={{ padding: space.lg, backgroundColor: '#FFFFFF', borderRadius: radius.lg }} accessibilityLabel={`Payment QR code for invoice ${invoice.reference}`}>
            <QRCode value={qrPayload} size={220} color={color.ink} backgroundColor="#FFFFFF" />
          </View>
          <Text v="display" tabular>{fiat(invoice.fiatAmount, invoice.fiatCurrency)}</Text>
          <Text v="small" c={color.muted}>Expires in {timeLeft(invoice.expiresAt)}</Text>
          {inflight ? <Banner tone="info" title="Customer payment in progress" body="Waiting for on-chain confirmation and verification." /> : null}
        </Card>
      ) : null}
      {settled ? <Banner tone="positive" title="Paid — settlement verified on-chain" /> : null}
      <Section title="Details">
        <Card>
          <Row label="Settlement" value={`${amount(invoice.settlementAmount, invoice.settlementDecimals)} USDC`} strong />
          <Row label="Rate" value={`${invoice.exchangeRate} ${invoice.fiatCurrency}/USDC`} sub={invoice.exchangeRateSource} />
          <Row label="Destination" value={shortAddr(invoice.merchantWallet, 6)} mono />
          <Row label="Signed record" value={invoice.signature ? 'Ed25519 + ML-DSA-65' : 'Unsigned (no key configured)'} />
        </Card>
      </Section>
      {invoice.status === 'OPEN' ? (
        <>
          <Button label="Share payment link" icon="share-outline" onPress={() => void Share.share({ message: `Pay ${fiat(invoice.fiatAmount, invoice.fiatCurrency)} to ${invoice.merchantName} with Nomi: ${paymentUrl}` })} />
          <Button
            label="Cancel invoice"
            variant="ghost"
            loading={busy}
            onPress={async () => {
              setBusy(true)
              setError(null)
              try {
                await api.cancelInvoice(invoice.id)
                await qc.invalidateQueries()
              } catch (e) {
                setError(e)
              } finally {
                setBusy(false)
              }
            }}
          />
        </>
      ) : null}
      {error ? <ErrorView error={error} /> : null}
      {payments.length ? (
        <Section title="Payment attempts">
          <Card>
            {payments.map((p) => {
              const ps = stateLabel(p.status)
              return (
                <Row
                  key={p.id}
                  label={shortAddr(p.customer_wallet, 6)}
                  sub={p.signature ? `tx ${shortAddr(p.signature, 6)}` : undefined}
                  value={<Pill label={ps.label} tone={ps.tone} />}
                  onPress={p.signature ? () => void Linking.openURL(explorerTxUrl(p.signature!, invoice.cluster)) : undefined}
                />
              )
            })}
          </Card>
        </Section>
      ) : null}
    </Screen>
  )
}
