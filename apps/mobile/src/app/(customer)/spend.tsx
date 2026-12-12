import { useQuery } from '@tanstack/react-query'
import { router } from 'expo-router'
import { useState } from 'react'
import { View } from 'react-native'
import { api } from '@/lib/api'
import { useSession } from '@/lib/session'
import { prefs } from '@/lib/storage'
import { Banner, Button, Card, Field, Header, Row, Screen, Section, Text } from '@/ui/components'
import { color, space } from '@/ui/theme'

const REF_RE = /^NOMI-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/

export default function Spend() {
  const s = useSession()
  const [ref, setRef] = useState('')
  const profiles = useQuery({ queryKey: ['profiles'], queryFn: api.profiles })
  const active = profiles.data?.profiles.find((p) => p.isActive)
  const pending = prefs.pendingPayment()
  const normalized = ref.trim().toUpperCase()

  return (
    <Screen>
      <Header title="Spend" subtitle="Scan a merchant's Nomi QR code to start a payment." />
      {pending ? (
        <Banner tone="info" title="A payment is in progress" body={`Invoice ${pending.reference}. Open it to see its current status.`} />
      ) : null}
      {pending ? <Button label="Resume payment" variant="secondary" onPress={() => router.push({ pathname: '/pay/[reference]', params: { reference: pending.reference, resume: pending.intentId } })} /> : null}
      <Button label="Scan QR code" icon="scan-outline" onPress={() => router.push('/scan')} disabled={!!s.configError} />
      <Section title="Or enter an invoice reference">
        <Card>
          <Field label="Invoice reference" value={ref} onChangeText={setRef} placeholder="NOMI-XXXX-XXXX" error={normalized && !REF_RE.test(normalized) ? 'Format: NOMI-XXXX-XXXX' : undefined} />
          <Button label="Open invoice" variant="secondary" disabled={!REF_RE.test(normalized)} onPress={() => router.push({ pathname: '/pay/[reference]', params: { reference: normalized } })} />
        </Card>
      </Section>
      {active ? (
        <Section title="Active spending profile" action={<Button label="Edit" variant="ghost" onPress={() => router.push('/rules')} />}>
          <Card tone="sunken">
            <Row label="Profile" value={active.name} />
            <Row label="Strategy" value={active.strategy.replace(/_/g, ' ').toLowerCase()} />
            <Row label="Max slippage" value={`${active.maxSlippageBps} bps`} />
            <Row label="Rules" value={`${active.rules.filter((r) => r.enabled).length} active`} />
          </Card>
        </Section>
      ) : null}
      <View style={{ gap: space.xs }}>
        <Text v="caption" c={color.faint}>Scanning only opens the invoice. Nothing is paid until you approve a transaction in your wallet.</Text>
      </View>
    </Screen>
  )
}
