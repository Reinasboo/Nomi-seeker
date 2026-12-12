import type { Invoice, PaymentPlan } from '@nomi/shared'
import { validatePaymentTransaction, type ExpectedPayment } from '@nomi/transaction-validator'
import { getBase64Decoder, getBase64Encoder, getTransactionDecoder, getTransactionEncoder, type Transaction } from '@solana/kit'
import type { ValidatedTransaction } from './api'

export class SigningRefused extends Error {
  constructor(readonly reasons: string[]) {
    super(`Nomi refused to request a signature: ${reasons.join('; ')}`)
  }
}

/**
 * On-device check BEFORE asking the wallet to sign (vision §5 Module 5, build §9.5). The phone independently
 * re-validates the server-built transaction against what the customer saw:
 *  - the expectation must match the displayed invoice (merchant, amount, mint) and plan (each swap input),
 *  - the transaction bytes must pass Nomi's allow-list validator for that expectation.
 * Any discrepancy refuses signing — Nomi never shows a friendly summary while signing something else.
 */
export async function verifyBeforeSigning(tx: ValidatedTransaction, invoice: Invoice, plan: PaymentPlan, wallet: string): Promise<ExpectedPayment> {
  const e = tx.expected as any
  const expected: ExpectedPayment = {
    ...e,
    settlementAmount: BigInt(e.settlementAmount),
    swaps: (e.swaps as any[]).map((s) => ({ ...s, inAmount: BigInt(s.inAmount), minimumOutput: BigInt(s.minimumOutput) })),
    maxSolWrapLamports: BigInt(e.maxSolWrapLamports),
    maxComputeUnitPriceMicroLamports: BigInt(e.maxComputeUnitPriceMicroLamports),
  }
  const reasons: string[] = []
  if (expected.customer !== wallet) reasons.push('fee payer is not your connected wallet')
  if (expected.merchantOwner !== invoice.merchantWallet) reasons.push('merchant destination differs from the invoice')
  if (expected.settlementMint !== invoice.settlementMint) reasons.push('settlement asset differs from the invoice')
  if (expected.settlementAmount !== BigInt(invoice.settlementAmount)) reasons.push('settlement amount differs from the invoice')
  if (expected.memo !== `nomi:${invoice.reference}`) reasons.push('transaction is not bound to this invoice')
  const swaps = plan.contributions.filter((c) => c.route === 'swap')
  if (swaps.length !== expected.swaps.length) reasons.push('number of swaps differs from the plan you reviewed')
  for (const c of swaps) {
    const s = expected.swaps.find((x) => x.inputMint === c.inputMint)
    if (!s) reasons.push(`missing approved swap for ${c.symbol ?? c.inputMint}`)
    else {
      if (s.inAmount !== BigInt(c.inputAmount)) reasons.push(`${c.symbol ?? 'asset'} amount differs from the plan`)
      if (s.minimumOutput < BigInt(c.minimumOutput)) reasons.push(`${c.symbol ?? 'asset'} minimum output is lower than the plan`)
    }
  }
  if (reasons.length) throw new SigningRefused(reasons)
  const v = await validatePaymentTransaction(tx.wireBase64, expected)
  if (!v.ok) throw new SigningRefused(v.issues.map((i) => i.message))
  return expected
}

export function decodeWire(wireBase64: string): Transaction {
  return getTransactionDecoder().decode(getBase64Encoder().encode(wireBase64)) as Transaction
}

/** Encode the wallet-signed transaction, asserting the wallet did not alter the approved message. */
export function encodeSigned(original: Transaction, signed: Transaction, wallet: string): string {
  const a = new Uint8Array(original.messageBytes)
  const b = new Uint8Array(signed.messageBytes)
  if (a.length !== b.length || a.some((x, i) => x !== b[i])) {
    throw new SigningRefused(['the wallet returned a modified transaction; it was not submitted'])
  }
  const sig = (signed.signatures as Record<string, Uint8Array | null>)[wallet]
  if (!sig) throw new SigningRefused(['the wallet did not sign with the connected account'])
  return getBase64Decoder().decode(getTransactionEncoder().encode(signed))
}
