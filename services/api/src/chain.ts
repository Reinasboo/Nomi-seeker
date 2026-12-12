import type { JupiterQuoteProvider, QuoteProvider, QuoteRequest } from '@nomi/jupiter'
import type { Cluster, PaymentPlan, SwapQuote } from '@nomi/shared'
import {
  buildPaymentTransaction,
  getChainStatus,
  readMint,
  readWallet,
  submitSignedTransaction,
  verifySettlement,
  type BuildPaymentInput,
  type BuiltPayment,
  type ChainStatus,
  type SettlementExpectation,
  type SettlementVerdict,
  type SolanaRpc,
  type WalletReadResult,
} from '@nomi/solana'

/** Everything the API needs from Solana. The real gateway talks to RPC + Jupiter; tests inject a labelled fake. */
export interface ChainGateway {
  readonly cluster: Cluster
  readonly name: string
  readWallet(owner: string): Promise<WalletReadResult>
  readMint(mint: string): Promise<{ decimals: number; tokenProgram: string }>
  buildPayment(input: BuildPaymentInput): Promise<BuiltPayment>
  submit(signedWireBase64: string): Promise<string>
  status(signature: string, lastValidBlockHeight: bigint): Promise<ChainStatus>
  verify(exp: SettlementExpectation): Promise<SettlementVerdict>
}

export class SolanaGateway implements ChainGateway {
  readonly name = 'solana-rpc'
  constructor(
    readonly cluster: Cluster,
    private readonly rpc: SolanaRpc,
    private readonly jupiter: JupiterQuoteProvider | null,
  ) {}
  readWallet(owner: string) {
    return readWallet(this.rpc, owner, this.cluster)
  }
  readMint(mint: string) {
    return readMint(this.rpc, mint)
  }
  async buildPayment(input: BuildPaymentInput) {
    const hasSwap = input.plan.contributions.some((c) => c.route === 'swap')
    if (hasSwap && !this.jupiter) throw new Error('Swaps are unavailable on this cluster')
    return buildPaymentTransaction(this.rpc, this.jupiter as JupiterQuoteProvider, input)
  }
  submit(signed: string) {
    return submitSignedTransaction(this.rpc, signed)
  }
  status(sig: string, lvbh: bigint) {
    return getChainStatus(this.rpc, sig, lvbh)
  }
  verify(exp: SettlementExpectation) {
    return verifySettlement(this.rpc, exp)
  }
}

/**
 * Jupiter routes exist only on mainnet. On devnet Nomi must not request mainnet routes for devnet mints, so swap
 * quotes return "no route" and the engine explains it; direct settlement-asset payments still work.
 */
export class UnavailableSwapProvider implements QuoteProvider {
  readonly name = 'unavailable'
  constructor(readonly reason: string) {}
  async quoteExactIn(_req: QuoteRequest): Promise<SwapQuote | null> {
    return null
  }
}

export function planNeedsSwaps(plan: PaymentPlan): boolean {
  return plan.contributions.some((c) => c.route === 'swap')
}
