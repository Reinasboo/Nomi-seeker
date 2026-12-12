import Ionicons from '@expo/vector-icons/Ionicons'
import { explorerTxUrl } from '@nomi/shared'
import { useQuery } from '@tanstack/react-query'
import { router, useLocalSearchParams } from 'expo-router'
import { Linking, Share, View } from 'react-native'
import { api } from '@/lib/api'
import { amount, fiat, shortAddr, stateLabel, tokenLabel, when } from '@/lib/format'
import { useSession } from '@/lib/session'
import { Banner, Button, Card, ErrorView, Header, IconButton, Loading, Pill, Row, Screen, Section, Text } from '@/ui/components'
import { color, space } from '@/ui/theme'

/** A receipt exists only after independent on-chain settlement verification; otherwise the real state is shown. */
export default function Receipt() {
  const { intentId } = useLocalSearchParams<{ intentId: string }>()
  const s = useSession()
  const cluster = s.config?.cluster ?? 'devnet'
  const view = useQuery({ queryKey: ['payment', intentId], queryFn: () => api.payment(intentId) })
  const settled = view.data?.intent.state === 'SETTLED'
  const receipt = useQuery({ queryKey: ['receipt', intentId], queryFn: () => api.receipt(intentId), enabled: settled })

  const close = () => (router.canGoBack() ? router.back() : router.replace('/'))
  if (view.isLoading) return <Screen><Loading label="Loading payment" /></Screen>
  if (view.error) return <Screen><ErrorView error={view.error} onRetry={() => void view.refetch()} /></Screen>
  const v = view.data!
  const st = stateLabel(v.intent.state)
  const r = receipt.data?.receipt

  return (
    <Screen>
      <Header title={settled ? 'Payment complete' : 'Payment'} right={<IconButton icon="close" label="Close" onPress={close} />} />
      {settled ? (
        <Card tone="accent">
          <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'center' }}>
            <Ionicons name="checkmark-circle" size={28} color={color.positive} />
            <View style={{ flex: 1 }}>
              <Text v="heading">Paid {v.invoice ? fiat(v.invoice.fiatAmount, v.invoice.fiatCurrency) : ''}</Text>
              <Text v="small" c={color.muted}>Settlement verified on-chain</Text>
            </View>
          </View>
        </Card>
      ) : (
        <Card>
          <Pill label={st.label} tone={st.tone} />
          {v.intent.failure ? <Banner tone="danger" title="Not completed" body={v.intent.failure.message} /> : <Text v="small" c={color.muted}>No receipt is issued until settlement is verified on-chain.</Text>}
        </Card>
      )}
      {v.invoice ? (
        <Section title="Details">
          <Card>
            <Row label="Merchant" value={v.invoice.merchantName} />
            <Row label="Invoice" value={v.invoice.reference} />
            <Row label="Total" value={fiat(v.invoice.fiatAmount, v.invoice.fiatCurrency)} />
            {r ? <Row label="Merchant received" value={`${amount(r.settlementAmount, v.invoice.settlementDecimals)} ${tokenLabel(cluster, r.settlementMint)}`} strong /> : null}
            {r ? <Row label="Destination" value={shortAddr(r.merchantDestination, 6)} mono /> : null}
            {r ? <Row label="Verified" value={when(r.verifiedAt)} sub={`slot ${r.slot}`} /> : null}
            {r ? <Row label="Receipt" value={r.receiptReference} /> : null}
          </Card>
        </Section>
      ) : null}
      {v.plan ? (
        <Section title="Assets used">
          <Card>
            {v.plan.contributions.map((c) => (
              <Row key={c.inputMint} label={tokenLabel(cluster, c.inputMint, c.symbol)} value={amount(c.inputAmount, c.decimals)} sub={c.route === 'swap' ? 'swapped to USDC' : 'direct'} />
            ))}
          </Card>
        </Section>
      ) : null}
      {v.transaction?.signature ? (
        <Section title="Transaction">
          <Card>
            <Row label="Signature" value={shortAddr(v.transaction.signature, 8)} mono />
            <Row label="Chain status" value={v.transaction.status.toLowerCase()} />
            <Button label="View on Solana Explorer" variant="secondary" icon="open-outline" onPress={() => void Linking.openURL(explorerTxUrl(v.transaction!.signature, cluster))} />
          </Card>
        </Section>
      ) : null}
      {r ? (
        <Button
          label="Share receipt"
          variant="ghost"
          icon="share-outline"
          onPress={() => void Share.share({ message: `Nomi receipt ${r.receiptReference}\nInvoice ${r.invoiceReference} · ${r.merchantName}\n${explorerTxUrl(r.signature, cluster)}` })}
        />
      ) : null}
    </Screen>
  )
}
