import { enforcedMinimumOutput, type BuildResponse, type JupiterQuoteProvider } from '@nomi/jupiter'
import type { PaymentPlan } from '@nomi/shared'
import { NATIVE_SOL_MINT, NomiError } from '@nomi/shared'
import { validatePaymentTransaction, type ExpectedPayment, type ValidationResult } from '@nomi/transaction-validator'
import { composePaymentTransaction, jupiterSuggestedCuPrice, MAX_COMPUTE_UNITS } from './compose'
import { readTokenAmounts, simulatePayment, type SimulationResult } from './execution'
import type { SolanaRpc } from './rpc'
import { associatedTokenAddress } from './wallet-reader'

export interface BuildPaymentInput {
  plan: PaymentPlan
  merchantOwner: string
  settlementTokenProgram: string
  settlementDecimals: number
  memo: string
  slippageBps: number
  /** Token programs per input mint (from the wallet snapshot). */
  inputTokenPrograms: Record<string, string>
  maxComputeUnitPriceMicroLamports?: bigint
  defaultComputeUnitPriceMicroLamports?: bigint
}

export interface BuiltPayment {
  wireBase64: string
  expected: ExpectedPayment
  validation: ValidationResult
  simulation: SimulationResult
  lastValidBlockHeight: string
  sizeBytes: number
  merchantSettlementAta: string
  customerSettlementAta: string
  simulatedMerchantDelta: string
}

/**
 * Plan → executable, validated, simulated transaction. Refuses (throws) rather than degrading:
 *  - Jupiter now guarantees less than the approved minimum → QUOTE_EXPIRED (re-plan)
 *  - transaction does not fit → VALIDATION (caller may re-plan with fewer swaps)
 *  - validator finds anything unexpected → TRANSACTION_REJECTED
 *  - simulation fails or merchant would not receive exactly the invoice amount → SIMULATION_FAILED
 */
