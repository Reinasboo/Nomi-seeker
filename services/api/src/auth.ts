import { ed25519 } from '@noble/curves/ed25519.js'
import { getBase58Encoder } from '@solana/kit'
import { NomiError, looksLikeSolanaAddress } from '@nomi/shared'
import { sign, verify } from 'hono/jwt'
import type { Db } from './db'

/**
 * Wallet-signature authentication (Sign-In With Solana style). The customer or merchant signs a one-time message
 * through their wallet (MWA signMessages); the server verifies the Ed25519 signature against the wallet public key.
 * Nonces are single-use and expire (replay protection for signed application messages).
 *
 * Session tokens are HS256 JWTs. When SUPABASE_JWT_SECRET is used, tokens carry role=authenticated and
 * sub=<users.id>, so the same token satisfies Supabase RLS (auth.uid()) for any direct client reads.
 */
export const NONCE_TTL_MS = 5 * 60_000

export function buildSignInMessage(p: { domain: string; address: string; nonce: string; purpose: 'login' | 'merchant_wallet'; issuedAt: string; cluster: string }): string {
  const statement = p.purpose === 'login' ? 'Sign in to Nomi. This does not authorize any payment.' : 'Verify this wallet as your Nomi merchant settlement wallet. This does not authorize any payment.'
  return [
    `${p.domain} wants you to sign in with your Solana account:`,
    p.address,
    '',
    statement,
    '',
    `URI: https://${p.domain}`,
    'Version: 1',
    `Chain ID: solana:${p.cluster}`,
    `Nonce: ${p.nonce}`,
    `Issued At: ${p.issuedAt}`,
  ].join('\n')
}

export async function createNonce(db: Db, address: string, purpose: 'login' | 'merchant_wallet', now = Date.now()) {
  if (!looksLikeSolanaAddress(address)) throw new NomiError('VALIDATION', 'Invalid wallet address')
  const b = new Uint8Array(16)
  crypto.getRandomValues(b)
  const nonce = [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
  await db.query('insert into auth_nonces (nonce, wallet_address, purpose, expires_at) values ($1, $2, $3, $4)', [nonce, address, purpose, new Date(now + NONCE_TTL_MS)])
  return { nonce, issuedAt: new Date(now).toISOString() }
}

/** Verify a signed sign-in message and consume its nonce exactly once. */
export async function verifySignedMessage(
  db: Db,
  p: { address: string; message: string; signatureBase58: string; purpose: 'login' | 'merchant_wallet'; domain: string; cluster: string },
  now = Date.now(),
): Promise<void> {
  const lines = p.message.split('\n')
  const nonce = lines.find((l) => l.startsWith('Nonce: '))?.slice(7)
  const issuedAt = lines.find((l) => l.startsWith('Issued At: '))?.slice(11)
  if (!nonce || !issuedAt) throw new NomiError('UNAUTHORIZED', 'Malformed sign-in message')
  const expected = buildSignInMessage({ domain: p.domain, address: p.address, nonce, purpose: p.purpose, issuedAt, cluster: p.cluster })
  if (expected !== p.message) throw new NomiError('UNAUTHORIZED', 'Sign-in message does not match the expected format, domain or cluster')
  let sig: Uint8Array
  let pub: Uint8Array
  try {
    sig = new Uint8Array(getBase58Encoder().encode(p.signatureBase58))
    pub = new Uint8Array(getBase58Encoder().encode(p.address))
  } catch {
    throw new NomiError('UNAUTHORIZED', 'Invalid signature encoding')
  }
  if (sig.length !== 64 || pub.length !== 32 || !ed25519.verify(sig, new TextEncoder().encode(p.message), pub)) {
    throw new NomiError('UNAUTHORIZED', 'Wallet signature is invalid')
  }
  const consumed = await db.query(
    'update auth_nonces set used_at = $4 where nonce = $1 and wallet_address = $2 and purpose = $3 and used_at is null and expires_at > $4 returning nonce',
    [nonce, p.address, p.purpose, new Date(now)],
  )
  if (consumed.length !== 1) throw new NomiError('UNAUTHORIZED', 'Nonce is unknown, expired or already used')
}

export interface Session {
  userId: string
  wallet: string
}

export async function issueSession(secret: string, s: Session, ttlSeconds = 12 * 3600): Promise<string> {
  const now = Math.floor(Date.now() / 1000)
  return sign({ sub: s.userId, wallet: s.wallet, role: 'authenticated', aud: 'authenticated', iat: now, exp: now + ttlSeconds }, secret, 'HS256')
}

export async function readSession(secret: string, token: string): Promise<Session> {
  try {
    const p = (await verify(token, secret, 'HS256')) as any
    if (typeof p.sub !== 'string' || typeof p.wallet !== 'string') throw new Error('claims')
    return { userId: p.sub, wallet: p.wallet }
  } catch {
    throw new NomiError('UNAUTHORIZED', 'Session is invalid or expired')
  }
}

/** Find or create the user owning a verified wallet. */
export async function upsertWalletUser(db: Db, wallet: string, cluster: string): Promise<string> {
  const existing = await db.query<{ id: string }>('select id from users where primary_wallet = $1', [wallet])
  let userId = existing[0]?.id
  if (!userId) {
    const r = await db.query<{ id: string }>('insert into users (primary_wallet) values ($1) on conflict (primary_wallet) do update set primary_wallet = excluded.primary_wallet returning id', [wallet])
    userId = r[0]!.id
  }
  await db.query(
    `insert into customer_wallets (user_id, wallet_address, network) values ($1, $2, $3)
     on conflict (wallet_address, network) do update set last_verified_at = now()`,
    [userId, wallet, cluster],
  )
  return userId
}
