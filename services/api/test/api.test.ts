import { NATIVE_SOL_MINT } from '@nomi/shared'
import { beforeEach, describe, expect, it } from 'vitest'
import { reconcileAll } from '../src/services/payments'
import { holding, makeTestApp, signWire, USDC, wallet } from './harness'

const merchantW = wallet(11)
const customerW = wallet(22)
const otherW = wallet(33)

type T = Awaited<ReturnType<typeof makeTestApp>>

async function setup(t: T, amount = '25.00') {
  const mTok = await t.login(merchantW)
  const created = await t.call('POST', '/merchant', { businessName: 'Kiosk Café', walletProof: await t.walletProof(merchantW) }, mTok)
  expect(created.status).toBe(201)
  const inv = await t.call('POST', '/invoices', { amount, currency: 'USD', description: 'Coffee x2' }, mTok)
  expect(inv.status).toBe(201)
  t.chain.balances.set(customerW.address, [holding(NATIVE_SOL_MINT, 2_000_000_000n, 9, customerW.address), holding(USDC, 100_000_000n, 6, customerW.address)])
  const cTok = await t.login(customerW)
  return { mTok, cTok, invoice: inv.body.invoice, links: inv.body }
}

async function toApproval(t: T, cTok: string, reference: string) {
  const intent = await t.call('POST', '/payments/intent', { invoiceReference: reference }, cTok)
  expect([200, 201]).toContain(intent.status)
  const plan = await t.call('POST', '/payments/plan', { intentId: intent.body.intent.id }, cTok)
  expect(plan.status).toBe(200)
  expect(plan.body.plan).toBeTruthy()
  const v = await t.call('POST', '/payments/validate', { intentId: intent.body.intent.id }, cTok)
  expect(v.status).toBe(200)
  return { intentId: intent.body.intent.id as string, plan: plan.body.plan, tx: v.body.transaction }
}

describe('auth', () => {
  let t: T
  beforeEach(async () => {
    t = await makeTestApp()
  })
  it('logs in with a wallet signature and rejects nonce replay', async () => {
    const n = await t.call('POST', '/auth/nonce', { address: customerW.address })
    const { getBase58Decoder } = await import('@solana/kit')
    const sig = getBase58Decoder().decode(customerW.sign(new TextEncoder().encode(n.body.message)))
    const ok = await t.call('POST', '/auth/verify', { address: customerW.address, message: n.body.message, signature: sig })
    expect(ok.status).toBe(200)
    const replay = await t.call('POST', '/auth/verify', { address: customerW.address, message: n.body.message, signature: sig })
    expect(replay.status).toBe(401)
  })
  it('rejects a signature from a different wallet', async () => {
    const n = await t.call('POST', '/auth/nonce', { address: customerW.address })
    const { getBase58Decoder } = await import('@solana/kit')
    const sig = getBase58Decoder().decode(otherW.sign(new TextEncoder().encode(n.body.message)))
    expect((await t.call('POST', '/auth/verify', { address: customerW.address, message: n.body.message, signature: sig })).status).toBe(401)
  })
  it('rejects a tampered message (different domain)', async () => {
    const n = await t.call('POST', '/auth/nonce', { address: customerW.address })
    const msg = n.body.message.replace('nomi.test', 'evil.test')
    const { getBase58Decoder } = await import('@solana/kit')
    const sig = getBase58Decoder().decode(customerW.sign(new TextEncoder().encode(msg)))
    expect((await t.call('POST', '/auth/verify', { address: customerW.address, message: msg, signature: sig })).status).toBe(401)
  })
  it('requires a bearer token', async () => {
    expect((await t.call('GET', '/profile')).status).toBe(401)
  })
})

