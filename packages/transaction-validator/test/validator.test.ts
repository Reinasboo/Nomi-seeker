/**
 * Validator tests against a REAL composed mainnet basket transaction (captured by scripts/technical-proof.ts,
 * unsigned, never submitted) plus synthetic malicious transactions built with @solana/kit.
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import {
  AccountRole,
  address,
  appendTransactionMessageInstructions,
  compileTransaction,
  createTransactionMessage,
  getBase64EncodedWireTransaction,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  type Blockhash,
  type Instruction,
} from '@solana/kit'
import { describe, expect, it } from 'vitest'
import { decodeJupiterSwap, validatePaymentTransaction, type ExpectedPayment } from '../src'

const raw = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/basket-tx.json', import.meta.url)), 'utf8'), (_k, v) =>
  typeof v === 'string' && /^\d+n$/.test(v) ? BigInt(v.slice(0, -1)) : v,
)
const WIRE: string = raw.wireBase64
const EXP: ExpectedPayment = raw.expected
const ATTACKER = 'BACKsEEY2z3fMk33h7jtEDnVdE3gsqAnP8U1QQsYoTk1'

describe('real basket transaction', () => {
  it('passes validation exactly as approved', async () => {
    const r = await validatePaymentTransaction(WIRE, EXP)
    expect(r.issues).toEqual([])
    expect(r.ok).toBe(true)
    expect(r.summary.swaps).toHaveLength(2)
    expect(r.summary.signers).toEqual([EXP.customer])
    expect(r.summary.settlementTransfer?.amount).toBe(EXP.settlementAmount.toString())
  })

  it('rejects when the merchant destination differs from the verified merchant (destination substitution)', async () => {
    const r = await validatePaymentTransaction(WIRE, { ...EXP, merchantOwner: ATTACKER })
    expect(r.ok).toBe(false)
    expect(r.issues.map((i) => i.code)).toContain('WRONG_DESTINATION')
  })

  it('rejects when the settlement amount differs from the invoice', async () => {
    const r = await validatePaymentTransaction(WIRE, { ...EXP, settlementAmount: EXP.settlementAmount + 1n })
    expect(r.issues.map((i) => i.code)).toContain('WRONG_AMOUNT')
  })

  it('rejects when a swap guarantees less than the approved minimum output', async () => {
    const swaps = EXP.swaps.map((s, i) => (i === 0 ? { ...s, minimumOutput: s.minimumOutput + 10_000n } : s))
    const r = await validatePaymentTransaction(WIRE, { ...EXP, swaps })
    expect(r.issues.map((i) => i.code)).toContain('MIN_OUTPUT_TOO_LOW')
  })

  it('rejects when a swap amount does not match the plan', async () => {
    const swaps = EXP.swaps.map((s, i) => (i === 1 ? { ...s, inAmount: s.inAmount - 1n } : s))
    const r = await validatePaymentTransaction(WIRE, { ...EXP, swaps })
    const codes = r.issues.map((i) => i.code)
    expect(codes).toContain('SWAP_MISMATCH')
    expect(codes).toContain('MISSING_SWAP')
  })

  it('rejects a swap of the approved amount but a different token (mint substitution)', async () => {
    const swaps = EXP.swaps.map((s, i) => (i === 1 ? { ...s, inputMint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263' } : s))
    const r = await validatePaymentTransaction(WIRE, { ...EXP, swaps })
    const codes = r.issues.map((i) => i.code)
    expect(r.ok).toBe(false)
    expect(codes).toContain('SWAP_MISMATCH')
  })

  it('rejects when the swap output would not go to the settlement mint', async () => {
    const r = await validatePaymentTransaction(WIRE, { ...EXP, settlementMint: 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB' })
    expect(r.issues.map((i) => i.code)).toContain('WRONG_MINT')
  })

  it('rejects wrapping more SOL than approved', async () => {
    const r = await validatePaymentTransaction(WIRE, { ...EXP, maxSolWrapLamports: 1n })
    expect(r.issues.map((i) => i.code)).toContain('UNEXPECTED_TRANSFER')
  })

  it('rejects an undeclared lookup table', async () => {
    const r = await validatePaymentTransaction(WIRE, { ...EXP, addressesByLookupTable: {} })
    expect(r.issues.map((i) => i.code)).toContain('UNKNOWN_LOOKUP_TABLE')
  })

  it('rejects a memo that does not bind to this invoice', async () => {
    const r = await validatePaymentTransaction(WIRE, { ...EXP, memo: 'nomi:OTHER-INVOICE' })
    const codes = r.issues.map((i) => i.code)
    expect(codes).toContain('MISSING_MEMO')
  })

  it('rejects a different customer (fee payer / signer)', async () => {
    const r = await validatePaymentTransaction(WIRE, { ...EXP, customer: ATTACKER })
    expect(r.issues.map((i) => i.code)).toContain('WRONG_FEE_PAYER')
  })

  it('rejects an excessive priority fee', async () => {
    const r = await validatePaymentTransaction(WIRE, { ...EXP, maxComputeUnitPriceMicroLamports: 0n })
    const price = BigInt(r.summary.computeUnitPriceMicroLamports ?? '0')
    if (price > 0n) expect(r.issues.map((i) => i.code)).toContain('COMPUTE_BUDGET_EXCEEDED')
  })
})

function tx(instructions: Instruction[], feePayer = EXP.customer) {
  const m = pipe(
    createTransactionMessage({ version: 0 }),
    (x) => setTransactionMessageFeePayer(address(feePayer), x),
    (x) => setTransactionMessageLifetimeUsingBlockhash({ blockhash: '11111111111111111111111111111111' as Blockhash, lastValidBlockHeight: 1n }, x),
    (x) => appendTransactionMessageInstructions(instructions, x),
  )
  return getBase64EncodedWireTransaction(compileTransaction(m))
}

describe('synthetic malicious transactions', () => {
  const simple: ExpectedPayment = { ...EXP, swaps: [], maxSolWrapLamports: 0n, addressesByLookupTable: {} }

  it('rejects an unknown program', async () => {
    const r = await validatePaymentTransaction(tx([{ programAddress: address('Stake11111111111111111111111111111111111111'), accounts: [], data: new Uint8Array([1]) }]), simple)
    expect(r.issues.map((i) => i.code)).toContain('UNEXPECTED_PROGRAM')
  })

  it('rejects a plain SOL transfer to an attacker', async () => {
    const data = new Uint8Array(12)
    new DataView(data.buffer).setUint32(0, 2, true)
    new DataView(data.buffer).setBigUint64(4, 1_000_000n, true)
    const ix: Instruction = {
      programAddress: address('11111111111111111111111111111111'),
      accounts: [
        { address: address(EXP.customer), role: AccountRole.WRITABLE_SIGNER },
        { address: address(ATTACKER), role: AccountRole.WRITABLE },
      ],
      data,
    }
    const r = await validatePaymentTransaction(tx([ix]), simple)
    expect(r.issues.map((i) => i.code)).toContain('UNEXPECTED_TRANSFER')
  })

  it('rejects SPL Approve / Transfer / SetAuthority instructions', async () => {
    for (const tag of [3, 4, 6]) {
      const ix: Instruction = {
        programAddress: address('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'),
        accounts: [{ address: address(ATTACKER), role: AccountRole.WRITABLE }],
        data: new Uint8Array([tag, 1, 0, 0, 0, 0, 0, 0, 0]),
      }
      const r = await validatePaymentTransaction(tx([ix]), simple)
      expect(r.issues.map((i) => i.code)).toContain('UNEXPECTED_INSTRUCTION')
    }
  })

  it('rejects a transaction requiring an extra signer', async () => {
    const ix: Instruction = {
      programAddress: address('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr'),
      accounts: [{ address: address(ATTACKER), role: AccountRole.READONLY_SIGNER }],
      data: new TextEncoder().encode(EXP.memo),
    }
    const r = await validatePaymentTransaction(tx([ix]), simple)
    expect(r.issues.map((i) => i.code)).toContain('UNEXPECTED_SIGNER')
  })

  it('reports a missing settlement transfer', async () => {
    const r = await validatePaymentTransaction(tx([]), simple)
    expect(r.issues.map((i) => i.code)).toContain('MISSING_SETTLEMENT_TRANSFER')
  })

  it('fails closed on garbage input', async () => {
    const r = await validatePaymentTransaction('not-base64!!', simple)
    expect(r.ok).toBe(false)
  })
})

describe('jupiter decode', () => {
  it('rejects unknown discriminators', () => {
    expect(decodeJupiterSwap(new Uint8Array(64))).toBeNull()
  })
})
