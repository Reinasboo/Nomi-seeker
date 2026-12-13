import type { AssetDecision, Invoice, MarketObservation, MerchantAcceptancePolicy, PaymentPlan, PaymentReceipt, PaymentState, PlanFailure, SpendingProfile, TokenHolding } from '@nomi/shared'
import { API_URL } from './config'

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message)
  }
}

let token: string | null = null
export function setApiToken(t: string | null) {
  token = t
}

async function req<T>(method: string, path: string, body?: unknown, opts: { idempotencyKey?: string; timeoutMs?: number; signal?: AbortSignal } = {}): Promise<T> {
  const headers: Record<string, string> = { 'content-type': 'application/json' }
  if (token) headers.authorization = `Bearer ${token}`
  if (opts.idempotencyKey) headers['idempotency-key'] = opts.idempotencyKey
  // AbortController + setTimeout instead of AbortSignal.timeout (not guaranteed in Hermes).
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 30_000)
  if (opts.signal) opts.signal.addEventListener('abort', () => ctrl.abort())
  let res: Response
  let text: string
  try {
    res = await fetch(API_URL + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: ctrl.signal })
    text = await res.text()
  } catch (e) {
    throw new ApiError(0, 'NETWORK', ctrl.signal.aborted ? 'Nomi did not respond in time. Check your connection.' : `Cannot reach Nomi (${(e as Error).message}). Check your connection.`)
  } finally {
    clearTimeout(timer)
  }
  let json: any = null
  try {
    json = text ? JSON.parse(text) : null
  } catch {
    if (res.ok) throw new ApiError(res.status, 'BAD_RESPONSE', 'Nomi returned an unexpected response.')
  }
  if (!res.ok) throw new ApiError(res.status, json?.error?.code ?? 'HTTP_' + res.status, json?.error?.message ?? `Request failed (${res.status})`, json?.error?.details)
  return json as T
}

export interface ServerConfig {
  cluster: 'devnet' | 'mainnet-beta'
  swapsAvailable: boolean
  swapsUnavailableReason: string | null
  marketProvider: string
  attribution: { text: string }
  invoiceSigning: { algorithms: string[]; keyId: string } | null
  domain: string
}

export interface PublicIntent {
  id: string
  invoiceId: string
  customerWallet: string
  state: PaymentState
  planId: string | null
  failure: { code: string; message: string; details?: unknown } | null
  updatedAt: string
  terminal: boolean
}

export interface ValidatedTransaction {
  wireBase64: string
  expected: Record<string, unknown>
  validation: { instructionCount: number; programs: string[]; signers: string[]; settlementTransfer: { from: string; to: string; amount: string } | null; swaps: { inAmount: string; minimumOutput: string; slippageBps: number }[]; computeUnitLimit: number | null; computeUnitPriceMicroLamports: string | null; sizeBytes: number }
  simulation: { ok: boolean; unitsConsumed: number | null; merchantDelta: string }
  lastValidBlockHeight: string
  sizeBytes: number
  cluster: string
}

export interface MerchantRecord {
  id: string
  businessName: string
  businessDescription: string
  verifiedStatus: string
  webhookUrl: string | null
  wallet: { id: string; address: string; network: string; settlementMint: string; verifiedAt: string } | null
}

export interface Balance extends TokenHolding {
  total: string
  protected: string
  feeReserve: string
  maxSpendable: string
  unusableReason: string | null
}

