import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  COMPUTE_BUDGET_PROGRAM_ID,
  JUPITER_V6_PROGRAM_ID,
  MEMO_PROGRAM_ID,
  NATIVE_SOL_MINT,
  SYSTEM_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
} from '@nomi/shared'
import { address, getBase64Encoder, getCompiledTransactionMessageDecoder, getTransactionDecoder } from '@solana/kit'
import { findAssociatedTokenPda } from '@solana-program/token'
import { decodeJupiterSwap } from './jupiter-decode'

/** What the customer approved, independent of how the transaction was assembled. */
export interface ExpectedPayment {
  customer: string
  merchantOwner: string
  settlementMint: string
  settlementTokenProgram: string
  settlementDecimals: number
  settlementAmount: bigint
  /** Memo text that binds the transaction to the invoice. */
  memo: string
  swaps: Array<{ inputMint: string; inAmount: bigint; minimumOutput: bigint; maxSlippageBps: number }>
  /** Lamports the transaction may move into the customer's own wSOL account for a SOL swap. */
  maxSolWrapLamports: bigint
  maxComputeUnitPriceMicroLamports: bigint
  maxComputeUnits: number
  /** Address lookup table contents used by the transaction (from Jupiter /build or fetched on-chain). */
  addressesByLookupTable: Record<string, string[]>
}

export type ValidationCode =
  | 'DECODE_FAILED'
  | 'UNSUPPORTED_VERSION'
  | 'UNEXPECTED_SIGNER'
  | 'WRONG_FEE_PAYER'
  | 'UNKNOWN_LOOKUP_TABLE'
  | 'UNEXPECTED_PROGRAM'
  | 'UNEXPECTED_INSTRUCTION'
  | 'COMPUTE_BUDGET_EXCEEDED'
  | 'UNEXPECTED_TRANSFER'
  | 'WRONG_DESTINATION'
  | 'WRONG_AMOUNT'
  | 'WRONG_MINT'
  | 'UNEXPECTED_AUTHORITY'
  | 'SWAP_MISMATCH'
  | 'MIN_OUTPUT_TOO_LOW'
  | 'PLATFORM_FEE_PRESENT'
  | 'MISSING_SETTLEMENT_TRANSFER'
  | 'MISSING_SWAP'
  | 'MISSING_MEMO'
  | 'BAD_ATA'

export interface ValidationIssue {
  code: ValidationCode
  message: string
  instructionIndex?: number
}

export interface ValidationResult {
  ok: boolean
  issues: ValidationIssue[]
  summary: {
    version: number | 'legacy'
    instructionCount: number
    programs: string[]
    signers: string[]
    settlementTransfer: { from: string; to: string; amount: string } | null
    swaps: Array<{ inAmount: string; minimumOutput: string; slippageBps: number }>
    computeUnitLimit: number | null
    computeUnitPriceMicroLamports: string | null
    sizeBytes: number
  }
}

const ALLOWED_PROGRAMS = new Set([
  COMPUTE_BUDGET_PROGRAM_ID,
  SYSTEM_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  ASSOCIATED_TOKEN_PROGRAM_ID,
  JUPITER_V6_PROGRAM_ID,
  MEMO_PROGRAM_ID,
])

/**
 * Inspect a serialized transaction and prove it does exactly what the approved plan says (vision §5 Module 5).
 * Allow-list based: every instruction must be recognized and match the plan; anything else is rejected.
 * Accepts a wire transaction (base64) — signatures may be empty (pre-signing).
 */
