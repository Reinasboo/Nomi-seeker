import { describe, expect, it } from 'vitest'
import { loadEnv } from '../src/env'

describe('environment', () => {
  it('accepts mainnet as an alias of mainnet-beta', () => {
    expect(loadEnv({ SOLANA_CLUSTER: 'mainnet', COINGECKO_API_KEY: 'x' }).SOLANA_CLUSTER).toBe('mainnet-beta')
  })
  it('rejects an unknown cluster', () => {
    expect(() => loadEnv({ SOLANA_CLUSTER: 'testnet' })).toThrow(/SOLANA_CLUSTER/)
  })
  it('treats blank values as unset', () => {
    const env = loadEnv({ SESSION_JWT_SECRET: '', SOLANA_RPC_URL: '', SOLANA_CLUSTER: '' })
    expect(env.SESSION_JWT_SECRET).toBeUndefined()
    expect(env.SOLANA_CLUSTER).toBe('devnet')
  })
  it('refuses the public JWKS URL as a session secret', () => {
    expect(() => loadEnv({ SUPABASE_JWT_SECRET: 'https://project.supabase.co/auth/v1/.well-known/jwks.json' })).toThrow(/not a URL/)
  })
})
