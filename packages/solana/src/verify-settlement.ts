import { NomiError } from '@nomi/shared'
import { signature as toSignature } from '@solana/kit'
import type { SolanaRpc } from './rpc'

export interface SettlementExpectation {
  signature: string
  merchantOwner: string
  settlementMint: string
  settlementAmount: bigint
  memo: string
  customer: string
  /** Maximum each input mint may decrease for the customer (base units). SOL checked separately. */
  maxCustomerSpend: Record<string, bigint>
}

export type SettlementVerdict =
  | { status: 'SETTLED'; slot: string; merchantReceived: bigint; customerDeltas: Record<string, string>; blockTime: number | null }
  | { status: 'FAILED_ON_CHAIN'; slot: string; err: unknown }
  | { status: 'NOT_FOUND' }
  | { status: 'MISMATCH'; slot: string; problems: string[] }

/**
 * Independent on-chain settlement verification (vision §8.5). Reads the confirmed transaction and checks
 * execution result, merchant receipt in the settlement mint, the invoice memo, and customer spend bounds.
 * Never trusts client callbacks.
 */
export async function verifySettlement(rpc: SolanaRpc, exp: SettlementExpectation): Promise<SettlementVerdict> {
  let tx: any
  try {
    tx = await rpc
      .getTransaction(toSignature(exp.signature), { encoding: 'jsonParsed', commitment: 'confirmed', maxSupportedTransactionVersion: 0 })
      .send()
  } catch (e) {
    throw new NomiError('RPC_ERROR', `Could not fetch transaction: ${(e as Error).message}`)
  }
  if (!tx) return { status: 'NOT_FOUND' }
  const slot = String(tx.slot)
  if (tx.meta?.err) return { status: 'FAILED_ON_CHAIN', slot, err: tx.meta.err }
  const problems: string[] = []

  const delta = (owner: string, mint: string) => {
    const sum = (list: any[]): bigint =>
      (list ?? []).filter((b) => b.owner === owner && b.mint === mint).reduce((a: bigint, b: any) => a + BigInt(b.uiTokenAmount.amount), 0n as bigint)
    return sum(tx.meta.postTokenBalances) - sum(tx.meta.preTokenBalances)
  }
  const merchantReceived = delta(exp.merchantOwner, exp.settlementMint)
  if (merchantReceived !== exp.settlementAmount) problems.push(`Merchant received ${merchantReceived}, expected ${exp.settlementAmount}`)

  const memos: string[] = []
  const walk = (ixs: any[]) => {
    for (const ix of ixs ?? []) if (ix.program === 'spl-memo' && typeof ix.parsed === 'string') memos.push(ix.parsed)
  }
  walk(tx.transaction?.message?.instructions)
  if (!memos.includes(exp.memo)) problems.push('Invoice memo not found in transaction')

  const keys: any[] = tx.transaction?.message?.accountKeys ?? []
  const feePayer = typeof keys[0] === 'string' ? keys[0] : keys[0]?.pubkey
  if (feePayer !== exp.customer) problems.push(`Fee payer ${feePayer} is not the expected customer wallet`)

  const customerDeltas: Record<string, string> = {}
  for (const [mint, max] of Object.entries(exp.maxCustomerSpend)) {
    const d = delta(exp.customer, mint)
    customerDeltas[mint] = d.toString()
    if (-d > max) problems.push(`Customer spent ${-d} of ${mint}, above the approved ${max}`)
  }
  if (problems.length) return { status: 'MISMATCH', slot, problems }
  return { status: 'SETTLED', slot, merchantReceived, customerDeltas, blockTime: tx.blockTime !== null && tx.blockTime !== undefined ? Number(tx.blockTime) : null }
}
