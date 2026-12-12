import type { MerchantAcceptancePolicy } from '@nomi/shared'
import { NomiError, usdcMint } from '@nomi/shared'
import { defaultMerchantPolicy, validateMerchantPolicy } from '@nomi/spend-engine'
import { verifySignedMessage } from '../auth'
import { assertPublicHttpsUrl } from '../net-guard'
import type { AppContext } from '../context'
import type { Db } from '../db'
import { audit } from './audit'

export interface WalletProof {
  address: string
  message: string
  signature: string
}

export interface MerchantRecord {
  id: string
  userId: string
  businessName: string
  businessDescription: string
  verifiedStatus: string
  wallet: { id: string; address: string; network: string; settlementMint: string; verifiedAt: string } | null
  webhookUrl: string | null
}

export async function getMerchantByUser(db: Db, userId: string, cluster: string): Promise<MerchantRecord | null> {
  const [m] = await db.query('select * from merchants where user_id = $1', [userId])
  if (!m) return null
  return hydrate(db, m, cluster)
}

export async function getMerchantById(db: Db, id: string, cluster: string): Promise<MerchantRecord | null> {
  const [m] = await db.query('select * from merchants where id = $1', [id])
  return m ? hydrate(db, m, cluster) : null
}

async function hydrate(db: Db, m: any, cluster: string): Promise<MerchantRecord> {
  const [w] = await db.query("select * from merchant_wallets where merchant_id = $1 and network = $2 and verification_status = 'verified'", [m.id, cluster])
  return {
    id: m.id,
    userId: m.user_id,
    businessName: m.business_name,
    businessDescription: m.business_description,
    verifiedStatus: m.verified_status,
    webhookUrl: m.webhook_url,
    wallet: w ? { id: w.id, address: w.wallet_address, network: w.network, settlementMint: w.settlement_mint, verifiedAt: new Date(w.verified_at).toISOString() } : null,
  }
}

/**
 * Merchant onboarding. The settlement wallet must be proven by a fresh wallet signature (purpose merchant_wallet);
 * Nomi never accepts a settlement destination it has not verified.
 */
export async function createMerchant(ctx: AppContext, userId: string, input: { businessName: string; businessDescription?: string; walletProof: WalletProof }) {
  const { db, env } = ctx
  if (await getMerchantByUser(db, userId, env.SOLANA_CLUSTER)) throw new NomiError('CONFLICT', 'Merchant account already exists')
  await verifySignedMessage(db, { ...input.walletProof, signatureBase58: input.walletProof.signature, purpose: 'merchant_wallet', domain: ctx.domain, cluster: env.SOLANA_CLUSTER }, ctx.now())
  const settlementMint = usdcMint(env.SOLANA_CLUSTER)
  const id = await db.tx(async (t) => {
    const [m] = await t.query<{ id: string }>('insert into merchants (user_id, business_name, business_description) values ($1,$2,$3) returning id', [
      userId,
      input.businessName.trim(),
      (input.businessDescription ?? '').trim(),
    ])
    await t.query("insert into merchant_wallets (merchant_id, wallet_address, network, settlement_mint, verification_status, verification_signature) values ($1,$2,$3,$4,'verified',$5)", [
      m!.id,
      input.walletProof.address,
      env.SOLANA_CLUSTER,
      settlementMint,
      input.walletProof.signature,
    ])
    const p = defaultMerchantPolicy(settlementMint)
    await t.query(
      'insert into merchant_acceptance_rules (merchant_id, accepted_mints, settlement_mint, minimum_liquidity, maximum_price_impact, maximum_slippage, policy_version) values ($1,$2,$3,$4,$5,$6,1)',
      [m!.id, p.acceptedMints, settlementMint, p.minLiquidityUsd, p.maxPriceImpactBps, p.maxSlippageBps],
    )
    await audit(t, userId, 'merchant', m!.id, 'created', { wallet: input.walletProof.address, cluster: env.SOLANA_CLUSTER })
    return m!.id
  })
  return (await getMerchantById(db, id, env.SOLANA_CLUSTER))!
}