describe('merchant + invoices', () => {
  it('creates a verified merchant and a hybrid-signed invoice with server-side settlement', async () => {
    const t = await makeTestApp()
    const { invoice, links, mTok } = await setup(t, '12.34')
    expect(invoice.settlementAmount).toBe('12340000')
    expect(invoice.merchantWallet).toBe(merchantW.address)
    expect(invoice.signature.algorithms).toEqual(['ed25519', 'ml-dsa-65'])
    expect(links.qrPayload).toBe(`nomi://pay/${invoice.reference}`)
    const pub = await t.call('GET', `/public/invoices/${invoice.reference}`)
    expect(pub.status).toBe(200)
    expect(pub.body.signatureVerification).toMatchObject({ signed: true, result: { valid: true } })
    const dash = await t.call('GET', '/merchant/dashboard', undefined, mTok)
    expect(dash.body.dashboard.pendingInvoices).toBe(1)
  })
  it('refuses a merchant wallet without a valid proof', async () => {
    const t = await makeTestApp()
    const tok = await t.login(merchantW)
    const proof = await t.walletProof(merchantW)
    const bad = await t.call('POST', '/merchant', { businessName: 'X Shop', walletProof: { ...proof, address: otherW.address } }, tok)
    expect(bad.status).toBe(401)
  })
  it('EUR invoice records the rate and rounds settlement up', async () => {
    const t = await makeTestApp()
    const { mTok } = await setup(t)
    const r = await t.call('POST', '/invoices', { amount: '10.00', currency: 'EUR' }, mTok)
    expect(r.body.invoice.exchangeRate).toBe('0.92')
    expect(r.body.invoice.settlementAmount).toBe('10869566') // ceil(10 / 0.92 * 1e6)
  })
  it('isolates merchants from each other', async () => {
    const t = await makeTestApp()
    const { invoice } = await setup(t)
    const oTok = await t.login(otherW)
    await t.call('POST', '/merchant', { businessName: 'Other Shop', walletProof: await t.walletProof(otherW) }, oTok)
    expect((await t.call('GET', `/invoices/${invoice.id}`, undefined, oTok)).status).toBe(404)
  })
  it('idempotency key returns the same invoice and rejects body changes', async () => {
    const t = await makeTestApp()
    const { mTok } = await setup(t)
    const h = { 'idempotency-key': 'inv-key-0001' }
    const a = await t.call('POST', '/invoices', { amount: '5.00' }, mTok, h)
    const b = await t.call('POST', '/invoices', { amount: '5.00' }, mTok, h)
    expect(b.body.invoice.id).toBe(a.body.invoice.id)
    expect((await t.call('POST', '/invoices', { amount: '6.00' }, mTok, h)).status).toBe(409)
  })
})

