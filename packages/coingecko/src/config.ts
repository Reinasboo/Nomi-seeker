import { NomiError } from '@nomi/shared'

/**
 * CoinGecko API plans. Endpoint availability and auth headers differ per plan:
 * - public: keyless. Coin endpoints at api.coingecko.com; on-chain data via the public GeckoTerminal API
 *   (api.geckoterminal.com/api/v2), which CoinGecko operates. Low rate limits, 1 contract per token_price.
 * - demo:   api.coingecko.com/api/v3 + header x-cg-demo-api-key; on-chain under /onchain.
 * - pro / analyst: pro-api.coingecko.com/api/v3 + header x-cg-pro-api-key; on-chain under /onchain
 *   (holders / top-holders / security endpoints require paid plans).
 */
export type CoinGeckoPlan = 'public' | 'demo' | 'pro' | 'analyst'

export interface CoinGeckoConfig {
  plan: CoinGeckoPlan
  apiKey?: string
  /** Override base URL for coin endpoints (defaults per plan). */
  baseUrl?: string
  /** Requests per minute budget enforced client-side. */
  requestsPerMinute?: number
  timeoutMs?: number
  maxRetries?: number
  /** Inject fetch for tests. */
  fetchImpl?: typeof fetch
}

export interface ResolvedCoinGeckoConfig {
  plan: CoinGeckoPlan
  coinsBaseUrl: string
  onchainBaseUrl: string
  headers: Record<string, string>
  requestsPerMinute: number
  timeoutMs: number
  maxRetries: number
  fetchImpl: typeof fetch
}

export function resolveCoinGeckoConfig(cfg: CoinGeckoConfig): ResolvedCoinGeckoConfig {
  const headers: Record<string, string> = { accept: 'application/json' }
  let coinsBaseUrl: string
  let onchainBaseUrl: string
  let rpm: number
  switch (cfg.plan) {
    case 'public':
      coinsBaseUrl = cfg.baseUrl ?? 'https://api.coingecko.com/api/v3'
      onchainBaseUrl = 'https://api.geckoterminal.com/api/v2'
      rpm = 25
      break
    case 'demo':
      if (!cfg.apiKey) throw new NomiError('CONFIG', 'COINGECKO_API_KEY is required for the demo plan')
      coinsBaseUrl = cfg.baseUrl ?? 'https://api.coingecko.com/api/v3'
      onchainBaseUrl = `${coinsBaseUrl}/onchain`
      headers['x-cg-demo-api-key'] = cfg.apiKey
      rpm = 30
      break
    case 'pro':
    case 'analyst':
      if (!cfg.apiKey) throw new NomiError('CONFIG', `COINGECKO_API_KEY is required for the ${cfg.plan} plan`)
      coinsBaseUrl = cfg.baseUrl ?? 'https://pro-api.coingecko.com/api/v3'
      onchainBaseUrl = `${coinsBaseUrl}/onchain`
      headers['x-cg-pro-api-key'] = cfg.apiKey
      rpm = cfg.plan === 'analyst' ? 500 : 250
      break
  }
  return {
    plan: cfg.plan,
    coinsBaseUrl: coinsBaseUrl.replace(/\/$/, ''),
    onchainBaseUrl: onchainBaseUrl.replace(/\/$/, ''),
    headers,
    requestsPerMinute: cfg.requestsPerMinute ?? rpm,
    timeoutMs: cfg.timeoutMs ?? 8_000,
    maxRetries: cfg.maxRetries ?? 2,
    fetchImpl: cfg.fetchImpl ?? globalThis.fetch.bind(globalThis),
  }
}

/** Which data categories a plan can serve (vision §2 F). */
export function planCapabilities(plan: CoinGeckoPlan) {
  const paid = plan === 'pro' || plan === 'analyst'
  return {
    tokenMetadata: true,
    referencePricing: true,
    onchainTokens: true,
    onchainPools: true,
    onchainOhlcv: true,
    onchainTrades: true,
    /** Holder counts / distribution are in the token info endpoint on all plans (GeckoTerminal). */
    holderDistribution: true,
    /** Dedicated top-holders endpoint is paid-only. */
    topHolders: paid,
    batchTokenPrice: plan !== 'public',
  }
}

export const COINGECKO_ATTRIBUTION = {
  text: 'Market data provided by CoinGecko and GeckoTerminal',
  coingeckoUrl: 'https://www.coingecko.com/en/api',
  geckoterminalUrl: 'https://www.geckoterminal.com',
} as const
