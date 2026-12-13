# Test results

Recorded 2026-12-12 and 2026-12-13 on Windows 11, Node 24.19.0. Commands and outcomes are exactly as run; nothing below is assumed.

## Summary

| Suite | Command | Result |
|---|---|---|
| Typecheck (packages + API + scripts) | `npm run typecheck` | pass |
| Typecheck (mobile) | `cd apps/mobile && npx tsc --noEmit` | pass |
| Lint (mobile, expo/React Compiler rules) | `cd apps/mobile && npx expo lint` | pass (exit 0) after fixing 8 React Compiler findings |
| Unit + API integration | `npm test` | **138 passed / 138**, 10 files |
| Live CoinGecko/GeckoTerminal | `npm run test:integration` | **3 passed / 3** (Pro key) |
| Technical proof (mainnet simulation) | `npx tsx scripts/technical-proof.ts` | single-asset PROVEN (simulation), 2-input basket PROVEN (simulation) |
| Optimizer comparison | `npx tsx scripts/optimizer-comparison.ts 100 42` | see OPTIMIZER_COMPARISON.md |
| Live API smoke test (devnet, real server) | `npx tsx scripts/api-smoke.ts` | 11/11 steps PASS |
| Live API smoke test (mainnet, https://nomi-seeker.vercel.app) | `npx tsx scripts/api-smoke.ts https://nomi-seeker.vercel.app` | 11/11 steps PASS (no payment signed) |
| Android JS bundle | `npx expo export --platform android` | built: 2,359 modules → 6.9 MB Hermes bytecode |
| Native project generation | `npx expo prebuild -p android` | generated; CAMERA permission + `nomi://` scheme present |
| Secret scan of Android bundle | grep for key/env names in `.hbc` | 0 hits for all 7 patterns |
| Gradle APK build | — | **not run** (no JDK/Android SDK; insufficient disk) |

## Per file (initial 116; later work added 22)

| File | Tests | Covers |
|---|---|---|
| `packages/shared/test/amounts.test.ts` | 13 | decimal ↔ base units (property-based round trip), bps, slippage floor, USD valuation (property: purchase covers target), exponent JSON numbers |
| `packages/shared/test/payment-state.test.ts` | 5 | happy path, terminal states, no skipping to SETTLED, no cancel/replan after broadcast |
| `packages/coingecko/test/coingecko.test.ts` | 14 | plan hosts/headers, schema rejection, 429 retry, persistent rate limit, input injection guard, TTL cache, MISSING on provider failure, rate limiter, decimal normalization |
| `packages/spend-engine/test/optimizer.test.ts` | 26 | spendable/protected/fee reserve, % caps, frozen; direct USDC; SOL swap; reserve violation → insufficient; USDC reserve + SOL basket; never-spend; allow-list; merchant list; liquidity exclusion; stale; missing; unverified identity; price discrepancy; no route; price impact; SOL for fees; expired invoice; single-asset; custom; swap cap; determinism; property: guaranteed ≥ invoice and never beyond spendable (60 runs); policy validation |
| `packages/transaction-validator/test/validator.test.ts` | 17 | REAL captured basket tx passes; destination substitution; amount; min output; swap mismatch; SOL wrap cap; undeclared LUT; memo binding; fee payer; priority fee cap; synthetic unknown program; SOL transfer to attacker; Approve/Transfer/SetAuthority; extra signer; missing transfer; garbage |
| `packages/invoice-signing/test/signing.test.ts` | 8 | sign/verify both algorithms (sizes), tamper detection, downgrade, single-algorithm forgery, revocation/expiry/unknown key, canonical serialization, pinned test vectors, export/import |
| `services/api/test/api.test.ts` | 26 | wallet login + nonce replay, wrong signer, tampered domain, auth required; merchant + hybrid-signed invoice + public verification; bad wallet proof; EUR rate rounding; merchant isolation; idempotency; full E2E to receipt + duplicate submit + paid-invoice refusal; tampered signed bytes; forged signature; timeout → reconciliation → settled without rebroadcast; confirmation delay; blockhash expiry → FAILED + retry; on-chain error; settlement mismatch → no receipt; preflight rejection; policy change; quote expiry; protected-balance plan failure; cross-customer isolation; cancelled invoice; balances sum; profile validation; **RLS on real Postgres** |
| `apps/mobile/test/mobile-logic.test.ts` | 7 | QR parser rejects non-Nomi payloads; on-device verification passes on the real tx; refuses wrong merchant, amount, swap amount, wallet; detects wallet-modified message |

### Fixtures and fakes (labelled)
- Market data in optimizer/API tests: `provider: 'fixture'`, notes "FIXTURE".
- Quotes: `FixtureQuoteProvider` (deterministic simulated AMM).
- API tests: `FakeChain` scripts RPC outcomes (balances, submission, status, verdict). Transaction composition and validation inside it are real.
- CoinGecko unit tests: mocked HTTP shaped like real responses captured 2026-12-12.

## Defects found by tests and fixed
1. REJECTED/FAILED wrongly marked terminal while allowing re-plan (state test).
2. Jupiter reported minimum output 1 unit above the on-chain-enforced minimum (validator during technical proof).
3. `@solana-program/memo` emitted a non-canonical memo program id (validator during technical proof).
4. 2-swap basket exceeded 64 accounts (technical proof) → `maxAccounts` per swap.
5. **RLS infinite recursion** between `invoices` and `payment_intents` policies (RLS test on PGlite) → SECURITY DEFINER helpers.
6. EUR exchange rate rendered with trailing zeros (API test).
7. 8 React Compiler lint errors (setState in effects, impure calls during render) → refactored.

## Resolved test-infrastructure issue
Suites sometimes failed to load with `Cannot read properties of undefined (reading 'config')`. Cause: a lowercase drive letter in the working directory (`c:\\` fails every time, `C:\\` passes every time), which loads Vitest twice. An earlier note here blamed Vitest's cache; that was wrong. `npm test` now normalizes the path.

## Not automated (manual / device)
MWA flows on a real wallet, camera scanning, deep links, app restoration, release APK install — see DEVICE_VALIDATION.md. A real signed mainnet or devnet payment has not been executed.
