import { signInvoice, verifyInvoice, type SignedInvoiceFields } from '@nomi/invoice-signing'
import type { Invoice } from '@nomi/shared'
import { invoiceReference, NomiError, toBaseUnitsRounded } from '@nomi/shared'
import type { AppContext } from '../context'
import type { Db } from '../db'
import { audit } from './audit'
import { getAcceptancePolicy, getMerchantByUser } from './merchants'

const FIAT_RE = /^\d{1,9}(\.\d{1,2})?$/

export interface CreateInvoiceInput {
  amount: string
  currency: 'USD' | 'EUR' | 'GBP'
  description?: string
  reference?: string
  expiresInMinutes?: number
}

/**
 * Server-side invoice creation (vision §7.3). The settlement target is computed here from a recorded reference
 * rate and fixed for the invoice's validity period. The record is bound to the merchant's verified wallet and,
 * when a key is configured, hybrid-signed (Ed25519 + ML-DSA-65).
 */
export async function createInvoice(ctx: AppContext, userId: string, input: CreateInvoiceInput): Promise<Invoice> {
  const { db, env } = ctx
  const m = await getMerchantByUser(db, userId, env.SOLANA_CLUSTER)
  if (!m) throw new NomiError('NOT_FOUND', 'Create a merchant account first')
  if (!m.wallet) throw new NomiError('CONFLICT', 'Merchant has no verified settlement wallet on this cluster')
  if (!FIAT_RE.test(input.amount) || Number(input.amount) <= 0) throw new NomiError('VALIDATION', 'Amount must be a positive number with at most 2 decimals')
  if (!['USD', 'EUR', 'GBP'].includes(input.currency)) throw new NomiError('VALIDATION', 'Unsupported currency')
  const description = (input.description ?? '').slice(0, 280)
  const merchantRef = input.reference?.slice(0, 64) ?? null
  const minutes = input.expiresInMinutes ?? env.INVOICE_DEFAULT_EXPIRY_MINUTES
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440) throw new NomiError('VALIDATION', 'Expiry must be 1–1440 minutes')

  const policy = await getAcceptancePolicy(db, m.id)
  const decimals = 6
  const { rate, source, timestamp } = await ctx.fiat.usdcRate(input.currency)
  // settlement = fiat / (fiat per USDC), rounded UP so the merchant never receives less than the fiat amount.
  const settlement = divideToBaseUnits(input.amount, rate, decimals)
  if (settlement <= 0n) throw new NomiError('VALIDATION', 'Invoice amount too small')
  if (input.currency === 'USD') {
    if (policy.minInvoiceUsd && Number(input.amount) < Number(policy.minInvoiceUsd)) throw new NomiError('VALIDATION', `Minimum invoice is $${policy.minInvoiceUsd}`)
    if (policy.maxInvoiceUsd && Number(input.amount) > Number(policy.maxInvoiceUsd)) throw new NomiError('VALIDATION', `Maximum invoice is $${policy.maxInvoiceUsd}`)
  }

  const now = new Date(ctx.now())
  const expiresAt = new Date(now.getTime() + minutes * 60_000)
  const reference = invoiceReference()
  const id = await db.tx(async (t) => {
  const [row] = await t.query(
    `insert into invoices (merchant_id, merchant_wallet_id, invoice_reference, network, amount, fiat_currency, settlement_amount, settlement_mint, settlement_decimals,
       exchange_rate, exchange_rate_source, exchange_rate_timestamp, description, merchant_reference, expires_at, created_at)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) returning *`,
    [m.id, m.wallet!.id, reference, env.SOLANA_CLUSTER, input.amount, input.currency, settlement, policy.settlementMint, decimals, rate, source, timestamp, description, merchantRef, expiresAt, now],
  )
  let envelope = null
  if (ctx.signingKey) {
    envelope = signInvoice(signedFields(row, m.wallet!.address), ctx.signingKey, { now })
    await t.query('update invoices set signature_envelope = $2 where id = $1', [row.id, envelope])
  }
  await audit(t, userId, 'invoice', row.id, 'created', { reference, settlement: settlement.toString(), rate, source, signed: !!envelope })
  return row.id as string
  })
  return (await getInvoice(db, id, env.SOLANA_CLUSTER))!
}

function divideToBaseUnits(fiat: string, ratePerUnit: string, decimals: number): bigint {
  // fiat / rate with 18-digit fixed point, ceil to settlement base units.
  const S = 18
  const f = toBaseUnitsRounded(fiat, S)
  const r = toBaseUnitsRounded(ratePerUnit, S)
  if (r <= 0n) throw new NomiError('PROVIDER_BAD_RESPONSE', 'Invalid exchange rate')
  const num = f * 10n ** BigInt(decimals)
  return num % r === 0n ? num / r : num / r + 1n
}

export function signedFields(row: any, merchantDestination: string): SignedInvoiceFields {
  return {
    invoiceId: row.id,
    merchantId: row.merchant_id,
    merchantDestination,
    cluster: row.network,
    settlementMint: row.settlement_mint,
    settlementAmount: String(row.settlement_amount),
    fiatAmount: String(row.amount),
    currency: row.fiat_currency,
    expiresAt: new Date(row.expires_at).toISOString(),
    invoiceVersion: row.invoice_version,
  }
}

export async function getInvoice(db: Db, id: string, cluster: string): Promise<Invoice | null> {
  const rows = await db.query(invoiceSelect + ' where i.id = $1', [id])
  return rows[0] ? toInvoice(rows[0], cluster) : null
}

