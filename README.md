<p align="center"><img src="assets/brand/nomi-lockup-light.png" alt="nomi" width="420"></p>

<p align="center"><b>Your wallet. Your rules. One payment.</b></p>

<p align="center">
  <img src="docs/media/store/01-home.png" width="24%"> <img src="docs/media/store/02-payment-plan.png" width="24%"> <img src="docs/media/store/03-approve.png" width="24%"> <img src="docs/media/store/06-merchant-invoice.png" width="24%">
</p>
<p align="center"><sub>Design mockups of the app screens — see <a href="docs/media/README.md">docs/media</a>. Brand: <a href="docs/BRAND.md">docs/BRAND.md</a>.</sub></p>

# Nomi

Nomi is a portfolio-aware spending intelligence and payment execution layer for Solana, built as a native Android app for the Solana Seeker. A customer scans a merchant's invoice. Nomi reads their real wallet balances, applies their own spending rules, uses CoinGecko / GeckoTerminal market data to decide which assets are eligible, finds executable Jupiter routes, and composes **one atomic transaction** that the customer authorizes in their wallet. The merchant receives USDC; Nomi verifies settlement on-chain before issuing a receipt.

> Status: see [docs/BUILD_STATUS.md](docs/BUILD_STATUS.md) for exactly what is implemented, tested and verified, and [docs/KNOWN_LIMITATIONS.md](docs/KNOWN_LIMITATIONS.md) for what is not. Nothing in this README is claimed beyond that evidence.

## What makes it different

Nomi does not claim multi-token checkout is new. Its differentiator is the combination of:

| Pillar | What it means in the code |
|---|---|
| Financial intent | Reserves, never-spend, allow-lists, % caps, spend-first, extra-confirmation rules (`packages/spend-engine`) |
| Market-aware eligibility | CoinGecko/GeckoTerminal liquidity, freshness, identity and reference-vs-executable discrepancy decide inclusion (`eligibility.ts`) |
| Portfolio-aware optimization | Deterministic subset search over eligible assets with firm Jupiter quotes (`optimizer.ts`) |
| Transparent execution | Every inclusion/exclusion has a reason code + evidence; explanations are rendered only from those records |
| Transaction safety | Allow-list validator inspects every instruction before signing — on the server *and again on the phone* |
| Verifiable settlement | Receipts only after independent on-chain verification (merchant delta, mint, memo, customer spend bounds) |

## Technical proof (read-only mainnet simulation)

`npx tsx scripts/technical-proof.ts` — results in [docs/TECHNICAL_PROOF.md](docs/TECHNICAL_PROOF.md):

- **Two-input basket SOL + JUP → USDC in one v0 transaction**: 1,114 bytes, 2 Jupiter swaps, allow-list validator 0 issues, simulation succeeded (180,822 CU), simulated merchant delta exactly the invoice amount.
- Single-asset SOL → USDC: 813 bytes, simulation succeeded, exact merchant delta.
- Not proven here: MWA signing on a Seeker and on-chain submission (no device / funded wallet in this environment).

## Measured optimizer comparison

`npm run optimizer:compare` — 100 seeded scenarios, fixture AMMs ([docs/OPTIMIZER_COMPARISON.md](docs/OPTIMIZER_COMPARISON.md)):

| | Single-asset baseline | Nomi |
|---|---|---|
| Payment success | 60 / 100 | 77 / 100 |
| Protected-balance violations | 7 | 0 |
| Asset-policy violations | 7 | 0 |

## Architecture

```
apps/mobile                 Native Android app (Expo + React Native, official Solana Mobile Expo Kit Wallet foundation, MWA)
services/api                TypeScript API (Hono) — auth, merchants, invoices, payment orchestration, reconciliation worker
packages/shared             Exact bigint amounts, payment state machine, domain types, canonical mints
packages/coingecko          CoinGecko + GeckoTerminal client (server-side), market intelligence, caching, usage stats
packages/jupiter            Jupiter Swap API V2 client (/build, /order, /execute), quote provider
packages/spend-engine       Wallet intelligence, policy engine, eligibility, basket optimizer, explanations, baseline
packages/solana             RPC wallet reader, transaction composer, simulation, submission, settlement verification
packages/transaction-validator  Allow-list instruction validator (shared by API and mobile)
packages/invoice-signing    Hybrid Ed25519 + ML-DSA-65 invoice record signatures
supabase/migrations         Postgres schema, constraints, indexes and Row Level Security
scripts/                    Technical proof, optimizer comparison, API smoke test, signing-key generator
docs/                       Architecture, decisions, threat model, test results, release checklist
```

