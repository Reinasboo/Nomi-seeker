import { describe, expect, it } from 'vitest'
import { canonicalize, exportKeyPair, generateKeyPair, importKeyPair, publicRecord, signInvoice, toHex, verifyInvoice, type SignedInvoiceFields } from '../src'

// Fixed seed — TEST VECTOR ONLY. Production keys are generated from the CSPRNG (scripts/generate-signing-key.ts).
const SEED = new Uint8Array(32).fill(7)
const CREATED = new Date('2026-12-01T00:00:00Z')
const key = generateKeyPair('nomi-k1', SEED, CREATED, 180)
const pub = publicRecord(key)
const fields: SignedInvoiceFields = {
  invoiceId: 'inv_0123',
  merchantId: 'm_42',
  merchantDestination: 'BACKsEEY2z3fMk33h7jtEDnVdE3gsqAnP8U1QQsYoTki',
  cluster: 'mainnet-beta',
  settlementMint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  settlementAmount: '100000000',
  fiatAmount: '100.00',
  currency: 'USD',
  expiresAt: '2026-12-12T12:15:00.000Z',
  invoiceVersion: 1,
}
const at = new Date('2026-12-12T12:00:00Z')

describe('hybrid invoice signatures', () => {
  it('signs and verifies (both algorithms)', () => {
    const env = signInvoice(fields, key, { now: at })
    expect(env.algorithms).toEqual(['ed25519', 'ml-dsa-65'])
    expect(env.mlDsa65.length / 2).toBe(3309) // ML-DSA-65 signature size (FIPS 204)
    expect(env.ed25519.length / 2).toBe(64)
    expect(verifyInvoice(fields, env, [pub], at)).toEqual({ valid: true, keyId: 'nomi-k1' })
  })

  it('detects any tampered field (destination substitution, amount)', () => {
    const env = signInvoice(fields, key, { now: at })
    for (const t of [{ merchantDestination: 'Attacker1111111111111111111111111111111111' }, { settlementAmount: '100000001' }, { expiresAt: '2027-01-01T00:00:00.000Z' }]) {
      const r = verifyInvoice({ ...fields, ...t }, env, [pub], at)
      expect(r.valid).toBe(false)
    }
  })

  it('rejects downgrade (one algorithm stripped)', () => {
    const env = signInvoice(fields, key, { now: at })
    expect(verifyInvoice(fields, { ...env, mlDsa65: '' }, [pub], at)).toEqual({ valid: false, reason: 'DOWNGRADE' })
    expect(verifyInvoice(fields, { ...env, algorithms: ['ed25519'] as any }, [pub], at)).toEqual({ valid: false, reason: 'DOWNGRADE' })
  })

  it('rejects when only the ML-DSA signature is forged', () => {
    const env = signInvoice(fields, key, { now: at })
    const other = generateKeyPair('nomi-k1', new Uint8Array(32).fill(9), CREATED)
    const forged = signInvoice(fields, other, { now: at })
    expect(verifyInvoice(fields, { ...env, mlDsa65: forged.mlDsa65 }, [pub], at)).toEqual({ valid: false, reason: 'MLDSA_INVALID' })
    expect(verifyInvoice(fields, { ...env, ed25519: forged.ed25519 }, [pub], at)).toEqual({ valid: false, reason: 'ED25519_INVALID' })
  })

  it('enforces key revocation, expiry and unknown keys', () => {
    const env = signInvoice(fields, key, { now: at })
    expect(verifyInvoice(fields, env, [{ ...pub, revokedAt: '2026-12-10T00:00:00Z' }], at).valid).toBe(false)
    expect(verifyInvoice(fields, env, [pub], new Date('2027-07-01T00:00:00Z'))).toEqual({ valid: false, reason: 'KEY_EXPIRED' })
    expect(verifyInvoice(fields, env, [], at)).toEqual({ valid: false, reason: 'UNKNOWN_KEY' })
    expect(() => signInvoice(fields, key, { now: new Date('2027-07-01T00:00:00Z') })).toThrow(/expired/)
  })

  it('canonical serialization is stable and rejects ambiguity', () => {
    const a = new TextDecoder().decode(canonicalize(fields, 'nomi-k1'))
    expect(a.split('\n')[0]).toBe('NOMI-INVOICE-RECORD')
    expect(a).toContain('settlementAmount=100000000')
    expect(() => canonicalize({ ...fields, merchantId: 'x\nsettlementAmount=1' }, 'k')).toThrow()
  })

  it('deterministic test vector (ed25519 + deterministic ML-DSA)', () => {
    const e1 = signInvoice(fields, key, { now: at, deterministic: true })
    const e2 = signInvoice(fields, key, { now: at, deterministic: true })
    expect(e1).toEqual(e2)
    // Pin public keys and digest so any serialization or derivation change is caught.
    expect(toHex(key.ed25519PublicKey)).toMatchInlineSnapshot(`"88972adbc708e1ead4b7d6190e1eef8c553c516811192d56d73584e6a748ce16"`)
    expect(e1.payloadDigest).toMatchInlineSnapshot(`"5db7d7353c22eccbc11e69e84023b88a5f3ecd171f142c0967f872a5853f3a37"`)
  })

  it('key export/import round-trips', () => {
    const k2 = importKeyPair(exportKeyPair(key))
    const env = signInvoice(fields, k2, { now: at })
    expect(verifyInvoice(fields, env, [pub], at).valid).toBe(true)
  })
})
