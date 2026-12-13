import { z } from 'zod'

/** Decimal-ish string or number from provider JSON; validated and normalized later. */
const num = z.union([z.string(), z.number()]).nullable().optional()

export const OnchainTokenAttributes = z.object({
  address: z.string(),
  name: z.string().nullable().optional(),
  symbol: z.string().nullable().optional(),
  decimals: z.number().int().nullable().optional(),
  coingecko_coin_id: z.string().nullable().optional(),
  price_usd: num,
  total_reserve_in_usd: num,
  volume_usd: z.object({ h24: num }).partial().nullable().optional(),
  market_cap_usd: num,
  fdv_usd: num,
})

export const OnchainToken = z.object({
  id: z.string(),
  type: z.literal('token'),
  attributes: OnchainTokenAttributes,
  relationships: z
    .object({ top_pools: z.object({ data: z.array(z.object({ id: z.string() })) }).optional() })
    .partial()
    .optional(),
})

export const OnchainTokenResponse = z.object({ data: OnchainToken })
export const OnchainTokensResponse = z.object({ data: z.array(OnchainToken) })

export const OnchainPool = z.object({
  id: z.string(),
  type: z.literal('pool'),
  attributes: z.object({
    address: z.string(),
    name: z.string().nullable().optional(),
    reserve_in_usd: num,
    /** Present only with include_composition=true. */
    base_token_liquidity_usd: num,
    quote_token_liquidity_usd: num,
    base_token_price_usd: num,
    quote_token_price_usd: num,
    pool_created_at: z.string().nullable().optional(),
    price_change_percentage: z.record(z.string(), num).nullable().optional(),
    volume_usd: z.record(z.string(), num).nullable().optional(),
    transactions: z
      .record(z.string(), z.object({ buys: z.number().optional(), sells: z.number().optional() }).passthrough())
      .nullable()
      .optional(),
  }),
  relationships: z
    .object({
      base_token: z.object({ data: z.object({ id: z.string() }) }),
      quote_token: z.object({ data: z.object({ id: z.string() }) }),
      dex: z.object({ data: z.object({ id: z.string() }) }),
    })
    .partial()
    .optional(),
})
export const OnchainPoolsResponse = z.object({ data: z.array(OnchainPool) })

export const OnchainTokenInfoResponse = z.object({
  data: z.object({
    attributes: z.object({
      address: z.string(),
      coingecko_coin_id: z.string().nullable().optional(),
      gt_score: z.number().nullable().optional(),
      gt_verified: z.boolean().nullable().optional(),
      holders: z
        .object({
          count: z.number().nullable().optional(),
          distribution_percentage: z.record(z.string(), num).nullable().optional(),
          last_updated: z.string().nullable().optional(),
        })
        .nullable()
        .optional(),
      mint_authority: z.string().nullable().optional(),
      freeze_authority: z.string().nullable().optional(),
      is_honeypot: z.union([z.string(), z.boolean()]).nullable().optional(),
    }),
  }),
})

export const OhlcvResponse = z.object({
  data: z.object({
    attributes: z.object({
      ohlcv_list: z.array(z.tuple([z.number(), z.number(), z.number(), z.number(), z.number(), z.number()])),
    }),
  }),
})

export const SimplePriceResponse = z.record(
  z.string(),
  z.object({ usd: z.number().optional(), last_updated_at: z.number().optional() }).passthrough(),
)
