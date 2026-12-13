# Known limitations

## Not done in this environment (external blockers)
- **No APK built.** No JDK/Android SDK installed, and drive C: has 12 GB free (96% used) — too little for the toolchain plus a React Native release build. The JS bundle and native project generate successfully; build the APK with EAS (`eas build -p android --profile preview`) or on a machine with JDK 17 + Android SDK 37 + NDK 27.1.
- **No device testing.** No emulator or Seeker available. All MWA/camera/deep-link flows are implemented and typechecked but unverified on hardware (DEVICE_VALIDATION.md).
- **No real signed payment executed.** The 2-input atomic basket is proven only by mainnet *simulation* of a real composed transaction. Signing with a wallet and landing on-chain need a funded wallet controlled by the operator.
- **No dedicated Solana RPC.** The hosted API uses the public mainnet endpoint, which is heavily rate limited, until `SOLANA_RPC_URL` is set.
- **Demo-plan CoinGecko key not exercised live** (Pro is, see TEST_RESULTS.md). Without a paid plan, pool composition is unavailable, so tokens other than SOL/USDC/USDT have unknown liquidity and are restricted.
- **Screenshots and demo video** must be captured from a running build; none are fabricated.

## Product / technical limitations
- **Swaps are mainnet-only** (Jupiter has no devnet liquidity). On devnet, Nomi pays only with the settlement asset (devnet USDC) and explains why.
- **Basket size:** at most 2 swaps per transaction (account/size limits); `maxAccounts=26` per swap may choose slightly worse routes than unconstrained routing.
- **`/build` uses Metis routing only**, not the full Meta-Aggregator competition of `/order`.
- **Settlement asset:** USDC only. Invoice currencies USD (1:1 USDC policy), EUR, GBP (CoinGecko rate at creation).
- **Price timestamps:** GeckoTerminal does not provide per-price timestamps; freshness uses observation time.
- **Liquidity thresholds** (defaults $50k user / $25k merchant) are configurable judgments, not universal safety levels.
- **Network fee estimate** is a fixed model (base + priority + one ATA rent) for planning; the exact fee comes from the built transaction.
- **Wallet compatibility:** some MWA wallets may modify transactions (e.g. add priority fees); Nomi refuses modified messages by design, which would surface as a refusal.
- **Token-2022 tokens with transfer fees/hooks** are read but not specially modeled; Jupiter routing and simulation are the backstop.
- **Webhooks** retry up to 8 times without exponential scheduling.
- **Only login nonces and payment planning/validation use the shared (Postgres) rate limiter**; other limits are per API instance.
- **The phone does not itself verify invoice signatures** against pinned keys (it trusts the server verdict); see SECURITY_AUDIT.md residual risks.
- **Seeker Connect SDK** evaluated conceptually only; standard MWA is used. Genesis Token is informational only.
- **Rate limits:** keyless Jupiter (0.5 rps) makes basket planning take several seconds; a key is recommended to meet the 3 s target.
- **PQC:** hybrid signatures protect Nomi invoice records only; Solana transactions are not post-quantum secure. Key rotation is supported by key IDs and records, but there is no automated rotation job.
- **Competitor comparison** (Intents Checkout, FragPay, Settlematic Collect) has not been performed; no novelty claims are made.
