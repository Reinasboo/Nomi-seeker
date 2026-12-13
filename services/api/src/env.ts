import { z } from 'zod'

/** The JWKS URL is public: used as an HMAC secret it would let anyone forge sessions. */
const notPublicUrl = (v: string) => !/^https?:\/\//i.test(v)

/** Centralized, validated backend configuration. Secrets never leave the server. */
const Env = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().default(8787),
  PUBLIC_APP_URL: z.string().url().default('http://localhost:8787'),
  /** `mainnet` is accepted as an alias of `mainnet-beta`. */
  SOLANA_CLUSTER: z.preprocess((v) => (v === 'mainnet' ? 'mainnet-beta' : v), z.enum(['devnet', 'mainnet-beta']).default('devnet')),
  SOLANA_RPC_URL: z.string().url().optional(),
  DATABASE_URL: z.string().optional(),
  /** PEM root certificate for the database (Supabase: services/api/supabase-ca.crt). */
  DATABASE_CA_CERT: z.string().optional(),
  /** false when migrations are applied by the Supabase CLI and the API role has no DDL rights. */
  MIGRATE_ON_BOOT: z.enum(['true', 'false']).default('true'),
  /** Bearer secret for POST /internal/tick (scheduled background work on serverless hosts). */
  CRON_SECRET: z.string().min(32).optional(),
  PGLITE_DATA_DIR: z.string().optional(),
  SESSION_JWT_SECRET: z.string().min(32).refine(notPublicUrl, 'must be a secret, not a URL').optional(),
  SUPABASE_JWT_SECRET: z.string().min(32).refine(notPublicUrl, 'must be a secret, not a URL').optional(),
  COINGECKO_API_PLAN: z.enum(['public', 'demo', 'pro', 'analyst']).default('public'),
  COINGECKO_API_KEY: z.string().optional(),
  COINGECKO_API_BASE_URL: z.string().url().optional(),
  MARKET_DATA_PROVIDER: z.enum(['coingecko', 'fixture']).default('coingecko'),
  JUPITER_API_KEY: z.string().optional(),
  JUPITER_API_BASE_URL: z.string().url().optional(),
  INVOICE_SIGNING_KEY: z.string().optional(),
  INVOICE_DEFAULT_EXPIRY_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),
  MAX_CU_PRICE_MICROLAMPORTS: z.coerce.bigint().default(2_000_000n),
  RECONCILE_INTERVAL_MS: z.coerce.number().int().default(15_000),
  CONFIRM_WAIT_MS: z.coerce.number().int().min(0).max(60_000).default(25_000),
  CORS_ORIGINS: z.string().default('*'),
  /** Operator token for GET /metrics. When unset, /metrics is disabled. */
  METRICS_TOKEN: z.string().min(24).optional(),
  /** Trust X-Forwarded-For (only behind a proxy you control). */
  TRUST_PROXY: z.enum(['true', 'false']).default('false'),
  RATE_LIMIT_ENABLED: z.enum(['true', 'false']).default('true'),
})

export type AppEnv = z.infer<typeof Env>

export function loadEnv(source: Record<string, string | undefined> = process.env): AppEnv {
  // A blank line copied from .env.example (`KEY=`) means unset, not an empty value.
  const r = Env.safeParse(Object.fromEntries(Object.entries(source).filter(([, v]) => v !== '')))
  if (!r.success) {
    throw new Error('Invalid environment configuration:\n' + r.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n'))
  }
  const env = r.data
  if (env.SOLANA_CLUSTER === 'mainnet-beta' && env.MARKET_DATA_PROVIDER === 'coingecko' && !env.COINGECKO_API_KEY)
    console.warn('[env] mainnet without COINGECKO_API_KEY: pool composition needs a paid plan, so every swap asset will be restricted (liquidity unknown)')
  if (env.NODE_ENV === 'production') {
    if (!env.DATABASE_URL) throw new Error('DATABASE_URL is required in production')
    if (!env.SESSION_JWT_SECRET && !env.SUPABASE_JWT_SECRET) throw new Error('SESSION_JWT_SECRET or SUPABASE_JWT_SECRET is required in production')
    if (env.MARKET_DATA_PROVIDER === 'fixture') throw new Error('Fixture market data is not allowed in production')
    if (!env.PUBLIC_APP_URL.startsWith('https://')) throw new Error('PUBLIC_APP_URL must be https in production')
    if (env.SOLANA_CLUSTER === 'mainnet-beta' && !env.SOLANA_RPC_URL) console.warn('[env] mainnet without SOLANA_RPC_URL: public RPC is heavily rate limited')
    if (env.SOLANA_CLUSTER === 'mainnet-beta' && !env.JUPITER_API_KEY) console.warn('[env] mainnet without JUPITER_API_KEY: keyless Jupiter is limited to 0.5 req/s for all users')
    if (env.CORS_ORIGINS === '*') console.warn('[env] CORS_ORIGINS is *; restrict it if any browser client uses this API')
  }
  return env
}
