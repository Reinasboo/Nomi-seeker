import { COINGECKO_ATTRIBUTION } from '@nomi/coingecko'
import type { SpendingProfile } from '@nomi/shared'
import { looksLikeSolanaAddress, NomiError } from '@nomi/shared'
import { computeSpendable, DEFAULT_FEE_MODEL, defaultMerchantPolicy, evaluateAsset } from '@nomi/spend-engine'
import { Hono, type Context } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { cors } from 'hono/cors'
import { secureHeaders } from 'hono/secure-headers'
import { z } from 'zod'
import { buildSignInMessage, createNonce, issueSession, readSession, upsertWalletUser, verifySignedMessage, type Session } from './auth'
import type { AppContext } from './context'
import { RateLimiter, takeShared } from './rate-limit'
import { runBackgroundWork } from './worker'
import { isUniqueViolation } from './services/payments'
import { cancelInvoice, createInvoice, getInvoice, getInvoiceByReference, listInvoices, verifyInvoiceRecord } from './services/invoices'
import { createMerchant, getAcceptancePolicy, getMerchantByUser, merchantDashboard, setAcceptancePolicy, updateMerchantSettings } from './services/merchants'
import { createIntent, generatePlan, getPaymentView, getReceipt, listCustomerPayments, loadIntent, publicIntent, reconcileOne, submitPayment, validateTransaction } from './services/payments'
import { createProfile, deleteProfile, getActiveProfile, listProfiles, updateProfile } from './services/profiles'

type Env = { Variables: { session: Session } }

const json = (v: unknown) => JSON.parse(JSON.stringify(v, (_k, x) => (typeof x === 'bigint' ? x.toString() : x)))

