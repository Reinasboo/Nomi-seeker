import { CoinGeckoClient, CoinGeckoMarketIntelligence, FixtureMarketProvider } from '@nomi/coingecko'
import { importKeyPair, publicRecord, type PublicKeyRecord } from '@nomi/invoice-signing'
import { JupiterClient, JupiterQuoteProvider } from '@nomi/jupiter'
import { NomiError, numberToPlainString, usdcMint } from '@nomi/shared'
import { createRpc, defaultRpcUrl } from '@nomi/solana'
import { SolanaGateway, UnavailableSwapProvider } from './chain'
import { Metrics, type AppContext, type FiatRateSource } from './context'
import { createPgDb, createPgliteDb, migrate, type Db } from './db'
import { loadEnv, type AppEnv } from './env'

export async function bootstrap(envSource: Record<string, string | undefined> = process.env): Promise<AppContext> {
  const env = loadEnv(envSource)
  const db: Db = env.DATABASE_URL ? await createPgDb(env.DATABASE_URL, env.DATABASE_CA_CERT) : await createPgliteDb(env.PGLITE_DATA_DIR ?? './.data/pglite')
  const applied = env.MIGRATE_ON_BOOT === 'true' ? await migrate(db) : []
  if (applied.length) console.log(`[db] applied migrations: ${applied.join(', ')}`)

  let coingecko: CoinGeckoClient | null = null
  let market
  if (env.MARKET_DATA_PROVIDER === 'fixture') {
    console.warn('[market] USING FIXTURE MARKET DATA — not live. Never use in production.')
    market = new FixtureMarketProvider({})
  } else {
    coingecko = new CoinGeckoClient({ plan: env.COINGECKO_API_PLAN, apiKey: env.COINGECKO_API_KEY, baseUrl: env.COINGECKO_API_BASE_URL })
    market = new CoinGeckoMarketIntelligence(coingecko)
  }

  const rpc = createRpc(env.SOLANA_RPC_URL ?? defaultRpcUrl(env.SOLANA_CLUSTER))
  let jupiter: JupiterQuoteProvider | null = null
  let quotes
  if (env.SOLANA_CLUSTER === 'mainnet-beta') {
    jupiter = new JupiterQuoteProvider(new JupiterClient({ apiKey: env.JUPITER_API_KEY, baseUrl: env.JUPITER_API_BASE_URL }), 30_000)
    quotes = jupiter
  } else {
    quotes = new UnavailableSwapProvider('Jupiter routes are mainnet-only')
  }

  const signingKey = env.INVOICE_SIGNING_KEY ? importKeyPair(env.INVOICE_SIGNING_KEY) : null
  const publicKeys: PublicKeyRecord[] = signingKey ? [publicRecord(signingKey)] : []
  if (signingKey && Date.parse(signingKey.expiresAt) - Date.now() < 14 * 86_400_000) {
    console.warn(`[signing] invoice signing key ${signingKey.keyId} expires ${signingKey.expiresAt}; rotate it (invoice creation fails after expiry)`)
  }
  const sessionSecret = env.SUPABASE_JWT_SECRET ?? env.SESSION_JWT_SECRET ?? devSecret(env)
  return {
    env,
    db,
    chain: new SolanaGateway(env.SOLANA_CLUSTER, rpc, jupiter),
    market,
    quotes,
    fiat: coingeckoFiat(coingecko, env),
    coingecko,
    signingKey,
    publicKeys,
    sessionSecret,
    domain: new URL(env.PUBLIC_APP_URL).host,
    now: Date.now,
    metrics: new Metrics(),
  }
}

function devSecret(env: AppEnv) {
  if (env.NODE_ENV === 'production') throw new Error('No session secret configured')
  console.warn('[auth] Using an ephemeral development session secret (sessions reset on restart).')
  const b = new Uint8Array(32)
  crypto.getRandomValues(b)
  return Buffer.from(b).toString('hex')
}

/**
 * Invoice pricing policy:
 *  - USD invoices settle 1:1 in USDC (par). The CoinGecko USDC/USD reference is recorded alongside for transparency.
 *  - EUR/GBP invoices use CoinGecko's USDC price in that currency at creation time, fixed for the invoice lifetime.
 */
export function coingeckoFiat(cg: CoinGeckoClient | null, env: AppEnv): FiatRateSource {
  return {
    async usdcRate(currency) {
      const ts = new Date().toISOString()
      if (currency === 'USD') {
        let note = 'policy: USD invoices settle 1:1 in USDC'
        if (cg) {
          try {
            const p = await cg.getFiatPrice('usd-coin', 'usd')
            note += `; CoinGecko USDC reference $${numberToPlainString(p.price)}`
          } catch {
            note += '; CoinGecko reference unavailable'
          }
        }
        return { rate: '1', source: note, timestamp: ts }
      }
      if (!cg) throw new NomiError('PROVIDER_UNAVAILABLE', `${currency} invoices need live CoinGecko rates (fixture mode supports USD only)`)
      const p = await cg.getFiatPrice('usd-coin', currency.toLowerCase() as 'eur' | 'gbp')
      return {
        rate: numberToPlainString(p.price),
        source: `CoinGecko simple/price usd-coin/${currency.toLowerCase()} (${env.COINGECKO_API_PLAN})`,
        timestamp: p.lastUpdatedAt ? new Date(p.lastUpdatedAt * 1000).toISOString() : ts,
      }
    },
  }
}

export { usdcMint }
