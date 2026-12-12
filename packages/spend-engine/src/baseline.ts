import type { MarketObservation, WalletSnapshot } from '@nomi/shared'
import { amountForMicroUsd, applyBps, minBig, mulDivCeil, NATIVE_SOL_MINT, priceToMicroUsd, valueMicroUsd } from '@nomi/shared'
import type { QuoteProvider } from '@nomi/jupiter'
import { estimatedNetworkFeeLamports, type FeeModel, DEFAULT_FEE_MODEL } from './wallet-intelligence'
import type { PlanInvoice } from './optimizer'

export interface BaselineResult {
  ok: boolean
  inputMint: string | null
  inputAmount: bigint
  minOut: bigint
  priceImpactBps: number
  costMicroUsd: bigint
}

/**
 * Conventional "lowest-cost eligible single-asset" router used ONLY as the comparison baseline (build §16.5).
 * It knows wallet balances (minus network fee) and executable quotes, but not the user's spending policies,
 * reserves, liquidity thresholds or merchant acceptance lists — like a typical pay-with-any-token router.
 */
export async function baselineSingleAsset(
  invoice: PlanInvoice,
  wallet: WalletSnapshot,
  market: MarketObservation[],
  quotes: QuoteProvider,
  slippageBps: number,
  fee: FeeModel = DEFAULT_FEE_MODEL,
): Promise<BaselineResult> {
  const obs = new Map(market.map((m) => [m.mint, m]))
  const sp = obs.get(invoice.settlementMint)?.priceUsd
  const settlementPrice = sp ? priceToMicroUsd(sp) : null
  let best: BaselineResult | null = null
  for (const h of [...wallet.holdings].sort((a, b) => (a.mint < b.mint ? -1 : 1))) {
    if (h.frozen) continue
    let avail = BigInt(h.amount)
    if (h.mint === NATIVE_SOL_MINT) avail -= estimatedNetworkFeeLamports(fee)
    if (avail <= 0n) continue
    if (h.mint === invoice.settlementMint) {
      if (avail >= invoice.settlementAmount) {
        const r = { ok: true, inputMint: h.mint, inputAmount: invoice.settlementAmount, minOut: invoice.settlementAmount, priceImpactBps: 0, costMicroUsd: 0n }
        if (!best || r.costMicroUsd < best.costMicroUsd) best = r
      }
      continue
    }
    const p = obs.get(h.mint)?.priceUsd
    if (!p || !settlementPrice) continue
    const price = priceToMicroUsd(p)
    const targetUsd = valueMicroUsd(invoice.settlementAmount, invoice.settlementDecimals, settlementPrice)
    let amt = minBig(amountForMicroUsd(targetUsd + applyBps(targetUsd, 200), h.decimals, price), avail)
    let q = await quotes.quoteExactIn({ inputMint: h.mint, outputMint: invoice.settlementMint, amount: amt, slippageBps, taker: wallet.owner })
    if (!q) continue
    if (BigInt(q.otherAmountThreshold) < invoice.settlementAmount) continue
    // Trim to the amount actually needed.
    amt = minBig(mulDivCeil(invoice.settlementAmount, BigInt(q.inAmount), BigInt(q.otherAmountThreshold)) + 1n, avail)
    q = await quotes.quoteExactIn({ inputMint: h.mint, outputMint: invoice.settlementMint, amount: amt, slippageBps, taker: wallet.owner })
    if (!q || BigInt(q.otherAmountThreshold) < invoice.settlementAmount) continue
    const cost = valueMicroUsd(amt, h.decimals, price) - valueMicroUsd(BigInt(q.outAmount), invoice.settlementDecimals, settlementPrice)
    const r = { ok: true, inputMint: h.mint, inputAmount: amt, minOut: BigInt(q.otherAmountThreshold), priceImpactBps: q.priceImpactBps, costMicroUsd: cost }
    if (!best || r.costMicroUsd < best.costMicroUsd) best = r
  }
  return best ?? { ok: false, inputMint: null, inputAmount: 0n, minOut: 0n, priceImpactBps: 0, costMicroUsd: 0n }
}