describe('payment flow', () => {
  it('end-to-end: intent → plan → validate → sign → submit → verified settlement → receipt', async () => {
    const t = await makeTestApp()
    const { cTok, mTok, invoice } = await setup(t)
    const { intentId, plan, tx } = await toApproval(t, cTok, invoice.reference)
    expect(plan.contributions[0]).toMatchObject({ inputMint: USDC, route: 'direct', inputAmount: '25000000' })
    expect(plan.decisionReasons.length).toBeGreaterThan(0)
    expect(tx.validation.settlementTransfer.amount).toBe('25000000')
    const sub = await t.call('POST', '/payments/submit', { intentId, signedTransaction: signWire(tx.wireBase64, customerW) }, cTok)
    expect(sub.status).toBe(200)
    expect(sub.body.intent.state).toBe('SETTLED')
    const receipt = await t.call('GET', `/payments/${intentId}/receipt`, undefined, cTok)
    expect(receipt.body.receipt).toMatchObject({ settlementAmount: '25000000', merchantDestination: merchantW.address, invoiceReference: invoice.reference })
    const dash = await t.call('GET', '/merchant/dashboard', undefined, mTok)
    expect(dash.body.dashboard.totalReceived).toBe('25000000')
    expect(dash.body.dashboard.paymentsCompleted).toBe(1)
    const notes = await t.call('GET', '/merchant/notifications', undefined, mTok)
    expect(notes.body.notifications).toHaveLength(1)
    // Duplicate submission is a no-op; a second payment for a paid invoice is refused.
    const dup = await t.call('POST', '/payments/submit', { intentId, signedTransaction: signWire(tx.wireBase64, customerW) }, cTok)
    expect(dup.body.duplicate).toBe(true)
    expect(t.chain.submitted).toHaveLength(1)
    expect((await t.call('POST', '/payments/intent', { invoiceReference: invoice.reference }, cTok)).status).toBe(409)
    const history = await t.call('GET', '/payments', undefined, cTok)
    expect(history.body.payments[0].state).toBe('SETTLED')
  })

  it('rejects a signed transaction that differs from the approved one', async () => {
    const t = await makeTestApp()
    const { cTok, invoice } = await setup(t)
    const { intentId, tx } = await toApproval(t, cTok, invoice.reference)
    const signed = signWire(tx.wireBase64, customerW)
    const bytes = Buffer.from(signed, 'base64')
    bytes[bytes.length - 1] = bytes[bytes.length - 1]! ^ 0xff // flip a byte in the memo
    const r = await t.call('POST', '/payments/submit', { intentId, signedTransaction: bytes.toString('base64') }, cTok)
    expect(r.status).toBe(422)
    expect(r.body.error.code).toBe('TRANSACTION_REJECTED')
    expect(t.chain.submitted).toHaveLength(0)
  })

  it('rejects a transaction signed by another wallet', async () => {
    const t = await makeTestApp()
    const { cTok, invoice } = await setup(t)
    const { intentId, tx } = await toApproval(t, cTok, invoice.reference)
    // Another wallet's signature placed in the customer's signer slot (forgery attempt).
    const r = await t.call('POST', '/payments/submit', { intentId, signedTransaction: signWire(tx.wireBase64, otherW, customerW.address) }, cTok)
    expect(r.body.error.code).toBe('TRANSACTION_REJECTED')
  })

  it('timeout after submission → RECONCILIATION_REQUIRED, then settles from chain evidence without resubmitting', async () => {
    const t = await makeTestApp()
    const { cTok, invoice } = await setup(t)
    const { intentId, tx } = await toApproval(t, cTok, invoice.reference)
    t.chain.submitBehavior = 'timeout'
    const r = await t.call('POST', '/payments/submit', { intentId, signedTransaction: signWire(tx.wireBase64, customerW) }, cTok)
    expect(r.body.intent.state).toBe('RECONCILIATION_REQUIRED')
    // Retrying the submit does not broadcast again.
    const again = await t.call('POST', '/payments/submit', { intentId, signedTransaction: signWire(tx.wireBase64, customerW) }, cTok)
    expect(again.body.duplicate).toBe(true)
    expect(t.chain.submitted).toHaveLength(1)
    await reconcileAll(t.ctx)
    const s = await t.call('GET', `/payments/${intentId}/status`, undefined, cTok)
    expect(s.body.intent.state).toBe('SETTLED')
  })

  it('confirmation delay keeps CONFIRMING until the chain confirms', async () => {
    const t = await makeTestApp()
    const { cTok, invoice } = await setup(t)
    const { intentId, tx } = await toApproval(t, cTok, invoice.reference)
    t.chain.defaultStatus = { state: 'NOT_FOUND', blockhashExpired: false }
    const { loadIntent } = await import('../src/services/payments')
    const r = await t.call('POST', '/payments/submit', { intentId, signedTransaction: signWire(tx.wireBase64, customerW) }, cTok)
    expect(['CONFIRMING']).toContain(r.body.intent.state)
    t.chain.defaultStatus = { state: 'FINALIZED', err: null, slot: '2000' }
    await reconcileAll(t.ctx)
    expect((await loadIntent(t.db, intentId)).status).toBe('SETTLED')
  })

  it('blockhash expiry without landing → FAILED (safe to retry), and the customer can plan again', async () => {
    const t = await makeTestApp()
    const { cTok, invoice } = await setup(t)
    const { intentId, tx } = await toApproval(t, cTok, invoice.reference)
    t.chain.submitBehavior = 'timeout'
    await t.call('POST', '/payments/submit', { intentId, signedTransaction: signWire(tx.wireBase64, customerW) }, cTok)
    t.chain.defaultStatus = { state: 'NOT_FOUND', blockhashExpired: true }
    await reconcileAll(t.ctx)
    const s = await t.call('GET', `/payments/${intentId}/status`, undefined, cTok)
    expect(s.body.intent.state).toBe('FAILED')
    expect(s.body.intent.failure.code).toBe('NOT_LANDED')
    const again = await t.call('POST', '/payments/intent', { invoiceReference: invoice.reference }, cTok)
    expect(again.status).toBe(201)
  })

  it('on-chain failure → FAILED with rollback message', async () => {
    const t = await makeTestApp()
    const { cTok, invoice } = await setup(t)
    const { intentId, tx } = await toApproval(t, cTok, invoice.reference)
    t.chain.defaultStatus = { state: 'CONFIRMED', err: { InstructionError: [3, { Custom: 6001 }] }, slot: '9' }
    const r = await t.call('POST', '/payments/submit', { intentId, signedTransaction: signWire(tx.wireBase64, customerW) }, cTok)
    expect(r.body.intent.state).toBe('FAILED')
    expect(r.body.intent.failure.code).toBe('ONCHAIN_ERROR')
  })

  it('settlement mismatch never produces a receipt', async () => {
    const t = await makeTestApp()
    const { cTok, invoice } = await setup(t)
    const { intentId, tx } = await toApproval(t, cTok, invoice.reference)
    t.chain.verdict = () => ({ status: 'MISMATCH', slot: '1', problems: ['Merchant received 0'] })
    const r = await t.call('POST', '/payments/submit', { intentId, signedTransaction: signWire(tx.wireBase64, customerW) }, cTok)
    expect(r.body.intent.state).toBe('RECONCILIATION_REQUIRED')
    expect((await t.call('GET', `/payments/${intentId}/receipt`, undefined, cTok)).status).toBe(404)
  })

  it('preflight rejection → FAILED without settlement', async () => {
    const t = await makeTestApp()
    const { cTok, invoice } = await setup(t)
    const { intentId, tx } = await toApproval(t, cTok, invoice.reference)
    t.chain.submitBehavior = 'preflight'
    const r = await t.call('POST', '/payments/submit', { intentId, signedTransaction: signWire(tx.wireBase64, customerW) }, cTok)
    expect(r.body.intent.state).toBe('FAILED')
  })

  it('policy change after planning blocks submission', async () => {
    const t = await makeTestApp()
    const { cTok, invoice } = await setup(t)
    const { intentId, tx } = await toApproval(t, cTok, invoice.reference)
    const profiles = await t.call('GET', '/spending-profiles', undefined, cTok)
    const p = profiles.body.profiles[0]
    expect((await t.call('PATCH', `/spending-profiles/${p.id}`, { maxSlippageBps: 30 }, cTok)).status).toBe(200)
    const r = await t.call('POST', '/payments/submit', { intentId, signedTransaction: signWire(tx.wireBase64, customerW) }, cTok)
    expect(r.body.error.code).toBe('POLICY_CHANGED')
  })

  it('expired quote cannot be submitted', async () => {
    const t = await makeTestApp()
    const { cTok, invoice } = await setup(t)
    const { intentId, tx } = await toApproval(t, cTok, invoice.reference)
    t.advance(5 * 60_000)
    const r = await t.call('POST', '/payments/submit', { intentId, signedTransaction: signWire(tx.wireBase64, customerW) }, cTok)
    expect(r.body.error.code).toBe('QUOTE_EXPIRED')
  })

  it('protected-balance rule makes the plan fail with an explanation instead of overspending', async () => {
    const t = await makeTestApp()
    const { cTok, invoice } = await setup(t, '90.00')
    const profiles = await t.call('GET', '/spending-profiles', undefined, cTok)
    const p = profiles.body.profiles[0]
    await t.call('PATCH', `/spending-profiles/${p.id}`, { rules: [...p.rules, { id: 'keep-usdc', type: 'MIN_RESERVE', mint: USDC, amount: '20000000', enabled: true }] }, cTok)
    const intent = await t.call('POST', '/payments/intent', { invoiceReference: invoice.reference }, cTok)
    const plan = await t.call('POST', '/payments/plan', { intentId: intent.body.intent.id }, cTok)
    expect(plan.body.plan).toBeNull()
    expect(plan.body.failure.code).toBe('INSUFFICIENT_SPENDABLE_BALANCE')
    expect(plan.body.intent.state).toBe('REJECTED')
  })

  it('customers cannot read other customers’ payments or wallets', async () => {
    const t = await makeTestApp()
    const { cTok, invoice } = await setup(t)
    const { intentId } = await toApproval(t, cTok, invoice.reference)
    const oTok = await t.login(otherW)
    expect((await t.call('GET', `/payments/${intentId}`, undefined, oTok)).status).toBe(404)
    expect((await t.call('GET', `/wallet/${customerW.address}/balances`, undefined, oTok)).status).toBe(403)
  })

  it('a cancelled invoice cannot be paid', async () => {
    const t = await makeTestApp()
    const { cTok, mTok, invoice } = await setup(t)
    expect((await t.call('POST', `/invoices/${invoice.id}/cancel`, {}, mTok)).status).toBe(200)
    expect((await t.call('POST', '/payments/intent', { invoiceReference: invoice.reference }, cTok)).status).toBe(409)
  })
})