export async function buildPaymentTransaction(rpc: SolanaRpc, jupiter: JupiterQuoteProvider, input: BuildPaymentInput): Promise<BuiltPayment> {
  const { plan } = input
  const swaps = plan.contributions.filter((c) => c.route === 'swap')
  const builds: BuildResponse[] = []
  for (const c of swaps) {
    const r = await jupiter.buildFor({
      inputMint: c.inputMint,
      outputMint: plan.settlementMint,
      amount: BigInt(c.inputAmount),
      slippageBps: input.slippageBps,
      taker: plan.walletAddress,
      ...(c.maxAccounts ? { maxAccounts: c.maxAccounts } : {}),
    })
    if (!r) throw new NomiError('QUOTE_EXPIRED', `No executable route for ${c.symbol ?? c.inputMint} any more; re-plan required`)
    if (enforcedMinimumOutput(r.build) < BigInt(c.minimumOutput)) {
      throw new NomiError('QUOTE_EXPIRED', `Executable minimum output for ${c.symbol ?? c.inputMint} fell below the approved plan; re-plan required`, {
        approved: c.minimumOutput,
        now: r.build.otherAmountThreshold,
      })
    }
    builds.push(r.build)
  }

  const cap = input.maxComputeUnitPriceMicroLamports ?? 2_000_000n
  const suggested = jupiterSuggestedCuPrice(builds) ?? input.defaultComputeUnitPriceMicroLamports ?? 50_000n
  const cuPrice = suggested > cap ? cap : suggested
  const { value: bh } = await rpc.getLatestBlockhash({ commitment: 'confirmed' }).send()
  const blockhash = { blockhash: String(bh.blockhash), lastValidBlockHeight: BigInt(bh.lastValidBlockHeight) }
  const T = BigInt(plan.requiredSettlementAmount)
  const base = {
    customer: plan.walletAddress,
    merchantOwner: input.merchantOwner,
    settlementMint: plan.settlementMint,
    settlementTokenProgram: input.settlementTokenProgram,
    settlementDecimals: input.settlementDecimals,
    settlementAmount: T,
    memo: input.memo,
    swaps: builds,
    blockhash,
    computeUnitPriceMicroLamports: cuPrice,
  }

  const customerSettlementAta = await associatedTokenAddress(plan.walletAddress, plan.settlementMint, input.settlementTokenProgram)
  const merchantSettlementAta = await associatedTokenAddress(input.merchantOwner, plan.settlementMint, input.settlementTokenProgram)
  const inputAtas: Record<string, string> = {}
  for (const c of plan.contributions) {
    if (c.inputMint === NATIVE_SOL_MINT || c.inputMint === plan.settlementMint) continue
    inputAtas[c.inputMint] = await associatedTokenAddress(plan.walletAddress, c.inputMint, input.inputTokenPrograms[c.inputMint] ?? input.settlementTokenProgram)
  }
  const watchTokens = [merchantSettlementAta, customerSettlementAta, ...Object.values(inputAtas)]

  // 1st pass at max CU to measure consumption, then right-size the limit.
  const probe = await composePaymentTransaction({ ...base, computeUnitLimit: MAX_COMPUTE_UNITS })
  const sim1 = await simulatePayment(rpc, probe.wireBase64, watchTokens, [plan.walletAddress])
  if (!sim1.ok) throw new NomiError('SIMULATION_FAILED', `Simulation failed (${sim1.errorCategory})`, { err: safe(sim1.err), logs: sim1.logs.slice(-12) })
  const units = Math.min(MAX_COMPUTE_UNITS, Math.ceil((sim1.unitsConsumed ?? 400_000) * 1.2) + 10_000)
  const composed = await composePaymentTransaction({ ...base, computeUnitLimit: units })

  const solContribution = plan.contributions.find((c) => c.inputMint === NATIVE_SOL_MINT && c.route === 'swap')
  const expected: ExpectedPayment = {
    customer: plan.walletAddress,
    merchantOwner: input.merchantOwner,
    settlementMint: plan.settlementMint,
    settlementTokenProgram: input.settlementTokenProgram,
    settlementDecimals: input.settlementDecimals,
    settlementAmount: T,
    memo: input.memo,
    swaps: swaps.map((c) => ({ inputMint: c.inputMint, inAmount: BigInt(c.inputAmount), minimumOutput: BigInt(c.minimumOutput), maxSlippageBps: input.slippageBps })),
    maxSolWrapLamports: solContribution ? BigInt(solContribution.inputAmount) : 0n,
    maxComputeUnitPriceMicroLamports: cap,
    maxComputeUnits: MAX_COMPUTE_UNITS,
    addressesByLookupTable: composed.addressesByLookupTable,
  }
  const validation = await validatePaymentTransaction(composed.wireBase64, expected)
  if (!validation.ok) throw new NomiError('TRANSACTION_REJECTED', 'Composed transaction failed validation', validation.issues)

  // Final simulation of the exact bytes the customer will sign; compare balances before/after.
  const before = await readTokenAmounts(rpc, watchTokens)
  const sim = await simulatePayment(rpc, composed.wireBase64, watchTokens, [plan.walletAddress])
  if (!sim.ok) throw new NomiError('SIMULATION_FAILED', `Simulation failed (${sim.errorCategory})`, { err: safe(sim.err), logs: sim.logs.slice(-12) })
  const merchantDelta = (sim.tokenAmountsAfter[merchantSettlementAta] ?? 0n) - (before[merchantSettlementAta] ?? 0n)
  if (merchantDelta !== T) throw new NomiError('SIMULATION_FAILED', `Simulation shows the merchant receiving ${merchantDelta}, not ${T}`)
  for (const [mint, ata] of Object.entries(inputAtas)) {
    const planned = BigInt(plan.contributions.find((c) => c.inputMint === mint)!.inputAmount)
    const spent = (before[ata] ?? 0n) - (sim.tokenAmountsAfter[ata] ?? 0n)
    if (spent > planned) throw new NomiError('SIMULATION_FAILED', `Simulation spends ${spent} of ${mint}, above the approved ${planned}`)
  }

  return {
    wireBase64: composed.wireBase64,
    expected,
    validation,
    simulation: sim,
    lastValidBlockHeight: composed.lastValidBlockHeight,
    sizeBytes: composed.sizeBytes,
    merchantSettlementAta,
    customerSettlementAta,
    simulatedMerchantDelta: merchantDelta.toString(),
  }
}

function safe(v: unknown) {
  return JSON.parse(JSON.stringify(v ?? null, (_k, x) => (typeof x === 'bigint' ? x.toString() : x)))
}
