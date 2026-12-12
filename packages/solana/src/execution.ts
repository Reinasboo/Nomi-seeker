import { NomiError } from '@nomi/shared'
import { address, getBase64Encoder, signature as toSignature, type Base64EncodedWireTransaction } from '@solana/kit'
import type { SolanaRpc } from './rpc'

export interface SimulationResult {
  ok: boolean
  err: unknown
  unitsConsumed: number | null
  logs: string[]
  /** Post-simulation token amounts for the watched token accounts (null = account absent after sim). */
  tokenAmountsAfter: Record<string, bigint | null>
  lamportsAfter: Record<string, bigint | null>
  errorCategory: SimulationErrorCategory | null
}

export type SimulationErrorCategory =
  | 'INSUFFICIENT_FUNDS'
  | 'SLIPPAGE_EXCEEDED'
  | 'ACCOUNT_NOT_FOUND'
  | 'COMPUTE_EXCEEDED'
  | 'BLOCKHASH_EXPIRED'
  | 'INVALID_INSTRUCTION'
  | 'UNKNOWN'

/** Simulate a (possibly unsigned) transaction and capture balances of watched accounts after execution. */
export async function simulatePayment(rpc: SolanaRpc, wireBase64: string, watchTokenAccounts: string[], watchLamports: string[] = []): Promise<SimulationResult> {
  const addrs = [...new Set([...watchTokenAccounts, ...watchLamports])]
  let r: any
  try {
    r = await rpc
      .simulateTransaction(wireBase64 as Base64EncodedWireTransaction, {
        encoding: 'base64',
        sigVerify: false,
        replaceRecentBlockhash: true,
        commitment: 'confirmed',
        accounts: { encoding: 'base64', addresses: addrs.map((a) => address(a)) },
      } as any)
      .send()
  } catch (e) {
    throw new NomiError('RPC_ERROR', `Simulation request failed: ${(e as Error).message}`)
  }
  const v = r.value
  const tokenAmountsAfter: Record<string, bigint | null> = {}
  const lamportsAfter: Record<string, bigint | null> = {}
  addrs.forEach((a, i) => {
    const acc = v.accounts?.[i]
    lamportsAfter[a] = acc ? BigInt(acc.lamports) : null
    if (watchTokenAccounts.includes(a)) tokenAmountsAfter[a] = acc ? tokenAmountFromData(acc.data) : null
  })
  const logs: string[] = v.logs ?? []
  return {
    ok: v.err === null,
    err: v.err,
    unitsConsumed: v.unitsConsumed !== undefined && v.unitsConsumed !== null ? Number(v.unitsConsumed) : null,
    logs,
    tokenAmountsAfter,
    lamportsAfter,
    errorCategory: v.err === null ? null : categorize(v.err, logs),
  }
}

/** SPL token account layout: amount is u64 LE at offset 64 (Token and Token-2022 base layout). */
export function tokenAmountFromData(data: unknown): bigint | null {
  const b64 = Array.isArray(data) ? data[0] : typeof data === 'string' ? data : null
  if (!b64) return null
  const bytes = new Uint8Array(getBase64Encoder().encode(b64))
  if (bytes.length < 72) return null
  return new DataView(bytes.buffer, bytes.byteOffset).getBigUint64(64, true)
}

export async function readTokenAmounts(rpc: SolanaRpc, accounts: string[]): Promise<Record<string, bigint | null>> {
  if (accounts.length === 0) return {}
  const r = await rpc.getMultipleAccounts(accounts.map((a) => address(a)), { encoding: 'base64', commitment: 'confirmed' }).send()
  const out: Record<string, bigint | null> = {}
  accounts.forEach((a, i) => {
    const acc: any = r.value[i]
    out[a] = acc ? tokenAmountFromData(acc.data) : null
  })
  return out
}

function categorize(err: unknown, logs: string[]): SimulationErrorCategory {
  const s = JSON.stringify(err, (_k, v) => (typeof v === 'bigint' ? v.toString() : v)) + ' ' + logs.join(' ')
  if (/BlockhashNotFound/i.test(s)) return 'BLOCKHASH_EXPIRED'
  if (/insufficient (funds|lamports)|InsufficientFunds|0x1\b/i.test(s)) return 'INSUFFICIENT_FUNDS'
  if (/SlippageToleranceExceeded|0x1771|6001/i.test(s)) return 'SLIPPAGE_EXCEEDED'
  if (/AccountNotFound|could not find account/i.test(s)) return 'ACCOUNT_NOT_FOUND'
  if (/exceeded CUs|ComputationalBudgetExceeded|compute units/i.test(s)) return 'COMPUTE_EXCEEDED'
  if (/InvalidInstruction|invalid instruction/i.test(s)) return 'INVALID_INSTRUCTION'
  return 'UNKNOWN'
}

/** Submit the exact signed bytes. A submission response is NOT proof of payment. */
export async function submitSignedTransaction(rpc: SolanaRpc, signedWireBase64: string): Promise<string> {
  try {
    const sig = await rpc
      .sendTransaction(signedWireBase64 as Base64EncodedWireTransaction, { encoding: 'base64', skipPreflight: false, preflightCommitment: 'confirmed', maxRetries: 3n })
      .send()
    return String(sig)
  } catch (e) {
    throw new NomiError('RPC_ERROR', `Transaction submission failed: ${(e as Error).message}`, { cause: String(e) })
  }
}

export type ChainStatus =
  | { state: 'NOT_FOUND'; blockhashExpired: boolean }
  | { state: 'PROCESSED' | 'CONFIRMED' | 'FINALIZED'; err: unknown; slot: string }

/**
 * Look up a signature's status. NOT_FOUND + expired blockhash is the only condition under which a payment can be
 * declared definitively not landed (safe to retry); otherwise the payment stays CONFIRMING / RECONCILIATION_REQUIRED.
 */
export async function getChainStatus(rpc: SolanaRpc, sig: string, lastValidBlockHeight: bigint): Promise<ChainStatus> {
  const r = await rpc.getSignatureStatuses([toSignature(sig)], { searchTransactionHistory: true }).send()
  const s: any = r.value[0]
  if (!s) {
    const height = await rpc.getBlockHeight({ commitment: 'confirmed' }).send()
    return { state: 'NOT_FOUND', blockhashExpired: height > lastValidBlockHeight }
  }
  const state = s.confirmationStatus === 'finalized' ? 'FINALIZED' : s.confirmationStatus === 'confirmed' ? 'CONFIRMED' : 'PROCESSED'
  return { state, err: s.err ?? null, slot: String(s.slot) }
}
