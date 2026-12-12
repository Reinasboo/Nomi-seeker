/**
 * API test harness. Real: Hono app, PGlite (Postgres), auth signatures, invoice signing, transaction composition
 * and validation, state machine. FAKE (clearly labelled): chain RPC responses (balances, submission, status,
 * settlement verdicts) and market data / quotes — so failure paths can be driven deterministically.
 */
import { ed25519 } from '@noble/curves/ed25519.js'
import { FixtureMarketProvider } from '@nomi/coingecko'
import { generateKeyPair, publicRecord } from '@nomi/invoice-signing'
import type { MarketObservation, TokenHolding } from '@nomi/shared'
import { NATIVE_SOL_MINT, TOKEN_PROGRAM_ID, usdcMint } from '@nomi/shared'
import { composePaymentTransaction, type BuildPaymentInput, type BuiltPayment, type ChainStatus, type SettlementExpectation, type SettlementVerdict } from '@nomi/solana'
import { FixtureQuoteProvider } from '@nomi/spend-engine'
import { validatePaymentTransaction } from '@nomi/transaction-validator'
import { getBase58Decoder, getBase64Decoder, getBase64Encoder, getTransactionDecoder, getTransactionEncoder } from '@solana/kit'
import { createApp } from '../src/app'
import type { ChainGateway } from '../src/chain'
import { Metrics, type AppContext } from '../src/context'
import { createPgliteDb, migrate } from '../src/db'
import { loadEnv } from '../src/env'

export const USDC = usdcMint('devnet')

export interface TestWallet {
  address: string
  secret: Uint8Array
  sign(msg: Uint8Array): Uint8Array
}

export function wallet(seedByte: number): TestWallet {
  const secret = new Uint8Array(32).fill(seedByte)
  const pub = ed25519.getPublicKey(secret)
  return { address: getBase58Decoder().decode(pub), secret, sign: (m) => ed25519.sign(m, secret) }
}

/** FAKE chain gateway with scriptable outcomes. Transaction bytes are composed and validated for real. */
export class FakeChain implements ChainGateway {
  readonly name = 'fake-chain (test)'
  readonly cluster = 'devnet' as const
  balances = new Map<string, TokenHolding[]>()
  submitBehavior: 'ok' | 'timeout' | 'preflight' = 'ok'
  statusQueue: ChainStatus[] = []
  defaultStatus: ChainStatus = { state: 'CONFIRMED', err: null, slot: '1000' }
  verdict: ((e: SettlementExpectation) => SettlementVerdict) | null = null
  submitted: string[] = []
  async readWallet(owner: string) {
    return { snapshot: { owner, cluster: 'devnet' as const, slot: '1', fetchedAt: new Date().toISOString(), holdings: this.balances.get(owner) ?? [] }, ignored: [] }
  }
  async readMint(_mint: string) {
    return { decimals: 6, tokenProgram: TOKEN_PROGRAM_ID }
  }
  async buildPayment(input: BuildPaymentInput): Promise<BuiltPayment> {
    const composed = await composePaymentTransaction({
      customer: input.plan.walletAddress,
      merchantOwner: input.merchantOwner,
      settlementMint: input.plan.settlementMint,
      settlementTokenProgram: input.settlementTokenProgram,
      settlementDecimals: input.settlementDecimals,
      settlementAmount: BigInt(input.plan.requiredSettlementAmount),
      memo: input.memo,
      swaps: [],
      blockhash: { blockhash: '4sGjMW1sUnHzSxGspuhpqLDx6wiyjNtZAMdL4VZHirAn', lastValidBlockHeight: 5000n },
      computeUnitLimit: 200_000,
      computeUnitPriceMicroLamports: 1000n,
    })
    const expected = {
      customer: input.plan.walletAddress,
      merchantOwner: input.merchantOwner,
      settlementMint: input.plan.settlementMint,
      settlementTokenProgram: input.settlementTokenProgram,
      settlementDecimals: input.settlementDecimals,
      settlementAmount: BigInt(input.plan.requiredSettlementAmount),
      memo: input.memo,
      swaps: [],
      maxSolWrapLamports: 0n,
      maxComputeUnitPriceMicroLamports: input.maxComputeUnitPriceMicroLamports ?? 2_000_000n,
      maxComputeUnits: 1_400_000,
      addressesByLookupTable: {},
    }
    const validation = await validatePaymentTransaction(composed.wireBase64, expected)
    if (!validation.ok) throw new Error('validation failed: ' + JSON.stringify(validation.issues))
    return {
      wireBase64: composed.wireBase64,
      expected,
      validation,
      simulation: { ok: true, err: null, unitsConsumed: 50_000, logs: ['FAKE SIMULATION (test)'], tokenAmountsAfter: {}, lamportsAfter: {}, errorCategory: null },
      lastValidBlockHeight: '5000',
      sizeBytes: composed.sizeBytes,
      merchantSettlementAta: '',
      customerSettlementAta: '',
      simulatedMerchantDelta: input.plan.requiredSettlementAmount,
    }
  }
  async submit(signed: string) {
    this.submitted.push(signed)
    if (this.submitBehavior === 'timeout') throw new Error('fetch failed: request timed out')
    if (this.submitBehavior === 'preflight') throw new Error('Transaction simulation failed: insufficient funds')
    return 'sig'
  }
  async status(_sig: string, _lvbh: bigint): Promise<ChainStatus> {
    return this.statusQueue.shift() ?? this.defaultStatus
  }
  async verify(e: SettlementExpectation): Promise<SettlementVerdict> {
    if (this.verdict) return this.verdict(e)
    return { status: 'SETTLED', slot: '1000', merchantReceived: e.settlementAmount, customerDeltas: {}, blockTime: null }
  }
}

