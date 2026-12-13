import { ed25519 } from '@noble/curves/ed25519.js'
import type { Invoice, MerchantAcceptancePolicy, PaymentPlan, PaymentReceipt, PaymentState, PlanFailure, SpendingProfile } from '@nomi/shared'
import { assertTransition, mayHaveBeenBroadcast, NATIVE_SOL_MINT, NomiError, randomId, TOKEN_PROGRAM_ID } from '@nomi/shared'
import { planPayment, planPolicyIsCurrent, estimatedNetworkFeeLamports, DEFAULT_FEE_MODEL } from '@nomi/spend-engine'
import type { ExpectedPayment } from '@nomi/transaction-validator'
import { getBase58Decoder, getBase58Encoder, getBase64Encoder, getTransactionDecoder } from '@solana/kit'
import type { AppContext } from '../context'
import type { Db } from '../db'
import { audit } from './audit'
import { getInvoice, getInvoiceByReference } from './invoices'
import { getAcceptancePolicy } from './merchants'
import { getActiveProfile } from './profiles'

export interface IntentRow {
  id: string
  invoice_id: string
  customer_user_id: string
  customer_wallet: string
  status: PaymentState
  spending_profile_version: number | null
  merchant_policy_version: number | null
  current_plan_id: string | null
  failure: unknown
  row_version: number
  created_at: string
  updated_at: string
}

const TERMINALISH = new Set<PaymentState>(['SETTLED', 'CANCELLED', 'REJECTED', 'FAILED', 'QUOTE_EXPIRED'])

/** Atomic, optimistic state transition guarded by the formal state machine. */
async function transition(db: Db, intent: IntentRow, to: PaymentState, actor: string | null, extra: Record<string, unknown> = {}, set: Record<string, unknown> = {}): Promise<IntentRow> {
  assertTransition(intent.status, to)
  const cols = Object.keys(set)
  const assigns = cols.map((c, i) => `${c} = $${i + 4}`).join(', ')
  const rows = await db.query<IntentRow>(
    `update payment_intents set status = $2, row_version = row_version + 1, updated_at = now()${assigns ? ', ' + assigns : ''}
      where id = $1 and row_version = $3 returning *`,
    [intent.id, to, intent.row_version, ...cols.map((c) => set[c])],
  )
  if (!rows[0]) throw new NomiError('CONFLICT', 'Payment was modified concurrently; reload and retry')
  await audit(db, actor, 'payment_intent', intent.id, `state:${to}`, { from: intent.status, ...extra })
  return rows[0]
}

export async function loadIntent(db: Db, id: string, userId?: string): Promise<IntentRow> {
  const rows = await db.query<IntentRow>('select * from payment_intents where id = $1', [id])
  const r = rows[0]
  if (!r || (userId && r.customer_user_id !== userId)) throw new NomiError('NOT_FOUND', 'Payment not found')
  return r
}

function assertInvoicePayable(inv: Invoice, now: number) {
  if (inv.status !== 'OPEN') throw new NomiError('INVOICE_NOT_OPEN', `Invoice is ${inv.status.toLowerCase()}`)
  if (Date.parse(inv.expiresAt) <= now) throw new NomiError('INVOICE_EXPIRED', 'Invoice has expired')
}

// ───────────────────────────── intent ─────────────────────────────

/** Create (or return the existing active) payment intent for this invoice and wallet. Idempotent by construction. */
export async function createIntent(ctx: AppContext, session: { userId: string; wallet: string }, invoiceRef: string) {
  const { db, env } = ctx
  const inv = (await getInvoiceByReference(db, invoiceRef, env.SOLANA_CLUSTER)) ?? (/^[0-9a-f-]{36}$/.test(invoiceRef) ? await getInvoice(db, invoiceRef, env.SOLANA_CLUSTER) : null)
  if (!inv) throw new NomiError('NOT_FOUND', 'Invoice not found')
  assertInvoicePayable(inv, ctx.now())
  if (inv.merchantWallet === session.wallet) throw new NomiError('VALIDATION', 'A merchant cannot pay its own invoice')
  return db.tx(async (t) => {
    const existing = await t.query<IntentRow>(
      `select * from payment_intents where invoice_id = $1 and customer_wallet = $2 and status not in ('SETTLED','CANCELLED','REJECTED','FAILED','QUOTE_EXPIRED')`,
      [inv.id, session.wallet],
    )
    if (existing[0]) return { intent: existing[0], invoice: inv, reused: true }
    const settled = await t.query(`select 1 from payment_intents where invoice_id = $1 and status = 'SETTLED'`, [inv.id])
    if (settled.length) throw new NomiError('INVOICE_NOT_OPEN', 'Invoice is already paid')
    const [row] = await t.query<IntentRow>(`insert into payment_intents (invoice_id, customer_user_id, customer_wallet, status) values ($1,$2,$3,'CREATED') returning *`, [
      inv.id,
      session.userId,
      session.wallet,
    ])
    await audit(t, session.userId, 'payment_intent', row!.id, 'state:CREATED', { invoice: inv.reference })
    let i = await transition(t, row!, 'AWAITING_WALLET', session.userId)
    // The session wallet is already proven by a wallet signature.
    i = await transition(t, i, 'WALLET_CONNECTED', session.userId, { wallet: session.wallet })
    return { intent: i, invoice: inv, reused: false }
  })
}

