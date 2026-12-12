# Device validation

**Status: PENDING.** No Android emulator, Android SDK or Solana Seeker was available in the build environment. Nothing below has been executed on a device yet. Do not claim Seeker hardware testing until this table is filled with real evidence.

## Setup
1. Build a dev client: `cd apps/mobile && npx expo run:android` (JDK 17 + Android SDK 37, NDK 27.1) or `eas build -p android --profile development`.
2. Install Solana Mobile's **Mock MWA Wallet** (Fake Wallet) on the emulator; on a Seeker use Seed Vault Wallet.
3. Run the API reachable from the device; set `EXPO_PUBLIC_NOMI_API_URL` (emulator `http://10.0.2.2:8787`).
4. Devnet: fund the customer with devnet SOL and Circle devnet USDC (`4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU`). Mainnet swap tests: small amounts, informed authorization.

## Scenarios

| # | Scenario | Emulator + Fake Wallet | Seeker | Evidence |
|---|---|---|---|---|
| 1 | First install, onboarding text | pending | pending | |
| 2 | Wallet discovery + connect (MWA authorize) | pending | pending | |
| 3 | Sign-in message signing (`signMessages`) | pending | pending | |
| 4 | Account switching → approval blocked, re-sign-in | pending | pending | |
| 5 | Disconnect | pending | pending | |
| 6 | Merchant setup (wallet proof) | pending | pending | |
| 7 | Create invoice, QR shown, share sheet | pending | pending | |
| 8 | Camera permission (grant / deny / settings) | pending | pending | |
| 9 | Scan QR → invoice; non-Nomi QR rejected | pending | pending | |
| 10 | Deep link `nomi://pay/<ref>` cold + warm start | pending | pending | |
| 11 | Plan display, single-asset / custom modes | pending | pending | |
| 12 | Approval: wallet signs v0 tx (`signTransactions`) | pending | pending | |
| 13 | Wallet rejection → "nothing was signed" | pending | pending | |
| 14 | Successful payment → receipt, explorer link | pending | pending | |
| 15 | Failed transaction surfaced as failure | pending | pending | |
| 16 | App backgrounded during signing / confirmation → resume | pending | pending | |
| 17 | Expired authorization / reauthorization | pending | pending | |
| 18 | Network switch mismatch banner | pending | pending | |
| 19 | Release APK install + startup | pending | pending | |

Highest-risk item: #12 — whether each wallet accepts the composed v0 transaction with lookup tables via `signTransactions`. The transaction itself is proven valid by mainnet simulation (TECHNICAL_PROOF.md).
