# Technical decisions

| # | Decision | Why | Trade-off |
|---|---|---|---|
| 1 | npm workspaces monorepo, packages consumed as TS source | Simplest structure compatible with Expo SDK 58 monorepo support; one `@solana/kit` copy (8.6.0) for API and app | No per-package build step; Node runs via `tsx` |
| 2 | Official Expo Kit Wallet template as the mobile foundation; replaced its demo screens and its UI-kit/Tailwind deps with a small RN design system | Keep the supported MWA/Kit integration; avoid styling-library coupling | Custom components to maintain |
| 3 | Payments use MWA `signTransactions`, not sign-and-send | Lets the app verify the wallet returned the exact approved message and lets the backend record the signature before broadcast | Nomi (not the wallet) submits; must handle landing/retries |
| 4 | Jupiter `/build` for all swaps | Only raw instructions can be composed into one atomic basket transaction | Metis-only routing, not full Meta-Aggregator |
| 5 | `maxAccounts=26` per swap in baskets | Technical proof hit "68 unique accounts > 64"; capping makes 2-swap baskets fit (1,114 bytes) | Possibly slightly worse routes for baskets |
| 6 | Guarantee = `min(Jupiter otherAmountThreshold, floor(out × (1 − slippage)))` | Live data showed the reported threshold 1 unit above what the program enforces | Conservative by ≤1 base unit |
| 7 | Canonical SPL Memo built manually | `@solana-program/memo` 0.15 emitted a non-canonical program id (`Memo4c2p…`) that our validator rejected | — |
| 8 | Wallet-signature login issuing HS256 JWTs (Supabase JWT secret when configured) | Wallet ownership is the identity; same token satisfies Supabase RLS | Email/password Supabase Auth not used |
| 9 | One SQL layer: node-postgres (Supabase) in prod, PGlite in tests/dev | Real Postgres semantics in tests (caught RLS recursion); zero-setup local dev | Raw SQL instead of an ORM |
| 10 | RLS via SECURITY DEFINER helpers in `nomi_private` | Direct cross-table policies recursed (invoices ↔ payment_intents) | Functions must stay minimal (boolean only) |
| 11 | Server builds the transaction; phone re-validates it | Server has RPC/Jupiter access; phone must not trust the server blindly | Validator ships in the app bundle |
| 12 | Settlement verified from parsed transaction token balances + memo | Independent of client callbacks and Jupiter's response | Requires RPC with transaction history |
| 13 | Swaps disabled on devnet | Jupiter has no devnet liquidity; requesting mainnet routes for devnet would be wrong | Devnet demo is direct-USDC only |
| 14 | USD invoices settle 1:1 in USDC (CoinGecko USDC/USD recorded for transparency); EUR/GBP use CoinGecko USDC rate fixed for invoice life | Predictable merchant settlement, explicit policy | USDC de-peg risk is the customer's/merchant's, disclosed |
| 15 | Hybrid invoice signatures with `@noble/post-quantum` ML-DSA-65 + `@noble/curves` Ed25519, ML-DSA context `nomi-invoice-v1` | `@noble/curves` is independently audited; `@noble/post-quantum` is only self-audited, which is why both signatures are required | 3,309-byte signatures in invoice records |
| 16 | Soft preference weights (bps) separate from hard rules | Preferences can only rank, never admit an excluded asset | Weights are configuration, documented in `defaults.ts` |
| 17 | Optimizer subset search, not LP | Few assets per wallet (exhaustive ≤ 2^n with small n), deterministic, explainable | Exponential in n; capped by eligibility filter |
| 18 | `npm test` runs Vitest through `scripts/test.mjs`, which normalizes the drive letter | On Windows a lowercase `c:\\` working directory loads Vitest twice and every suite fails with "reading 'config'" | Call `npm test`, not `npx vitest`, from such shells |
| 19 | Did not install JDK/Android SDK locally | C: has 12 GB free (96% used); toolchain + RN build needs ~6–10 GB | APK must be built via EAS or on another machine |
