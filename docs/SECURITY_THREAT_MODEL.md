# Security threat model

Assets: customer funds (never custodied), merchant settlement destination, invoice integrity, payment records, API credentials.
Trust boundaries: phone ↔ API, API ↔ CoinGecko / Jupiter / RPC, wallet app ↔ Nomi app, client ↔ database.

| Threat | Mitigation | Evidence |
|---|---|---|
| Malicious QR code (fake destination / amount) | QR parser accepts only `nomi://pay/<ref>` or `https://…/pay/<ref>` and extracts only the reference; everything else comes from the server record | `apps/mobile/test/mobile-logic.test.ts` |
| Invoice modification | Server-side invoices bound to a verified merchant wallet row; optional hybrid signature over destination, mint, amount, expiry, version; public verification endpoint | `invoice-signing` tests, API tests |
| Merchant destination substitution | Validator requires `TransferChecked` to the merchant's canonical ATA; phone checks expectation vs displayed invoice; settlement verified on-chain to the merchant owner | validator test `WRONG_DESTINATION`, mobile test |
| Settlement wallet takeover via settings | Changing wallet requires a fresh wallet signature; open invoices on the old wallet are cancelled, not redirected | `updateMerchantSettings` |
| Malicious / fake token mint, fake metadata | Mint address is canonical; unknown mints without CoinGecko identity are `IDENTITY_UNVERIFIED`; symbols are never trusted | optimizer test |
| Stale market data | Freshness limit (`MAX_DATA_AGE_SECONDS`, default 120 s) → `DATA_UNAVAILABLE`; cache never serves past TTL | optimizer + coingecko tests |
| Manipulated quotes / price deviation | Reference vs executable discrepancy limit; price impact limit; minimum output re-checked at build time and in the validator (on-chain-enforced value) | optimizer, validator tests |
| Unexpected transaction instructions | Program allow-list; only specific instruction tags per program; unknown Jupiter discriminators rejected; LUTs must be declared | validator tests (unknown program, SOL transfer, Approve/Transfer/SetAuthority, extra signer) |
| Wallet returns a different transaction | Phone compares message bytes before submit; server requires byte-identical message to the approved one and a valid Ed25519 signature from the session wallet | API tests (tampered bytes, forged signer) |
| Replayed payment requests / duplicate submissions | Idempotency keys; unique `transactions.signature`; one active intent per invoice+wallet; one SETTLED intent per invoice; duplicate submit returns state without rebroadcast | API tests |
| Timeout after submission → double payment | Signature recorded before broadcast; unknown outcome → `RECONCILIATION_REQUIRED`; resolved only by chain status / blockhash expiry | API tests |
| Replayed login / signed messages | Single-use, 5-minute nonces bound to wallet, purpose, domain and cluster | API auth tests |
| Wallet disconnection / account switch | Session tied to wallet; account mismatch blocks approval and requires re-sign-in | `session.tsx` |
| API key exposure | Keys only in backend env; app bundle scanned for key names (0 hits); `.env*` gitignored | bundle scan in TEST_RESULTS |
| Backend authorization errors | Every route scoped to session user / merchant; RLS for direct DB access with recursion-safe helpers | API isolation tests, RLS test |
| False settlement notifications | Notifications inserted only inside the settlement transaction after verification; webhooks HMAC-signed with timestamp | API flow test |
| Cross-network confusion | Server cluster vs app build cluster check disables payments; invoices carry their cluster; devnet badges everywhere | `session.tsx`, pay screen |
| Excessive priority fees | Compute-unit price cap enforced by the validator | validator test |

Additional controls include invoice-level submission locks, webhook destination checks, profile-bound payment plans, positional Jupiter swap validation, API rate and body limits, and operator-only metrics; implementation and regression evidence are in SECURITY_AUDIT.md.

Residual risks: a compromised Nomi server could present a malicious transaction *and* a matching expectation; the phone's allow-list still forbids non-payment instructions and checks merchant/amount against the invoice it displayed, but it trusts the server's signature verdict rather than verifying pinned keys itself, so a full compromise of the invoice signing key and API would allow a forged invoice. Wallet apps remain responsible for their own transaction display. RPC providers are trusted for chain state.
