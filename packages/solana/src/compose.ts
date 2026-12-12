import type { BuildResponse, JupInstruction } from '@nomi/jupiter'
import { COMPUTE_BUDGET_PROGRAM_ID, MEMO_PROGRAM_ID, NomiError } from '@nomi/shared'
import {
  AccountRole,
  address,
  appendTransactionMessageInstructions,
  compileTransaction,
  compressTransactionMessageUsingAddressLookupTables,
  createTransactionMessage,
  getBase64EncodedWireTransaction,
  getBase64Encoder,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  type Address,
  type Blockhash,
  type Instruction,
} from '@solana/kit'
import { getSetComputeUnitLimitInstruction, getSetComputeUnitPriceInstruction } from '@solana-program/compute-budget'
import { findAssociatedTokenPda, getCreateAssociatedTokenIdempotentInstruction, getTransferCheckedInstruction } from '@solana-program/token'

export const MAX_TX_BYTES = 1232
export const MAX_COMPUTE_UNITS = 1_400_000

export interface ComposeInput {
  customer: string
  merchantOwner: string
  settlementMint: string
  settlementTokenProgram: string
  settlementDecimals: number
  settlementAmount: bigint
  memo: string
  /** One Jupiter /build response per swap contribution; each outputs to the customer's settlement ATA. */
  swaps: BuildResponse[]
  blockhash: { blockhash: string; lastValidBlockHeight: bigint }
  computeUnitLimit: number
  computeUnitPriceMicroLamports: bigint
}

export interface ComposedTransaction {
  wireBase64: string
  sizeBytes: number
  instructionCount: number
  addressesByLookupTable: Record<string, string[]>
  lastValidBlockHeight: string
  computeUnitLimit: number
  computeUnitPriceMicroLamports: string
}

/**
 * Compose one atomic v0 transaction: compute budget → swap setup (deduplicated) → swaps → cleanup →
 * merchant ATA (idempotent) → TransferChecked(customer → merchant, exact invoice amount) → invoice memo.
 * If any instruction fails, the whole transaction reverts; the customer pays only the network fee.
 */