Full design: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Decisions and trade-offs: [docs/TECHNICAL_DECISIONS.md](docs/TECHNICAL_DECISIONS.md).

### Payment flow

`intent → read balances (RPC) → market data (CoinGecko) → policies → Jupiter quotes → plan → build + validate + simulate → on-device validation → MWA signTransactions → byte-identical check + signature check → record signature → submit → confirm → verify settlement → receipt`

States follow a formal machine (`packages/shared/src/payment-state.ts`). A timeout after submission never resubmits: the payment moves to `RECONCILIATION_REQUIRED` and is resolved only from chain evidence.

## Tech stack

React Native 0.88 · Expo SDK 58 · expo-router · `@solana/kit` 8 · `@wallet-ui/react-native-kit` (MWA) · TanStack Query · expo-camera · Hono 5 · Postgres (Supabase / PGlite) · zod · Jupiter Swap API V2 · CoinGecko / GeckoTerminal API · `@noble/curves` + `@noble/post-quantum` · Vitest + fast-check.

## Solana Mobile integration

- Built from the official **Expo Kit Wallet** template (`solana-foundation/templates/mobile/expo-kit-wallet`).
- Wallet access only through **Mobile Wallet Adapter** (`useMobileWallet`): `connect`, `signMessages` (sign-in and merchant wallet proof), `signTransactions` (payments). Nomi never requests seed phrases or private keys.
- Payments use `signTransactions` (not sign-and-send) so the app can confirm the wallet returned the exact approved message before Nomi submits it.
- Native camera QR scanning, `nomi://pay/<ref>` deep links, Android share sheet, app-resume recovery of in-flight payments, wallet account-switch detection.
- Seeker Genesis Token is shown as optional information only; no Nomi feature requires it.

## CoinGecko integration

All requests are server-side (`packages/coingecko`); the API key never ships in the app. Endpoints used:

| Data | Endpoint (GeckoTerminal paths are mirrored under `/onchain` on keyed CoinGecko plans) | Used for |
|---|---|---|
| On-chain token (batch) | `/networks/solana/tokens/multi/{mints}` | price, reported liquidity, 24h volume, CoinGecko id |
| Token pools | `/networks/solana/tokens/{mint}/pools` | pool list, liquidity, transactions |
| Pool composition (paid plans) | `/networks/solana/pools/multi/{pools}?include_composition=true` | verified depth: only the SOL/USDC/USDT side of each pool counts as liquidity |
| Token info | `/networks/solana/tokens/{mint}/info` | holder distribution, mint/freeze authority (signals only) |
| Pool OHLCV | `/networks/solana/pools/{pool}/ohlcv/day` | realized volatility context |
| Coin price | `/simple/price` | USDC/EUR, USDC/GBP invoice rates; USDC/USD reference |

Where it changes decisions: verified liquidity below the user's or merchant's threshold → `EXCLUDED/LIQUIDITY_INSUFFICIENT`; stale data → `DATA_UNAVAILABLE/MARKET_DATA_STALE`; missing data → `DATA_UNAVAILABLE`; executable Jupiter value deviating from the reference by more than the configured bps → `EXCLUDED/PRICE_DISCREPANCY`; no verified identity → `EXCLUDED/IDENTITY_UNVERIFIED`. Each decision is persisted in `market_data_snapshots` with price, liquidity, timestamp, reason codes and policy version. Attribution is shown wherever the data appears. Details: [docs/API_INTEGRATIONS.md](docs/API_INTEGRATIONS.md).

## Jupiter integration

Swap API V2. `/build` returns raw Metis-routed instructions that Nomi composes into its own transaction (required for atomic baskets); `/order` + `/execute` is implemented in the client for single-swap managed execution but not used for baskets because its transactions cannot be modified. Trade-off: `/build` does not use the full Meta-Aggregator competition. Baskets request `maxAccounts=26` per swap to fit the 64-account limit (found in the technical proof). Jupiter has no devnet liquidity, so on devnet Nomi supports direct USDC payments only and says so in the UI.

