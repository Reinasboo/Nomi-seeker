/**
 * LIVE smoke test against a running API (default http://localhost:8787) using real wallet-signature auth.
 * Generates throwaway keypairs (no funds). Exercises: health/config, merchant onboarding with wallet proof,
 * hybrid-signed invoice creation, public invoice lookup + signature verification, customer login, intent,
 * live wallet read from Solana RPC and a plan attempt with live CoinGecko data.
 *
 * With an unfunded customer wallet the plan is expected to FAIL with an explanation (no funds are invented).
 * Usage: npx tsx scripts/api-smoke.ts [baseUrl]
 */
import { ed25519 } from '@noble/curves/ed25519.js'
import { getBase58Decoder } from '@solana/kit'

const BASE = process.argv[2] ?? 'http://localhost:8787'
const b58 = getBase58Decoder()

function kp() {
  const secret = ed25519.utils.randomSecretKey()
  return { secret, address: b58.decode(ed25519.getPublicKey(secret)) }
}

async function call(method: string, path: string, body?: unknown, token?: string) {
  const r = await fetch(BASE + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined })
  const j = await r.json().catch(() => null)
  return { status: r.status, body: j as any }
}

async function proof(w: ReturnType<typeof kp>, purpose: 'login' | 'merchant_wallet') {
  const n = await call('POST', '/auth/nonce', { address: w.address, purpose })
  const signature = b58.decode(ed25519.sign(new TextEncoder().encode(n.body.message), w.secret))
  return { address: w.address, message: n.body.message as string, signature }
}

async function login(w: ReturnType<typeof kp>) {
  const p = await proof(w, 'login')
  const r = await call('POST', '/auth/verify', p)
  if (r.status !== 200) throw new Error('login failed ' + JSON.stringify(r.body))
  return r.body.token as string
}

const step = (name: string, ok: boolean, detail = '') => console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`)

async function main() {
  const health = await call('GET', '/health')
  step('GET /health', health.status === 200, JSON.stringify(health.body))
  const config = await call('GET', '/config')
  step('GET /config', config.status === 200, `cluster=${config.body.cluster} swaps=${config.body.swapsAvailable} market=${config.body.marketProvider}`)

  const merchant = kp()
  const mTok = await login(merchant)
  step('merchant wallet-signature login', !!mTok)
  const m = await call('POST', '/merchant', { businessName: 'Smoke Test Kiosk', walletProof: await proof(merchant, 'merchant_wallet') }, mTok)
  step('POST /merchant (wallet verified)', m.status === 201, m.body?.merchant?.wallet?.address)
  const inv = await call('POST', '/invoices', { amount: '3.50', currency: 'USD', description: 'Smoke test' }, mTok)
  step('POST /invoices', inv.status === 201, `${inv.body?.invoice?.reference} settlement=${inv.body?.invoice?.settlementAmount} signed=${!!inv.body?.invoice?.signature}`)
  const eur = await call('POST', '/invoices', { amount: '3.50', currency: 'EUR' }, mTok)
  step('POST /invoices (EUR, live CoinGecko rate)', eur.status === 201, `rate=${eur.body?.invoice?.exchangeRate} source=${eur.body?.invoice?.exchangeRateSource}`)
  const pub = await call('GET', `/public/invoices/${inv.body.invoice.reference}`)
  step('GET /public/invoices/:ref', pub.status === 200, `signature=${JSON.stringify(pub.body?.signatureVerification)}`)

  const customer = kp()
  const cTok = await login(customer)
  const bal = await call('GET', `/wallet/${customer.address}/balances`, undefined, cTok)
  step('GET /wallet/:address/balances (live RPC)', bal.status === 200, `holdings=${bal.body?.balances?.length} slot=${bal.body?.snapshot?.slot}`)
  const intent = await call('POST', '/payments/intent', { invoiceReference: inv.body.invoice.reference }, cTok)
  step('POST /payments/intent', intent.status === 201, intent.body?.intent?.state)
  const plan = await call('POST', '/payments/plan', { intentId: intent.body.intent.id }, cTok)
  step('POST /payments/plan (unfunded wallet → explained failure)', plan.status === 200 && plan.body.plan === null, `${plan.body?.failure?.code}: ${plan.body?.failure?.message}`)
  const dash = await call('GET', '/merchant/dashboard', undefined, mTok)
  step('GET /merchant/dashboard', dash.status === 200, JSON.stringify({ pending: dash.body?.dashboard?.pendingInvoices, received: dash.body?.dashboard?.totalReceived }))
}

main().catch((e) => {
  console.error('FAIL', e)
  process.exit(1)
})
