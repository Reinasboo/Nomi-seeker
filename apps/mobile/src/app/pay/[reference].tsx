import Ionicons from '@expo/vector-icons/Ionicons'
import type { Invoice, PaymentPlan, PlanFailure } from '@nomi/shared'
import { fromBaseUnits } from '@nomi/shared'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import * as Haptics from 'expo-haptics'
import { router, useLocalSearchParams } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { AppState, Pressable, View } from 'react-native'
import { api, ApiError, type PublicIntent, type ValidatedTransaction } from '@/lib/api'
import { amount, bps, fiat, shortAddr, stateLabel, timeLeft, tokenLabel, usd } from '@/lib/format'
import { decodeWire, encodeSigned, verifyBeforeSigning } from '@/lib/payment-signing'
import { useSession } from '@/lib/session'
import { prefs } from '@/lib/storage'
import { Banner, Button, Card, ClusterBadge, Divider, ErrorView, Header, IconButton, Loading, MarketAttribution, Pill, Row, Screen, Section, Segmented, Text, ToggleRow } from '@/ui/components'
import { color, radius, space } from '@/ui/theme'

type Step = 'invoice' | 'planning' | 'plan' | 'failure' | 'validating' | 'approve' | 'signing' | 'confirming' | 'final'
type Mode = 'AUTO' | 'SINGLE_ASSET' | 'CUSTOM'

const statusTone = { ELIGIBLE: 'positive', ELIGIBLE_WITH_WARNING: 'warning', RESTRICTED: 'warning', EXCLUDED: 'danger', DATA_UNAVAILABLE: 'neutral' } as const

