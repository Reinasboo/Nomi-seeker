# Build status

Statuses: NOT_STARTED · IN_PROGRESS · IMPLEMENTED (code exists) · TESTED (automated tests pass) · VERIFIED (tested against real external systems or with recorded evidence) · BLOCKED_EXTERNAL.
Last updated 2026-12-12. Evidence references are files in this repo.

## A. Native application
| Requirement | Status | Evidence / blocker |
|---|---|---|
| Genuine native Android app (no WebView/PWA) | IMPLEMENTED | Expo/RN app; `expo prebuild` generated native project |
| Expo Kit Wallet foundation | IMPLEMENTED | template copied from solana-foundation/templates, git history |
| TypeScript architecture | TESTED | `tsc --noEmit` passes (mobile and root) |
| Native navigation | IMPLEMENTED | expo-router stacks + tabs |
| Native camera QR | IMPLEMENTED | `scan.tsx` (expo-camera); parser TESTED |
| Deep links | IMPLEMENTED | `nomi://` in generated AndroidManifest; `/pay/:ref` landing page |
| Android lifecycle / restoration | IMPLEMENTED | pending payment persisted + AppState resume polling |
| Responsive, accessible interface | IMPLEMENTED | 48dp targets, a11y roles/labels; lint passes |
| Installable release APK | BLOCKED_EXTERNAL | no JDK/Android SDK; 12 GB free disk. JS bundle builds (VERIFIED) |

## B. Solana
| Requirement | Status | Evidence |
|---|---|---|
| MWA wallet discovery / authorization | IMPLEMENTED | `session.tsx` (`connect`, `signMessages`); device test pending |
| SOL + SPL balances | VERIFIED | live devnet read in API smoke test; mainnet read in technical proof |
| Jupiter integration | VERIFIED | live `/build` quotes + instructions in technical proof |
| Transaction construction | VERIFIED | real 1- and 2-swap transactions composed (813 / 1,114 bytes) |
| Transaction inspection | VERIFIED | validator passes real tx, rejects 16 tamper cases |
| Simulation | VERIFIED | mainnet simulation succeeded; merchant delta exact |
| Transaction signing | IMPLEMENTED | MWA `signTransactions`; server signature verification TESTED; device pending |
| Submission | IMPLEMENTED / TESTED | real RPC submit code; flow tested with labelled fake chain |
| Settlement verification | TESTED | `verifySettlement` logic; outcomes driven in API tests; not yet run on a real landed tx |
| Failure recovery | TESTED | timeout, expiry, on-chain error, mismatch, preflight tests |
| One-authorization atomic 2-asset basket | VERIFIED (simulation only) | TECHNICAL_PROOF.md; wallet signing + landing BLOCKED_EXTERNAL (device, funds) |

## C. CoinGecko
| Requirement | Status | Evidence |
|---|---|---|
| Secure server-side integration | VERIFIED | server-only client; bundle scan 0 hits |
| Token identity mapping | TESTED | mint canonical; coingecko_coin_id; identity rule |
| Reference pricing | VERIFIED | live test (SOL, USDC, JUP) |
| On-chain market data (pools, OHLCV, holders) | VERIFIED | live context test |
| Liquidity evaluation | TESTED | optimizer exclusion test; live liquidity values |
| Market-data freshness | TESTED | stale test; TTL cache test |
| Asset eligibility | TESTED | 5 statuses, reason codes |
| Actual influence on payment plans | TESTED | liquidity/discrepancy/stale change plan outcome; persisted in `market_data_snapshots` |
| Attribution | IMPLEMENTED | `MarketAttribution` on wallet/home/plan screens, `/config` |
| No exposed credentials | VERIFIED | bundle scan; `.gitignore`; env separation |
| Keyed plans (demo/pro/analyst) | VERIFIED (Pro), TESTED (demo/analyst, mocked) | live integration suite on the Pro key |

