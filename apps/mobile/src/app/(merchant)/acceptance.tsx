import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { Banner, Button, Card, ErrorView, Field, Header, Loading, Row, Screen, Section, Text } from '@/ui/components'
import { color } from '@/ui/theme'

export default function Acceptance() {
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['merchant'], queryFn: api.merchant })
  const [liq, setLiq] = useState('')
  const [impact, setImpact] = useState('')
  const [slip, setSlip] = useState('')
  const [accepted, setAccepted] = useState('')
  const [maxUsd, setMaxUsd] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    const a = q.data?.acceptance
    if (!a) return
    setLiq(a.minLiquidityUsd)
    setImpact(String(a.maxPriceImpactBps))
    setSlip(String(a.maxSlippageBps))
    setAccepted(a.acceptedMints.join('\n'))
    setMaxUsd(a.maxInvoiceUsd ?? '')
  }, [q.data])

  if (q.isLoading) return <Screen><Loading label="Loading rules" /></Screen>
  if (q.error) return <Screen><ErrorView error={q.error} /></Screen>
  const a = q.data!.acceptance

  const save = async () => {
    setBusy(true)
    setError(null)
    setSaved(false)
    try {
      await api.setAcceptance({
        acceptedMints: accepted.split(/[\s,]+/).filter(Boolean),
        minLiquidityUsd: liq || '0',
        maxPriceImpactBps: Number(impact || 0),
        maxSlippageBps: Number(slip || 0),
        minInvoiceUsd: a.minInvoiceUsd,
        maxInvoiceUsd: maxUsd || null,
      })
      await qc.invalidateQueries({ queryKey: ['merchant'] })
      setSaved(true)
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Screen footer={<Button label="Save acceptance rules" onPress={() => void save()} loading={busy} />}>
      <Header title="Acceptance rules" subtitle={`Policy version ${a.version}. Changes create a new version.`} />
      {saved ? <Banner tone="positive" title="Saved" body="New payments use the new policy. Plans made under the old version must be rebuilt." /> : null}
      {error ? <ErrorView error={error} /> : null}
      <Section title="Settlement">
        <Card tone="sunken">
          <Row label="Settlement asset" value="USDC" />
          <Row label="Mint" value={a.settlementMint} mono />
        </Card>
      </Section>
      <Section title="Customer assets you accept">
        <Card>
          <Field label="Accepted input mints (one per line)" value={accepted} onChangeText={setAccepted} multiline placeholder="Leave empty to accept any asset that passes market checks" />
          <Text v="caption" c={color.faint}>USDC is always accepted. Mint addresses, not symbols, identify tokens.</Text>
        </Card>
      </Section>
      <Section title="Market restrictions">
        <Card>
          <Field label="Minimum on-chain liquidity (USD)" value={liq} onChangeText={setLiq} keyboardType="decimal-pad" />
          <Field label="Maximum price impact (bps)" value={impact} onChangeText={setImpact} keyboardType="number-pad" />
          <Field label="Maximum slippage (bps)" value={slip} onChangeText={setSlip} keyboardType="number-pad" />
        </Card>
      </Section>
      <Section title="Payment limits">
        <Card>
          <Field label="Maximum invoice (USD)" value={maxUsd} onChangeText={setMaxUsd} keyboardType="decimal-pad" placeholder="No limit" />
        </Card>
      </Section>
    </Screen>
  )
}