export default function Pay() {
  const { reference, resume } = useLocalSearchParams<{ reference: string; resume?: string }>()
  const s = useSession()
  const mwa = useMobileWallet()
  const cluster = s.config?.cluster ?? 'devnet'
  const [step, setStep] = useState<Step>(resume ? 'confirming' : 'invoice')
  const [invoice, setInvoice] = useState<Invoice | null>(null)
  const [sigCheck, setSigCheck] = useState<{ signed: boolean; result?: { valid: boolean; reason?: string } } | null>(null)
  const [intent, setIntent] = useState<PublicIntent | null>(null)
  const [plan, setPlan] = useState<PaymentPlan | null>(null)
  const [failure, setFailure] = useState<PlanFailure | null>(null)
  const [marketProvider, setMarketProvider] = useState<string | undefined>()
  const [tx, setTx] = useState<ValidatedTransaction | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [mode, setMode] = useState<Mode>('AUTO')
  const [selected, setSelected] = useState<string[]>([])
  const [confirmedWarning, setConfirmedWarning] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const intentId = useRef<string | null>(resume ?? null)
  const [signedWire, setSignedWire] = useState<string | null>(null)
  const [resending, setResending] = useState(false)

  useEffect(() => {
    const h = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(h)
  }, [])

  // 1. Invoice comes from the server record, never from the QR payload.
  useEffect(() => {
    ;(async () => {
      try {
        const r = await api.publicInvoice(reference)
        setInvoice(r.invoice)
        setSigCheck(r.signatureVerification)
      } catch (e) {
        setError(e)
      }
    })()
  }, [reference])

  const makePlan = useCallback(
    async (m: Mode = mode, sel: string[] = selected) => {
      setError(null)
      setStep('planning')
      try {
        if (!intentId.current) {
          const i = await api.createIntent(reference)
          intentId.current = i.intent.id
          setIntent(i.intent)
        }
        const r = await api.plan(intentId.current!, m, m === 'CUSTOM' ? sel : undefined)
        setIntent(r.intent)
        setMarketProvider(r.market.provider)
        if (r.plan) {
          setPlan(r.plan)
          setFailure(null)
          setConfirmedWarning(false)
          if (m !== 'CUSTOM') setSelected(r.plan.contributions.map((c) => c.inputMint))
          setStep('plan')
        } else {
          setFailure(r.failure)
          setPlan(null)
          setStep('failure')
        }
      } catch (e) {
        setError(e)
        setStep('invoice')
      }
    },
    [mode, selected, reference],
  )

  const review = async () => {
    if (!intentId.current || !plan || !invoice || !s.wallet) return
    setError(null)
    setStep('validating')
    try {
      const r = await api.validate(intentId.current)
      // The phone re-checks the transaction against what you saw before any wallet prompt.
      await verifyBeforeSigning(r.transaction, invoice, r.plan, s.wallet)
      setPlan(r.plan)
      setTx(r.transaction)
      setIntent(r.intent)
      setStep('approve')
    } catch (e) {
      setError(e)
      setStep(e instanceof ApiError && (e.code === 'QUOTE_EXPIRED' || e.code === 'SIMULATION_FAILED' || e.code === 'TRANSACTION_REJECTED') ? 'failure' : 'plan')
    }
  }

  const approve = async () => {
    if (!tx || !intentId.current || !s.wallet) return
    setError(null)
    setStep('signing')
    let handedToNomi = false
    try {
      const unsigned = decodeWire(tx.wireBase64)
      const signed = await mwa.signTransactions(unsigned)
      const wire = encodeSigned(unsigned, signed, s.wallet)
      prefs.setPendingPayment({ intentId: intentId.current, reference })
      setSignedWire(wire)
      handedToNomi = true
      const r = await api.submit(intentId.current, wire)
      setIntent(r.intent)
      if (r.intent.state === 'SETTLED') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      if (r.intent.terminal) prefs.setPendingPayment(null)
      setStep(r.intent.terminal ? 'final' : 'confirming')
    } catch (e) {
      const msg = (e as Error).message ?? ''
      if (/cancel|declin|reject/i.test(msg) && !(e instanceof ApiError)) {
        setError(new Error('You declined the request in your wallet. Nothing was signed or sent.'))
        setStep('approve')
        return
      }
      setError(e)
      // Before hand-off nothing was sent: stay on approval. A 4xx means the server refused it (expired quote, changed
      // rules, invoice taken). Only an unknown outcome needs status polling.
      if (!handedToNomi) setStep('approve')
      else if (e instanceof ApiError && e.status >= 400 && e.status < 500) {
        prefs.setPendingPayment(null)
        setStep('failure')
      } else setStep('confirming')
    }
  }

  // Confirmation polling (controlled, bounded) and resume after app interruption.
  useEffect(() => {
    if (step !== 'confirming' || !intentId.current) return
    let stopped = false
    let n = 0
    let timer: ReturnType<typeof setTimeout> | undefined
    // A single chain: resuming the app replaces the scheduled poll instead of starting another loop.
    const poll = async () => {
      if (stopped) return
      clearTimeout(timer)
      try {
        const r = await api.paymentStatus(intentId.current!)
        if (stopped) return
        setIntent(r.intent)
        if (r.intent.terminal) {
          prefs.setPendingPayment(null)
          setStep('final')
          return
        }
      } catch {
        // transient; keep polling within bounds
      }
      n++
      clearTimeout(timer)
      timer = setTimeout(poll, n < 20 ? 2500 : 8000)
    }
    void poll()
    const sub = AppState.addEventListener('change', (st) => st === 'active' && void poll())
    return () => {
      stopped = true
      clearTimeout(timer)
      sub.remove()
    }
  }, [step])

  useEffect(() => {
    if (step === 'final' && intent?.state === 'SETTLED') router.replace({ pathname: '/receipt/[intentId]', params: { intentId: intent.id } })
  }, [step, intent])

  const expired = invoice ? Date.parse(invoice.expiresAt) <= now : false
  const quoteLeft = plan ? timeLeft(plan.quoteExpiry, now) : ''
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'))

  if (!invoice) {
    return (
      <Screen>
        <Header title="Invoice" right={<IconButton icon="close" label="Close" onPress={close} />} />
        {error ? <ErrorView error={error} /> : <Loading label="Fetching the invoice from Nomi" />}
      </Screen>
    )
  }

  const crossNetwork = invoice.cluster !== cluster
  const invoiceCard = (
    <Card>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text v="heading">{invoice.merchantName}</Text>
          <View style={{ flexDirection: 'row', gap: space.xs, alignItems: 'center' }}>
            <Ionicons name={invoice.merchantVerified ? 'shield-checkmark' : 'shield-outline'} size={14} color={invoice.merchantVerified ? color.positive : color.warning} />
            <Text v="caption" c={invoice.merchantVerified ? color.positive : color.warning}>{invoice.merchantVerified ? 'Settlement wallet verified' : 'Merchant not verified'}</Text>
          </View>
        </View>
        <ClusterBadge cluster={invoice.cluster} />
      </View>
      <Text v="display" tabular>{fiat(invoice.fiatAmount, invoice.fiatCurrency)}</Text>
      {invoice.description ? <Text v="small" c={color.muted}>{invoice.description}</Text> : null}
      <Divider />
      <Row label="Merchant receives" value={`${amount(invoice.settlementAmount, invoice.settlementDecimals)} ${tokenLabel(cluster, invoice.settlementMint)}`} sub={`rate ${invoice.exchangeRate} ${invoice.fiatCurrency}/USDC · ${invoice.exchangeRateSource}`} />
      <Row label="Invoice" value={invoice.reference} />
      <Row label="Expires in" value={expired ? 'Expired' : timeLeft(invoice.expiresAt, now)} />
      {sigCheck?.signed ? <Row label="Invoice signature" value={sigCheck.result?.valid ? 'Valid (Ed25519 + ML-DSA-65)' : `Invalid: ${sigCheck.result?.reason}`} /> : null}
    </Card>
  )

  return (
    <Screen
      footer={
        step === 'invoice' ? (
          <Button label={s.signedIn ? 'See how Nomi will pay' : 'Connect wallet to continue'} onPress={() => (s.signedIn ? void makePlan() : void s.signIn().then(() => makePlan()).catch(setError))} disabled={expired || invoice.status !== 'OPEN' || crossNetwork || sigCheck?.result?.valid === false} />
        ) : step === 'plan' && plan ? (
          quoteLeft === 'expired' ? <Button label="Get a fresh quote" onPress={() => void makePlan()} /> : <Button label="Review payment" onPress={() => void review()} />
        ) : step === 'approve' && plan && tx ? (
          <>
            {quoteLeft === 'expired' ? <Button label="Get a fresh quote" variant="secondary" onPress={() => void makePlan()} /> : null}
            <Button label="Approve in wallet" icon="finger-print-outline" onPress={() => void approve()} disabled={(plan.requiresAdditionalConfirmation && !confirmedWarning) || quoteLeft === 'expired' || s.accountMismatch} accessibilityHint="Opens your wallet to authorize this exact transaction" />
            <Button label="Back to plan" variant="ghost" onPress={() => setStep('plan')} />
          </>
        ) : step === 'failure' ? (
          <Button label="Try again" variant="secondary" onPress={() => void makePlan()} />
        ) : step === 'final' ? (
          <>
            {intent && ['FAILED', 'QUOTE_EXPIRED', 'REJECTED'].includes(intent.state) && !expired && invoice.status === 'OPEN' ? <Button label="Try again" onPress={() => void makePlan()} /> : null}
            <Button label="Done" variant="secondary" onPress={() => router.replace('/')} />
          </>
        ) : undefined
      }
    >
      <Header title={step === 'approve' ? 'Approve payment' : 'Pay invoice'} right={<IconButton icon="close" label="Close" onPress={close} />} />
      {crossNetwork ? <Banner tone="danger" title="Wrong network" body={`This invoice is for ${invoice.cluster}, but this app is on ${cluster}. Nomi will not pay it.`} /> : null}
      {invoice.status !== 'OPEN' || expired ? <Banner tone="warning" title={`Invoice ${expired ? 'expired' : invoice.status.toLowerCase()}`} body="This invoice can no longer be paid." /> : null}
      {sigCheck?.signed && sigCheck.result?.valid === false ? <Banner tone="danger" title="Invoice signature invalid" body="The invoice record failed verification. Do not pay it." /> : null}
      {error ? <ErrorView error={error} /> : null}
      {s.accountMismatch ? <Banner tone="danger" title="Wallet account changed" body="Your wallet switched accounts since you signed in. Sign in again before paying." /> : null}

      {step !== 'approve' ? invoiceCard : null}

      {step === 'planning' ? <Loading label="Reading balances, checking market data and finding routes" /> : null}
      {step === 'validating' ? <Loading label="Building the transaction, simulating it and checking it on this device" /> : null}
      {step === 'signing' ? <Loading label="Waiting for your wallet" /> : null}

      {step === 'plan' && plan ? (
        <PlanView plan={plan} cluster={cluster} settlementDecimals={invoice.settlementDecimals} marketProvider={marketProvider} quoteLeft={quoteLeft} mode={mode} setMode={(m) => (setMode(m), m !== 'CUSTOM' && void makePlan(m))} selected={selected} toggle={(mint) => setSelected((cur) => (cur.includes(mint) ? cur.filter((x) => x !== mint) : [...cur, mint]))} replan={() => void makePlan('CUSTOM', selected)} />
      ) : null}

      {step === 'failure' && failure ? (
        <Section title="Why this can’t be paid right now">
          <Banner tone="warning" title={failure.message} />
          {failure.blockingConstraints.length ? (
            <Card tone="sunken">
              {failure.blockingConstraints.map((b) => (
                <Text key={b} v="small" c={color.inkSoft}>• {b}</Text>
              ))}
            </Card>
          ) : null}
          {failure.shortfallSettlementUnits ? <Row label="Shortfall" value={`${amount(failure.shortfallSettlementUnits, invoice.settlementDecimals)} USDC`} /> : null}
          <Text v="caption" c={color.faint}>Nomi does not weaken your rules automatically. You can change them in Spending rules.</Text>
          <Button label="Spending rules" variant="secondary" onPress={() => router.push('/rules')} />
        </Section>
      ) : null}

      {step === 'approve' && plan && tx ? (
        <ApprovalView invoice={invoice} plan={plan} tx={tx} cluster={cluster} quoteLeft={quoteLeft} confirmedWarning={confirmedWarning} setConfirmedWarning={setConfirmedWarning} />
      ) : null}

      {step === 'confirming' || step === 'final' ? (
        <Card>
          <Text v="heading">{intent ? stateLabel(intent.state).label : 'Checking status'}</Text>
          {intent?.state === 'RECONCILIATION_REQUIRED' ? <Text v="small" c={color.muted}>The network did not confirm the outcome yet. Nomi is checking the chain and will never send the payment twice.</Text> : null}
          {intent?.state === 'CONFIRMING' || intent?.state === 'SUBMITTED' ? <Text v="small" c={color.muted}>Submitted. Waiting for on-chain confirmation and settlement verification.</Text> : null}
          {intent?.failure ? <Banner tone="danger" title="Payment did not complete" body={intent.failure.message} /> : null}
          {intent?.state === 'AWAITING_APPROVAL' && signedWire ? (
            <>
              <Text v="small" c={color.muted}>Your signed payment has not reached Nomi yet. Sending it again is safe: Nomi checks it is the same transaction and never broadcasts twice.</Text>
              <Button
                label="Send again"
                variant="secondary"
                loading={resending}
                onPress={async () => {
                  setResending(true)
                  setError(null)
                  try {
                    const r = await api.submit(intentId.current!, signedWire!)
                    setIntent(r.intent)
                  } catch (e) {
                    setError(e)
                  } finally {
                    setResending(false)
                  }
                }}
              />
            </>
          ) : null}
          {step === 'confirming' ? <Loading label="Verifying on-chain settlement" /> : null}
        </Card>
      ) : null}
    </Screen>
  )
}