export async function composePaymentTransaction(input: ComposeInput): Promise<ComposedTransaction> {
  if (input.computeUnitLimit > MAX_COMPUTE_UNITS) throw new NomiError('VALIDATION', 'Compute unit limit too high')
  const customer = address(input.customer)
  const mint = address(input.settlementMint)
  const tokenProgram = address(input.settlementTokenProgram)
  const [customerAta] = await findAssociatedTokenPda({ owner: customer, mint, tokenProgram })
  const [merchantAta] = await findAssociatedTokenPda({ owner: address(input.merchantOwner), mint, tokenProgram })

  const seen = new Set<string>()
  const dedupe = (ixs: JupInstruction[]) =>
    ixs.filter((ix) => {
      const k = ix.programId + '|' + ix.data + '|' + ix.accounts.map((a) => a.pubkey).join(',')
      if (seen.has(k)) return false
      seen.add(k)
      return true
    })

  for (const s of input.swaps) {
    if (s.outputMint !== input.settlementMint) throw new NomiError('VALIDATION', 'Swap output mint is not the settlement mint')
    if (s.otherInstructions.length > 0 || s.tipInstruction) throw new NomiError('VALIDATION', 'Unexpected extra Jupiter instructions')
  }

  const setup = dedupe(input.swaps.flatMap((s) => s.setupInstructions))
  const swapIxs = input.swaps.map((s) => s.swapInstruction)
  const cleanup = dedupe(input.swaps.flatMap((s) => (s.cleanupInstruction ? [s.cleanupInstruction] : [])))

  const instructions: Instruction[] = [
    getSetComputeUnitLimitInstruction({ units: input.computeUnitLimit }),
    getSetComputeUnitPriceInstruction({ microLamports: input.computeUnitPriceMicroLamports }),
    ...setup.map(toKitInstruction),
    ...swapIxs.map(toKitInstruction),
    ...cleanup.map(toKitInstruction),
    getCreateAssociatedTokenIdempotentInstruction({
      payer: signerPlaceholder(customer),
      ata: merchantAta,
      owner: address(input.merchantOwner),
      mint,
      tokenProgram,
    }),
    getTransferCheckedInstruction(
      { source: customerAta, mint, destination: merchantAta, authority: signerPlaceholder(customer), amount: input.settlementAmount, decimals: input.settlementDecimals },
      { programAddress: tokenProgram },
    ),
    memoInstruction(input.memo),
  ]

  const luts: Record<string, string[]> = {}
  for (const s of input.swaps) Object.assign(luts, s.addressesByLookupTableAddress ?? {})
  const lutMap = Object.fromEntries(Object.entries(luts).map(([k, v]) => [k, v.map((a) => address(a))])) as Record<Address, Address[]>

  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayer(customer, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash({ blockhash: input.blockhash.blockhash as Blockhash, lastValidBlockHeight: input.blockhash.lastValidBlockHeight }, m),
    (m) => appendTransactionMessageInstructions(instructions, m),
  )
  const compressed = Object.keys(lutMap).length ? compressTransactionMessageUsingAddressLookupTables(message, lutMap) : message
  const tx = compileTransaction(compressed as typeof message)
  const wireBase64 = getBase64EncodedWireTransaction(tx)
  const sizeBytes = getBase64Encoder().encode(wireBase64).length
  if (sizeBytes > MAX_TX_BYTES) {
    throw new NomiError('VALIDATION', `Composed transaction is ${sizeBytes} bytes, above the ${MAX_TX_BYTES}-byte limit`, { sizeBytes, swaps: input.swaps.length })
  }
  return {
    wireBase64,
    sizeBytes,
    instructionCount: instructions.length,
    addressesByLookupTable: luts,
    lastValidBlockHeight: input.blockhash.lastValidBlockHeight.toString(),
    computeUnitLimit: input.computeUnitLimit,
    computeUnitPriceMicroLamports: input.computeUnitPriceMicroLamports.toString(),
  }
}

/** Highest compute-unit price Jupiter suggested (micro-lamports/CU), or null. */
export function jupiterSuggestedCuPrice(builds: BuildResponse[]): bigint | null {
  let best: bigint | null = null
  for (const b of builds) {
    for (const ix of b.computeBudgetInstructions) {
      if (ix.programId !== COMPUTE_BUDGET_PROGRAM_ID) continue
      const d = base64ToBytes(ix.data)
      if (d[0] === 3 && d.length >= 9) {
        const v = new DataView(d.buffer, d.byteOffset).getBigUint64(1, true)
        if (best === null || v > best) best = v
      }
    }
  }
  return best
}

export function toKitInstruction(ix: JupInstruction): Instruction {
  return {
    programAddress: address(ix.programId),
    accounts: ix.accounts.map((a) => ({
      address: address(a.pubkey),
      role: a.isSigner ? (a.isWritable ? AccountRole.WRITABLE_SIGNER : AccountRole.READONLY_SIGNER) : a.isWritable ? AccountRole.WRITABLE : AccountRole.READONLY,
    })),
    data: base64ToBytes(ix.data),
  }
}

/** The customer signs through their wallet (MWA); the message only needs the address with a signer role. */
function signerPlaceholder(addr: Address): any {
  return { address: addr, signTransactions: async () => [] }
}

export function base64ToBytes(b64: string): Uint8Array {
  return new Uint8Array(getBase64Encoder().encode(b64))
}

/** Canonical SPL Memo program (MemoSq4g...). Built explicitly so the program id is exactly what validators expect. */
export function memoInstruction(memo: string): Instruction {
  return { programAddress: address(MEMO_PROGRAM_ID), accounts: [], data: new TextEncoder().encode(memo) }
}
