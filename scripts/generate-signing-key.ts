/**
 * Generate a hybrid (Ed25519 + ML-DSA-65) invoice signing key from the OS CSPRNG.
 * Prints INVOICE_SIGNING_KEY=<base64> for your secret manager. Never commit the output.
 * Usage: npx tsx scripts/generate-signing-key.ts [keyId] [validityDays]
 */
import { randomBytes } from 'node:crypto'
import { exportKeyPair, generateKeyPair, publicRecord } from '@nomi/invoice-signing'

const keyId = process.argv[2] ?? `nomi-${new Date().toISOString().slice(0, 10)}`
const days = Number(process.argv[3] ?? 180)
const key = generateKeyPair(keyId, new Uint8Array(randomBytes(32)), new Date(), days)
console.error(`# Public key record (safe to publish):\n${JSON.stringify(publicRecord(key), null, 2)}\n`)
console.log(`INVOICE_SIGNING_KEY=${exportKeyPair(key)}`)
