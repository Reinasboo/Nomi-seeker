import { NomiError } from '@nomi/shared'
import type { z } from 'zod'
import { BuildResponse, ExecuteResponse, OrderResponse } from './schemas'

export interface JupiterConfig {
  /** Default https://api.jup.ag/swap/v2 */
  baseUrl?: string
  apiKey?: string
  /** Requests/second budget (keyless 0.5, free key 1). */
  rps?: number
  timeoutMs?: number
  fetchImpl?: typeof fetch
}

export interface BuildParams {
  inputMint: string
  outputMint: string
  amount: bigint
  taker: string
  slippageBps: number
  maxAccounts?: number
  /** Deliver output to a specific token account (e.g. a merchant ATA). */
  destinationTokenAccount?: string
  wrapAndUnwrapSol?: boolean
  computeUnitPricePercentile?: 'medium' | 'high' | 'veryHigh'
}

export interface OrderParams {
  inputMint: string
  outputMint: string
  amount: bigint
  taker?: string
  receiver?: string
  slippageBps?: number
}

const MINT_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/

export interface JupiterUsage {
  requests: number
  failures: number
  rateLimited: number
  dedupHits: number
}

/**
 * Jupiter Swap API V2 client.
 *  - /build (GET): raw Metis-routed instructions for Nomi's own composed transaction.
 *  - /order (GET) + /execute (POST): Meta-Aggregator, Jupiter-assembled single-swap transaction.
 * /order transactions are never modified or merged (vision §8.3).
 */
export class JupiterClient {
  readonly baseUrl: string
  readonly usage: JupiterUsage = { requests: 0, failures: 0, rateLimited: 0, dedupHits: 0 }
  private readonly headers: Record<string, string>
  private readonly minIntervalMs: number
  private readonly timeoutMs: number
  private readonly fetchImpl: typeof fetch
  private nextSlot = 0
  private readonly inflight = new Map<string, Promise<unknown>>()

  constructor(cfg: JupiterConfig = {}) {
    this.baseUrl = (cfg.baseUrl ?? 'https://api.jup.ag/swap/v2').replace(/\/$/, '')
    this.headers = { accept: 'application/json' }
    if (cfg.apiKey) this.headers['x-api-key'] = cfg.apiKey
    const rps = cfg.rps ?? (cfg.apiKey ? 1 : 0.5)
    this.minIntervalMs = Math.ceil(1000 / rps)
    this.timeoutMs = cfg.timeoutMs ?? 10_000
    this.fetchImpl = cfg.fetchImpl ?? globalThis.fetch.bind(globalThis)
  }

  private async throttle() {
    const now = Date.now()
    const wait = Math.max(0, this.nextSlot - now)
    this.nextSlot = Math.max(now, this.nextSlot) + this.minIntervalMs
    if (wait > 0) await new Promise((r) => setTimeout(r, wait))
  }