export async function getInvoiceByReference(db: Db, reference: string, cluster: string): Promise<Invoice | null> {
  if (!/^NOMI-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/.test(reference)) return null
  const rows = await db.query(invoiceSelect + ' where i.invoice_reference = $1', [reference])
  return rows[0] ? toInvoice(rows[0], cluster) : null
}

const invoiceSelect = `select i.*, m.business_name, m.verified_status, w.wallet_address
  from invoices i join merchants m on m.id = i.merchant_id join merchant_wallets w on w.id = i.merchant_wallet_id`

function toInvoice(r: any, cluster: string): Invoice {
  const expired = r.status === 'OPEN' && new Date(r.expires_at).getTime() <= Date.now()
  if (r.network !== cluster) throw new NomiError('CONFLICT', `Invoice belongs to ${r.network}, this server runs ${cluster}`)
  return {
    id: r.id,
    reference: r.invoice_reference,
    version: r.invoice_version,
    merchantId: r.merchant_id,
    merchantName: r.business_name,
    merchantVerified: r.verified_status === 'wallet_verified' || r.verified_status === 'business_verified',
    merchantWallet: r.wallet_address,
    cluster: r.network,
    fiatAmount: String(r.amount),
    fiatCurrency: r.fiat_currency,
    settlementMint: r.settlement_mint,
    settlementAmount: String(r.settlement_amount),
    settlementDecimals: r.settlement_decimals,
    exchangeRate: trimDecimal(String(r.exchange_rate)),
    exchangeRateSource: r.exchange_rate_source,
    exchangeRateTimestamp: new Date(r.exchange_rate_timestamp).toISOString(),
    description: r.description,
    status: expired ? 'EXPIRED' : r.status,
    expiresAt: new Date(r.expires_at).toISOString(),
    createdAt: new Date(r.created_at).toISOString(),
    signature: typeof r.signature_envelope === 'string' ? JSON.parse(r.signature_envelope) : (r.signature_envelope ?? null),
  }
}

/** Verify an invoice's hybrid signature against published keys. */
export function verifyInvoiceRecord(ctx: AppContext, inv: Invoice) {
  if (!inv.signature) return { signed: false as const }
  const fields: SignedInvoiceFields = {
    invoiceId: inv.id,
    merchantId: inv.merchantId,
    merchantDestination: inv.merchantWallet,
    cluster: inv.cluster,
    settlementMint: inv.settlementMint,
    settlementAmount: inv.settlementAmount,
    fiatAmount: inv.fiatAmount,
    currency: inv.fiatCurrency,
    expiresAt: inv.expiresAt,
    invoiceVersion: inv.version,
  }
  return { signed: true as const, result: verifyInvoice(fields, inv.signature, ctx.publicKeys, new Date(inv.createdAt)) }
}

export async function listInvoices(db: Db, merchantId: string, cluster: string, opts: { status?: string; limit: number; before?: string }) {
  const params: unknown[] = [merchantId]
  let where = 'where i.merchant_id = $1'
  if (opts.status) {
    params.push(opts.status)
    where += ` and i.status = $${params.length}`
  }
  if (opts.before) {
    params.push(new Date(opts.before))
    where += ` and i.created_at < $${params.length}`
  }
  params.push(Math.min(Math.max(opts.limit, 1), 100))
  const rows = await db.query(`${invoiceSelect} ${where} order by i.created_at desc limit $${params.length}`, params)
  return rows.map((r) => toInvoice(r, cluster))
}

export async function cancelInvoice(ctx: AppContext, userId: string, id: string) {
  const { db, env } = ctx
  const m = await getMerchantByUser(db, userId, env.SOLANA_CLUSTER)
  if (!m) throw new NomiError('NOT_FOUND', 'No merchant account')
  return db.tx(async (t) => {
    // Same lock as payment submission, so a cancel can never race a broadcast.
    await t.query('select id from invoices where id = $1 and merchant_id = $2 for update', [id, m.id])
    const inflight = await t.query(`select 1 from payment_intents where invoice_id = $1 and status in ('SUBMITTED','CONFIRMING','RECONCILIATION_REQUIRED','SETTLED')`, [id])
    if (inflight.length) throw new NomiError('CONFLICT', 'A payment for this invoice is already in progress or settled')
    const r = await t.query("update invoices set status = 'CANCELLED' where id = $1 and merchant_id = $2 and status = 'OPEN' returning id", [id, m.id])
    if (!r.length) throw new NomiError('INVOICE_NOT_OPEN', 'Only open invoices can be cancelled')
    await t.query(`update payment_intents set status = 'CANCELLED', updated_at = now() where invoice_id = $1 and status not in ('SETTLED','CANCELLED','REJECTED','FAILED','QUOTE_EXPIRED','SUBMITTED','CONFIRMING','RECONCILIATION_REQUIRED')`, [id])
    await audit(t, userId, 'invoice', id, 'cancelled')
    return (await getInvoice(t, id, env.SOLANA_CLUSTER))!
  })
}

/** Mark OPEN invoices past expiry as EXPIRED (run by the worker). */
export async function expireInvoices(db: Db) {
  const r = await db.query("update invoices set status = 'EXPIRED' where status = 'OPEN' and expires_at <= now() returning id")
  return r.length
}

function trimDecimal(s: string): string {
  return s.includes('.') ? s.replace(/0+$/, '').replace(/\.$/, '') : s
}