export const api = {
  config: () => req<ServerConfig>('GET', '/config'),
  nonce: (address: string, purpose: 'login' | 'merchant_wallet') => req<{ nonce: string; message: string }>('POST', '/auth/nonce', { address, purpose }),
  verify: (address: string, message: string, signature: string) => req<{ token: string; userId: string; wallet: string }>('POST', '/auth/verify', { address, message, signature }),
  profile: () => req<{ user: { id: string; email: string | null }; wallet: string; merchant: MerchantRecord | null; roles: string[] }>('GET', '/profile'),

  balances: (address: string) => req<{ snapshot: { slot: string; fetchedAt: string }; balances: Balance[]; ignored: { mint: string; amount: string; reason: string }[]; profileVersion: number }>('GET', `/wallet/${address}/balances`),
  assets: (address: string) => req<{ assets: { holding: TokenHolding; decision: AssetDecision; market: MarketObservation | null }[]; attribution: string }>('GET', `/wallet/${address}/assets`),

  profiles: () => req<{ profiles: (SpendingProfile & { isActive: boolean })[] }>('GET', '/spending-profiles'),
  updateProfile: (id: string, patch: Partial<SpendingProfile>) => req<{ profile: SpendingProfile }>('PATCH', `/spending-profiles/${id}`, patch),

  publicInvoice: (reference: string) => req<{ invoice: Invoice; signatureVerification: { signed: boolean; result?: { valid: boolean; reason?: string } }; cluster: string }>('GET', `/public/invoices/${encodeURIComponent(reference)}`),
  createIntent: (invoiceReference: string) => req<{ intent: PublicIntent; invoice: Invoice }>('POST', '/payments/intent', { invoiceReference }),
  plan: (intentId: string, mode: 'AUTO' | 'SINGLE_ASSET' | 'CUSTOM' = 'AUTO', selectedMints?: string[]) =>
    req<{ intent: PublicIntent; plan: PaymentPlan | null; failure: PlanFailure | null; market: { provider: string; attribution: string } }>('POST', '/payments/plan', { intentId, mode, selectedMints }, { timeoutMs: 60_000 }),
  validate: (intentId: string) => req<{ intent: PublicIntent; plan: PaymentPlan; transaction: ValidatedTransaction }>('POST', '/payments/validate', { intentId }, { timeoutMs: 60_000 }),
  submit: (intentId: string, signedTransaction: string) => req<{ intent: PublicIntent; duplicate: boolean; signature: string | null }>('POST', '/payments/submit', { intentId, signedTransaction }, { idempotencyKey: `submit-${intentId}`, timeoutMs: 60_000 }),
  payment: (id: string) => req<{ intent: PublicIntent; invoice: Invoice; plan: PaymentPlan | null; transaction: { signature: string; status: string; slot: string | null } | null; failure: unknown }>('GET', `/payments/${id}`),
  paymentStatus: (id: string) => req<{ intent: PublicIntent; transaction: { signature: string; status: string } | null }>('GET', `/payments/${id}/status`),
  receipt: (id: string) => req<{ receipt: PaymentReceipt }>('GET', `/payments/${id}/receipt`),
  payments: () => req<{ payments: { id: string; state: PaymentState; created_at: string; invoice_reference: string; fiat_amount: string; fiat_currency: string; settlement_amount: string; merchant_name: string; signature: string | null; receipt_reference: string | null }[] }>('GET', '/payments'),

  createMerchant: (businessName: string, businessDescription: string, walletProof: { address: string; message: string; signature: string }) => req<{ merchant: MerchantRecord }>('POST', '/merchant', { businessName, businessDescription, walletProof }),
  merchant: () => req<{ merchant: MerchantRecord; acceptance: MerchantAcceptancePolicy }>('GET', '/merchant'),
  dashboard: () =>
    req<{ merchant: MerchantRecord; cluster: string; dashboard: { totalReceived: string; paymentsCompleted: number; pendingInvoices: number; expiredInvoices: number; cancelledInvoices: number; failedPayments: number; recent: { receipt_reference: string; settlement_amount: string; customer_wallet: string; verified_at: string; signature: string; invoice_reference: string; fiat_amount: string; fiat_currency: string }[] } }>(
      'GET',
      '/merchant/dashboard',
    ),
  updateMerchant: (patch: { businessName?: string; businessDescription?: string; webhookUrl?: string | null; newWalletProof?: { address: string; message: string; signature: string } }) => req<{ merchant: MerchantRecord; webhookSecret: string | null }>('PATCH', '/merchant/settings', patch),
  setAcceptance: (p: Omit<MerchantAcceptancePolicy, 'version' | 'settlementMint'>) => req<{ acceptance: MerchantAcceptancePolicy }>('POST', '/merchant/acceptance-rules', p),
  createInvoice: (p: { amount: string; currency: 'USD' | 'EUR' | 'GBP'; description?: string; reference?: string; expiresInMinutes?: number }, idempotencyKey: string) =>
    req<{ invoice: Invoice; paymentUrl: string; qrPayload: string }>('POST', '/invoices', p, { idempotencyKey }),
  invoices: (status?: string) => req<{ invoices: Invoice[] }>('GET', `/invoices${status ? `?status=${status}` : ''}`),
  invoice: (id: string) => req<{ invoice: Invoice; payments: { id: string; status: PaymentState; customer_wallet: string; updated_at: string; signature: string | null }[]; paymentUrl: string; qrPayload: string }>('GET', `/invoices/${id}`),
  cancelInvoice: (id: string) => req<{ invoice: Invoice }>('POST', `/invoices/${id}/cancel`, {}),
  notifications: () => req<{ notifications: { id: string; kind: string; payload: any; created_at: string }[] }>('GET', '/merchant/notifications'),
}