describe('wallet + profiles', () => {
  it('reports spendable vs protected balances', async () => {
    const t = await makeTestApp()
    const { cTok } = await setup(t)
    const r = await t.call('GET', `/wallet/${customerW.address}/balances`, undefined, cTok)
    const sol = r.body.balances.find((b: any) => b.mint === NATIVE_SOL_MINT)
    expect(BigInt(sol.total)).toBe(BigInt(sol.maxSpendable) + BigInt(sol.protected) + BigInt(sol.feeReserve))
  })
  it('validates spending profiles server-side', async () => {
    const t = await makeTestApp()
    const { cTok } = await setup(t)
    const r = await t.call('POST', '/spending-profiles', { name: 'Bad', strategy: 'LOWEST_COST', maxSlippageBps: 99999, maxPriceImpactBps: 10, maxPriceDiscrepancyBps: 10, solFeeReserveLamports: '0', maxNetworkFeeLamports: null, preferFewerConversions: true, rules: [] }, cTok)
    expect(r.status).toBe(400)
  })
})

describe('row level security (direct client access)', () => {
  it('authenticated users only see their own invoices; anon sees nothing', async () => {
    const t = await makeTestApp()
    const { invoice } = await setup(t)
    const [{ user_id }] = await t.db.query('select user_id from merchants limit 1')
    await t.db.query('grant usage on schema public to authenticated')
    await t.db.query('grant select on all tables in schema public to authenticated')
    const asUser = async (sub: string | null) =>
      t.db.tx(async (x) => {
        await x.query(`select set_config('request.jwt.claim.sub', $1, true)`, [sub ?? ''])
        await x.query('set local role authenticated')
        return x.query('select id from invoices')
      })
    expect((await asUser(user_id)).map((r: any) => r.id)).toEqual([invoice.id])
    const [{ id: custId }] = await t.db.query('select id from users where primary_wallet = $1', [customerW.address])
    expect(await asUser(custId)).toEqual([])
    expect(await asUser(null)).toEqual([])
  })
})