export function createApp(ctx: AppContext) {
  const app = new Hono<Env>()
  app.use('*', secureHeaders())
  app.use('*', cors({ origin: ctx.env.CORS_ORIGINS === '*' ? '*' : ctx.env.CORS_ORIGINS.split(','), allowHeaders: ['authorization', 'content-type', 'idempotency-key'] }))
  app.use('*', bodyLimit({ maxSize: 64 * 1024, onError: (c) => c.json({ error: { code: 'VALIDATION', message: 'Request body too large' } }, 413) }))

  // Rate limits: generous per-IP ceiling, per-user ceiling, and strict buckets for unauthenticated nonce creation
  // and for planning/validation (which spend CoinGecko, Jupiter and RPC quota).
  const limitsOn = ctx.env.RATE_LIMIT_ENABLED === 'true'
  const ipLimiter = new RateLimiter(120, 2, ctx.now)
  const userLimiter = new RateLimiter(60, 1, ctx.now)
  const clientIp = (c: Context<Env>): string => {
    if (ctx.env.TRUST_PROXY === 'true') {
      const xff = c.req.header('x-forwarded-for')?.split(',')[0]?.trim()
      if (xff) return xff
    }
    const incoming = (c.env as { incoming?: { socket?: { remoteAddress?: string } } } | undefined)?.incoming
    return incoming?.socket?.remoteAddress ?? 'local'
  }
  app.use('*', async (c, next) => {
    if (limitsOn) ipLimiter.take(clientIp(c))
    await next()
  })

  app.onError((err, c) => {
    if (err instanceof NomiError) return c.json({ error: err.toJSON() }, err.httpStatus as any)
    if (err instanceof z.ZodError) return c.json({ error: { code: 'VALIDATION', message: 'Invalid request', details: err.issues.slice(0, 10) } }, 400)
    if (err instanceof SyntaxError) return c.json({ error: { code: 'VALIDATION', message: 'Malformed JSON body' } }, 400)
    if (isUniqueViolation(err)) return c.json({ error: { code: 'CONFLICT', message: 'This resource already exists' } }, 409)
    console.error('[api] unhandled', err)
    ctx.metrics.inc('api.unhandled_error')
    return c.json({ error: { code: 'INTERNAL', message: 'Internal error' } }, 500)
  })

  const auth = async (c: Context<Env>, next: () => Promise<void>) => {
    const h = c.req.header('authorization')
    if (!h?.startsWith('Bearer ')) throw new NomiError('UNAUTHORIZED', 'Missing bearer token')
    const session = await readSession(ctx.sessionSecret, h.slice(7))
    if (limitsOn) userLimiter.take(session.userId)
    c.set('session', session)
    await next()
  }

  /** Idempotency-Key support for unsafe POSTs: same key + same body ⇒ same response; different body ⇒ 409. */
  const idempotent = (route: string, handler: (c: Context<Env>, body: any) => Promise<{ status: number; body: unknown }>) => async (c: Context<Env>) => {
    const s = c.get('session')
    const body = await c.req.json().catch(() => ({}))
    const key = c.req.header('idempotency-key')
    if (!key) {
      const r = await handler(c, body)
      return c.json(json(r.body), r.status as any)
    }
    if (!/^[A-Za-z0-9_-]{8,128}$/.test(key)) throw new NomiError('VALIDATION', 'Invalid Idempotency-Key')
    const hash = await sha256Hex(JSON.stringify(body))
    const inserted = await ctx.db.query('insert into idempotency_keys (user_id, idem_key, route, request_hash) values ($1,$2,$3,$4) on conflict do nothing returning idem_key', [s.userId, key, route, hash])
    if (!inserted.length) {
      const [prev] = await ctx.db.query('select * from idempotency_keys where user_id = $1 and idem_key = $2 and route = $3', [s.userId, key, route])
      if (prev.request_hash !== hash) throw new NomiError('CONFLICT', 'Idempotency-Key reused with a different request')
      if (prev.response_status === null) throw new NomiError('CONFLICT', 'A request with this Idempotency-Key is still in progress')
      ctx.metrics.inc('api.idempotent_replay')
      return c.json(typeof prev.response_body === 'string' ? JSON.parse(prev.response_body) : prev.response_body, prev.response_status)
    }
    try {
      const r = await handler(c, body)
      const out = json(r.body)
      await ctx.db.query('update idempotency_keys set response_status = $4, response_body = $5 where user_id = $1 and idem_key = $2 and route = $3', [s.userId, key, route, r.status, out])
      return c.json(out, r.status as any)
    } catch (e) {
      // Errors are not cached: the client may retry the same key after fixing the cause.
      await ctx.db.query('delete from idempotency_keys where user_id = $1 and idem_key = $2 and route = $3', [s.userId, key, route])
      throw e
    }
  }

  // ───────────── meta ─────────────
  app.get('/health', (c) => c.json({ ok: true, cluster: ctx.env.SOLANA_CLUSTER, marketProvider: ctx.market.name, swaps: ctx.quotes.name, chain: ctx.chain.name, db: ctx.db.kind }))
  app.get('/config', (c) =>
    c.json({
      cluster: ctx.env.SOLANA_CLUSTER,
      swapsAvailable: ctx.quotes.name !== 'unavailable',
      swapsUnavailableReason: ctx.quotes.name === 'unavailable' ? 'Jupiter routes exist only on mainnet-beta; on devnet only direct settlement-asset payments are possible.' : null,
      marketProvider: ctx.market.name,
      attribution: ctx.market.name === 'fixture' ? { text: 'FIXTURE market data (not live)' } : COINGECKO_ATTRIBUTION,
      invoiceSigning: ctx.signingKey ? { algorithms: ['ed25519', 'ml-dsa-65'], keyId: ctx.signingKey.keyId } : null,
      domain: ctx.domain,
    }),
  )
  app.get('/keys/invoice-signing', (c) => c.json({ keys: ctx.publicKeys, note: 'Hybrid signatures protect Nomi invoice records only; they do not make Solana transactions post-quantum secure.' }))
  // Operator-only: requires METRICS_TOKEN (constant-time compare); disabled when not configured.
  app.get('/metrics', (c) => {
    const expected = ctx.env.METRICS_TOKEN
    const got = c.req.header('x-metrics-token') ?? ''
    if (!expected || !timingSafeEqualStr(got, expected)) throw new NomiError('NOT_FOUND', 'Not found')
    return c.json({ counters: ctx.metrics.counters, timings: ctx.metrics.timings, coingecko: ctx.coingecko?.usage ?? null })
  })

  /** Scheduled background work for hosts without a long-running process. */
  app.post('/internal/tick', async (c) => {
    const expected = ctx.env.CRON_SECRET
    if (!expected || !timingSafeEqualStr(c.req.header('authorization') ?? '', `Bearer ${expected}`)) throw new NomiError('NOT_FOUND', 'Not found')
    return c.json(await runBackgroundWork(ctx))
  })

  // ───────────── auth ─────────────
  const Address = z.string().refine(looksLikeSolanaAddress, 'invalid address')
  app.post('/auth/nonce', async (c) => {
    if (limitsOn) await takeShared(ctx.db, `nonce:${clientIp(c)}`, 10, 60)
    const b = z.object({ address: Address, purpose: z.enum(['login', 'merchant_wallet']).default('login') }).parse(await c.req.json())
    const { nonce, issuedAt } = await createNonce(ctx.db, b.address, b.purpose, ctx.now())
    return c.json({ nonce, message: buildSignInMessage({ domain: ctx.domain, address: b.address, nonce, purpose: b.purpose, issuedAt, cluster: ctx.env.SOLANA_CLUSTER }) })
  })
  app.post('/auth/verify', async (c) => {
    const b = z.object({ address: Address, message: z.string().max(2000), signature: z.string().max(200) }).parse(await c.req.json())
    await verifySignedMessage(ctx.db, { address: b.address, message: b.message, signatureBase58: b.signature, purpose: 'login', domain: ctx.domain, cluster: ctx.env.SOLANA_CLUSTER }, ctx.now())
    const userId = await upsertWalletUser(ctx.db, b.address, ctx.env.SOLANA_CLUSTER)
    const token = await issueSession(ctx.sessionSecret, { userId, wallet: b.address })
    return c.json({ token, userId, wallet: b.address })
  })

  // ───────────── profile ─────────────
  const profileView = async (s: Session) => {
    const [u] = await ctx.db.query('select id, email, primary_wallet, created_at, account_status from users where id = $1', [s.userId])
    const merchant = await getMerchantByUser(ctx.db, s.userId, ctx.env.SOLANA_CLUSTER)
    return { user: u, wallet: s.wallet, merchant, roles: merchant ? ['customer', 'merchant'] : ['customer'] }
  }
  app.post('/auth/profile', auth, async (c) => c.json(await profileView(c.get('session'))))
  app.get('/profile', auth, async (c) => c.json(await profileView(c.get('session'))))
  app.patch('/profile', auth, async (c) => {
    const b = z.object({ email: z.string().email().nullable() }).parse(await c.req.json())
    await ctx.db.query('update users set email = $2 where id = $1', [c.get('session').userId, b.email])
    return c.json(await profileView(c.get('session')))
  })

  // ───────────── wallet ─────────────
  const ownWallet = (c: Context<Env>) => {
    const a = param(c, 'address')
    if (a !== c.get('session').wallet) throw new NomiError('FORBIDDEN', 'You can only read your own connected wallet')
    return a
  }
  app.post('/wallet/register', auth, async (c) => {
    const s = c.get('session')
    await upsertWalletUser(ctx.db, s.wallet, ctx.env.SOLANA_CLUSTER)
    return c.json({ wallet: s.wallet, cluster: ctx.env.SOLANA_CLUSTER })
  })
  app.get('/wallet/:address/balances', auth, async (c) => {
    const owner = ownWallet(c)
    const { snapshot, ignored } = await ctx.metrics.measure('wallet.read', () => ctx.chain.readWallet(owner))
    const profile = await getActiveProfile(ctx.db, c.get('session').userId)
    const balances = snapshot.holdings.map((h) => {
      const s = computeSpendable(h, profile, DEFAULT_FEE_MODEL)
      return { ...h, total: s.total.toString(), protected: s.protected.toString(), feeReserve: s.feeReserve.toString(), maxSpendable: s.maxSpendable.toString(), unusableReason: s.unusableReason }
    })
    return c.json({ snapshot: { owner, cluster: snapshot.cluster, slot: snapshot.slot, fetchedAt: snapshot.fetchedAt }, balances, ignored, profileVersion: profile.version })
  })
  app.get('/wallet/:address/assets', auth, async (c) => {
    const owner = ownWallet(c)
    const { snapshot } = await ctx.chain.readWallet(owner)
    const profile = await getActiveProfile(ctx.db, c.get('session').userId)
    const market = await ctx.market.observe(snapshot.holdings.map((h) => h.mint))
    // Eligibility without a specific merchant: evaluated against the default acceptance policy.
    const policy = defaultMerchantPolicy(snapshot.holdings.find((h) => h.mint !== 'So11111111111111111111111111111111111111112')?.mint ?? 'none')
    const assets = snapshot.holdings.map((h) => {
      const e = evaluateAsset({ holding: h, observation: market.find((m) => m.mint === h.mint), profile, merchantPolicy: { ...policy, settlementMint: '' }, cluster: ctx.env.SOLANA_CLUSTER, fee: DEFAULT_FEE_MODEL, now: ctx.now() })
      return { holding: h, decision: e.decision, market: market.find((m) => m.mint === h.mint) ?? null }
    })
    return c.json({ assets, attribution: ctx.market.name === 'fixture' ? 'FIXTURE market data (not live)' : COINGECKO_ATTRIBUTION.text, profileVersion: profile.version })
  })

  // ───────────── market ─────────────
  const mintParam = (c: Context<Env>) => {
    const m = param(c, 'mint')
    if (!looksLikeSolanaAddress(m)) throw new NomiError('VALIDATION', 'Invalid mint')
    return m
  }
  app.get('/market/token/:mint', auth, async (c) => c.json({ observation: (await ctx.market.observe([mintParam(c)]))[0], attribution: COINGECKO_ATTRIBUTION }))
  app.get('/market/pools/:mint', auth, async (c) => c.json({ context: await ctx.market.context(mintParam(c)), attribution: COINGECKO_ATTRIBUTION }))
  app.get('/market/eligibility/:mint', auth, async (c) => {
    const mint = mintParam(c)
    const s = c.get('session')
    const { snapshot } = await ctx.chain.readWallet(s.wallet)
    const h = snapshot.holdings.find((x) => x.mint === mint)
    if (!h) throw new NomiError('NOT_FOUND', 'Your wallet does not hold this asset')
    const [obs] = await ctx.market.observe([mint])
    const profile = await getActiveProfile(ctx.db, s.userId)
    const e = evaluateAsset({ holding: h, observation: obs, profile, merchantPolicy: { ...defaultMerchantPolicy(''), settlementMint: '' }, cluster: ctx.env.SOLANA_CLUSTER, fee: DEFAULT_FEE_MODEL, now: ctx.now() })
    return c.json({ decision: e.decision, attribution: COINGECKO_ATTRIBUTION })
  })

  // ───────────── spending profiles ─────────────
  const RuleSchema = z.discriminatedUnion('type', [
    z.object({ id: z.string(), type: z.literal('MIN_RESERVE'), mint: z.string(), amount: z.string(), enabled: z.boolean() }),
    z.object({ id: z.string(), type: z.literal('MAX_PERCENT_OF_HOLDING'), mint: z.string(), bps: z.number().int(), enabled: z.boolean() }),
    z.object({ id: z.string(), type: z.literal('NEVER_SPEND'), mint: z.string(), enabled: z.boolean() }),
    z.object({ id: z.string().max(64), type: z.literal('ALLOW_ONLY'), mints: z.array(z.string()).max(50), enabled: z.boolean() }),
    z.object({ id: z.string(), type: z.literal('SPEND_FIRST'), mint: z.string(), enabled: z.boolean() }),
    z.object({ id: z.string(), type: z.literal('REQUIRE_CONFIRMATION'), mint: z.string(), enabled: z.boolean() }),
    z.object({ id: z.string(), type: z.literal('MIN_LIQUIDITY_USD'), amountUsd: z.string(), enabled: z.boolean() }),
    z.object({ id: z.string(), type: z.literal('MAX_DATA_AGE_SECONDS'), seconds: z.number().int(), enabled: z.boolean() }),
  ])
  const ProfileSchema = z.object({
    name: z.string().min(1).max(60),
    strategy: z.enum(['STABLECOINS_FIRST', 'LOWEST_COST', 'PRESERVE_SELECTED', 'OPTIMIZE_WITHIN_RULES']),
    maxSlippageBps: z.number().int(),
    maxPriceImpactBps: z.number().int(),
    maxPriceDiscrepancyBps: z.number().int(),
    solFeeReserveLamports: z.string(),
    maxNetworkFeeLamports: z.string().nullable(),
    preferFewerConversions: z.boolean(),
    rules: z.array(RuleSchema).max(50),
  })
  app.get('/spending-profiles', auth, async (c) => {
    await getActiveProfile(ctx.db, c.get('session').userId)
    return c.json({ profiles: await listProfiles(ctx.db, c.get('session').userId) })
  })
  app.post('/spending-profiles', auth, async (c) => {
    const b = ProfileSchema.extend({ makeActive: z.boolean().default(true) }).parse(await c.req.json())
    const { makeActive, ...p } = b
    return c.json({ profile: await createProfile(ctx.db, c.get('session').userId, p as Omit<SpendingProfile, 'id' | 'version' | 'updatedAt'>, makeActive) }, 201)
  })
  app.patch('/spending-profiles/:id', auth, async (c) => {
    const b = ProfileSchema.partial().extend({ isActive: z.boolean().optional() }).parse(await c.req.json())
    return c.json({ profile: await updateProfile(ctx.db, c.get('session').userId, param(c, 'id'), b as any) })
  })
  app.delete('/spending-profiles/:id', auth, async (c) => {
    await deleteProfile(ctx.db, c.get('session').userId, param(c, 'id'))
    return c.json({ deleted: true })
  })

  // ───────────── merchant ─────────────
  const Proof = z.object({ address: Address, message: z.string().max(2000), signature: z.string().max(200) })
  const requireMerchant = async (c: Context<Env>) => {
    const m = await getMerchantByUser(ctx.db, c.get('session').userId, ctx.env.SOLANA_CLUSTER)
    if (!m) throw new NomiError('FORBIDDEN', 'Merchant account required')
    return m
  }
  app.post('/merchant', auth, async (c) => {
    const b = z.object({ businessName: z.string().min(2).max(120), businessDescription: z.string().max(500).optional(), walletProof: Proof }).parse(await c.req.json())
    return c.json({ merchant: await createMerchant(ctx, c.get('session').userId, b) }, 201)
  })
  app.get('/merchant', auth, async (c) => {
    const m = await requireMerchant(c)
    return c.json({ merchant: m, acceptance: await getAcceptancePolicy(ctx.db, m.id) })
  })
  app.get('/merchant/dashboard', auth, async (c) => {
    const m = await requireMerchant(c)
    return c.json({ merchant: m, dashboard: await merchantDashboard(ctx.db, m.id), cluster: ctx.env.SOLANA_CLUSTER })
  })
  app.patch('/merchant/settings', auth, async (c) => {
    const b = z.object({ businessName: z.string().min(2).max(120).optional(), businessDescription: z.string().max(500).optional(), webhookUrl: z.string().url().nullable().optional(), newWalletProof: Proof.optional() }).parse(await c.req.json())
    return c.json(await updateMerchantSettings(ctx, c.get('session').userId, b))
  })
  app.post('/merchant/acceptance-rules', auth, async (c) => {
    const b = z
      .object({
        acceptedMints: z.array(Address).max(50),
        minLiquidityUsd: z.string().regex(/^\d+(\.\d{1,2})?$/),
        maxPriceImpactBps: z.number().int(),
        maxSlippageBps: z.number().int(),
        minInvoiceUsd: z.string().nullable(),
        maxInvoiceUsd: z.string().nullable(),
      })
      .parse(await c.req.json())
    return c.json({ acceptance: await setAcceptancePolicy(ctx, c.get('session').userId, b) })
  })
  app.get('/merchant/notifications', auth, async (c) => {
    const m = await requireMerchant(c)
    return c.json({ notifications: await ctx.db.query('select id, kind, payload, delivered_at, created_at from notifications where merchant_id = $1 order by created_at desc limit 50', [m.id]) })
  })
  app.get('/merchant/payments/:id/receipt', auth, async (c) => {
    const m = await requireMerchant(c)
    return c.json({ receipt: await getReceipt(ctx, param(c, 'id'), c.get('session').userId, m.id) })
  })

  // ───────────── invoices ─────────────
  const InvoiceSchema = z.object({ amount: z.string(), currency: z.enum(['USD', 'EUR', 'GBP']).default('USD'), description: z.string().max(280).optional(), reference: z.string().max(64).optional(), expiresInMinutes: z.number().int().optional() })
  app.post(
    '/invoices',
    auth,
    idempotent('POST /invoices', async (c, body) => {
      const inv = await createInvoice(ctx, c.get('session').userId, InvoiceSchema.parse(body))
      return { status: 201, body: { invoice: inv, ...links(inv.reference) } }
    }),
  )
  app.get('/invoices', auth, async (c) => {
    const m = await requireMerchant(c)
    const q = c.req.query()
    const p = Page.extend({ status: z.enum(['OPEN', 'PAID', 'EXPIRED', 'CANCELLED']).optional() }).parse(q)
    return c.json({ invoices: await listInvoices(ctx.db, m.id, ctx.env.SOLANA_CLUSTER, { status: p.status, limit: p.limit, before: p.before }) })
  })
  app.get('/invoices/:id', auth, async (c) => {
    const m = await requireMerchant(c)
    const inv = await getInvoice(ctx.db, param(c, 'id'), ctx.env.SOLANA_CLUSTER)
    if (!inv || inv.merchantId !== m.id) throw new NomiError('NOT_FOUND', 'Invoice not found')
    const payments = await ctx.db.query(
      `select p.id, p.status, p.customer_wallet, p.updated_at, (select signature from transactions t where t.payment_intent_id = p.id order by created_at desc limit 1) as signature
         from payment_intents p where p.invoice_id = $1 order by p.created_at desc`,
      [inv.id],
    )
    return c.json({ invoice: inv, payments, ...links(inv.reference) })
  })
  app.post('/invoices/:id/cancel', auth, async (c) => c.json({ invoice: await cancelInvoice(ctx, c.get('session').userId, param(c, 'id')) }))

  /**
   * Public invoice lookup for customers who scanned a QR code. The QR only carries the reference; destination,
   * amount and mint always come from this server-side record (never from the QR payload).
   */
  app.get('/public/invoices/:reference', async (c) => {
    const inv = await getInvoiceByReference(ctx.db, param(c, 'reference'), ctx.env.SOLANA_CLUSTER)
    if (!inv) throw new NomiError('NOT_FOUND', 'Invoice not found')
    return c.json({ invoice: inv, signatureVerification: verifyInvoiceRecord(ctx, inv), cluster: ctx.env.SOLANA_CLUSTER })
  })

  // ───────────── payments ─────────────
  app.post(
    '/payments/intent',
    auth,
    idempotent('POST /payments/intent', async (c, body) => {
      const b = z.object({ invoiceReference: z.string().min(8).max(64) }).parse(body)
      const r = await createIntent(ctx, c.get('session'), b.invoiceReference)
      return { status: r.reused ? 200 : 201, body: { intent: publicIntent(r.intent), invoice: r.invoice } }
    }),
  )
  app.post('/payments/plan', auth, async (c) => {
    if (limitsOn) await takeShared(ctx.db, `plan:${c.get('session').userId}`, 20, 60)
    const b = z.object({ intentId: z.string().uuid(), mode: z.enum(['AUTO', 'SINGLE_ASSET', 'CUSTOM']).default('AUTO'), selectedMints: z.array(Address).max(10).optional() }).parse(await c.req.json())
    const r = await generatePlan(ctx, c.get('session'), b.intentId, b)
    return c.json(json({ intent: publicIntent(r.intent), plan: r.plan, failure: r.failure, alternatives: r.alternatives, market: r.market }))
  })
  app.post('/payments/validate', auth, async (c) => {
    if (limitsOn) await takeShared(ctx.db, `plan:${c.get('session').userId}`, 20, 60)
    const b = z.object({ intentId: z.string().uuid() }).parse(await c.req.json())
    const r = await validateTransaction(ctx, c.get('session'), b.intentId)
    return c.json(json({ intent: publicIntent(r.intent), plan: r.plan, transaction: r.transaction }))
  })
  app.post(
    '/payments/submit',
    auth,
    idempotent('POST /payments/submit', async (c, body) => {
      const b = z.object({ intentId: z.string().uuid(), signedTransaction: z.string().min(100).max(4000) }).parse(body)
      const r = await submitPayment(ctx, c.get('session'), b.intentId, b.signedTransaction)
      return { status: 200, body: { intent: publicIntent(r.intent), duplicate: r.duplicate, signature: 'signature' in r ? r.signature : null } }
    }),
  )
  app.get('/payments', auth, async (c) => {
    const p = Page.parse(c.req.query())
    return c.json({ payments: await listCustomerPayments(ctx, c.get('session').userId, p.limit, p.before) })
  })
  app.get('/payments/:id', auth, async (c) => c.json(json(await getPaymentView(ctx, param(c, 'id'), c.get('session').userId))))
  app.get('/payments/:id/status', auth, async (c) => {
    // A waiting customer should not depend on the scheduler: check the chain now if the payment is in flight.
    const row = await loadIntent(ctx.db, param(c, 'id'), c.get('session').userId)
    await reconcileOne(ctx, row).catch((e) => ctx.metrics.inc(`reconcile.inline_error.${(e as NomiError).code ?? 'UNKNOWN'}`))
    const v = await getPaymentView(ctx, param(c, 'id'), c.get('session').userId)
    return c.json(json({ intent: v.intent, transaction: v.transaction }))
  })
  app.get('/payments/:id/receipt', auth, async (c) => c.json({ receipt: await getReceipt(ctx, param(c, 'id'), c.get('session').userId) }))

  const links = (reference: string) => ({
    paymentUrl: `${ctx.env.PUBLIC_APP_URL.replace(/\/$/, '')}/pay/${reference}`,
    qrPayload: `nomi://pay/${reference}`,
  })

  // Universal-link landing for shared payment URLs (opens the native app via deep link).
  app.get('/pay/:reference', (c) => {
    const ref = param(c, 'reference')
    if (!/^NOMI-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/.test(ref)) return c.text('Invalid invoice reference', 400)
    return c.html(`<!doctype html><meta name="viewport" content="width=device-width"><title>Nomi invoice ${ref}</title><body style="font-family:sans-serif;padding:24px"><h1>Pay with Nomi</h1><p>Invoice <b>${ref}</b></p><p><a href="nomi://pay/${ref}">Open in the Nomi app</a></p></body>`)
  })

  return app
}

const Page = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  before: z.string().datetime({ offset: true }).optional(),
})

function timingSafeEqualStr(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a)
  const y = new TextEncoder().encode(b)
  let diff = x.length ^ y.length
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0)
  return diff === 0
}

async function sha256Hex(s: string) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

function param(c: { req: { param: (k: string) => string | undefined } }, k: string): string {
  const v = c.req.param(k)
  if (!v) throw new NomiError('VALIDATION', `Missing path parameter ${k}`)
  return v
}
