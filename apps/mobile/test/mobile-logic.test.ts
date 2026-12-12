/**
 * Mobile security logic, tested in Node against the REAL composed mainnet basket transaction fixture.
 * (UI rendering and MWA require a device/emulator and are covered in docs/DEVICE_VALIDATION.md.)
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { Invoice, PaymentPlan } from '@nomi/shared'
import { describe, expect, it } from 'vitest'
import { verifyBeforeSigning, SigningRefused, decodeWire, encodeSigned } from '../src/lib/payment-signing'
import { parseInvoiceQr } from '../src/lib/qr'

const fx = JSON.parse(readFileSync(fileURLToPath(new URL('../../../packages/transaction-validator/test/fixtures/basket-tx.json', import.meta.url)), 'utf8'))
const e = fx.expected
const strip = (v: string) => (typeof v === 'string' && v.endsWith('n') ? v.slice(0, -1) : v)
const expectedJson = JSON.parse(JSON.stringify(e), (_k, v) => strip(v))

const invoice: Invoice = {
  id: 'inv',
  reference: 'PROOF-0001',
  version: 1,
  merchantId: 'm',
  merchantName: 'Proof Merchant',
  merchantVerified: true,
  merchantWallet: expectedJson.merchantOwner,
  cluster: 'mainnet-beta',
  fiatAmount: '1.00',
  fiatCurrency: 'USD',
  settlementMint: expectedJson.settlementMint,
  settlementAmount: expectedJson.settlementAmount,
  settlementDecimals: 6,
  exchangeRate: '1',
  exchangeRateSource: 'test',
  exchangeRateTimestamp: new Date().toISOString(),
  description: '',
  status: 'OPEN',
  expiresAt: new Date(Date.now() + 600_000).toISOString(),
  createdAt: new Date().toISOString(),
  signature: null,
}
const plan = {
  contributions: expectedJson.swaps.map((s: any) => ({ inputMint: s.inputMint, inputAmount: s.inAmount, minimumOutput: s.minimumOutput, route: 'swap', symbol: null, decimals: 6 })),
} as unknown as PaymentPlan
// The fixture memo is "nomi:PROOF-0001".
const tx = { wireBase64: fx.wireBase64, expected: expectedJson } as any

describe('QR parsing never trusts payload destinations', () => {
  it('accepts only Nomi invoice references', () => {
    expect(parseInvoiceQr('nomi://pay/NOMI-7K3Q-9XWD')).toBe('NOMI-7K3Q-9XWD')
    expect(parseInvoiceQr('https://nomi.app/pay/NOMI-7K3Q-9XWD')).toBe('NOMI-7K3Q-9XWD')
    expect(parseInvoiceQr('solana:Attacker111?amount=100')).toBeNull()
    expect(parseInvoiceQr('nomi://pay/not-a-ref')).toBeNull()
    expect(parseInvoiceQr('https://evil.example/steal?NOMI-7K3Q-9XWD')).toBeNull()
  })
})

describe('on-device verification before signing', () => {
  it('passes when the transaction matches the invoice and plan the customer saw', async () => {
    await expect(verifyBeforeSigning(tx, invoice, plan, expectedJson.customer)).resolves.toBeTruthy()
  })
  it('refuses when the merchant destination differs from the invoice', async () => {
    await expect(verifyBeforeSigning(tx, { ...invoice, merchantWallet: 'BACKsEEY2z3fMk33h7jtEDnVdE3gsqAnP8U1QQsYoTk1' }, plan, expectedJson.customer)).rejects.toBeInstanceOf(SigningRefused)
  })
  it('refuses when the amount differs from the invoice', async () => {
    await expect(verifyBeforeSigning(tx, { ...invoice, settlementAmount: '999' }, plan, expectedJson.customer)).rejects.toThrow(/amount differs/)
  })
  it('refuses when a swap amount differs from the reviewed plan', async () => {
    const p2 = { contributions: plan.contributions.map((c, i) => (i === 0 ? { ...c, inputAmount: '1' } : c)) } as PaymentPlan
    await expect(verifyBeforeSigning(tx, invoice, p2, expectedJson.customer)).rejects.toThrow(/differs from the plan/)
  })
  it('refuses when the server expectation is for another wallet', async () => {
    await expect(verifyBeforeSigning(tx, invoice, plan, 'BACKsEEY2z3fMk33h7jtEDnVdE3gsqAnP8U1QQsYoTk1')).rejects.toThrow(/fee payer/)
  })
  it('refuses when a wallet returns a modified message', () => {
    const original = decodeWire(fx.wireBase64)
    const bytes = new Uint8Array(original.messageBytes)
    bytes[bytes.length - 1] = bytes[bytes.length - 1]! ^ 1
    const tampered = { ...original, messageBytes: bytes } as any
    expect(() => encodeSigned(original, tampered, expectedJson.customer)).toThrow(SigningRefused)
  })
})