/** Settings update. Changing the settlement wallet requires a new wallet proof and revokes the old wallet. */
export async function updateMerchantSettings(
  ctx: AppContext,
  userId: string,
  patch: { businessName?: string; businessDescription?: string; webhookUrl?: string | null; newWalletProof?: WalletProof },
) {
  const { db, env } = ctx
  const m = await getMerchantByUser(db, userId, env.SOLANA_CLUSTER)
  if (!m) throw new NomiError('NOT_FOUND', 'No merchant account')
  if (patch.webhookUrl) await assertPublicHttpsUrl(patch.webhookUrl)
  let issuedSecret: string | null = null
  if (patch.newWalletProof) {
    await verifySignedMessage(db, { ...patch.newWalletProof, signatureBase58: patch.newWalletProof.signature, purpose: 'merchant_wallet', domain: ctx.domain, cluster: env.SOLANA_CLUSTER }, ctx.now())
  }
  await db.tx(async (t) => {
    if (patch.businessName !== undefined || patch.businessDescription !== undefined || patch.webhookUrl !== undefined) {
      let secret: string | null = null
      if (patch.webhookUrl) {
        const b = new Uint8Array(24)
        crypto.getRandomValues(b)
        secret = [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
        issuedSecret = secret
      }
      await t.query(
        `update merchants set business_name = coalesce($2, business_name), business_description = coalesce($3, business_description),
           webhook_url = case when $4::boolean then $5 else webhook_url end,
           webhook_secret = case when $4::boolean then $6 else webhook_secret end where id = $1`,
        [m.id, patch.businessName ?? null, patch.businessDescription ?? null, patch.webhookUrl !== undefined, patch.webhookUrl ?? null, secret],
      )
    }
    if (patch.newWalletProof) {
      await t.query("update merchant_wallets set verification_status = 'revoked' where merchant_id = $1 and network = $2 and verification_status = 'verified'", [m.id, env.SOLANA_CLUSTER])
      await t.query("insert into merchant_wallets (merchant_id, wallet_address, network, settlement_mint, verification_status, verification_signature) values ($1,$2,$3,$4,'verified',$5)", [
        m.id,
        patch.newWalletProof.address,
        env.SOLANA_CLUSTER,
        usdcMint(env.SOLANA_CLUSTER),
        patch.newWalletProof.signature,
      ])
      // Open invoices bound to the old destination are cancelled rather than silently redirected.
      // Invoices with a payment already broadcast keep their original (verified) destination and stay open for reconciliation.
      await t.query(
        `update invoices i set status = 'CANCELLED' where i.merchant_id = $1 and i.status = 'OPEN'
           and not exists (select 1 from payment_intents p where p.invoice_id = i.id and p.status in ('SUBMITTED','CONFIRMING','RECONCILIATION_REQUIRED','SETTLED'))`,
        [m.id],
      )
      await audit(t, userId, 'merchant', m.id, 'settlement_wallet_changed', { wallet: patch.newWalletProof.address })
    }
    await audit(t, userId, 'merchant', m.id, 'settings_updated', { fields: Object.keys(patch).filter((k) => k !== 'newWalletProof') })
  })
  // The webhook signing secret is returned exactly once, when a webhook URL is set.
  return { merchant: (await getMerchantById(db, m.id, env.SOLANA_CLUSTER))!, webhookSecret: issuedSecret }
}

export async function getAcceptancePolicy(db: Db, merchantId: string): Promise<MerchantAcceptancePolicy> {
  const [r] = await db.query('select * from merchant_acceptance_rules where merchant_id = $1 and is_current', [merchantId])
  if (!r) throw new NomiError('NOT_FOUND', 'Merchant acceptance policy missing')
  return {
    version: r.policy_version,
    settlementMint: r.settlement_mint,
    acceptedMints: r.accepted_mints ?? [],
    minLiquidityUsd: String(r.minimum_liquidity),
    maxPriceImpactBps: r.maximum_price_impact,
    maxSlippageBps: r.maximum_slippage,
    minInvoiceUsd: r.min_invoice_usd === null ? null : String(r.min_invoice_usd),
    maxInvoiceUsd: r.max_invoice_usd === null ? null : String(r.max_invoice_usd),
  }
}

/** Versioned acceptance policy update: the old version is retired, never edited in place. */
export async function setAcceptancePolicy(ctx: AppContext, userId: string, input: Omit<MerchantAcceptancePolicy, 'version' | 'settlementMint'>) {
  const { db, env } = ctx
  const m = await getMerchantByUser(db, userId, env.SOLANA_CLUSTER)
  if (!m) throw new NomiError('NOT_FOUND', 'No merchant account')
  const cur = await getAcceptancePolicy(db, m.id)
  const next: MerchantAcceptancePolicy = { ...input, settlementMint: cur.settlementMint, version: cur.version + 1 }
  const issues = validateMerchantPolicy(next)
  if (issues.length) throw new NomiError('VALIDATION', 'Invalid acceptance policy', issues)
  await db.tx(async (t) => {
    await t.query('update merchant_acceptance_rules set is_current = false where merchant_id = $1 and is_current', [m.id])
    await t.query(
      `insert into merchant_acceptance_rules (merchant_id, accepted_mints, settlement_mint, minimum_liquidity, maximum_price_impact, maximum_slippage, min_invoice_usd, max_invoice_usd, policy_version)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [m.id, next.acceptedMints, next.settlementMint, next.minLiquidityUsd, next.maxPriceImpactBps, next.maxSlippageBps, next.minInvoiceUsd, next.maxInvoiceUsd, next.version],
    )
    await audit(t, userId, 'merchant', m.id, 'acceptance_policy_updated', { version: next.version })
  })
  return next
}

export async function merchantDashboard(db: Db, merchantId: string) {
  const [totals] = await db.query(
    `select coalesce(sum(settlement_amount), 0)::text as total_received, count(*)::int as payments_completed from payment_receipts where merchant_id = $1`,
    [merchantId],
  )
  const counts = await db.query<{ status: string; n: number }>(`select status, count(*)::int as n from invoices where merchant_id = $1 group by status`, [merchantId])
  const [failed] = await db.query(
    `select count(*)::int as n from payment_intents p join invoices i on i.id = p.invoice_id where i.merchant_id = $1 and p.status = 'FAILED'`,
    [merchantId],
  )
  const recent = await db.query(
    `select r.receipt_reference, r.settlement_amount::text, r.settlement_mint, r.customer_wallet, r.verified_at, t.signature, i.invoice_reference, i.amount::text as fiat_amount, i.fiat_currency
       from payment_receipts r join transactions t on t.id = r.transaction_id join invoices i on i.id = r.invoice_id
      where r.merchant_id = $1 order by r.verified_at desc limit 10`,
    [merchantId],
  )
  const byStatus = Object.fromEntries(counts.map((c) => [c.status, c.n]))
  return {
    totalReceived: totals.total_received as string,
    paymentsCompleted: totals.payments_completed as number,
    pendingInvoices: byStatus['OPEN'] ?? 0,
    expiredInvoices: byStatus['EXPIRED'] ?? 0,
    cancelledInvoices: byStatus['CANCELLED'] ?? 0,
    failedPayments: failed.n as number,
    recent,
  }
}