describe('audit regressions', () => {
  it('a second wallet cannot broadcast a payment for an invoice already being paid (no double payment)', async () => {
    const t = await makeTestApp()
    const { cTok, invoice } = await setup(t)
    const second = wallet(44)
    t.chain.balances.set(second.address, [holding(NATIVE_SOL_MINT, 2_000_000_000n, 9, second.address), holding(USDC, 100_000_000n, 6, second.address)])
    const sTok = await t.login(second)
    const a = await toApproval(t, cTok, invoice.reference)
    const b = await toApproval(t, sTok, invoice.reference)
    t.chain.defaultStatus = { state: 'NOT_FOUND', blockhashExpired: false } // first payment stays in flight
    const first = await t.call('POST', '/payments/submit', { intentId: a.intentId, signedTransaction: signWire(a.tx.wireBase64, customerW) }, cTok)
    expect(first.body.intent.state).toBe('CONFIRMING')
    const dup = await t.call('POST', '/payments/submit', { intentId: b.intentId, signedTransaction: signWire(b.tx.wireBase64, second) }, sTok)
    expect(dup.status).toBe(409)
    expect(dup.body.error.code).toBe('INVOICE_NOT_OPEN')
    expect(t.chain.submitted).toHaveLength(1)
  })

  it('switching to a different spending profile with the same version invalidates the plan', async () => {
    const t = await makeTestApp()
    const { cTok, invoice } = await setup(t)
    const { intentId, tx } = await toApproval(t, cTok, invoice.reference)
    const created = await t.call('POST', '/spending-profiles', { name: 'Other', strategy: 'LOWEST_COST', maxSlippageBps: 50, maxPriceImpactBps: 100, maxPriceDiscrepancyBps: 300, solFeeReserveLamports: '0', maxNetworkFeeLamports: null, preferFewerConversions: false, rules: [] }, cTok)
    expect(created.status).toBe(201)
    expect(created.body.profile.version).toBe(1)
    const r = await t.call('POST', '/payments/submit', { intentId, signedTransaction: signWire(tx.wireBase64, customerW) }, cTok)
    expect(r.body.error.code).toBe('POLICY_CHANGED')
    expect(t.chain.submitted).toHaveLength(0)
  })

  it('rejects webhook URLs pointing at private/loopback hosts and returns the secret once for public hosts', async () => {
    const t = await makeTestApp()
    const { mTok } = await setup(t)
    for (const url of ['https://127.0.0.1/hook', 'https://localhost/hook', 'https://10.0.0.5/hook', 'https://169.254.169.254/latest', 'https://[::1]/x', 'http://93.184.216.34/x', 'https://user:pw@93.184.216.34/x']) {
      const r = await t.call('PATCH', '/merchant/settings', { webhookUrl: url }, mTok)
      expect(r.status, url).toBe(400)
    }
    const ok = await t.call('PATCH', '/merchant/settings', { webhookUrl: 'https://93.184.216.34/nomi' }, mTok)
    expect(ok.status).toBe(200)
    expect(ok.body.webhookSecret).toMatch(/^[0-9a-f]{48}$/)
    const again = await t.call('PATCH', '/merchant/settings', { businessName: 'Renamed Café' }, mTok)
    expect(again.body.webhookSecret).toBeNull()
  })

  it('metrics are not exposed without the operator token', async () => {
    const t = await makeTestApp()
    const { cTok } = await setup(t)
    expect((await t.call('GET', '/metrics', undefined, cTok)).status).toBe(404)
  })

  it('bad pagination and malformed JSON are 400, not 500', async () => {
    const t = await makeTestApp()
    const { cTok, mTok } = await setup(t)
    expect((await t.call('GET', '/payments?limit=abc', undefined, cTok)).status).toBe(400)
    expect((await t.call('GET', '/invoices?before=not-a-date', undefined, mTok)).status).toBe(400)
    const res = await t.app.request('/auth/nonce', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{bad json' })
    expect(res.status).toBe(400)
  })

  it('rate-limits unauthenticated nonce creation', async () => {
    const t = await makeTestApp()
    const statuses: number[] = []
    for (let i = 0; i < 14; i++) statuses.push((await t.call('POST', '/auth/nonce', { address: otherW.address })).status)
    expect(statuses.slice(0, 10).every((s) => s === 200)).toBe(true)
    expect(statuses.at(-1)).toBe(429)
  })

  it('background tick needs the cron secret and settles an in-flight payment', async () => {
    const t = await makeTestApp()
    expect((await t.call('POST', '/internal/tick', {})).status).toBe(404)
    t.ctx.env.CRON_SECRET = 'c'.repeat(40)
    expect((await t.call('POST', '/internal/tick', {}, 'wrong')).status).toBe(404)
    const { cTok, invoice } = await setup(t)
    const { intentId, tx } = await toApproval(t, cTok, invoice.reference)
    t.chain.defaultStatus = { state: 'NOT_FOUND', blockhashExpired: false }
    await t.call('POST', '/payments/submit', { intentId, signedTransaction: signWire(tx.wireBase64, customerW) }, cTok)
    t.chain.defaultStatus = { state: 'CONFIRMED', err: null, slot: '5' }
    const tick = await t.call('POST', '/internal/tick', {}, 'c'.repeat(40))
    expect(tick.body).toMatchObject({ checked: 1, changed: 1 })
  })

  it('polling payment status settles it without waiting for the scheduler', async () => {
    const t = await makeTestApp()
    const { cTok, invoice } = await setup(t)
    const { intentId, tx } = await toApproval(t, cTok, invoice.reference)
    t.chain.defaultStatus = { state: 'NOT_FOUND', blockhashExpired: false }
    await t.call('POST', '/payments/submit', { intentId, signedTransaction: signWire(tx.wireBase64, customerW) }, cTok)
    t.chain.defaultStatus = { state: 'CONFIRMED', err: null, slot: '5' }
    expect((await t.call('GET', `/payments/${intentId}/status`, undefined, cTok)).body.intent.state).toBe('SETTLED')
  })

  it('rejects oversized request bodies', async () => {
    const t = await makeTestApp()
    const res = await t.app.request('/auth/nonce', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ address: 'x'.repeat(100_000) }) })
    expect(res.status).toBe(413)
  })

  it('an invoice with a payment in flight cannot be cancelled, and the payment stays under reconciliation', async () => {
    const t = await makeTestApp()
    const { cTok, mTok, invoice } = await setup(t)
    const { intentId, tx } = await toApproval(t, cTok, invoice.reference)
    t.chain.defaultStatus = { state: 'NOT_FOUND', blockhashExpired: false }
    await t.call('POST', '/payments/submit', { intentId, signedTransaction: signWire(tx.wireBase64, customerW) }, cTok)
    expect((await t.call('POST', `/invoices/${invoice.id}/cancel`, {}, mTok)).status).toBe(409)
    t.chain.defaultStatus = { state: 'CONFIRMED', err: null, slot: '77' }
    await reconcileAll(t.ctx)
    expect((await t.call('GET', `/payments/${intentId}/status`, undefined, cTok)).body.intent.state).toBe('SETTLED')
  })

  it('schema_migrations has row level security enabled', async () => {
    const t = await makeTestApp()
    const [r] = await t.db.query("select relrowsecurity from pg_class where relname = 'schema_migrations'")
    expect(r.relrowsecurity).toBe(true)
  })
})
