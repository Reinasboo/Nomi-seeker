import { useQuery } from '@tanstack/react-query'
import { router } from 'expo-router'
import { Pressable, View } from 'react-native'
import { priceToMicroUsd, valueMicroUsd } from '@nomi/shared'
import { api } from '@/lib/api'
import { amount, fiat, stateLabel, tokenLabel, usd, when } from '@/lib/format'
import { useSession } from '@/lib/session'
import { Banner, Button, Card, ClusterBadge, Divider, Empty, ErrorView, Loading, MarketAttribution, Pill, Row, Screen, Section, Text } from '@/ui/components'
import { color, space } from '@/ui/theme'

/** Total portfolio reference value vs. spendable value under current rules — kept visibly distinct (vision §6.3). */
export default function Home() {
  const s = useSession()
  const cluster = s.config?.cluster ?? 'devnet'
  const balances = useQuery({ queryKey: ['balances', s.wallet], queryFn: () => api.balances(s.wallet!), enabled: !!s.wallet })
  const assets = useQuery({ queryKey: ['assets', s.wallet], queryFn: () => api.assets(s.wallet!), enabled: !!s.wallet })
  const payments = useQuery({ queryKey: ['payments'], queryFn: api.payments })

  let total = 0n
  let spendable = 0n
  let unpriced = 0
  for (const b of balances.data?.balances ?? []) {
    const m = assets.data?.assets.find((a) => a.holding.mint === b.mint)?.market
    if (!m?.priceUsd) {
      unpriced++
      continue
    }
    const p = priceToMicroUsd(m.priceUsd)
    total += valueMicroUsd(BigInt(b.total), b.decimals, p)
    spendable += valueMicroUsd(BigInt(b.maxSpendable), b.decimals, p)
  }

  return (
    <Screen>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text v="overline" c={color.muted}>Nomi</Text>
        <ClusterBadge cluster={cluster} />
      </View>
      {balances.isLoading || assets.isLoading ? (
        <Loading label="Reading your balances from Solana" />
      ) : balances.error ? (
        <ErrorView error={balances.error} onRetry={() => void balances.refetch()} />
      ) : (
        <Card>
          <View style={{ gap: space.xs }}>
            <Text v="small" c={color.muted}>Spendable under your rules</Text>
            <Text v="display" tabular>{usd(spendable)}</Text>
          </View>
          <Divider />
          <Row label="Portfolio reference value" value={usd(total)} sub={unpriced ? `${unpriced} asset(s) without a reference price are not counted` : undefined} />
          <Row label="Held back by your rules and fee reserve" value={usd(total - spendable)} />
          <Text v="caption" c={color.faint}>
            The difference is protected balances, network-fee reserves and assets excluded by your rules or market checks. Reference values are estimates, not executable prices.
          </Text>
          <MarketAttribution provider={assets.data ? undefined : undefined} />
        </Card>
      )}
      <Button label="Scan to pay" icon="scan-outline" onPress={() => router.push('/scan')} />
      {s.config && !s.config.swapsAvailable ? <Banner tone="info" title="Direct payments only" body={s.config.swapsUnavailableReason ?? undefined} /> : null}

      <Section title="Assets">
        <Card>
          {(balances.data?.balances ?? []).slice(0, 5).map((b) => (
            <Row key={b.mint} label={tokenLabel(cluster, b.mint)} sub={BigInt(b.protected) + BigInt(b.feeReserve) > 0n ? `${amount(BigInt(b.protected) + BigInt(b.feeReserve), b.decimals)} protected` : undefined} value={amount(b.total, b.decimals)} />
          ))}
          {balances.data && balances.data.balances.length === 0 ? <Text v="small" c={color.muted}>No balances found.</Text> : null}
          <Button label="See wallet details" variant="ghost" onPress={() => router.push('/(customer)/wallet')} />
        </Card>
      </Section>

      <Section title="Recent payments">
        {payments.data?.payments.length ? (
          <Card>
            {payments.data.payments.slice(0, 4).map((p) => {
              const st = stateLabel(p.state)
              return (
                <Pressable key={p.id} accessibilityRole="button" onPress={() => router.push({ pathname: '/receipt/[intentId]', params: { intentId: p.id } })}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: space.sm, alignItems: 'center' }}>
                    <View style={{ gap: 2 }}>
                      <Text v="bodyStrong">{p.merchant_name}</Text>
                      <Text v="caption" c={color.faint}>{when(p.created_at)}</Text>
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
        ) : (
          <Empty icon="receipt-outline" title="No payments yet" body="Scan a merchant's Nomi QR code to pay with your wallet." />
        )}
      </Section>
    </Screen>
  )
}
