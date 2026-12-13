# Security audit — 2026-12-12

Scope: `services/api`, `packages/*`, `apps/mobile`, `supabase/migrations` at the commit following `76eb20e`.
Method: manual source review of every trust boundary (unauthenticated HTTP, authenticated customer, authenticated merchant, compromised/buggy Nomi server vs. the phone, merchant-supplied URLs, direct Supabase client access, wallet app ↔ Nomi app), followed by a regression test for every confirmed issue. Evidence is local only: tests run against PGlite, the real composed mainnet transaction fixture and labelled fakes; no deployed system was probed.

Severity reflects demonstrated impact, using the anchors in the audit methodology (high = an explicit control fully defeated with real consequences).

## Findings (all fixed)

| # | Severity | Finding | Boundary / result | Fix | Regression test |
|---|---|---|---|---|---|
| 1 | **High** | Two different wallets could each broadcast a payment for the same invoice; the second settlement hit the unique index and crash-looped in the reconciler | Invoice single-payment control defeated → merchant paid twice, no receipt or record for the second payer | Submission locks the invoice row (`FOR UPDATE`) and refuses when another intent is in flight or settled; settlement treats a unique violation as `RECONCILIATION_REQUIRED` / `DUPLICATE_INVOICE_PAYMENT` instead of throwing | `audit regressions › a second wallet cannot broadcast…` |
| 2 | Medium | Webhook SSRF: merchant-supplied `https://` URL to loopback/private/metadata hosts was POSTed by the server; redirects followed | Merchant → server network position | `net-guard.ts`: https only, no credentials, DNS-resolved addresses must be public (v4/v6 private, loopback, link-local, CGNAT, mapped, NAT64 rejected); checked on save and before every delivery; `redirect: 'manual'` | `rejects webhook URLs…`, `net-guard.test.ts` |
| 3 | Medium | Plan-invalidation check compared only version numbers, so activating a *different* spending profile with the same version let an old plan be submitted under rules the user had changed | Customer's own policy control bypassed for a pending payment | Compare snapshot profile **id** and version | `switching to a different spending profile…` |
| 4 | Medium | Transaction validator matched Jupiter swaps by input amount only; a malicious server could swap the same base-unit amount of a different (more valuable) token or route output elsewhere, and the phone would accept it | Compromised server → customer funds | `route_v2` positional checks: authority = customer, source account = customer's ATA for the approved mint (wSOL ATA for SOL), source mint = approved mint, destination = customer settlement ATA, destination mint = settlement mint; swaps matched on mint + amount; other variants must reference both mints | `rejects a swap of the approved amount but a different token`, `…not go to the settlement mint` |
| 5 | Medium | No rate limits or body-size limit: unauthenticated nonce spam grew `auth_nonces` without bound; any free wallet login could burn CoinGecko/Jupiter/RPC quota via `/payments/plan` | Unauthenticated / low-privilege → shared service quota and storage | Token-bucket limits per IP, per user, strict buckets for nonce creation and plan/validate; 64 KB body limit; worker purges expired nonces and idempotency keys > 24 h | `rate-limits unauthenticated nonce creation`, `rejects oversized request bodies` |
| 6 | Low | `schema_migrations` was created without RLS; on Supabase, anon/authenticated roles could read or modify it through the auto-generated API, breaking the next deploy | Anonymous → deployment integrity | `alter table schema_migrations enable row level security` | `schema_migrations has row level security enabled` |
| 7 | Low | `/metrics` (usage counters, timings) readable by any signed-in user | Customer → operator data | Requires `METRICS_TOKEN` (constant-time compare); disabled when unset | `metrics are not exposed…` |
| 8 | Low | Cancelling an invoice (or changing the settlement wallet) bulk-updated intents with raw SQL; racing a submission could mark a **broadcast** payment `CANCELLED`, removing it from reconciliation | Merchant action → customer payment record lost while funds move | Cancel takes the same invoice lock as submission; bulk updates never touch `SUBMITTED/CONFIRMING/RECONCILIATION_REQUIRED`; wallet change leaves in-flight invoices open | `an invoice with a payment in flight cannot be cancelled…` |

