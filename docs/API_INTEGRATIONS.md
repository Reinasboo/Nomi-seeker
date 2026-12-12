# External API integrations

## CoinGecko / GeckoTerminal (`packages/coingecko`)

| Plan | Coins base | On-chain base | Auth header | Client rate budget |
|---|---|---|---|---|
| `public` | `https://api.coingecko.com/api/v3` | `https://api.geckoterminal.com/api/v2` | none | 25/min |
| `demo` | `https://api.coingecko.com/api/v3` | `{coins}/onchain` | `x-cg-demo-api-key` | 30/min |
| `pro` / `analyst` | `https://pro-api.coingecko.com/api/v3` | `{coins}/onchain` | `x-cg-pro-api-key` | 250 / 500/min |

Observed live (2026-12-12): keyless `simple/token_price` allows only one contract per call; keyless `/onchain/*` on the CoinGecko host returns 401; the public GeckoTerminal API serves the same on-chain data keyless. GeckoTerminal token responses carry no per-price timestamp, so `priceTimestamp` is the observation time (recorded as a note on every observation).

Every response is validated with zod; numbers are normalized to decimal strings (truncated, never rounded up); missing values stay `null` and mark `dataQuality` `PARTIAL` / `MISSING`. Retries: bounded exponential backoff on 429/5xx/network, honoring `Retry-After`. Caching: 60 s TTL for observations (never served past TTL), 5 min for context, in-flight de-duplication. Usage counters per endpoint are exposed at `GET /metrics`.

Holder distribution, mint/freeze authority and GT score are displayed as **signals**, never as safety verdicts.

The hackathon Analyst access, if still offered, must be claimed by the team before its deadline; commercial use after promotional access must be verified against CoinGecko's terms.

## Jupiter Swap API V2 (`packages/jupiter`)

Base `https://api.jup.ag/swap/v2`, optional `x-api-key`. Keyless 0.5 req/s (client throttles), free key 1 req/s.

- `GET /build?inputMint&outputMint&amount&taker&slippageBps[&maxAccounts]` → `computeBudgetInstructions`, `setupInstructions`, `swapInstruction`, `cleanupInstruction`, `addressesByLookupTableAddress`, `otherAmountThreshold`, `priceImpactPct` (ratio). Used for every swap in Nomi.
- `GET /order` + `POST /execute` → implemented in the client for single-swap managed execution; not used for composed baskets (`/order` transactions cannot be modified). `/execute` is never retried automatically.
- Swap instruction layout verified live: `route_v2` discriminator `bb64facc31c4af14`, then `in_amount u64`, `quoted_out_amount u64`, `slippage_bps u16`, `platform_fee_bps u16`, `positive_slippage_bps u16`, route plan. `shared_accounts_route_v2` (`d19853937cfed8e9`) adds a leading `id u8`. Anything else is rejected by the validator.
- "No route" (HTTP 400) is a normal outcome mapped to `NO_ROUTE`, not an exception.

## Solana RPC (`packages/solana`)

`getBalance`, `getTokenAccountsByOwner` (Token + Token-2022, jsonParsed) filtered to canonical ATAs, `getLatestBlockhash`, `simulateTransaction` (sigVerify false, replaceRecentBlockhash, account post-state), `getMultipleAccounts`, `sendTransaction` (preflight on), `getSignatureStatuses` (history), `getBlockHeight`, `getTransaction` (jsonParsed, v0). Public endpoints rate-limit heavily (observed 429 on `getTokenLargestAccounts`); production should use a dedicated RPC.

## Supabase

Postgres + RLS. The API uses a privileged connection; RLS protects any direct client access. Session JWTs are signed with `SUPABASE_JWT_SECRET` (role `authenticated`, `sub` = `users.id`).
