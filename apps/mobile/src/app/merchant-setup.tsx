import { router } from 'expo-router'
import { useState } from 'react'
import { api } from '@/lib/api'
import { shortAddr } from '@/lib/format'
import { useSession } from '@/lib/session'
import { Banner, Button, Card, ErrorView, Field, Header, Row, Screen, Text } from '@/ui/components'
import { color } from '@/ui/theme'

/** Merchant onboarding: business profile + settlement wallet ownership proven by a wallet signature. */
export default function MerchantSetup() {
  const s = useSession()
  const [name, setName] = useState('')
  const [desc, setDesc] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)

  const submit = async () => {
    setBusy(true)
    setError(null)
    try {
      const proof = await s.walletProof()
      await api.createMerchant(name.trim(), desc.trim(), proof)
      await s.refreshProfile()
      s.setRole('merchant')
      router.replace('/(merchant)/overview')
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Screen footer={<><Button label="Verify wallet and create account" icon="shield-checkmark-outline" onPress={() => void submit()} loading={busy} disabled={name.trim().length < 2} /><Button label="Back to customer mode" variant="ghost" onPress={() => (s.setRole('customer'), router.replace('/(customer)/home'))} /></>}>
      <Header title="Accept payments with Nomi" subtitle="Customers pay with the assets in their wallet. You receive USDC." />
      <Card>
        <Field label="Business name" value={name} onChangeText={setName} placeholder="Corner Café" />
        <Field label="Description (optional)" value={desc} onChangeText={setDesc} placeholder="What you sell" multiline />
      </Card>
      <Card tone="sunken">
        <Row label="Settlement wallet" value={s.wallet ? shortAddr(s.wallet, 6) : '—'} mono />
        <Row label="Settlement asset" value="USDC" />
        <Text v="small" c={color.muted}>Your wallet will ask you to sign a verification message. It proves you control this settlement wallet and does not authorize any payment. Changing it later requires signing again.</Text>
      </Card>
      {s.config?.cluster !== 'mainnet-beta' ? <Banner tone="warning" title="Test network" body="Invoices created here are devnet invoices and will never be presented as mainnet payments." /> : null}
      {error ? <ErrorView error={error} /> : null}
    </Screen>
  )
}
