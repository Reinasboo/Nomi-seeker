import type { SwapQuote } from '@nomi/shared'
import { NomiError, randomId } from '@nomi/shared'
import { JupiterClient, priceImpactRatioToBps, type BuildParams } from './client'
import type { BuildResponse } from './schemas'

export interface QuoteRequest {
  inputMint: string
  outputMint: string
  amount: bigint
  slippageBps: number
  taker: string
  /** Limit route accounts so several swaps fit in one transaction. */
  maxAccounts?: number
}

/** Abstract executable-quote source used by the spend engine (deterministic tests inject fixtures). */
export interface QuoteProvider {
  readonly name: string
  quoteExactIn(req: QuoteRequest): Promise<SwapQuote | null>
}

/**
 * Executable quotes from Jupiter /build. Using /build for quoting keeps the quote and the instructions we
 * later compose on the same (Metis) router, so the plan matches what is actually signed.
 * Quotes are cached for a short TTL keyed by exact params; expired quotes are never reused.
 */
export class JupiterQuoteProvider implements QuoteProvider {
  readonly name = 'jupiter-build'
  private readonly cache = new Map<string, { at: number; quote: SwapQuote; build: BuildResponse }>()
  constructor(
    readonly client: JupiterClient,
    private readonly ttlMs = 15_000,
    private readonly now: () => number = Date.now,
  ) {}

  async quoteExactIn(req: QuoteRequest): Promise<SwapQuote | null> {
    const r = await this.buildFor(req)
    return r?.quote ?? null
  }

  /** Returns the quote together with the raw /build instructions. */
  async buildFor(req: QuoteRequest, extra: Partial<BuildParams> = {}): Promise<{ quote: SwapQuote; build: BuildResponse } | null> {
    const key = JSON.stringify([req.inputMint, req.outputMint, req.amount.toString(), req.slippageBps, req.taker, req.maxAccounts ?? null, extra])
    const hit = this.cache.get(key)
    if (hit && this.now() - hit.at < this.ttlMs) return { quote: hit.quote, build: hit.build }
    let build: BuildResponse
    try {
      build = await this.client.build({ ...req, ...(req.maxAccounts ? { maxAccounts: req.maxAccounts } : {}), ...extra })
    } catch (e) {
      // "No route" style 400s are a normal outcome (asset not executable), not an exception.
      if (e instanceof NomiError && e.code === 'VALIDATION') return null
      throw e
    }
    if (build.inputMint !== req.inputMint || build.outputMint !== req.outputMint || build.inAmount !== req.amount.toString()) {
      throw new NomiError('PROVIDER_BAD_RESPONSE', 'Jupiter /build returned a quote for different parameters than requested')
    }
    const quote: SwapQuote = {
      inputMint: build.inputMint,
      outputMint: build.outputMint,
      inAmount: build.inAmount,
      outAmount: build.outAmount,
      otherAmountThreshold: enforcedMinimumOutput(build).toString(),
      slippageBps: build.slippageBps,
      priceImpactBps: priceImpactRatioToBps(build.priceImpactPct),
      routeLabels: build.routePlan.map((r) => r.swapInfo.label ?? r.swapInfo.ammKey),
      provider: 'jupiter-build',
      quoteId: randomId('q'),
      fetchedAt: new Date(this.now()).toISOString(),
    }
    this.cache.set(key, { at: this.now(), quote, build })
    if (this.cache.size > 500) this.cache.delete(this.cache.keys().next().value!)
    return { quote, build }
  }
}

/**
 * The minimum output the Jupiter program enforces on-chain is floor(quotedOut * (10000 - slippageBps) / 10000).
 * Jupiter's reported otherAmountThreshold can be 1 unit higher (observed live 2026-12-12), so plans use the
 * lower of the two: the guarantee Nomi shows must be the one the chain actually enforces.
 */
export function enforcedMinimumOutput(b: { outAmount: string; otherAmountThreshold: string; slippageBps: number }): bigint {
  const onChain = (BigInt(b.outAmount) * BigInt(10_000 - b.slippageBps)) / 10_000n
  const reported = BigInt(b.otherAmountThreshold)
  return onChain < reported ? onChain : reported
}
