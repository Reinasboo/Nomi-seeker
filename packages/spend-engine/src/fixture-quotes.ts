import type { SwapQuote } from '@nomi/shared'
import { minOutAfterSlippage, mulDivFloor } from '@nomi/shared'
import type { QuoteProvider, QuoteRequest } from '@nomi/jupiter'

export interface FixtureMarket {
  /** Settlement units per whole input token, as integer settlement base units (e.g. USDC micro-units). */
  rate: bigint
  inputDecimals: number
  /** Pool depth in settlement units; price impact grows linearly with size / depth. */
  depth: bigint
  feeBps: number
  noRoute?: boolean
}

/**
 * FIXTURE quote provider — deterministic simulated AMM used for unit tests and the reproducible optimizer
 * comparison. Labelled provider: 'fixture'. Never used to present a real payment.
 */
export class FixtureQuoteProvider implements QuoteProvider {
  readonly name = 'fixture'
  calls = 0
  private n = 0
  constructor(private readonly markets: Record<string, FixtureMarket>) {}
  async quoteExactIn(req: QuoteRequest): Promise<SwapQuote | null> {
    this.calls++
    const m = this.markets[req.inputMint]
    if (!m || m.noRoute) return null
    const gross = mulDivFloor(req.amount, m.rate, 10n ** BigInt(m.inputDecimals))
    const impactBps = m.depth > 0n ? Number(mulDivFloor(gross, 10_000n, m.depth)) : 10_000
    const afterImpact = mulDivFloor(gross, BigInt(Math.max(0, 10_000 - impactBps - m.feeBps)), 10_000n)
    return {
      inputMint: req.inputMint,
      outputMint: req.outputMint,
      inAmount: req.amount.toString(),
      outAmount: afterImpact.toString(),
      otherAmountThreshold: minOutAfterSlippage(afterImpact, req.slippageBps).toString(),
      slippageBps: req.slippageBps,
      priceImpactBps: impactBps,
      routeLabels: ['fixture-amm'],
      provider: 'fixture',
      quoteId: `fq_${++this.n}`,
      fetchedAt: new Date(0).toISOString(),
    }
  }
}