export function fixtureMarket(): FixtureMarketProvider {
  const now = () => Date.now()
  const data: Record<string, Partial<MarketObservation>> = {
    [NATIVE_SOL_MINT]: { priceUsd: '100', liquidityUsd: '500000000', coingeckoId: 'solana', symbol: 'SOL' },
    [USDC]: { priceUsd: '1', liquidityUsd: '300000000', coingeckoId: 'usd-coin', symbol: 'USDC' },
  }
  return new FixtureMarketProvider(data, now)
}

export async function makeTestApp() {
  const env = loadEnv({ NODE_ENV: 'test', SOLANA_CLUSTER: 'devnet', MARKET_DATA_PROVIDER: 'fixture', PUBLIC_APP_URL: 'https://nomi.test', CONFIRM_WAIT_MS: '300' })
  const db = await createPgliteDb()
  await migrate(db)
  const chain = new FakeChain()
  const key = generateKeyPair('test-k1', new Uint8Array(32).fill(3), new Date(Date.now() - 86_400_000))
  let clock = 0
  const ctx: AppContext = {
    env,
    db,
    chain,
    market: fixtureMarket(),
    quotes: new FixtureQuoteProvider({}),
    fiat: { usdcRate: async (c) => (c === 'USD' ? { rate: '1', source: 'test par', timestamp: new Date().toISOString() } : { rate: '0.92', source: 'test fixture', timestamp: new Date().toISOString() }) },
    coingecko: null,
    signingKey: key,
    publicKeys: [publicRecord(key)],
    sessionSecret: 'test-secret-test-secret-test-secret-0123456789',
    domain: 'nomi.test',
    now: () => Date.now() + clock,
    metrics: new Metrics(),
  }
  const app = createApp(ctx)
  const call = async (method: string, path: string, body?: unknown, token?: string, headers: Record<string, string> = {}) => {
    const res = await app.request(path, {
      method,
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const text = await res.text()
    return { status: res.status, body: text ? JSON.parse(text) : null }
  }
  const login = async (w: TestWallet) => {
    const n = await call('POST', '/auth/nonce', { address: w.address })
    const sig = w.sign(new TextEncoder().encode(n.body.message))
    const v = await call('POST', '/auth/verify', { address: w.address, message: n.body.message, signature: getBase58Decoder().decode(sig) })
    if (v.status !== 200) throw new Error('login failed ' + JSON.stringify(v.body))
    return v.body.token as string
  }
  const walletProof = async (w: TestWallet) => {
    const n = await call('POST', '/auth/nonce', { address: w.address, purpose: 'merchant_wallet' })
    return { address: w.address, message: n.body.message, signature: getBase58Decoder().decode(w.sign(new TextEncoder().encode(n.body.message))) }
  }
  return { ctx, app, db, chain, call, login, walletProof, advance: (ms: number) => (clock += ms) }
}

/** Sign an approved unsigned wire transaction with a test wallet (as MWA would). */
export function signWire(wireBase64: string, w: TestWallet, slot: string = w.address): string {
  const tx = getTransactionDecoder().decode(getBase64Encoder().encode(wireBase64))
  const sig = w.sign(new Uint8Array(tx.messageBytes))
  const signed = { ...tx, signatures: { ...tx.signatures, [slot]: sig } }
  return getBase64Decoder().decode(getTransactionEncoder().encode(signed as any))
}

export function holding(mint: string, amount: bigint, decimals: number, owner: string): TokenHolding {
  return { mint, account: mint === NATIVE_SOL_MINT ? owner : `${mint.slice(0, 20)}${owner.slice(0, 12)}`, tokenProgram: TOKEN_PROGRAM_ID, decimals, amount: amount.toString(), isNative: mint === NATIVE_SOL_MINT, frozen: false }
}
