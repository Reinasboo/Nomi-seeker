import type { SpendingProfile, SpendingRule, SpendingStrategy } from '@nomi/shared'
import { fromBaseUnits, NATIVE_SOL_MINT, toBaseUnits, usdcMint } from '@nomi/shared'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { router } from 'expo-router'
import { useState } from 'react'
import { View } from 'react-native'
import { api } from '@/lib/api'
import { amount, tokenLabel } from '@/lib/format'
import { useSession } from '@/lib/session'
import { Banner, Button, Card, ErrorView, Field, Header, IconButton, Loading, Screen, Section, Text, ToggleRow } from '@/ui/components'
import { color, space } from '@/ui/theme'

const STRATEGIES: { value: SpendingStrategy; label: string; body: string }[] = [
  { value: 'STABLECOINS_FIRST', label: 'Stablecoins first', body: 'Use stablecoins above your reserves before volatile assets.' },
  { value: 'LOWEST_COST', label: 'Lowest cost', body: 'Minimize estimated swap and network costs within your rules.' },
  { value: 'PRESERVE_SELECTED', label: 'Preserve selected', body: 'Assets with reserve or limit rules are used last.' },
  { value: 'OPTIMIZE_WITHIN_RULES', label: 'Let Nomi optimize', body: 'Balance cost and simplicity within your rules.' },
]

const rid = (p: string) => `${p}-${Math.random().toString(36).slice(2, 8)}`

export default function Rules() {
  const profiles = useQuery({ queryKey: ['profiles'], queryFn: api.profiles })
  const [saved, setSaved] = useState(false)
  const active = profiles.data?.profiles.find((p) => p.isActive)
  if (profiles.error) return <Screen><ErrorView error={profiles.error} onRetry={() => void profiles.refetch()} /></Screen>
  if (profiles.isLoading || !active) return <Screen><Loading label="Loading your rules" /></Screen>
  // Keyed by profile version: after saving, the form re-initializes from the stored profile.
  return <RulesForm key={active.version} active={active} saved={saved} onSaved={() => setSaved(true)} />
}