## Getting started

Requirements: Node 22+ (tested with 24), npm 10+. Android builds additionally need JDK 17 and the Android SDK, or EAS Build.

```bash
npm install
cp .env.example .env            # optional: defaults work for local devnet
npm run typecheck               # all packages + API
npm test                        # unit + API integration tests (PGlite, fixtures labelled)
npm run test:integration        # live CoinGecko/GeckoTerminal tests
npm run api:dev                 # API on :8787 (devnet, live CoinGecko, embedded Postgres)
npx tsx scripts/api-smoke.ts    # live smoke test against the running API
```

### Database (Supabase)

1. Create a Supabase project. 2. Apply `supabase/migrations/*.sql` (Supabase SQL editor or `supabase db push`). 3. Set `DATABASE_URL` (pooler connection string), `DATABASE_CA_CERT`, `MIGRATE_ON_BOOT=false` and `SESSION_JWT_SECRET` for the API. Locally, leave `DATABASE_URL` empty to use embedded PGlite (same migrations, plus `supabase/local-bootstrap.sql` emulating `auth.uid()`).

### Hosted API (Vercel)

Live at <https://nomi-seeker.vercel.app> (`/health`). `npm run deploy:api` bundles `services/api` and deploys it. Supabase `pg_cron` calls `POST /internal/tick` every minute to reconcile in-flight payments.

### Mobile app

```bash
cd apps/mobile
npx tsc --noEmit && npx expo lint      # typecheck + lint
npx expo export --platform android     # verifies the full Hermes JS bundle builds
npx expo run:android                   # dev build on emulator/device (needs JDK 17 + Android SDK)
eas build -p android --profile preview # cloud-built installable APK (needs an Expo account)
```

Set `EXPO_PUBLIC_NOMI_API_URL` to a URL the device can reach (emulator: `http://10.0.2.2:8787`). Test wallet flows with the official **Mock MWA Wallet / Fake Wallet** app from Solana Mobile, then on a Seeker. See [docs/DEVICE_VALIDATION.md](docs/DEVICE_VALIDATION.md).

## Security

Non-custodial; server never signs for customers. Allow-list transaction validation on server and phone; signed bytes must equal the approved message; signature verified server-side; idempotency keys; unique signature constraint; single active intent per invoice/wallet; at most one settled intent per invoice; nonce-based wallet login (replay protected); RLS on every user-facing table (policy recursion caught and fixed by tests); secrets only in the backend environment. Threat model: [docs/SECURITY_THREAT_MODEL.md](docs/SECURITY_THREAT_MODEL.md). Audit and fixes: [docs/SECURITY_AUDIT.md](docs/SECURITY_AUDIT.md). Rate limits, 64 KB body limit, SSRF-guarded webhooks.

**Post-quantum scope:** invoice records can be hybrid-signed (Ed25519 + ML-DSA-65, both required). This protects Nomi's own invoice records. It does **not** make Solana transactions or MWA authorization post-quantum secure.

## Testing

129 automated tests across 9 files + 3 live tests, all passing at the time of writing — see [docs/TEST_RESULTS.md](docs/TEST_RESULTS.md) for what each covers and what remains manual.

## Release

Android release status, signing and dApp Store preparation: [docs/RELEASE_CHECKLIST.md](docs/RELEASE_CHECKLIST.md). Demo script: [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md). Store images, feature graphic and social card are in [docs/media](docs/media/README.md) (design mockups of the real screens, clearly labelled). Real device screenshots: `scripts/capture-screenshots.sh`.

## Known limitations

Highlights (full list in [docs/KNOWN_LIMITATIONS.md](docs/KNOWN_LIMITATIONS.md)): no APK built in this environment (no Android SDK, insufficient disk); no Seeker hardware test; no real signed payment executed yet; swaps mainnet-only; MWA signing of the composed v0 transaction must be verified on a device.

## License

[Apache License 2.0](LICENSE) — see [NOTICE](NOTICE). Chosen to match the Solana Foundation template the mobile app is built on, and for its explicit patent grant. Market data © CoinGecko / GeckoTerminal, used under their API terms.