// ───────────────────────────── plan ─────────────────────────────

export interface PlanOutcome {
  intent: IntentRow
  plan: PaymentPlan | null
  failure: PlanFailure | null
  alternatives: PaymentPlan[]
  market: { provider: string; attribution: string }
}

export async function generatePlan(
  ctx: AppContext,
  session: { userId: string; wallet: string },
  intentId: string,
  opts: { mode?: 'AUTO' | 'SINGLE_ASSET' | 'CUSTOM'; selectedMints?: string[]; maxSwaps?: number } = {},
): Promise<PlanOutcome> {
  const { db, env } = ctx
  let intent = await loadIntent(db, intentId, session.userId)
  const inv = (await getInvoice(db, intent.invoice_id, env.SOLANA_CLUSTER))!
  assertInvoicePayable(inv, ctx.now())
  if (!['WALLET_CONNECTED', 'BUILDING_PAYMENT_PLAN', 'AWAITING_APPROVAL', 'QUOTE_EXPIRED', 'REJECTED', 'FAILED'].includes(intent.status)) {
    throw new NomiError('CONFLICT', `Cannot plan a payment in state ${intent.status}`)
  }
  const t0 = Date.now()
  intent = await transition(db, intent, 'READING_BALANCES', session.userId)
  let wallet
  try {
    wallet = (await ctx.metrics.measure('wallet.read', () => ctx.chain.readWallet(session.wallet))).snapshot
  } catch (e) {
    intent = await transition(db, intent, 'FAILED', session.userId, { error: (e as Error).message }, { failure: { code: 'RPC_ERROR', message: (e as Error).message } })
    throw e
  }
  intent = await transition(db, intent, 'GATHERING_MARKET_DATA', session.userId, { holdings: wallet.holdings.length, slot: wallet.slot })
  const mints = [...new Set([...wallet.holdings.map((h) => h.mint), inv.settlementMint])]
  const market = await ctx.metrics.measure('market.observe', () => ctx.market.observe(mints))

  intent = await transition(db, intent, 'EVALUATING_POLICIES', session.userId)
  const profile: SpendingProfile = await getActiveProfile(db, session.userId)
  const merchantPolicy: MerchantAcceptancePolicy = await getAcceptancePolicy(db, inv.merchantId)

  intent = await transition(db, intent, 'GENERATING_QUOTES', session.userId)
  const run = (maxSwaps: number) =>
    ctx.metrics.measure('plan.generate', () =>
      planPayment(
        {
          invoice: { id: inv.id, settlementMint: inv.settlementMint, settlementAmount: BigInt(inv.settlementAmount), settlementDecimals: inv.settlementDecimals, expiresAt: inv.expiresAt },
          wallet,
          profile,
          merchantPolicy,
          market,
          now: ctx.now(),
          mode: opts.mode ?? 'AUTO',
          selectedMints: opts.selectedMints,
          includeAlternatives: false,
          tuning: { maxSwapsPerTransaction: maxSwaps },
        },
        ctx.quotes,
      ),
    )
  const result = await run(opts.maxSwaps ?? 2)
  intent = await transition(db, intent, 'BUILDING_PAYMENT_PLAN', session.userId)

  const decisions = result.ok ? result.plan.decisions : result.failure.decisions
  for (const d of decisions) {
    const o = market.find((m) => m.mint === d.mint)
    await db.query(
      `insert into market_data_snapshots (payment_intent_id, mint_address, provider, coingecko_id, reference_price, liquidity, volume, market_timestamp, fetched_at, data_quality_status, eligibility_status, reason_codes, policy_version)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
      [intent.id, d.mint, o?.provider ?? 'none', d.evidence.coingeckoId, d.evidence.referencePriceUsd, d.evidence.liquidityUsd, d.evidence.volume24hUsd, d.evidence.priceTimestamp, o?.fetchedAt ?? new Date(ctx.now()), d.evidence.dataQuality, d.status, d.reasons, profile.version],
    )
  }
  ctx.metrics.time('plan.total', Date.now() - t0)

  if (!result.ok) {
    intent = await transition(db, intent, 'REJECTED', session.userId, { code: result.failure.code }, { failure: result.failure })
    return { intent, plan: null, failure: result.failure, alternatives: [], market: marketInfo(ctx) }
  }
  const plan = result.plan
  await db.query(
    `insert into payment_quotes (payment_intent_id, plan_id, quote_data, asset_contributions, decision_records, expected_output, minimum_output, estimated_fees, price_impact, quote_expiry, market_data_timestamp)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
    [
      intent.id,
      plan.planId,
      plan,
      plan.contributions,
      plan.decisions,
      plan.expectedSettlementOutput,
      plan.guaranteedSettlementOutput,
      plan.estimatedNetworkFeeLamports,
      Math.max(0, ...plan.contributions.map((c) => c.priceImpactBps)),
      plan.quoteExpiry,
      plan.marketDataTimestamp,
    ],
  )
  const [updated] = await db.query<IntentRow>(
    `update payment_intents set current_plan_id = $2, spending_profile_version = $3, merchant_policy_version = $4, expected_settlement = $5, policy_snapshot = $6, failure = null,
       row_version = row_version + 1, updated_at = now() where id = $1 and row_version = $7 returning *`,
    [intent.id, plan.planId, profile.version, merchantPolicy.version, plan.requiredSettlementAmount, { profile, merchantPolicy }, intent.row_version],
  )
  if (!updated) throw new NomiError('CONFLICT', 'Payment was modified concurrently')
  return { intent: updated, plan, failure: null, alternatives: result.alternatives, market: marketInfo(ctx) }
}

function marketInfo(ctx: AppContext) {
  return {
    provider: ctx.market.name,
    attribution: ctx.market.name === 'fixture' ? 'FIXTURE market data (not live)' : 'Market data provided by CoinGecko and GeckoTerminal',
  }
}

async function loadPlan(db: Db, planId: string): Promise<{ plan: PaymentPlan; row: any }> {
  const [row] = await db.query('select * from payment_quotes where plan_id = $1', [planId])
  if (!row) throw new NomiError('NOT_FOUND', 'Plan not found')
  const plan = typeof row.quote_data === 'string' ? JSON.parse(row.quote_data) : row.quote_data
  return { plan, row }
}

// ───────────────────────────── validate (build + inspect + simulate) ─────────────────────────────

/** Time to read the approval screen and confirm in the wallet. Kept under a blockhash lifetime (~60-90 s). */
const APPROVAL_WINDOW_MS = 60_000

export async function validateTransaction(ctx: AppContext, session: { userId: string; wallet: string }, intentId: string) {
  const { db, env } = ctx
  let intent = await loadIntent(db, intentId, session.userId)
  if (intent.status !== 'BUILDING_PAYMENT_PLAN' || !intent.current_plan_id) throw new NomiError('CONFLICT', `Cannot validate a payment in state ${intent.status}`)
  const { plan: reviewed } = await loadPlan(db, intent.current_plan_id)
  let plan = reviewed
  if (Date.parse(plan.quoteExpiry) <= ctx.now()) {
    intent = await transition(db, intent, 'REJECTED', session.userId, { reason: 'plan expired before validation' }, { failure: { code: 'QUOTE_EXPIRED', message: 'Plan expired; generate a new one' } })
    throw new NomiError('QUOTE_EXPIRED', 'This plan has expired. Generate a new one.')
  }
  const inv = (await getInvoice(db, intent.invoice_id, env.SOLANA_CLUSTER))!
  assertInvoicePayable(inv, ctx.now())
  intent = await transition(db, intent, 'VALIDATING_TRANSACTION', session.userId)
  const snapshot = await db.query('select policy_snapshot from payment_intents where id = $1', [intent.id])
  const snap = typeof snapshot[0].policy_snapshot === 'string' ? JSON.parse(snapshot[0].policy_snapshot) : snapshot[0].policy_snapshot
  const slippageBps = Math.min(snap.profile.maxSlippageBps, snap.merchantPolicy.maxSlippageBps)
  try {
    const settlementMint = await ctx.chain.readMint(inv.settlementMint)
    const wallet = await ctx.chain.readWallet(session.wallet)
    const built = await ctx.metrics.measure('tx.build', () =>
      ctx.chain.buildPayment({
        plan,
        merchantOwner: inv.merchantWallet,
        settlementTokenProgram: settlementMint.tokenProgram,
        settlementDecimals: settlementMint.decimals,
        memo: memoFor(inv.reference),
        slippageBps,
        inputTokenPrograms: Object.fromEntries(wallet.snapshot.holdings.map((h) => [h.mint, h.tokenProgram])),
        maxComputeUnitPriceMicroLamports: env.MAX_CU_PRICE_MICROLAMPORTS,
      }),
    )
    // The build used a fresh blockhash and re-checked every minimum output, so approval gets its own full window.
    plan = { ...plan, quoteExpiry: new Date(Math.min(ctx.now() + APPROVAL_WINDOW_MS, Date.parse(inv.expiresAt))).toISOString() }
    await db.query('update payment_quotes set unsigned_transaction = $2, transaction_expectation = $3, last_valid_block_height = $4, quote_data = $5, quote_expiry = $6 where plan_id = $1', [
      plan.planId,
      built.wireBase64,
      serializeExpected(built.expected),
      built.lastValidBlockHeight,
      plan,
      plan.quoteExpiry,
    ])
    intent = await transition(db, intent, 'AWAITING_APPROVAL', session.userId, { sizeBytes: built.sizeBytes, units: built.simulation.unitsConsumed })
    ctx.metrics.inc('tx.validated')
    return {
      intent,
      plan,
      transaction: {
        wireBase64: built.wireBase64,
        expected: serializeExpected(built.expected),
        validation: built.validation.summary,
        simulation: { ok: built.simulation.ok, unitsConsumed: built.simulation.unitsConsumed, merchantDelta: built.simulatedMerchantDelta },
        lastValidBlockHeight: built.lastValidBlockHeight,
        sizeBytes: built.sizeBytes,
        cluster: env.SOLANA_CLUSTER,
      },
    }
  } catch (e) {
    const err = e as NomiError
    ctx.metrics.inc(`tx.validation_failed.${err.code ?? 'UNKNOWN'}`)
    const to: PaymentState = err.code === 'QUOTE_EXPIRED' ? 'REJECTED' : err.code === 'TRANSACTION_REJECTED' || err.code === 'SIMULATION_FAILED' || err.code === 'VALIDATION' ? 'REJECTED' : 'FAILED'
    intent = await transition(db, intent, to, session.userId, { code: err.code, message: err.message }, { failure: { code: err.code ?? 'INTERNAL', message: err.message, details: err.details ?? null } })
    throw e
  }
}

export function memoFor(reference: string) {
  return `nomi:${reference}`
}

export function serializeExpected(e: ExpectedPayment) {
  return JSON.parse(JSON.stringify(e, (_k, v) => (typeof v === 'bigint' ? v.toString() : v)))
}

// ───────────────────────────── submit ─────────────────────────────

/**
 * Submit the customer-signed transaction. The signed message bytes must be byte-identical to the approved,
 * validated unsigned transaction, and carry a valid customer signature. The signature is recorded BEFORE
 * broadcasting so a crash or timeout can always be reconciled from chain state; nothing is ever re-sent blindly.
 */
export async function submitPayment(ctx: AppContext, session: { userId: string; wallet: string }, intentId: string, signedWireBase64: string) {
  const { db, env } = ctx
  let intent = await loadIntent(db, intentId, session.userId)
  if (mayHaveBeenBroadcast(intent.status)) return { intent, duplicate: true as const }
  if (intent.status !== 'AWAITING_APPROVAL' || !intent.current_plan_id) throw new NomiError('CONFLICT', `Cannot submit a payment in state ${intent.status}`)
  const { plan, row } = await loadPlan(db, intent.current_plan_id)
  const inv = (await getInvoice(db, intent.invoice_id, env.SOLANA_CLUSTER))!

  if (Date.parse(plan.quoteExpiry) <= ctx.now()) {
    intent = await transition(db, intent, 'QUOTE_EXPIRED', session.userId)
    throw new NomiError('QUOTE_EXPIRED', 'The quote expired before submission. Review a fresh plan.')
  }
  try {
    assertInvoicePayable(inv, ctx.now())
  } catch (e) {
    intent = await transition(db, intent, 'CANCELLED', session.userId, { reason: (e as Error).message })
    throw e
  }
  const profile = await getActiveProfile(db, session.userId)
  const merchantPolicy = await getAcceptancePolicy(db, inv.merchantId)
  // Compare identity as well as version: switching to a different profile that happens to have the same
  // version number must also invalidate the plan.
  const [snapRow] = await db.query('select policy_snapshot from payment_intents where id = $1', [intent.id])
  const snap = typeof snapRow?.policy_snapshot === 'string' ? JSON.parse(snapRow.policy_snapshot) : snapRow?.policy_snapshot
  const sameProfile = snap?.profile?.id === profile.id
  if (!sameProfile || !planPolicyIsCurrent(plan, profile.version, merchantPolicy.version)) {
    intent = await transition(db, intent, 'READING_BALANCES', session.userId, { reason: 'policy changed' })
    intent = await transition(db, intent, 'FAILED', session.userId, {}, { failure: { code: 'POLICY_CHANGED', message: 'Spending or merchant policy changed after the plan was made' } })
    throw new NomiError('POLICY_CHANGED', 'Your spending rules or the merchant policy changed after this plan was created. Review a new plan.')
  }

  const signature = verifySignedMatchesApproved(signedWireBase64, row.unsigned_transaction, session.wallet)
  const lvbh = BigInt(row.last_valid_block_height)

  // Record first (unique signature), then broadcast. The invoice row is locked so that two different wallets
  // can never both broadcast a payment for the same invoice (which would pay the merchant twice).
  try {
    await db.tx(async (t) => {
      await t.query('select id from invoices where id = $1 for update', [inv.id])
      const other = await t.query(
        `select id from payment_intents where invoice_id = $1 and id <> $2 and status in ('SUBMITTED','CONFIRMING','RECONCILIATION_REQUIRED','SETTLED')`,
        [inv.id, intent.id],
      )
      if (other.length) throw new NomiError('INVOICE_NOT_OPEN', 'Another payment for this invoice is already in progress or settled')
      await t.query(`insert into transactions (payment_intent_id, signature, cluster, status, last_valid_block_height) values ($1,$2,$3,'SUBMITTED',$4)`, [intent.id, signature, env.SOLANA_CLUSTER, lvbh])
      intent = await transition(t, intent, 'SUBMITTED', session.userId, { signature })
    })
  } catch (e) {
    if (isUniqueViolation(e)) {
      ctx.metrics.inc('payments.duplicate_submission')
      return { intent: await loadIntent(db, intentId), duplicate: true as const }
    }
    if (e instanceof NomiError && e.code === 'INVOICE_NOT_OPEN') {
      intent = await transition(db, intent, 'CANCELLED', session.userId, { reason: 'invoice already being paid' })
    }
    throw e
  }

  try {
    await ctx.metrics.measure('tx.submit', () => ctx.chain.submit(signedWireBase64))
    ctx.metrics.inc('tx.submitted')
  } catch (e) {
    const msg = (e as Error).message
    // Preflight rejection means the cluster refused the transaction: it cannot have landed.
    if (/simulation failed|preflight|blockhash not found/i.test(msg)) {
      await db.query(`update transactions set status = 'FAILED', error_code = 'PREFLIGHT_REJECTED', error_detail = $2 where signature = $1`, [signature, { message: msg.slice(0, 500) }])
      intent = await transition(db, intent, 'FAILED', session.userId, { reason: 'preflight rejected' }, { failure: { code: 'SIMULATION_FAILED', message: msg.slice(0, 300) } })
      return { intent, duplicate: false as const, signature }
    }
    // Unknown outcome: never resubmit; reconcile from chain state.
    intent = await transition(db, intent, 'RECONCILIATION_REQUIRED', session.userId, { reason: 'submission outcome unknown', message: msg.slice(0, 300) })
    return { intent, duplicate: false as const, signature }
  }
  intent = await transition(db, intent, 'CONFIRMING', session.userId)
  intent = await confirmAndSettle(ctx, intent, { waitMs: ctx.env.CONFIRM_WAIT_MS, pollMs: Math.min(2_000, Math.max(50, ctx.env.CONFIRM_WAIT_MS / 4)) })
  return { intent, duplicate: false as const, signature }
}

export function verifySignedMatchesApproved(signedWireBase64: string, approvedWireBase64: string | null, customer: string): string {
  if (!approvedWireBase64) throw new NomiError('CONFLICT', 'No validated transaction is awaiting approval')
  let signed, approved
  try {
    signed = getTransactionDecoder().decode(getBase64Encoder().encode(signedWireBase64))
    approved = getTransactionDecoder().decode(getBase64Encoder().encode(approvedWireBase64))
  } catch {
    throw new NomiError('VALIDATION', 'Signed transaction could not be decoded')
  }
  const a = new Uint8Array(signed.messageBytes)
  const b = new Uint8Array(approved.messageBytes)
  if (a.length !== b.length || a.some((x, i) => x !== b[i])) {
    throw new NomiError('TRANSACTION_REJECTED', 'Signed transaction differs from the approved transaction')
  }
  const sig = (signed.signatures as Record<string, Uint8Array | null>)[customer]
  if (!sig || sig.length !== 64) throw new NomiError('TRANSACTION_REJECTED', 'Transaction is not signed by the connected wallet')
  const pub = new Uint8Array(getBase58Encoder().encode(customer))
  if (!ed25519.verify(new Uint8Array(sig), a, pub)) throw new NomiError('TRANSACTION_REJECTED', 'Wallet signature is invalid')
  return getBase58Decoder().decode(sig)
}

// ───────────────────────────── confirm / settle / reconcile ─────────────────────────────

/** Poll chain state for up to `waitMs`; settle only on independently verified evidence. */
export async function confirmAndSettle(ctx: AppContext, intent: IntentRow, opts: { waitMs: number; pollMs?: number }): Promise<IntentRow> {
  const deadline = Date.now() + opts.waitMs
  const pollMs = opts.pollMs ?? 2_000
  for (;;) {
    intent = await reconcileOne(ctx, intent)
    if (!mayHaveBeenBroadcast(intent.status) || intent.status === 'SETTLED') return intent
    if (Date.now() >= deadline) return intent
    await new Promise((r) => setTimeout(r, pollMs))
  }
}

export async function reconcileOne(ctx: AppContext, intent: IntentRow): Promise<IntentRow> {
  const { db, env } = ctx
  if (!['SUBMITTED', 'CONFIRMING', 'RECONCILIATION_REQUIRED'].includes(intent.status)) return intent
  const [tx] = await db.query('select * from transactions where payment_intent_id = $1 order by created_at desc limit 1', [intent.id])
  if (!tx) return intent
  const status = await ctx.chain.status(tx.signature, BigInt(tx.last_valid_block_height))
  if (status.state === 'NOT_FOUND') {
    if (status.blockhashExpired) {
      await db.query(`update transactions set status = 'NOT_FOUND', error_code = 'EXPIRED_NOT_LANDED' where id = $1`, [tx.id])
      if (intent.status === 'SUBMITTED') intent = await transition(db, intent, 'CONFIRMING', null)
      return transition(db, intent, 'FAILED', null, { reason: 'blockhash expired without landing' }, { failure: { code: 'NOT_LANDED', message: 'The transaction expired without landing. No funds moved; you can retry.' } })
    }
    if (intent.status === 'SUBMITTED') return transition(db, intent, 'CONFIRMING', null)
    return intent
  }
  if (status.err) {
    await db.query(`update transactions set status = 'FAILED', error_code = 'ONCHAIN_ERROR', error_detail = $2, slot = $3 where id = $1`, [tx.id, safeJson(status.err), status.slot])
    if (intent.status === 'SUBMITTED') intent = await transition(db, intent, 'CONFIRMING', null)
    return transition(db, intent, 'FAILED', null, { reason: 'on-chain error' }, { failure: { code: 'ONCHAIN_ERROR', message: 'The transaction failed on-chain and was rolled back. Only the network fee was charged.', details: safeJson(status.err) } })
  }
  if (status.state === 'PROCESSED') {
    if (intent.status === 'SUBMITTED') return transition(db, intent, 'CONFIRMING', null)
    return intent
  }
  // Confirmed or finalized: verify settlement independently.
  const inv = (await getInvoice(db, intent.invoice_id, env.SOLANA_CLUSTER))!
  const { plan } = await loadPlan(db, intent.current_plan_id!)
  const maxCustomerSpend: Record<string, bigint> = {}
  for (const c of plan.contributions) if (c.inputMint !== NATIVE_SOL_MINT) maxCustomerSpend[c.inputMint] = BigInt(c.inputAmount)
  // The settlement asset may be both spent directly and received from swaps; bound its net decrease by the direct part.
  if (!(inv.settlementMint in maxCustomerSpend)) maxCustomerSpend[inv.settlementMint] = 0n
  const verdict = await ctx.metrics.measure('settlement.verify', () =>
    ctx.chain.verify({
      signature: tx.signature,
      merchantOwner: inv.merchantWallet,
      settlementMint: inv.settlementMint,
      settlementAmount: BigInt(inv.settlementAmount),
      memo: memoFor(inv.reference),
      customer: intent.customer_wallet,
      maxCustomerSpend,
    }),
  )
  if (verdict.status === 'NOT_FOUND') return intent.status === 'SUBMITTED' ? transition(db, intent, 'CONFIRMING', null) : intent
  if (verdict.status === 'FAILED_ON_CHAIN') {
    if (intent.status === 'SUBMITTED') intent = await transition(db, intent, 'CONFIRMING', null)
    return transition(db, intent, 'FAILED', null, { reason: 'on-chain error' }, { failure: { code: 'ONCHAIN_ERROR', message: 'Transaction failed on-chain', details: safeJson(verdict.err) } })
  }
  if (verdict.status === 'MISMATCH') {
    await db.query(`update transactions set status = 'MISMATCH', error_detail = $2 where id = $1`, [tx.id, { problems: verdict.problems }])
    ctx.metrics.inc('settlement.mismatch')
    if (intent.status !== 'RECONCILIATION_REQUIRED') {
      if (intent.status === 'SUBMITTED') intent = await transition(db, intent, 'CONFIRMING', null)
      return transition(db, intent, 'RECONCILIATION_REQUIRED', null, { problems: verdict.problems })
    }
    return intent
  }
  return settle(ctx, intent, tx, inv, plan, verdict.slot, verdict.merchantReceived, status.state)
}

async function settle(ctx: AppContext, intent: IntentRow, tx: any, inv: Invoice, plan: PaymentPlan, slot: string, received: bigint, confirmation: string): Promise<IntentRow> {
  try {
    return await settleTx(ctx, intent, tx, inv, plan, slot, received, confirmation)
  } catch (e) {
    if (!isUniqueViolation(e)) throw e
    // Funds verifiably reached the merchant, but this invoice already has a settled payment (should be impossible
    // after the submit-time lock; kept as a safety net). Flag for manual refund instead of crash-looping.
    ctx.metrics.inc('settlement.duplicate_invoice_payment')
    await ctx.db.query(`update transactions set status = 'CONFIRMED', confirmation_status = $2, slot = $3, confirmed_at = now(), error_code = 'DUPLICATE_INVOICE_PAYMENT' where id = $1`, [tx.id, confirmation.toLowerCase(), slot])
    const fresh = await loadIntent(ctx.db, intent.id)
    if (fresh.status === 'RECONCILIATION_REQUIRED') return fresh
    const i = fresh.status === 'SUBMITTED' ? await transition(ctx.db, fresh, 'CONFIRMING', null) : fresh
    return transition(ctx.db, i, 'RECONCILIATION_REQUIRED', null, { reason: 'duplicate payment for an already-settled invoice' }, { failure: { code: 'DUPLICATE_INVOICE_PAYMENT', message: 'This invoice was already paid. The merchant received a second payment; contact the merchant for a refund.' } })
  }
}

export function isUniqueViolation(e: unknown): boolean {
  const err = e as { code?: string; message?: string }
  return err?.code === '23505' || /duplicate key|unique constraint/i.test(String(err?.message ?? ''))
}

async function settleTx(ctx: AppContext, intent: IntentRow, tx: any, inv: Invoice, plan: PaymentPlan, slot: string, received: bigint, confirmation: string): Promise<IntentRow> {
  const { db } = ctx
  return db.tx(async (t) => {
    let i = intent
    if (i.status === 'SUBMITTED') i = await transition(t, i, 'CONFIRMING', null)
    i = await transition(t, i, 'SETTLED', null, { signature: tx.signature, slot }, { actual_settlement: received })
    await t.query(`update transactions set status = 'CONFIRMED', confirmation_status = $2, slot = $3, confirmed_at = now() where id = $1`, [tx.id, confirmation.toLowerCase(), slot])
    await t.query(`update invoices set status = 'PAID', paid_at = now() where id = $1 and status in ('OPEN', 'EXPIRED')`, [inv.id])
    const receiptRef = randomId('rcpt', 8).toUpperCase().replace('RCPT_', 'RCPT-')
    await t.query(
      `insert into payment_receipts (payment_intent_id, transaction_id, invoice_id, merchant_id, customer_wallet, settlement_amount, settlement_mint, merchant_destination, assets_used, receipt_reference, slot)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [i.id, tx.id, inv.id, inv.merchantId, i.customer_wallet, received, inv.settlementMint, inv.merchantWallet, plan.contributions.map((c) => ({ mint: c.inputMint, symbol: c.symbol, amount: c.inputAmount, decimals: c.decimals })), receiptRef, slot],
    )
    // Merchant notification only after verified settlement.
    await t.query(`insert into notifications (merchant_id, kind, payload) values ($1, 'payment.settled', $2) on conflict do nothing`, [
      inv.merchantId,
      { invoiceReference: inv.reference, receiptReference: receiptRef, signature: tx.signature, amount: received.toString(), mint: inv.settlementMint },
    ])
    ctx.metrics.inc('payments.settled')
    return i
  })
}

export async function reconcileAll(ctx: AppContext, limit = 50): Promise<{ checked: number; changed: number }> {
  const rows = await ctx.db.query<IntentRow>(
    `select * from payment_intents where status in ('SUBMITTED','CONFIRMING','RECONCILIATION_REQUIRED') order by updated_at asc limit $1`,
    [limit],
  )
  let changed = 0
  for (const r of rows) {
    try {
      const after = await reconcileOne(ctx, r)
      if (after.status !== r.status) changed++
    } catch (e) {
      ctx.metrics.inc('reconcile.error')
      console.error(`[reconcile] ${r.id}: ${(e as Error).message}`)
    }
  }
  return { checked: rows.length, changed }
}

// ───────────────────────────── reads ─────────────────────────────

export async function getPaymentView(ctx: AppContext, intentId: string, userId: string) {
  const intent = await loadIntent(ctx.db, intentId, userId)
  const inv = await getInvoice(ctx.db, intent.invoice_id, ctx.env.SOLANA_CLUSTER)
  const plan = intent.current_plan_id ? (await loadPlan(ctx.db, intent.current_plan_id)).plan : null
  const [tx] = await ctx.db.query('select signature, status, confirmation_status, slot::text, error_code, created_at, confirmed_at from transactions where payment_intent_id = $1 order by created_at desc limit 1', [intent.id])
  return { intent: publicIntent(intent), invoice: inv, plan, transaction: tx ?? null, failure: intent.failure ?? null }
}

export function publicIntent(i: IntentRow) {
  return { id: i.id, invoiceId: i.invoice_id, customerWallet: i.customer_wallet, state: i.status, planId: i.current_plan_id, failure: i.failure, updatedAt: new Date(i.updated_at).toISOString(), terminal: TERMINALISH.has(i.status) }
}

export async function getReceipt(ctx: AppContext, intentId: string, userId: string | null, merchantId?: string): Promise<PaymentReceipt> {
  const rows = await ctx.db.query(
    `select r.*, t.signature, i.invoice_reference, m.business_name, p.customer_user_id
       from payment_receipts r join transactions t on t.id = r.transaction_id join invoices i on i.id = r.invoice_id join merchants m on m.id = r.merchant_id
       join payment_intents p on p.id = r.payment_intent_id where r.payment_intent_id = $1`,
    [intentId],
  )
  const r = rows[0]
  if (!r || (userId && r.customer_user_id !== userId && r.merchant_id !== merchantId)) throw new NomiError('NOT_FOUND', 'Receipt not found (payment not settled)')
  return {
    receiptReference: r.receipt_reference,
    paymentIntentId: r.payment_intent_id,
    invoiceId: r.invoice_id,
    invoiceReference: r.invoice_reference,
    merchantId: r.merchant_id,
    merchantName: r.business_name,
    customerWallet: r.customer_wallet,
    cluster: ctx.env.SOLANA_CLUSTER,
    signature: r.signature,
    settlementMint: r.settlement_mint,
    settlementAmount: String(r.settlement_amount),
    merchantDestination: r.merchant_destination,
    assetsUsed: (typeof r.assets_used === 'string' ? JSON.parse(r.assets_used) : r.assets_used).map((a: any) => ({ mint: a.mint, amount: a.amount })),
    verifiedAt: new Date(r.verified_at).toISOString(),
    slot: String(r.slot),
  }
}

export async function listCustomerPayments(ctx: AppContext, userId: string, limit = 25, before?: string) {
  const params: unknown[] = [userId]
  let extra = ''
  if (before) {
    params.push(new Date(before))
    extra = ` and p.created_at < $2`
  }
  params.push(Math.min(Math.max(limit, 1), 100))
  return ctx.db.query(
    `select p.id, p.status as state, p.created_at, p.updated_at, i.invoice_reference, i.amount::text as fiat_amount, i.fiat_currency, i.settlement_amount::text, m.business_name as merchant_name,
            (select signature from transactions t where t.payment_intent_id = p.id order by created_at desc limit 1) as signature,
            (select receipt_reference from payment_receipts r where r.payment_intent_id = p.id) as receipt_reference
       from payment_intents p join invoices i on i.id = p.invoice_id join merchants m on m.id = i.merchant_id
      where p.customer_user_id = $1${extra} order by p.created_at desc limit $${params.length}`,
    params,
  )
}

export function feeEstimateLamports() {
  return estimatedNetworkFeeLamports(DEFAULT_FEE_MODEL)
}

function safeJson(v: unknown) {
  return JSON.parse(JSON.stringify(v ?? null, (_k, x) => (typeof x === 'bigint' ? x.toString() : x)))
}

export { TOKEN_PROGRAM_ID }