## Correctness bugs fixed

| Bug | Fix |
|---|---|
| Webhook HMAC secret generated but never returned → merchants could not verify webhook signatures | Returned once (`webhookSecret`) when a webhook URL is set |
| Invoice row inserted before signing; an expired signing key left an unsigned orphan invoice plus a 500 | Insert + sign + audit in one transaction; boot warning 14 days before key expiry |
| Invalid `limit` / `before`, malformed JSON, concurrent duplicate creates → 500 | zod pagination schema; `SyntaxError` → 400; Postgres `23505` → 409 |
| Mobile: `AbortSignal.timeout` not guaranteed in Hermes (every request could throw); non-JSON error bodies crashed error handling | AbortController + timer; tolerant parsing |
| Mobile: fixed idempotency key on intent creation replayed a stale (e.g. cancelled) intent forever | Removed (endpoint is idempotent by design) |
| Mobile: if the submit request failed in transit the app polled "Checking status" forever with an unsent signed transaction | "Send again" re-submits the same signed bytes (server verifies identity; never double-broadcasts) |
| Mobile: release builds accepted a cleartext `http` API URL | Non-dev builds require `https://` or payments are disabled |
| Test infra: Vitest stale-module flake on Windows | Root cause was a lowercase Windows drive letter; `npm test` normalizes it |

## Production guards added
`NODE_ENV=production` now refuses a non-https `PUBLIC_APP_URL` (in addition to requiring `DATABASE_URL`, a session secret and live market data) and warns on mainnet without a dedicated RPC or Jupiter key, and on `CORS_ORIGINS=*`.

## Reviewed, no issue found
Wallet-login message binding (domain, cluster, nonce, purpose) and single-use nonces · session JWT claim checks (Supabase-issued tokens lack the `wallet` claim and are rejected) · merchant/customer object scoping on every route · RLS policies (recursion fixed earlier; SECURITY DEFINER helpers return booleans only, schema usage revoked from `public`) · signed-bytes equality and Ed25519 verification at submit · record-before-broadcast and chain-only resolution of in-flight payments · amount arithmetic (bigint end to end) · QR parsing (reference only) · `/pay/:ref` HTML (reference regex-validated) · SQL (parameterized; dynamic column names are internal constants) · secrets (server-only; Android bundle scan 0 hits).

## Follow-up fixes (2026-12-13)
- **Manipulable liquidity.** Reported pool reserves included the token's own unpriced side, so fake pools could pass the threshold. Only verified SOL/USDC/USDT depth now counts; unknown depth restricts the asset.
- **Public URL accepted as a session secret.** `SUPABASE_JWT_SECRET` set to the project's JWKS URL passed validation and would have made sessions forgeable. It was found in a local `.env` and never deployed. URLs are now rejected.
- **Database access.** TLS is verified against the Supabase root certificate, and the hosted API uses a role with no DDL or admin rights.

## Residual risks (accepted / documented)
- **Shared rate limits cover the expensive routes only** (login nonce per IP; plan and validate per user, in Postgres). Other limits are per instance.
- **The phone trusts the server's invoice-signature verdict.** It re-validates the transaction against the invoice it was shown, but does not itself verify the hybrid signature against pinned public keys. A fully compromised server could serve a forged invoice and a matching transaction. Recommended next step: ship the published signing public key in the app and verify on device.
- **Webhook DNS TOCTOU.** The address is checked immediately before delivery, but `fetch` resolves again; pinning the connection to the checked IP would close the window.
- **`shared_accounts_route_v2`** layout is not verified live; it is accepted with weaker (mint presence) checks. Restrict to `route_v2` if strictness is preferred over availability.
- Wallet apps remain responsible for their own transaction display; RPC providers are trusted for chain state.
