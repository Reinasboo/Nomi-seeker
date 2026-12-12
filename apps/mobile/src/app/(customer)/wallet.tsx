import { useQuery } from '@tanstack/react-query'
import { router } from 'expo-router'
import { View } from 'react-native'
import { amount, shortAddr, tokenLabel } from '@/lib/format'
import { api } from '@/lib/api'
import { useSession } from '@/lib/session'
import { Button, Card, Divider, ErrorView, Header, Loading, MarketAttribution, Pill, Row, Screen, Section, Text } from '@/ui/components'
import { color, space } from '@/ui/theme'

const statusTone = { ELIGIBLE: 'positive', ELIGIBLE_WITH_WARNING: 'warning', RESTRICTED: 'warning', EXCLUDED: 'danger', DATA_UNAVAILABLE: 'neutral' } as const
const statusText = { ELIGIBLE: 'Eligible', ELIGIBLE_WITH_WARNING: 'Eligible · confirm', RESTRICTED: 'Restricted', EXCLUDED: 'Excluded', DATA_UNAVAILABLE: 'Data unavailable' } as const

/** Balances from Solana RPC + eligibility evidence from CoinGecko/GeckoTerminal, per asset. */
export default function Wallet() {
  const s = useSession()
  const cluster = s.config?.cluster ?? 'devnet'
  const balances = useQuery({ queryKey: ['balances', s.wallet], queryFn: () => api.balances(s.wallet!), enabled: !!s.wallet })
  const assets = useQuery({ queryKey: ['assets', s.wallet], queryFn: () => api.assets(s.wallet!), enabled: !!s.wallet })

  return (
    <Screen>
      <Header title="Wallet" subtitle={s.wallet ? shortAddr(s.wallet, 6) : undefined} />
      {balances.isLoading ? <Loading label="Reading balances" /> : balances.error ? <ErrorView error={balances.error} onRetry={() => void balances.refetch()} /> : null}
      {(balances.data?.balances ?? []).map((b) => {
        const a = assets.data?.assets.find((x) => x.holding.mint === b.mint)
        const d = a?.decision
        return (
          <Card key={b.mint}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <View style={{ gap: 2 }}>
                <Text v="heading">{tokenLabel(cluster, b.mint, a?.market?.symbol)}</Text>
                <Text v="caption" c={color.faint}>{shortAddr(b.mint, 6)}</Text>
              </View>
              {d ? <Pill label={statusText[d.status]} tone={statusTone[d.status]} /> : null}
            </View>
            <Row label="Total" value={amount(b.total, b.decimals)} />
            <Row label="Available to spend" value={amount(b.maxSpendable, b.decimals)} strong />
            {BigInt(b.protected) > 0n ? <Row label="Protected by your rules" value={amount(b.protected, b.decimals)} /> : null}
            {BigInt(b.feeReserve) > 0n ? <Row label="Network-fee reserve" value={amount(b.feeReserve, b.decimals)} /> : null}
            {b.unusableReason ? <Text v="small" c={color.danger}>{b.unusableReason === 'ACCOUNT_FROZEN' ? 'Token account is frozen.' : 'Unsupported token program.'}</Text> : null}
            {a?.market ? (
              <>
                <Divider />
                <Row label="Reference price" value={a.market.priceUsd ? `$${a.market.priceUsd}` : '—'} sub={a.market.priceTimestamp ? `observed ${new Date(a.market.priceTimestamp).toLocaleTimeString()}` : undefined} />
                <Row label="On-chain liquidity" value={a.market.liquidityUsd ? `$${Number(a.market.liquidityUsd).toLocaleString()}` : '—'} />
                <Row label="24h volume" value={a.market.volume24hUsd ? `$${Number(a.market.volume24hUsd).toLocaleString()}` : '—'} />
              </>
            ) : null}
            {d && d.status !== 'ELIGIBLE' ? <Text v="small" c={color.muted}>{d.explanation}</Text> : null}
          </Card>
        )
      })}
      {balances.data?.ignored.length ? (
        <Section title="Not counted">
          <Card tone="sunken">
            {balances.data.ignored.map((i) => (
              <Row key={i.mint + i.amount} label={tokenLabel(cluster, i.mint)} sub={i.reason} value={i.amount} />
            ))}
          </Card>
        </Section>
      ) : null}
      <View style={{ gap: space.xs }}>
        <MarketAttribution />
        <Text v="caption" c={color.faint}>Balances come from Solana RPC. Market data is used only to judge eligibility; it is never treated as your balance.</Text>
      </View>
      <Button label="Edit spending rules" variant="secondary" icon="options-outline" onPress={() => router.push('/rules')} />
    </Screen>
  )
}