function RulesForm({ active, saved, onSaved }: { active: SpendingProfile; saved: boolean; onSaved: () => void }) {
  const s = useSession()
  const qc = useQueryClient()
  const cluster = s.config?.cluster ?? 'devnet'
  const USDC = usdcMint(cluster)
  const balances = useQuery({ queryKey: ['balances', s.wallet], queryFn: () => api.balances(s.wallet!), enabled: !!s.wallet })
  const r0 = (t: string, mint?: string) => active.rules.find((x) => x.type === t && (!mint || (x as any).mint === mint) && x.enabled) as any
  const [draft, setDraft] = useState<SpendingProfile>(active)
  const [minSol, setMinSol] = useState(() => (r0('MIN_RESERVE', NATIVE_SOL_MINT) ? fromBaseUnits(BigInt(r0('MIN_RESERVE', NATIVE_SOL_MINT).amount), 9) : ''))
  const [minUsdc, setMinUsdc] = useState(() => (r0('MIN_RESERVE', USDC) ? fromBaseUnits(BigInt(r0('MIN_RESERVE', USDC).amount), 6) : ''))
  const [minLiq, setMinLiq] = useState(() => r0('MIN_LIQUIDITY_USD')?.amountUsd ?? '')
  const [maxAge, setMaxAge] = useState(() => (r0('MAX_DATA_AGE_SECONDS') ? String(r0('MAX_DATA_AGE_SECONDS').seconds) : ''))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<unknown>(null)

  const has = (type: SpendingRule['type'], mint: string) => draft.rules.some((r) => r.type === type && (r as any).mint === mint && r.enabled)
  const toggleMintRule = (type: 'NEVER_SPEND' | 'REQUIRE_CONFIRMATION' | 'SPEND_FIRST', mint: string, on: boolean) =>
    setDraft({ ...draft, rules: on ? [...draft.rules.filter((r) => !(r.type === type && (r as any).mint === mint)), { id: rid(type.toLowerCase()), type, mint, enabled: true } as SpendingRule] : draft.rules.filter((r) => !(r.type === type && (r as any).mint === mint)) })

  const save = async () => {
    setSaving(true)
    setError(null)
    try {
      const rules = draft.rules.filter((r) => !(r.type === 'MIN_RESERVE' && (r.mint === NATIVE_SOL_MINT || r.mint === USDC)) && r.type !== 'MIN_LIQUIDITY_USD' && r.type !== 'MAX_DATA_AGE_SECONDS')
      if (minSol.trim()) rules.push({ id: 'min-sol', type: 'MIN_RESERVE', mint: NATIVE_SOL_MINT, amount: toBaseUnits(minSol.trim(), 9).toString(), enabled: true })
      if (minUsdc.trim()) rules.push({ id: 'min-usdc', type: 'MIN_RESERVE', mint: USDC, amount: toBaseUnits(minUsdc.trim(), 6).toString(), enabled: true })
      if (minLiq.trim()) rules.push({ id: 'min-liq', type: 'MIN_LIQUIDITY_USD', amountUsd: minLiq.trim(), enabled: true })
      if (maxAge.trim()) rules.push({ id: 'max-age', type: 'MAX_DATA_AGE_SECONDS', seconds: Number(maxAge.trim()), enabled: true })
      await api.updateProfile(draft.id, {
        name: draft.name,
        strategy: draft.strategy,
        maxSlippageBps: draft.maxSlippageBps,
        maxPriceImpactBps: draft.maxPriceImpactBps,
        maxPriceDiscrepancyBps: draft.maxPriceDiscrepancyBps,
        solFeeReserveLamports: draft.solFeeReserveLamports,
        maxNetworkFeeLamports: draft.maxNetworkFeeLamports,
        preferFewerConversions: draft.preferFewerConversions,
        rules,
      })
      onSaved()
      await qc.invalidateQueries()
    } catch (e) {
      setError(e)
    } finally {
      setSaving(false)
    }
  }

  const holdings = balances.data?.balances ?? []
  return (
    <Screen footer={<Button label="Save rules" onPress={() => void save()} loading={saving} />}>
      <Header title="Spending rules" subtitle={`Profile “${draft.name}” · version ${draft.version}`} right={<IconButton icon="close" label="Close" onPress={() => router.back()} />} />
      {saved ? <Banner tone="positive" title="Rules saved" body="Plans created before this change can no longer be submitted; Nomi will build a new plan." /> : null}
      {error ? <ErrorView error={error} /> : null}

      <Section title="Spending priority">
        <Card>
          {STRATEGIES.map((st) => (
            <ToggleRow key={st.value} label={st.label} sub={st.body} value={draft.strategy === st.value} onValueChange={() => setDraft({ ...draft, strategy: st.value })} />
          ))}
          <ToggleRow label="Prefer fewer conversions" sub="Accept slightly higher cost for simpler payments." value={draft.preferFewerConversions} onValueChange={(v) => setDraft({ ...draft, preferFewerConversions: v })} />
        </Card>
      </Section>

      <Section title="Protected balances">
        <Card>
          <Field label="Always keep at least (SOL)" value={minSol} onChangeText={setMinSol} keyboardType="decimal-pad" placeholder="0.05" hint={`A separate ${fromBaseUnits(BigInt(draft.solFeeReserveLamports), 9)} SOL network-fee reserve is always kept.`} />
          <Field label="Always keep at least (USDC)" value={minUsdc} onChangeText={setMinUsdc} keyboardType="decimal-pad" placeholder="0" />
        </Card>
      </Section>

      <Section title="Asset permissions">
        <Card>
          {holdings.length === 0 ? <Text v="small" c={color.muted}>No assets found in your wallet.</Text> : null}
          {holdings.map((h) => (
            <View key={h.mint} style={{ gap: 0, paddingVertical: space.xs }}>
              <Text v="bodyStrong">{tokenLabel(cluster, h.mint)} <Text v="caption" c={color.faint}>· {amount(h.total, h.decimals)}</Text></Text>
              <ToggleRow label="Never spend" value={has('NEVER_SPEND', h.mint)} onValueChange={(v) => toggleMintRule('NEVER_SPEND', h.mint, v)} />
              <ToggleRow label="Ask me before using" value={has('REQUIRE_CONFIRMATION', h.mint)} onValueChange={(v) => toggleMintRule('REQUIRE_CONFIRMATION', h.mint, v)} />
              <ToggleRow label="Spend this first" value={has('SPEND_FIRST', h.mint)} onValueChange={(v) => toggleMintRule('SPEND_FIRST', h.mint, v)} />
            </View>
          ))}
        </Card>
      </Section>

      <Section title="Risk limits">
        <Card>
          <Field label="Maximum slippage (bps)" value={String(draft.maxSlippageBps)} onChangeText={(v) => setDraft({ ...draft, maxSlippageBps: Number(v.replace(/\D/g, '') || 0) })} keyboardType="number-pad" hint="50 bps = 0.5%" />
          <Field label="Maximum price impact (bps)" value={String(draft.maxPriceImpactBps)} onChangeText={(v) => setDraft({ ...draft, maxPriceImpactBps: Number(v.replace(/\D/g, '') || 0) })} keyboardType="number-pad" />
          <Field label="Max difference from CoinGecko reference (bps)" value={String(draft.maxPriceDiscrepancyBps)} onChangeText={(v) => setDraft({ ...draft, maxPriceDiscrepancyBps: Number(v.replace(/\D/g, '') || 0) })} keyboardType="number-pad" hint="Quotes deviating more than this from the reference value are excluded." />
        </Card>
      </Section>

      <Section title="Market-data requirements">
        <Card>
          <Field label="Minimum on-chain liquidity (USD)" value={minLiq} onChangeText={setMinLiq} keyboardType="decimal-pad" placeholder="50000" hint="Assets with less GeckoTerminal pool liquidity are excluded. This is your threshold, not a safety guarantee." />
          <Field label="Maximum market-data age (seconds)" value={maxAge} onChangeText={setMaxAge} keyboardType="number-pad" placeholder="120" />
        </Card>
      </Section>
    </Screen>
  )
}