function PlanView(p: { plan: PaymentPlan; cluster: any; settlementDecimals: number; marketProvider?: string; quoteLeft: string; mode: Mode; setMode: (m: Mode) => void; selected: string[]; toggle: (m: string) => void; replan: () => void }) {
  const { plan, cluster } = p
  const eligible = plan.decisions.filter((d) => d.status === 'ELIGIBLE' || d.status === 'ELIGIBLE_WITH_WARNING' || d.status === 'RESTRICTED')
  return (
    <>
      <Section title="How Nomi plans to pay">
        <Segmented<Mode> value={p.mode} onChange={p.setMode} options={[{ value: 'AUTO', label: 'Let Nomi decide' }, { value: 'SINGLE_ASSET', label: 'One asset' }, { value: 'CUSTOM', label: 'Choose' }]} />
        <Card>
          {plan.contributions.map((c) => (
            <View key={c.inputMint} style={{ gap: 4, paddingVertical: space.xs }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text v="bodyStrong">{amount(c.inputAmount, c.decimals)} {tokenLabel(cluster, c.inputMint, c.symbol)}</Text>
                <Text v="body" tabular>≈ {usd(c.referenceValueMicroUsd)}</Text>
              </View>
              <Text v="caption" c={color.muted}>
                {c.route === 'direct' ? 'Paid directly as the settlement asset' : `Swapped for at least ${amount(c.minimumOutput, p.settlementDecimals)} USDC · impact ${bps(c.priceImpactBps)}`}
              </Text>
            </View>
          ))}
          <Divider />
          <Row label="Guaranteed to merchant" value={`${amount(plan.guaranteedSettlementOutput, p.settlementDecimals)} USDC`} sub={`required ${amount(plan.requiredSettlementAmount, p.settlementDecimals)}; any excess stays with you`} />
          <Row label="Estimated network fee" value={`${fromBaseUnits(BigInt(plan.estimatedNetworkFeeLamports), 9)} SOL`} sub="includes possible account rent" />
          <Row label="Estimated swap cost" value={usd(plan.estimatedSwapCostMicroUsd)} />
          <Row label="Quote valid for" value={p.quoteLeft} />
        </Card>
      </Section>

      {p.mode === 'CUSTOM' ? (
        <Section title="Choose assets">
          <Card>
            {eligible.map((d) => (
              <ToggleRow key={d.mint} label={tokenLabel(cluster, d.mint, d.symbol)} sub={d.status === 'RESTRICTED' ? 'Restricted — only used if you select it' : undefined} value={p.selected.includes(d.mint)} onValueChange={() => p.toggle(d.mint)} />
            ))}
            <Button label="Recalculate" variant="secondary" onPress={p.replan} disabled={p.selected.length === 0} />
          </Card>
        </Section>
      ) : null}

      <Section title="Why these assets">
        <Card>
          {plan.decisions.map((d) => (
            <View key={d.mint} style={{ gap: 4, paddingVertical: space.xs }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text v="bodyStrong">{tokenLabel(cluster, d.mint, d.symbol)}</Text>
                <Pill label={d.status.replace(/_/g, ' ').toLowerCase()} tone={statusTone[d.status]} />
              </View>
              <Text v="small" c={color.muted}>{d.explanation}</Text>
              {d.evidence.liquidityUsd || d.evidence.referencePriceUsd ? (
                <Text v="caption" c={color.faint}>
                  {d.evidence.referencePriceUsd ? `ref $${d.evidence.referencePriceUsd}` : ''}
                  {d.evidence.liquidityUsd ? ` · liquidity $${Number(d.evidence.liquidityUsd).toLocaleString()}` : ''}
                  {d.evidence.priceTimestamp ? ` · ${new Date(d.evidence.priceTimestamp).toLocaleTimeString()}` : ''}
                </Text>
              ) : null}
            </View>
          ))}
          <MarketAttribution provider={p.marketProvider} />
        </Card>
      </Section>

      <Section title="What you keep">
        <Card tone="sunken">
          {plan.remainingBalances.map((b) => {
            const d = plan.decisions.find((x) => x.mint === b.mint)
            const dec = plan.contributions.find((c) => c.inputMint === b.mint)?.decimals ?? (b.mint.startsWith('So111') ? 9 : 6)
            return <Row key={b.mint} label={tokenLabel(cluster, b.mint, d?.symbol)} sub={BigInt(b.protected) > 0n ? `${amount(b.protected, dec)} protected` : undefined} value={amount(b.amount, dec)} />
          })}
        </Card>
      </Section>
    </>
  )
}

function ApprovalView({ invoice, plan, tx, cluster, quoteLeft, confirmedWarning, setConfirmedWarning }: { invoice: Invoice; plan: PaymentPlan; tx: ValidatedTransaction; cluster: any; quoteLeft: string; confirmedWarning: boolean; setConfirmedWarning: (v: boolean) => void }) {
  const slippage = tx.validation.swaps.length ? Math.max(...tx.validation.swaps.map((s) => s.slippageBps)) : 0
  return (
    <>
      <View style={{ backgroundColor: color.ink, borderRadius: radius.lg, padding: space.xl, gap: space.sm }}>
        <Text v="small" c="#C9CCD2">You are paying</Text>
        <Text v="display" c="#FFFFFF" tabular>{fiat(invoice.fiatAmount, invoice.fiatCurrency)}</Text>
        <Text v="body" c="#E7E8EB">to {invoice.merchantName}</Text>
        <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.xs }}>
          <ClusterBadge cluster={invoice.cluster} />
          <Pill label={`Quote ${quoteLeft === 'expired' ? 'expired' : 'valid ' + quoteLeft}`} tone={quoteLeft === 'expired' ? 'danger' : 'neutral'} />
        </View>
      </View>

      <Section title="Assets leaving your wallet">
        <Card>
          {plan.contributions.map((c) => (
            <Row key={c.inputMint} label={tokenLabel(cluster, c.inputMint, c.symbol)} value={`${amount(c.inputAmount, c.decimals, c.decimals)}`} sub={c.route === 'swap' ? `min ${amount(c.minimumOutput, invoice.settlementDecimals)} USDC after slippage` : 'direct'} strong />
          ))}
          <Row label="Network fee (est.)" value={`${fromBaseUnits(BigInt(plan.estimatedNetworkFeeLamports), 9)} SOL`} />
          {slippage ? <Row label="Maximum slippage" value={bps(slippage)} /> : null}
        </Card>
      </Section>

      <Section title="Merchant receives">
        <Card>
          <Row label="Amount" value={`${amount(invoice.settlementAmount, invoice.settlementDecimals, invoice.settlementDecimals)} ${tokenLabel(cluster, invoice.settlementMint)}`} strong />
          <Row label="Destination wallet" value={invoice.merchantWallet} mono />
          <Row label="Settlement asset" value={shortAddr(invoice.settlementMint, 6)} mono />
        </Card>
      </Section>

      <Section title="Checked on this device">
        <Card tone="accent">
          <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'center' }}>
            <Ionicons name="shield-checkmark" size={20} color={color.accent} />
            <Text v="bodyStrong" c={color.accent}>Transaction matches what you see</Text>
          </View>
          <Text v="small" c={color.inkSoft}>
            {tx.validation.instructionCount} instructions · {tx.validation.programs.length} known programs · only your wallet signs · transfer of exactly {amount(tx.validation.settlementTransfer?.amount ?? '0', invoice.settlementDecimals, invoice.settlementDecimals)} USDC to the verified merchant · simulation {tx.simulation.ok ? 'succeeded' : 'failed'} ({tx.simulation.unitsConsumed ?? '?'} compute units) · {tx.sizeBytes} bytes
          </Text>
          <Text v="caption" c={color.muted}>If any step fails on-chain, the whole transaction reverts; only the network fee is charged.</Text>
        </Card>
      </Section>

      <Section title="You keep">
        <Card tone="sunken">
          {plan.remainingBalances.map((b) => {
            const dec = plan.contributions.find((c) => c.inputMint === b.mint)?.decimals ?? (b.mint.startsWith('So111') ? 9 : 6)
            return <Row key={b.mint} label={tokenLabel(cluster, b.mint, plan.decisions.find((d) => d.mint === b.mint)?.symbol)} value={amount(b.amount, dec)} />
          })}
        </Card>
      </Section>

      {plan.requiresAdditionalConfirmation ? (
        <Pressable onPress={() => setConfirmedWarning(!confirmedWarning)}>
          <Card tone="sunken">
            <ToggleRow label="I confirm using assets that need extra confirmation" sub="You asked Nomi to confirm separately before spending one of these assets." value={confirmedWarning} onValueChange={setConfirmedWarning} />
          </Card>
        </Pressable>
      ) : null}
    </>
  )
}
