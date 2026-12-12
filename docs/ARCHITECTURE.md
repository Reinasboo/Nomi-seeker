# Architecture

## Components

```
┌────────────── Android (Seeker) ──────────────┐        ┌──────────────── services/api (Hono, Node) ────────────────┐
│ apps/mobile  Expo + RN, expo-router           │ HTTPS  │ auth (wallet signature → JWT)   merchants   invoices       │
│  • MWA (@wallet-ui/react-native-kit)          │◀──────▶│ payments: state machine, plan, validate, submit, reconcile │
│  • on-device tx validation                    │        │ worker: reconcile, expire invoices, webhooks               │
│  • camera QR, deep links, secure storage      │        │ market (CoinGecko)   quotes (Jupiter)   chain (Solana RPC)  │
└───────────────────────────────────────────────┘        └───────────────┬───────────────┬───────────────┬────────────┘
                                                                          │               │               │
                                            Postgres (Supabase / PGlite)  │  CoinGecko /  │   Jupiter     │  Solana RPC
                                            + RLS                         │  GeckoTerminal│   Swap API V2 │
```

Domain logic lives in framework-free packages so the API, scripts and mobile app share one implementation:

| Package | Responsibility | Depends on |
|---|---|---|
| `@nomi/shared` | bigint amount math, state machine, types, mints, errors | – |
| `@nomi/coingecko` | validated client, rate limiter, retries, TTL cache, market observations/context, fixture provider | shared, zod |
| `@nomi/jupiter` | Swap API V2 client, `QuoteProvider` interface, `enforcedMinimumOutput` | shared, zod |
| `@nomi/spend-engine` | spendable balances, eligibility, optimizer, explanations, policy validation, baseline, fixture quotes | shared, jupiter (types) |
| `@nomi/transaction-validator` | allow-list validator, Jupiter `route_v2` decoding | shared, @solana/kit |
| `@nomi/solana` | wallet reader, composer, simulation, submission, chain status, settlement verification, payment builder | shared, jupiter, validator, @solana/kit |
| `@nomi/invoice-signing` | hybrid Ed25519 + ML-DSA-65 signatures, canonical serialization, key records | @noble/* |

## Key design rules

- **Amounts:** every token amount is a bigint of base units (strings over JSON, `NUMERIC(39,0)` in Postgres, `pg` NUMERIC parsed as string). Floats are used only for market *signals* (volatility).
- **Authority of data:** balances come only from Solana RPC; market data never stands in for a balance. Prices from CoinGecko are references; Jupiter quotes are executable.
- **Determinism:** the optimizer is pure given inputs and quotes; ties are broken by mint order. Tested for identical outputs.
- **Policy priority:** protocol safety → customer hard rules → merchant acceptance → data quality/market → soft preferences → cost. Hard exclusions are final.
- **Fail closed:** unknown instructions, unknown Jupiter discriminators, undeclared lookup tables, signer mismatches, or any byte difference between approved and signed messages reject the payment.
- **Chain is the source of truth for settlement:** receipts and merchant notifications only after `verifySettlement` confirms merchant delta, mint, memo and customer bounds.

## Optimizer

1. Evaluate each holding (spendable balance, rules, merchant list, identity, freshness, liquidity).
2. **Probe** one Jupiter quote per usable swap asset at ~the full invoice size; exclude on no route, price impact above `min(user, merchant)`, or discrepancy vs CoinGecko reference above `maxPriceDiscrepancyBps`.
3. **Search** all subsets (≤ `maxSwapsPerTransaction` swaps; the settlement asset itself is free). Within a subset, fill cheapest marginal cost first (optimal for linear costs). Score = Σ value × (execution cost bps + preference bps) + per-conversion penalty.
4. **Firm** quotes at exact amounts (up to 3 resizing iterations); if any falls short, try the next-ranked allocation. Baskets use `maxAccounts=26` so all swaps fit one transaction.
5. Output a `PaymentPlan` with contributions, guaranteed output (on-chain-enforced minimums), costs, remaining/protected balances, decisions and rendered reasons.

## Transaction layout (one v0 transaction)

`SetComputeUnitLimit` (simulation × 1.2) · `SetComputeUnitPrice` (Jupiter suggestion, capped) · deduplicated Jupiter setup (ATA create, SOL wrap) · swap₁ … swapₙ · cleanup (unwrap) · merchant USDC ATA `CreateIdempotent` · `TransferChecked(customer → merchant, exact invoice amount)` · SPL Memo `nomi:<invoice reference>`. Lookup tables from `/build` are merged; size must be ≤ 1232 bytes.

## Payment state machine

```
CREATED → AWAITING_WALLET → WALLET_CONNECTED → READING_BALANCES → GATHERING_MARKET_DATA → EVALUATING_POLICIES
→ GENERATING_QUOTES → BUILDING_PAYMENT_PLAN → VALIDATING_TRANSACTION → AWAITING_APPROVAL → SUBMITTED → CONFIRMING → SETTLED
side states: QUOTE_EXPIRED, CANCELLED, REJECTED, FAILED (retryable), RECONCILIATION_REQUIRED (chain-resolved only)
```

Transitions are optimistic (`row_version`) and audited. Once `SUBMITTED`, an intent can only move by chain evidence: `SETTLED`, `FAILED` (on-chain error, or blockhash expired without landing), or stay `CONFIRMING/RECONCILIATION_REQUIRED`.

## Data model

See `supabase/migrations/20261212000001_nomi_schema.sql`: users, merchants, merchant_wallets, customer_wallets, spending_profiles, spending_rules, merchant_acceptance_rules, invoices, payment_intents, payment_quotes, transactions, payment_receipts, market_data_snapshots, audit_events, plus idempotency_keys, auth_nonces, notifications. Partial unique indexes enforce one active intent per invoice+wallet, one settled intent per invoice, one active settlement wallet per merchant/network, one current acceptance policy.

## Mobile app structure

`src/app` (expo-router): onboarding, `(customer)` tabs (home, wallet, spend, activity, settings), `scan`, `pay/[reference]` (invoice → plan → approval → signing → confirmation), `receipt/[intentId]`, `rules`, `merchant-setup`, `(merchant)` tabs (overview, invoices, transactions, acceptance, business), `merchant/new-invoice`, `merchant/invoice/[id]`. `src/lib`: API client, session (MWA + wallet login), on-device signing guard, QR parser, storage. `src/ui`: design tokens and components.
