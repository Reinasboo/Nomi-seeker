import { router } from 'expo-router'
import { useState } from 'react'
import { api } from '@/lib/api'
import { Banner, Button, Card, ErrorView, Field, Header, IconButton, Screen, Segmented, Text } from '@/ui/components'
import { color } from '@/ui/theme'

type Cur = 'USD' | 'EUR' | 'GBP'

export default function NewInvoice() {
  const [amountStr, setAmount] = useState('')
  const [currency, setCurrency] = useState<Cur>('USD')
  const [description, setDescription] = useState('')
  const [reference, setReference] = useState('')
  const [expiry, setExpiry] = useState('15')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)
  // One idempotency key per form instance: a retried tap never creates a duplicate invoice.
  const [idemKey] = useState(() => `inv-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`)
  const valid = /^\d{1,9}(\.\d{1,2})?$/.test(amountStr) && Number(amountStr) > 0

  const create = async () => {
    setBusy(true)
    setError(null)
    try {
      const r = await api.createInvoice({ amount: amountStr, currency, description: description || undefined, reference: reference || undefined, expiresInMinutes: Number(expiry) || 15 }, idemKey)
      router.replace({ pathname: '/merchant/invoice/[id]', params: { id: r.invoice.id } })
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Screen footer={<Button label="Create invoice" onPress={() => void create()} loading={busy} disabled={!valid} />}>
      <Header title="New invoice" right={<IconButton icon="close" label="Close" onPress={() => router.back()} />} />
      <Card>
        <Segmented<Cur> value={currency} onChange={setCurrency} options={[{ value: 'USD', label: 'USD' }, { value: 'EUR', label: 'EUR' }, { value: 'GBP', label: 'GBP' }]} />
        <Field label={`Amount (${currency})`} value={amountStr} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0.00" autoFocus error={amountStr && !valid ? 'Up to 2 decimals' : undefined} />
        <Field label="Description" value={description} onChangeText={setDescription} placeholder="Optional" />
        <Field label="Your reference" value={reference} onChangeText={setReference} placeholder="Optional, e.g. order #" />
        <Field label="Expires after (minutes)" value={expiry} onChangeText={setExpiry} keyboardType="number-pad" />
      </Card>
      <Banner
        tone="info"
        title="How the amount is settled"
        body={currency === 'USD' ? 'USD invoices settle 1:1 in USDC. The settlement amount is fixed when the invoice is created.' : `${currency} invoices are converted to USDC at CoinGecko's reference rate when the invoice is created and fixed until it expires.`}
      />
      <Text v="caption" c={color.faint}>The Nomi server calculates and signs the invoice. Customers always load it from the server, never from the QR code contents.</Text>
      {error ? <ErrorView error={error} /> : null}
    </Screen>
  )
}