export async function validatePaymentTransaction(wireBase64: string, exp: ExpectedPayment): Promise<ValidationResult> {
  const issues: ValidationIssue[] = []
  const add = (code: ValidationCode, message: string, instructionIndex?: number) => issues.push({ code, message, instructionIndex })
  const summary: ValidationResult['summary'] = {
    version: 'legacy',
    instructionCount: 0,
    programs: [],
    signers: [],
    settlementTransfer: null,
    swaps: [],
    computeUnitLimit: null,
    computeUnitPriceMicroLamports: null,
    sizeBytes: 0,
  }
  let bytes: Uint8Array
  let message: any
  try {
    bytes = new Uint8Array(getBase64Encoder().encode(wireBase64))
    summary.sizeBytes = bytes.length
    const tx = getTransactionDecoder().decode(bytes)
    message = getCompiledTransactionMessageDecoder().decode(tx.messageBytes)
  } catch (e) {
    add('DECODE_FAILED', `Transaction could not be decoded: ${(e as Error).message}`)
    return { ok: false, issues, summary }
  }
  summary.version = message.version
  if (message.version !== 0) {
    add('UNSUPPORTED_VERSION', `Only v0 transactions are produced by Nomi (got ${String(message.version)})`)
    return { ok: false, issues, summary }
  }

  // ── Resolve account keys: static, then LUT writable, then LUT readonly (runtime order) ──
  const keys: string[] = [...message.staticAccounts]
  const lookups = message.addressTableLookups ?? []
  const writableLut: string[] = []
  const readonlyLut: string[] = []
  for (const l of lookups) {
    const table = exp.addressesByLookupTable[l.lookupTableAddress]
    if (!table) {
      add('UNKNOWN_LOOKUP_TABLE', `Lookup table ${l.lookupTableAddress} is not one the plan declared`)
      return { ok: false, issues, summary }
    }
    for (const i of l.writableIndexes) writableLut.push(table[i] ?? '')
    for (const i of l.readonlyIndexes) readonlyLut.push(table[i] ?? '')
  }
  keys.push(...writableLut, ...readonlyLut)
  if (keys.some((k) => !k)) {
    add('UNKNOWN_LOOKUP_TABLE', 'A lookup-table index is out of range')
    return { ok: false, issues, summary }
  }

  // ── Signers: the customer must be the fee payer and the only signer ──
  const nSigners: number = message.header.numSignerAccounts
  summary.signers = keys.slice(0, nSigners)
  if (keys[0] !== exp.customer) add('WRONG_FEE_PAYER', `Fee payer ${keys[0]} is not the customer wallet`)
  if (nSigners !== 1) add('UNEXPECTED_SIGNER', `Transaction requires ${nSigners} signers; only the customer may sign`)

  // ── Derived accounts ──
  const ata = async (owner: string, mint: string, program: string) =>
    String((await findAssociatedTokenPda({ owner: address(owner), mint: address(mint), tokenProgram: address(program) }))[0])
  const customerSettlementAta = await ata(exp.customer, exp.settlementMint, exp.settlementTokenProgram)
  const merchantSettlementAta = await ata(exp.merchantOwner, exp.settlementMint, exp.settlementTokenProgram)
  const customerWsolAta = await ata(exp.customer, NATIVE_SOL_MINT, TOKEN_PROGRAM_ID)

  const unmatchedSwaps = exp.swaps.map((s) => ({ ...s, matched: false }))
  let transfers = 0
  let memoSeen = false
  let wrapped = 0n
  let cuLimitSeen = 0
  let cuPriceSeen = 0

  const instructions: any[] = message.instructions
  summary.instructionCount = instructions.length
  for (let i = 0; i < instructions.length; i++) {
    const ix = instructions[i]
    const program = keys[ix.programAddressIndex]!
    const accts: string[] = (ix.accountIndices ?? []).map((k: number) => keys[k]!)
    const data: Uint8Array = ix.data ? new Uint8Array(ix.data) : new Uint8Array()
    if (!summary.programs.includes(program)) summary.programs.push(program)
    if (!ALLOWED_PROGRAMS.has(program)) {
      add('UNEXPECTED_PROGRAM', `Instruction ${i} invokes unexpected program ${program}`, i)
      continue
    }
    const dv = new DataView(data.buffer, data.byteOffset, data.byteLength)

    switch (program) {
      case COMPUTE_BUDGET_PROGRAM_ID: {
        if (data[0] === 2 && data.length >= 5) {
          const units = dv.getUint32(1, true)
          summary.computeUnitLimit = units
          if (++cuLimitSeen > 1) add('UNEXPECTED_INSTRUCTION', 'Duplicate compute-unit limit instruction', i)
          if (units > exp.maxComputeUnits) add('COMPUTE_BUDGET_EXCEEDED', `Compute unit limit ${units} exceeds ${exp.maxComputeUnits}`, i)
        } else if (data[0] === 3 && data.length >= 9) {
          const price = dv.getBigUint64(1, true)
          summary.computeUnitPriceMicroLamports = price.toString()
          if (++cuPriceSeen > 1) add('UNEXPECTED_INSTRUCTION', 'Duplicate compute-unit price instruction', i)
          if (price > exp.maxComputeUnitPriceMicroLamports) add('COMPUTE_BUDGET_EXCEEDED', `Priority fee ${price} µlamports/CU exceeds the cap`, i)
        } else add('UNEXPECTED_INSTRUCTION', `Unsupported compute-budget instruction ${data[0]}`, i)
        break
      }
      case SYSTEM_PROGRAM_ID: {
        // Only: Transfer SOL from the customer into the customer's own wSOL ATA (wrapping for a SOL swap).
        if (data.length >= 12 && dv.getUint32(0, true) === 2) {
          const lamports = dv.getBigUint64(4, true)
          if (accts[0] !== exp.customer || accts[1] !== customerWsolAta) {
            add('UNEXPECTED_TRANSFER', `SOL transfer to ${accts[1]} is not a wrap into the customer's own wSOL account`, i)
          } else wrapped += lamports
        } else add('UNEXPECTED_INSTRUCTION', `Unsupported System Program instruction`, i)
        break
      }
      case ASSOCIATED_TOKEN_PROGRAM_ID: {
        // Create (0 / empty) or CreateIdempotent (1): [payer, ata, owner, mint, system, tokenProgram]
        if (!(data.length === 0 || data[0] === 0 || data[0] === 1)) {
          add('UNEXPECTED_INSTRUCTION', 'Unsupported associated-token instruction', i)
          break
        }
        const [payer, ataAddr, owner, mint, , tokenProgram] = accts
        if (payer !== exp.customer) add('UNEXPECTED_AUTHORITY', 'Associated token account payer is not the customer', i)
        if (owner !== exp.customer && owner !== exp.merchantOwner) add('UNEXPECTED_AUTHORITY', `Creates a token account for unexpected owner ${owner}`, i)
        if (owner === exp.merchantOwner && owner !== exp.customer && mint !== exp.settlementMint) add('WRONG_MINT', 'Merchant token account is not for the settlement mint', i)
        if (owner && mint && tokenProgram && ataAddr !== (await ata(owner, mint, tokenProgram))) add('BAD_ATA', `Account ${ataAddr} is not the canonical associated token account`, i)
        break
      }
      case TOKEN_PROGRAM_ID:
      case TOKEN_2022_PROGRAM_ID: {
        const tag = data[0]
        if (tag === 17) {
          if (accts[0] !== customerWsolAta) add('UNEXPECTED_INSTRUCTION', 'SyncNative on an account other than the customer wSOL account', i)
        } else if (tag === 9) {
          if (accts[0] !== customerWsolAta || accts[1] !== exp.customer || accts[2] !== exp.customer) {
            add('UNEXPECTED_TRANSFER', 'CloseAccount must close the customer wSOL account back to the customer', i)
          }
        } else if (tag === 12 && data.length >= 10) {
          transfers++
          const amount = dv.getBigUint64(1, true)
          const decimals = data[9]
          const [source, mint, dest, authority] = accts
          summary.settlementTransfer = { from: source ?? '', to: dest ?? '', amount: amount.toString() }
          if (program !== exp.settlementTokenProgram) add('WRONG_MINT', 'Settlement transfer uses the wrong token program', i)
          if (mint !== exp.settlementMint) add('WRONG_MINT', `Settlement transfer mint ${mint} is not ${exp.settlementMint}`, i)
          if (source !== customerSettlementAta) add('UNEXPECTED_TRANSFER', 'Settlement transfer does not come from the customer settlement account', i)
          if (dest !== merchantSettlementAta) add('WRONG_DESTINATION', `Settlement goes to ${dest}, not the merchant's verified account ${merchantSettlementAta}`, i)
          if (authority !== exp.customer) add('UNEXPECTED_AUTHORITY', 'Settlement transfer authority is not the customer', i)
          if (amount !== exp.settlementAmount) add('WRONG_AMOUNT', `Settlement amount ${amount} ≠ invoice ${exp.settlementAmount}`, i)
          if (decimals !== exp.settlementDecimals) add('WRONG_AMOUNT', 'Settlement decimals mismatch', i)
        } else {
          add('UNEXPECTED_INSTRUCTION', `Token instruction ${tag} is not allowed in a Nomi payment`, i)
        }
        break
      }
      case JUPITER_V6_PROGRAM_ID: {
        const d = decodeJupiterSwap(data)
        if (!d) {
          add('UNEXPECTED_INSTRUCTION', 'Unrecognized Jupiter instruction (only route_v2 / shared_accounts_route_v2 are accepted)', i)
          break
        }
        summary.swaps.push({ inAmount: d.inAmount.toString(), minimumOutput: d.minimumOutput.toString(), slippageBps: d.slippageBps })
        if (d.platformFeeBps !== 0) add('PLATFORM_FEE_PRESENT', `Swap charges a ${d.platformFeeBps} bps platform fee`, i)
        if (!accts.includes(exp.customer)) add('UNEXPECTED_AUTHORITY', 'Swap is not authorized by the customer', i)
        if (!accts.includes(customerSettlementAta)) add('WRONG_DESTINATION', 'Swap output does not flow into the customer settlement account', i)
        // route_v2 account layout (verified against a live /build response):
        // 0 user_transfer_authority, 1 user_source_token_account, 2 user_destination_token_account,
        // 3 source_mint, 4 destination_mint, 5 source_token_program, 6 destination_token_program.
        const srcMint = d.variant === 'route_v2' ? accts[3] : undefined
        const m = unmatchedSwaps.find((s) => !s.matched && s.inAmount === d.inAmount && (srcMint === undefined || s.inputMint === srcMint))
        if (!m) {
          add('SWAP_MISMATCH', `Swap of ${d.inAmount} base units${srcMint ? ` of ${srcMint}` : ''} does not match any approved contribution`, i)
          break
        }
        if (d.variant === 'route_v2') {
          const [authority, source, destination, , dstMint, srcProgram] = accts
          if (authority !== exp.customer) add('UNEXPECTED_AUTHORITY', 'Swap authority is not the customer', i)
          if (dstMint !== exp.settlementMint) add('WRONG_MINT', `Swap output mint ${dstMint} is not the settlement mint`, i)
          if (destination !== customerSettlementAta) add('WRONG_DESTINATION', 'Swap output account is not the customer settlement account', i)
          const expectedSource = m.inputMint === NATIVE_SOL_MINT ? customerWsolAta : srcProgram ? await ata(exp.customer, m.inputMint, srcProgram) : ''
          if (source !== expectedSource) add('UNEXPECTED_TRANSFER', 'Swap spends from an account other than the customer’s account for the approved asset', i)
        } else if (!accts.includes(m.inputMint) || !accts.includes(exp.settlementMint)) {
          add('SWAP_MISMATCH', 'Swap does not reference the approved input and settlement mints', i)
        }
        m.matched = true
        if (d.slippageBps > m.maxSlippageBps) add('SWAP_MISMATCH', `Swap slippage ${d.slippageBps} bps exceeds approved ${m.maxSlippageBps} bps`, i)
        if (d.minimumOutput < m.minimumOutput) add('MIN_OUTPUT_TOO_LOW', `Swap minimum output ${d.minimumOutput} is below the approved ${m.minimumOutput}`, i)
        break
      }
      case MEMO_PROGRAM_ID: {
        const text = new TextDecoder().decode(data)
        if (text !== exp.memo) add('UNEXPECTED_INSTRUCTION', `Unexpected memo "${text.slice(0, 64)}"`, i)
        else memoSeen = true
        break
      }
    }
  }

  if (wrapped > exp.maxSolWrapLamports) add('UNEXPECTED_TRANSFER', `Wraps ${wrapped} lamports, more than the approved SOL contribution ${exp.maxSolWrapLamports}`)
  if (transfers !== 1) add('MISSING_SETTLEMENT_TRANSFER', `Expected exactly one settlement transfer, found ${transfers}`)
  for (const s of unmatchedSwaps) if (!s.matched) add('MISSING_SWAP', `Approved swap of ${s.inAmount} ${s.inputMint} is missing`)
  if (!memoSeen) add('MISSING_MEMO', 'Invoice memo is missing')

  return { ok: issues.length === 0, issues, summary }
}
