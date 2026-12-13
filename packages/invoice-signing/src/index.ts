/**
 * Hybrid signatures for Nomi-issued invoice records (vision §13): Ed25519 AND ML-DSA-65 (FIPS 204), both required.
 *
 * Scope boundary: this protects the integrity of Nomi's own invoice records (merchant destination, amount,
 * mint, expiry). It does NOT make Solana transactions or MWA authorization post-quantum secure.
 *
 * Primitives come from @noble/curves and @noble/hashes (independently audited) and @noble/post-quantum (self-audited
 * by its author, NOT independently audited as of 0.8). Both signatures are required, so a flaw in the ML-DSA code alone
 * cannot forge an invoice. Nothing here
 * implements cryptography itself. Private keys live only on the server.
 */
import { ed25519 } from '@noble/curves/ed25519.js'
import { sha256 } from '@noble/hashes/sha2.js'
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js'
import type { InvoiceSignatureEnvelope } from '@nomi/shared'

export const SERIALIZATION_VERSION = 1
const DOMAIN = 'NOMI-INVOICE-RECORD'
const MLDSA_CONTEXT = new TextEncoder().encode('nomi-invoice-v1')

/** Exactly the fields that are signed. Order and types are fixed by SERIALIZATION_VERSION. */
export interface SignedInvoiceFields {
  invoiceId: string
  merchantId: string
  merchantDestination: string
  cluster: string
  settlementMint: string
  settlementAmount: string
  fiatAmount: string
  currency: string
  expiresAt: string
  invoiceVersion: number
}

const FIELD_ORDER: (keyof SignedInvoiceFields)[] = [
  'invoiceId',
  'merchantId',
  'merchantDestination',
  'cluster',
  'settlementMint',
  'settlementAmount',
  'fiatAmount',
  'currency',
  'expiresAt',
  'invoiceVersion',
]

/**
 * Canonical serialization v1: domain, version and key id, then each field as `name=value` lines, in fixed order.
 * Values are validated (no newlines / '=' ambiguity) so two different records can never serialize identically.
 */
export function canonicalize(fields: SignedInvoiceFields, keyId: string, version = SERIALIZATION_VERSION): Uint8Array {
  if (version !== SERIALIZATION_VERSION) throw new SigningError(`Unsupported serialization version ${version}`)
  const lines = [`${DOMAIN}`, `v=${version}`, `kid=${safe(keyId)}`]
  for (const k of FIELD_ORDER) {
    const v = fields[k]
    if (v === undefined || v === null) throw new SigningError(`Missing field ${k}`)
    lines.push(`${k}=${safe(String(v))}`)
  }
  return new TextEncoder().encode(lines.join('\n'))
}

function safe(v: string): string {
  if (/[\n\r\0]/.test(v)) throw new SigningError('Field contains forbidden control characters')
  return v
}

export interface SigningKeyPair {
  keyId: string
  createdAt: string
  expiresAt: string
  ed25519SecretKey: Uint8Array
  ed25519PublicKey: Uint8Array
  mlDsaSecretKey: Uint8Array
  mlDsaPublicKey: Uint8Array
}

export interface PublicKeyRecord {
  keyId: string
  createdAt: string
  expiresAt: string
  revokedAt: string | null
  algorithms: ['ed25519', 'ml-dsa-65']
  ed25519PublicKey: string // hex
  mlDsa65PublicKey: string // hex
}

/** Generate a key pair from a 32-byte seed (from the platform CSPRNG in production; fixed only in test vectors). */
export function generateKeyPair(keyId: string, seed: Uint8Array, createdAt: Date, validityDays = 180): SigningKeyPair {
  if (seed.length !== 32) throw new SigningError('Seed must be 32 bytes')
  // Independent sub-seeds per algorithm via domain-separated hashing.
  const edSeed = sha256(concat(new TextEncoder().encode('nomi/ed25519/'), seed))
  const pqSeed = sha256(concat(new TextEncoder().encode('nomi/ml-dsa-65/'), seed))
  const ed = ed25519.keygen(edSeed)
  const pq = ml_dsa65.keygen(pqSeed)
  return {
    keyId,
    createdAt: createdAt.toISOString(),
    expiresAt: new Date(createdAt.getTime() + validityDays * 86_400_000).toISOString(),
    ed25519SecretKey: ed.secretKey,
    ed25519PublicKey: ed.publicKey,
    mlDsaSecretKey: pq.secretKey,
    mlDsaPublicKey: pq.publicKey,
  }
}

export function publicRecord(k: SigningKeyPair, revokedAt: string | null = null): PublicKeyRecord {
  return {
    keyId: k.keyId,
    createdAt: k.createdAt,
    expiresAt: k.expiresAt,
    revokedAt,
    algorithms: ['ed25519', 'ml-dsa-65'],
    ed25519PublicKey: toHex(k.ed25519PublicKey),
    mlDsa65PublicKey: toHex(k.mlDsaPublicKey),
  }
}