## D. Spend engine
| Requirement | Status |
|---|---|
| Wallet intelligence (total / protected / fee reserve / spendable) | TESTED |
| Spending policies (8 rule types, 4 strategies) | TESTED |
| Protected balances | TESTED (property test: never exceeded) |
| Merchant policies | TESTED |
| Portfolio-aware optimizer | TESTED + measured comparison (OPTIMIZER_COMPARISON.md) |
| Explainable decisions | TESTED (rendered from reason codes) |
| Transaction feasibility (size, accounts, swaps cap) | VERIFIED (found and fixed 64-account limit) |
| Policy validation + versioning | TESTED |

## E. Merchant
| Requirement | Status |
|---|---|
| Registration + wallet verification | TESTED (API) / IMPLEMENTED (UI) |
| Dashboard | TESTED (API) / IMPLEMENTED (UI) |
| Invoice creation, QR, share | TESTED (API) / IMPLEMENTED (UI) |
| Acceptance rules (versioned) | IMPLEMENTED (API + UI) |
| Payment notifications (post-verification, HMAC webhooks) | TESTED (notification row) / IMPLEMENTED (webhook delivery) |
| Settlement reconciliation | TESTED |

## F. Customer
| Requirement | Status |
|---|---|
| Onboarding | IMPLEMENTED |
| Wallet overview (portfolio vs spendable) | IMPLEMENTED |
| Spending rules UI | IMPLEMENTED |
| QR scanning | IMPLEMENTED |
| Payment planning (auto / single / custom) | IMPLEMENTED (API TESTED) |
| Transaction review + on-device validation | TESTED (logic) / IMPLEMENTED (UI) |
| Wallet approval | IMPLEMENTED — device pending |
| Receipts, history | IMPLEMENTED (API TESTED) |

## G. Security
| Requirement | Status |
|---|---|
| Non-custodial | IMPLEMENTED (no key handling anywhere) |
| RLS | TESTED (real Postgres; recursion bug fixed) |
| API protection (auth, ownership scoping) | TESTED |
| Idempotency | TESTED |
| Replay protection (nonces) | TESTED |
| Invoice integrity | TESTED |
| Transaction inspection | VERIFIED |
| Secure configuration | IMPLEMENTED (zod env validation, production guards) |
| Error handling | TESTED |
| PQC invoice signatures | TESTED (Ed25519 + ML-DSA-65, pinned vectors) |

## H. Quality
| Requirement | Status |
|---|---|
| Unit tests | TESTED (116 total incl. API) |
| Integration tests | TESTED (API on PGlite) / VERIFIED (live CoinGecko 3/3) |
| Wallet tests (Fake Wallet) | BLOCKED_EXTERNAL (no emulator) |
| Payment tests | TESTED (16 payment-path scenarios) |
| Recovery tests | TESTED |
| Optimizer comparison | VERIFIED (100 scenarios, reproducible) |
| Android build | VERIFIED (JS bundle) / BLOCKED_EXTERNAL (APK) |
| Release validation | BLOCKED_EXTERNAL |

## I. Submission
| Requirement | Status |
|---|---|
| Public GitHub repository | IMPLEMENTED — github.com/Reinasboo/Nomi-seeker, Apache-2.0 |
| Installable APK | BLOCKED_EXTERNAL |
| README | IMPLEMENTED |
| .env.example | IMPLEMENTED |
| Screenshots | IMPLEMENTED (design mockups in docs/media) / BLOCKED_EXTERNAL (real device captures) |
| Three-minute demo | IMPLEMENTED (script) / BLOCKED_EXTERNAL (recording) |
| CoinGecko attribution | IMPLEMENTED |
| Solana Mobile integration explanation | IMPLEMENTED (README) |
| Known limitations documented | IMPLEMENTED |

## Next concrete tasks
1. On a machine with ≥ 20 GB free: install JDK 17 + Android SDK 37 + NDK 27.1, or run `eas build -p android --profile preview`.
2. Emulator + Mock MWA Wallet: run DEVICE_VALIDATION scenarios 1–18; capture screenshots.
3. Fund a devnet wallet with devnet USDC; execute a real direct payment end-to-end; record the signature in TECHNICAL_PROOF.md.
4. With informed authorization, execute a small mainnet 2-asset basket from a Seeker; record evidence.
5. Set a dedicated `SOLANA_RPC_URL` (Supabase, the HTTPS API and the CoinGecko Pro key are live).
