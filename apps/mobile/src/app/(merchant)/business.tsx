import { useQuery, useQueryClient } from '@tanstack/react-query'
import { router } from 'expo-router'
import { useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { shortAddr, when } from '@/lib/format'
import { useSession } from '@/lib/session'
import { Banner, Button, Card, ErrorView, Field, Header, Row, Screen, Section, Text } from '@/ui/components'
import { color } from '@/ui/theme'

export default function Business() {
  const s = useSession()
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['merchant'], queryFn: api.merchant })
  const notes = useQuery({ queryKey: ['notifications'], queryFn: api.notifications })
  const [name, setName] = useState('')
  const [desc, setDesc] = useState('')
  const [webhook, setWebhook] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [msg, setMsg] = useState<string | null>(null)

  useEffect(() => {
    if (!q.data) return
    setName(q.data.merchant.businessName)
    setDesc(q.data.merchant.businessDescription)
    setWebhook(q.data.merchant.webhookUrl ?? '')
  }, [q.data])

  const run = async (k: string, fn: () => Promise<unknown>, done: string) => {
    setBusy(k)
    setError(null)
    setMsg(null)
    try {
      await fn()
      await qc.invalidateQueries()
      await s.refreshProfile()
      setMsg(done)
    } catch (e) {
      setError(e)
    } finally {
      setBusy(null)
    }
  }

  const m = q.data?.merchant
  return (
    <Screen>
      <Header title="Business settings" />
      {msg ? <Banner tone="positive" title={msg} /> : null}
      {error ? <ErrorView error={error} /> : null}
      <Section title="Business information">
        <Card>
          <Field label="Business name" value={name} onChangeText={setName} />
          <Field label="Description" value={desc} onChangeText={setDesc} multiline />
          <Button label="Save" variant="secondary" loading={busy === 'info'} onPress={() => void run('info', () => api.updateMerchant({ businessName: name, businessDescription: desc }), 'Business details saved')} />
        </Card>
      </Section>
      <Section title="Settlement wallet">
        <Card>
          <Row label="Wallet" value={m?.wallet ? shortAddr(m.wallet.address, 6) : '—'} mono />
          <Row label="Verified" value={m?.wallet ? when(m.wallet.verifiedAt) : '—'} />
          <Text v="small" c={color.muted}>To change it, connect the new wallet and sign a verification message. Open invoices bound to the old wallet are cancelled, never redirected.</Text>
          <Button label="Re-verify with connected wallet" variant="secondary" loading={busy === 'wallet'} onPress={() => void run('wallet', async () => api.updateMerchant({ newWalletProof: await s.walletProof() }), 'Settlement wallet updated')} />
        </Card>
      </Section>
      <Section title="Notifications">
        <Card>
          <Field label="Webhook URL (https)" value={webhook} onChangeText={setWebhook} keyboardType="url" placeholder="https://example.com/nomi" hint="Sent only after settlement is verified on-chain. Signed with HMAC-SHA256 (x-nomi-signature)." />
          <Button label="Save webhook" variant="secondary" loading={busy === 'webhook'} onPress={() => void run('webhook', () => api.updateMerchant({ webhookUrl: webhook || null }), 'Webhook saved')} />
          {(notes.data?.notifications ?? []).slice(0, 5).map((n) => (
            <Row key={n.id} label={n.kind} sub={when(n.created_at)} value={n.payload?.invoiceReference ?? ''} />
          ))}
        </Card>
      </Section>
      <Section title="Mode">
        <Card>
          <Button label="Switch to customer mode" variant="secondary" icon="person-outline" onPress={() => (s.setRole('customer'), router.replace('/(customer)/home'))} />
          <Button label="Disconnect wallet" variant="ghost" onPress={() => void s.signOut().then(() => router.replace('/onboarding'))} />
        </Card>
      </Section>
    </Screen>
  )
}