  private async request<S extends z.ZodTypeAny>(method: 'GET' | 'POST', path: string, schema: S, body?: unknown): Promise<z.infer<S>> {
    const key = method === 'GET' ? path : ''
    if (key && this.inflight.has(key)) {
      this.usage.dedupHits++
      return (await this.inflight.get(key)) as z.infer<S>
    }
    const run = (async () => {
      for (let attempt = 0; ; attempt++) {
        await this.throttle()
        this.usage.requests++
        let res: Response
        try {
          res = await this.fetchImpl(`${this.baseUrl}${path}`, {
            method,
            headers: body ? { ...this.headers, 'content-type': 'application/json' } : this.headers,
            body: body ? JSON.stringify(body) : undefined,
            signal: AbortSignal.timeout(this.timeoutMs),
          })
        } catch (e) {
          // Never retry POST /execute blindly: the transaction may have landed.
          if (method === 'GET' && attempt < 2) continue
          this.usage.failures++
          throw new NomiError('PROVIDER_UNAVAILABLE', `Jupiter ${path.split('?')[0]} failed: ${(e as Error).message}`)
        }
        const text = await res.text()
        let json: unknown
        try {
          json = text ? JSON.parse(text) : {}
        } catch {
          this.usage.failures++
          throw new NomiError('PROVIDER_BAD_RESPONSE', `Jupiter returned non-JSON (HTTP ${res.status})`)
        }
        if (res.status === 429) {
          this.usage.rateLimited++
          if (method === 'GET' && attempt < 2) {
            await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)))
            continue
          }
          throw new NomiError('PROVIDER_RATE_LIMITED', 'Jupiter rate limited')
        }
        if (!res.ok) {
          this.usage.failures++
          const msg = (json as any)?.error ?? (json as any)?.errorMessage ?? `HTTP ${res.status}`
          const code = res.status === 400 || res.status === 404 ? 'VALIDATION' : 'PROVIDER_UNAVAILABLE'
          throw new NomiError(code, `Jupiter ${path.split('?')[0]}: ${msg}`, { status: res.status, body: json })
        }
        const parsed = schema.safeParse(json)
        if (!parsed.success) {
          this.usage.failures++
          throw new NomiError('PROVIDER_BAD_RESPONSE', `Jupiter ${path.split('?')[0]}: unexpected response shape`, parsed.error.issues.slice(0, 5))
        }
        return parsed.data
      }
    })()
    if (key) this.inflight.set(key, run)
    try {
      return await run
    } finally {
      if (key) this.inflight.delete(key)
    }
  }

  async build(p: BuildParams): Promise<BuildResponse> {
    for (const m of [p.inputMint, p.outputMint, p.taker]) assertAddr(m)
    if (p.destinationTokenAccount) assertAddr(p.destinationTokenAccount)
    assertAmount(p.amount)
    const q = new URLSearchParams({
      inputMint: p.inputMint,
      outputMint: p.outputMint,
      amount: p.amount.toString(),
      taker: p.taker,
      slippageBps: String(p.slippageBps),
    })
    if (p.maxAccounts) q.set('maxAccounts', String(p.maxAccounts))
    if (p.destinationTokenAccount) q.set('destinationTokenAccount', p.destinationTokenAccount)
    if (p.wrapAndUnwrapSol !== undefined) q.set('wrapAndUnwrapSol', String(p.wrapAndUnwrapSol))
    if (p.computeUnitPricePercentile) q.set('computeUnitPricePercentile', p.computeUnitPricePercentile)
    return this.request('GET', `/build?${q}`, BuildResponse)
  }

  async order(p: OrderParams): Promise<OrderResponse> {
    for (const m of [p.inputMint, p.outputMint]) assertAddr(m)
    if (p.taker) assertAddr(p.taker)
    if (p.receiver) assertAddr(p.receiver)
    assertAmount(p.amount)
    const q = new URLSearchParams({ inputMint: p.inputMint, outputMint: p.outputMint, amount: p.amount.toString() })
    if (p.taker) q.set('taker', p.taker)
    if (p.receiver) q.set('receiver', p.receiver)
    if (p.slippageBps !== undefined) q.set('slippageBps', String(p.slippageBps))
    return this.request('GET', `/order?${q}`, OrderResponse)
  }

  /** POST /execute for /order transactions only. Not retried automatically. */
  async execute(signedTransactionBase64: string, requestId: string): Promise<ExecuteResponse> {
    return this.request('POST', '/execute', ExecuteResponse, { signedTransaction: signedTransactionBase64, requestId })
  }
}

function assertAddr(a: string) {
  if (!MINT_RE.test(a)) throw new NomiError('VALIDATION', `Invalid Solana address: ${a}`)
}
function assertAmount(a: bigint) {
  if (typeof a !== 'bigint' || a <= 0n) throw new NomiError('VALIDATION', 'Swap amount must be a positive integer of base units')
}

/** Jupiter priceImpactPct is a ratio string ("0.0012" = 0.12%). Convert to non-negative bps, rounding up. */
export function priceImpactRatioToBps(v: string | number | null | undefined): number {
  if (v === null || v === undefined) return 0
  const n = Math.abs(Number(v))
  if (!Number.isFinite(n)) return 10_000
  return Math.min(10_000, Math.ceil(n * 10_000))
}
