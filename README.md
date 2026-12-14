<p align="center"><img src="assets/brand/nomi-lockup-light.png" alt="nomi" width="420"></p>

<p align="center"><b>Your wallet. Your rules. One payment.</b></p>

<p align="center">
  <img src="docs/media/store/01-home.png" width="24%"> <img src="docs/media/store/02-payment-plan.png" width="24%"> <img src="docs/media/store/03-approve.png" width="24%"> <img src="docs/media/store/06-merchant-invoice.png" width="24%">
</p>
<p align="center"><sub>Design mockups of the app screens — see <a href="docs/media/README.md">docs/media</a>. Brand: <a href="docs/BRAND.md">docs/BRAND.md</a>.</sub></p>

# Nomi

Nomi is a portfolio-aware spending intelligence and payment execution layer for Solana, built as a native Android app for the Solana Seeker. A customer scans a merchant's invoice. Nomi reads their real wallet balances, applies their own spending rules, uses CoinGecko / GeckoTerminal market data to decide which assets are eligible, finds executable Jupiter routes, and composes **one atomic transaction** that the customer authorizes in their wallet. The merchant receives USDC; Nomi verifies settlement on-chain before issuing a receipt.

## [Long Tail: CoinGecko API Hackathon](https://superteam.fun/earn/hackathon/long-tail) — Seeker track

**Pitch:** Nomi turns eligible assets in a Solana wallet into one user-approved merchant payment.

**CoinGecko API:** Provides token identity, price, liquidity, pool and market data. Nomi uses these signals to determine asset eligibility and explain payment plans.

**Solana:** The Android app uses Mobile Wallet Adapter and composes swaps with USDC settlement into one transaction, then verifies settlement on-chain.

**Team:** @sharpmetaa

**Release:** The production Android APK is available in the [v0.1.0 GitHub prerelease](https://github.com/Reinasboo/Nomi-seeker/releases/tag/v0.1.0).

**Why we’re competing:** Winning would give us the Seeker hardware and runway to keep building with CoinGecko and take Nomi through real-device testing toward production.

## Run Nomi

### Try the released APK

Download and install the [v0.1.0 Android APK](https://github.com/Reinasboo/Nomi-seeker/releases/tag/v0.1.0) on an Android device. It connects to the hosted API and uses Solana mainnet; only authorize a transaction if you intend to make a mainnet payment. See the [demo walkthrough](docs/DEMO_SCRIPT.md).

### Run from source on Android

Requirements: Node.js 22+, npm 10+, JDK 17, Android SDK 37 and NDK 27.1, plus an Android emulator or device. Expo Go is not supported because Nomi uses native wallet-adapter modules.

Clone the repository, install dependencies, and start the local API:

```bash
git clone https://github.com/Reinasboo/Nomi-seeker.git
cd Nomi-seeker
npm ci
npm run api:dev
```

The local API uses devnet, an embedded PGlite database, and public CoinGecko access; no credentials or Supabase project are required. Verify it at <http://localhost:8787/health>.

In a second terminal, create `apps/mobile/.env` with:

```dotenv
EXPO_PUBLIC_NOMI_API_URL=http://10.0.2.2:8787
EXPO_PUBLIC_NOMI_CLUSTER=devnet
```

Then build and launch the app:

```bash
cd apps/mobile
npx expo run:android
```

For a physical device, replace `10.0.2.2` with the computer's LAN IP and make port `8787` reachable. Connect a compatible Mobile Wallet Adapter wallet; for an emulator, use Solana Mobile's Mock MWA Wallet. Devnet supports direct-USDC payments; Jupiter swaps are mainnet-only.

## What makes it different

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
- MWA signing on a Seeker and a real on-chain payment have not been verified.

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
docs/                       Architecture, integrations, threat model, test results and technical proof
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

## Development

Run these checks from the repository root:

```bash
npm run typecheck
npm test
```

### Database (Supabase)

1. Create a Supabase project. 2. Apply `supabase/migrations/*.sql` (Supabase SQL editor or `supabase db push`). 3. Set `DATABASE_URL` (pooler connection string), `DATABASE_CA_CERT`, `MIGRATE_ON_BOOT=false` and `SESSION_JWT_SECRET` for the API. Locally, leave `DATABASE_URL` empty to use embedded PGlite (same migrations, plus `supabase/local-bootstrap.sql` emulating `auth.uid()`).

### Hosted API (Vercel)

Live at <https://nomi-seeker.vercel.app> (`/health`). `npm run deploy:api` bundles `services/api` and deploys it. Supabase `pg_cron` calls `POST /internal/tick` every minute to reconcile in-flight payments.

### Mobile app

```bash
cd apps/mobile
npx expo export --platform android
```

For the full local run flow, API configuration, and wallet setup, see [Run Nomi](#run-nomi). See [docs/DEVICE_VALIDATION.md](docs/DEVICE_VALIDATION.md) for wallet-validation scenarios.

## Security

Non-custodial; server never signs for customers. Allow-list transaction validation on server and phone; signed bytes must equal the approved message; signature verified server-side; idempotency keys; unique signature constraint; single active intent per invoice/wallet; at most one settled intent per invoice; nonce-based wallet login (replay protected); RLS on every user-facing table (policy recursion caught and fixed by tests); secrets only in the backend environment. Threat model: [docs/SECURITY_THREAT_MODEL.md](docs/SECURITY_THREAT_MODEL.md). Audit and fixes: [docs/SECURITY_AUDIT.md](docs/SECURITY_AUDIT.md). Rate limits, 64 KB body limit, SSRF-guarded webhooks.

**Post-quantum scope:** invoice records can be hybrid-signed (Ed25519 + ML-DSA-65, both required). This protects Nomi's own invoice records. It does **not** make Solana transactions or MWA authorization post-quantum secure.

## Testing

138 automated tests across 10 files and 3 live CoinGecko/GeckoTerminal tests passed — see [docs/TEST_RESULTS.md](docs/TEST_RESULTS.md) for coverage and manual validation.

## Release

The production Android APK is available in the [v0.1.0 GitHub prerelease](https://github.com/Reinasboo/Nomi-seeker/releases/tag/v0.1.0). The [demo script](docs/DEMO_SCRIPT.md) and [store media](docs/media/README.md) are included in the repository.

## Known limitations

See [docs/KNOWN_LIMITATIONS.md](docs/KNOWN_LIMITATIONS.md) for product constraints and device-validation status.

## License

[Apache License 2.0](LICENSE) — see [NOTICE](NOTICE). Chosen to match the Solana Foundation template the mobile app is built on, and for its explicit patent grant. Market data © CoinGecko / GeckoTerminal, used under their API terms.