export function signInvoice(fields: SignedInvoiceFields, key: SigningKeyPair, opts: { now?: Date; deterministic?: boolean } = {}): InvoiceSignatureEnvelope {
  const now = opts.now ?? new Date()
  if (now >= new Date(key.expiresAt)) throw new SigningError(`Signing key ${key.keyId} has expired`)
  const msg = canonicalize(fields, key.keyId)
  const edSig = ed25519.sign(msg, key.ed25519SecretKey)
  const pqSig = ml_dsa65.sign(msg, key.mlDsaSecretKey, { context: MLDSA_CONTEXT, ...(opts.deterministic ? { extraEntropy: false } : {}) })
  return {
    serializationVersion: SERIALIZATION_VERSION,
    keyId: key.keyId,
    algorithms: ['ed25519', 'ml-dsa-65'],
    ed25519: toHex(edSig),
    mlDsa65: toHex(pqSig),
    payloadDigest: toHex(sha256(msg)),
  }
}

export type VerifyFailure =
  | 'UNKNOWN_KEY'
  | 'KEY_REVOKED'
  | 'KEY_EXPIRED'
  | 'DOWNGRADE'
  | 'BAD_VERSION'
  | 'DIGEST_MISMATCH'
  | 'ED25519_INVALID'
  | 'MLDSA_INVALID'
  | 'MALFORMED'

export type VerifyResult = { valid: true; keyId: string } | { valid: false; reason: VerifyFailure }

/**
 * Hybrid verification: BOTH signatures must be valid. Any missing algorithm is a downgrade and fails.
 * `signedAt` (the invoice creation time) must fall inside the key's validity and before any revocation.
 */
export function verifyInvoice(fields: SignedInvoiceFields, env: InvoiceSignatureEnvelope, keys: PublicKeyRecord[], signedAt: Date): VerifyResult {
  try {
    if (env.serializationVersion !== SERIALIZATION_VERSION) return { valid: false, reason: 'BAD_VERSION' }
    if (!Array.isArray(env.algorithms) || env.algorithms.length !== 2 || env.algorithms[0] !== 'ed25519' || env.algorithms[1] !== 'ml-dsa-65' || !env.ed25519 || !env.mlDsa65) {
      return { valid: false, reason: 'DOWNGRADE' }
    }
    const key = keys.find((k) => k.keyId === env.keyId)
    if (!key) return { valid: false, reason: 'UNKNOWN_KEY' }
    if (key.revokedAt && signedAt >= new Date(key.revokedAt)) return { valid: false, reason: 'KEY_REVOKED' }
    if (signedAt < new Date(key.createdAt) || signedAt >= new Date(key.expiresAt)) return { valid: false, reason: 'KEY_EXPIRED' }
    const msg = canonicalize(fields, env.keyId, env.serializationVersion)
    if (toHex(sha256(msg)) !== env.payloadDigest) return { valid: false, reason: 'DIGEST_MISMATCH' }
    if (!ed25519.verify(fromHex(env.ed25519), msg, fromHex(key.ed25519PublicKey))) return { valid: false, reason: 'ED25519_INVALID' }
    if (!ml_dsa65.verify(fromHex(env.mlDsa65), msg, fromHex(key.mlDsa65PublicKey), { context: MLDSA_CONTEXT })) return { valid: false, reason: 'MLDSA_INVALID' }
    return { valid: true, keyId: key.keyId }
  } catch {
    return { valid: false, reason: 'MALFORMED' }
  }
}

/** Serialize a key pair for secret storage (env var / secret manager). Never ship this to clients. */
export function exportKeyPair(k: SigningKeyPair): string {
  return Buffer.from(
    JSON.stringify({ ...k, ed25519SecretKey: toHex(k.ed25519SecretKey), ed25519PublicKey: toHex(k.ed25519PublicKey), mlDsaSecretKey: toHex(k.mlDsaSecretKey), mlDsaPublicKey: toHex(k.mlDsaPublicKey) }),
  ).toString('base64')
}

export function importKeyPair(b64: string): SigningKeyPair {
  const o = JSON.parse(Buffer.from(b64, 'base64').toString('utf8'))
  return { ...o, ed25519SecretKey: fromHex(o.ed25519SecretKey), ed25519PublicKey: fromHex(o.ed25519PublicKey), mlDsaSecretKey: fromHex(o.mlDsaSecretKey), mlDsaPublicKey: fromHex(o.mlDsaPublicKey) }
}

export class SigningError extends Error {
  override name = 'SigningError'
}

export function toHex(b: Uint8Array): string {
  let s = ''
  for (const x of b) s += x.toString(16).padStart(2, '0')
  return s
}

export function fromHex(h: string): Uint8Array {
  if (!/^([0-9a-f]{2})*$/i.test(h)) throw new SigningError('Invalid hex')
  const out = new Uint8Array(h.length / 2)
  for (let i = 0; i < out.length; i++) out[i] = parseInt(h.slice(i * 2, i * 2 + 2), 16)
  return out
}

function concat(a: Uint8Array, b: Uint8Array) {
  const o = new Uint8Array(a.length + b.length)
  o.set(a)
  o.set(b, a.length)
  return o
}
