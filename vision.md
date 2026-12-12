NOMI
Full Product Vision, Technical Architecture & Build Blueprint
Product: Nomi
 Category: Portfolio-aware spending intelligence and crypto payment infrastructure
 Ecosystem: Solana
 Primary device: Solana Seeker
 Mobile framework: React Native + Expo
 Wallet infrastructure: Mobile Wallet Adapter (MWA), with Seeker-native integration
 Market intelligence: CoinGecko API / GeckoTerminal
 Swap and execution infrastructure: Jupiter Swap API V2
 Backend: TypeScript API + Supabase
 Core settlement asset: USDC on Solana
 Product promise: Your wallet. Your rules. One payment.

1. Executive Summary
Nomi is a portfolio-aware spending intelligence and payment execution platform that makes the assets in a person’s Solana wallet usable for real-world payments.
Today, owning multiple crypto assets does not necessarily mean having convenient spending power.
A person might have USDC, SOL, and several other tokens in their wallet but still be unable to pay a merchant without manually deciding what to sell, finding an appropriate swap route, calculating how much to preserve, considering liquidity, and executing several steps.
Nomi removes this complexity.
When a customer receives an invoice, Nomi evaluates their eligible wallet assets, retrieves relevant market intelligence, considers the customer’s spending preferences, applies merchant acceptance rules, and constructs an executable payment plan.
The customer reviews the plan and authorizes it through their Solana wallet.
The merchant receives the agreed settlement asset, while Nomi verifies the on-chain result and produces a payment receipt.
Nomi’s fundamental innovation is not simply converting tokens into USDC.
It is turning a customer’s financial intent into an executable, portfolio-aware payment.
The customer does not need to understand swap routing, liquidity pools, token decimals, or transaction composition.
They need to understand:
What they are paying.
Which assets Nomi intends to use.
What they will retain.
What the transaction will cost.
Why Nomi selected that payment plan.
What the merchant will receive.
Nomi makes the complexity understandable without hiding the financial consequences.
Product thesis
A wallet should not just tell people what they own. It should help them use what they own intelligently.
Vision
Make every eligible Solana asset part of a coherent, user-controlled spending experience, without requiring users to manage the mechanics of converting, combining, and settling their assets.
Mission
Build the most intelligent, transparent, and convenient way to turn a Solana wallet into real-world purchasing power.

2. The Problem
2.1 Fragmented purchasing power
Crypto users frequently hold multiple assets.
A wallet could contain:
USDC.
SOL.
Wrapped SOL.
Liquid ecosystem tokens.
Other SPL tokens.
However, merchants generally want a predictable settlement asset rather than a collection of volatile tokens.
The user is left to solve the conversion problem.
2.2 Users have financial preferences that ordinary routing does not understand
The cheapest swap is not always the best payment.
A customer might:
Want to preserve a minimum SOL balance for network fees.
Prefer spending stablecoins first.
Avoid selling a long-term holding.
Restrict the use of certain tokens.
Avoid tokens with inadequate liquidity.
Prefer a predictable execution cost over a slightly better but less reliable route.
A conventional payment router primarily solves an execution problem.
Nomi aims to solve a broader problem: which payment should this person make, given their wallet and their own financial rules?
2.3 Market information is separated from spending decisions
Wallet balances tell users what they own.
Market data tells them what assets are worth and what is happening in the market.
Swap infrastructure tells them what can be exchanged.
Payment infrastructure tells merchants whether they have been paid.
Nomi brings these layers together in a single checkout decision.
2.4 Merchant acceptance is inconvenient
Merchants need:
A clear invoice.
A predictable settlement asset.
A verifiable payment.
A reliable payment status.
A receipt and reconciliation record.
They should not need to understand which assets the customer held or which swap routes were used.
Nomi separates the customer’s funding complexity from the merchant’s settlement experience.

3. Product Positioning
Nomi is not:
Another Solana wallet.
Another token swap interface.
Another token portfolio tracker.
A conventional QR payment application.
An AI chatbot that tells people what to sell.
A custodial exchange.
An autonomous trading bot.
Nomi is a spending intelligence and payment execution layer.
It connects four otherwise separate capabilities:
Wallet intelligence.
Market intelligence.
Spending-policy optimization.
Non-custodial payment execution.
Core positioning statement
Nomi helps people pay with the assets they already own, while respecting the financial rules they set for their wallets.
Product tagline
Your wallet. Your rules. One payment.
Main product message
“You don’t need to figure out which tokens to sell to complete a payment. Nomi builds a payment plan around your wallet and your preferences.”

4. Product Differentiation
Nomi must not claim that multi-token checkout or wallet-aware payment routing is unprecedented. Existing products already advertise overlapping functionality.
The differentiator must be the combination of explicit financial intent, market-aware eligibility, portfolio constraints, transparent execution, and a native Solana Mobile experience.
4.1 Personal Spending Policies
Customers define how Nomi should use their wallet.
Examples:
Preserve my SOL
Keep at least 0.1 SOL.
Never spend more than a specified percentage of my SOL holdings.
Preserve a separate network-fee reserve.
Stablecoins first
Use available USDC above my reserve.
Only consider volatile assets if stablecoin balances are insufficient.
Protect selected holdings
Never use specified tokens.
Allow only selected assets.
Exclude assets that fail defined market conditions.
Cost-conscious spending
Minimize expected total execution cost.
Avoid excessive price impact.
Reject routes that exceed my configured slippage tolerance.
Liquidity-conscious spending
Only consider assets with sufficient market depth.
Exclude assets whose market data is stale.
Require additional confirmation when liquidity conditions deteriorate.
Policies are explicit, editable, and visible.
Nomi must never silently override a customer’s spending preferences.
4.2 Portfolio-aware payment construction
Nomi evaluates the entire eligible wallet rather than simply selecting the first asset that can cover the invoice.
It calculates possible funding combinations and determines which satisfy:
Invoice value.
User spending rules.
Merchant acceptance rules.
Asset eligibility.
Available wallet balances.
Liquidity conditions.
Estimated execution costs.
Transaction constraints.
The resulting payment plan can use one or several eligible assets.
A multi-asset basket is only offered when the complete transaction can be constructed, simulated, authorized, and executed within supported Solana transaction constraints.
4.3 Explainable decisions
Nomi must explain:
Why an asset was selected.
Why another asset was excluded.
How much each asset contributes.
What the user retains.
What the expected costs are.
Whether a market condition affected the decision.
Every important decision should have a machine-readable explanation record.
Example:
“Your USDC reserve is protected. Nomi selected SOL and Token B because they meet your spending rules and have executable routes with sufficient expected output.”
4.4 One payment, one merchant settlement
The merchant should receive one agreed settlement currency even when the customer funds the payment using multiple assets.
The desired experience is:
One invoice.
One payment plan.
One customer authorization.
One atomic on-chain execution where feasible.
One merchant settlement.
One verifiable payment receipt.
This is the target architecture, not a capability to assume without proving it.

5. The Five Core Intelligence Modules
Nomi’s core must be a deterministic software system.
AI may explain decisions, summarize market context, and help users configure preferences. It must not independently determine transaction amounts or authorize spending.
Module 1: Wallet Intelligence Engine
Purpose: Understand the customer’s actual spendable Solana assets.
Responsibilities:
Connect to the customer’s wallet through MWA.
Retrieve the public wallet address.
Read SOL balance.
Read SPL token accounts.
Identify token mints.
Resolve token decimals.
Calculate spendable amounts.
Identify frozen or otherwise unusable token accounts where detectable.
Account for rent and transaction-fee requirements.
Identify balances protected by user rules.
Refresh balances when a payment plan is generated.
Important distinction:
CoinGecko portfolio information must never be treated as authoritative spending balance data.
Solana RPC and verified account state are authoritative for actual spendable balances.
The engine should distinguish:
Total balance.
Available balance.
Protected balance.
Required fee reserve.
Maximum permitted spending amount.
Example:
A customer holds 2 SOL and has a rule to preserve 0.5 SOL.
Nomi cannot treat all 2 SOL as available.
The permitted amount is determined by the customer’s rules and the actual network-fee requirements.
Module 2: CoinGecko Market Intelligence Engine
Purpose: Provide market information that materially influences payment decisions.
CoinGecko is a core product dependency, not a decorative price feed.
Nomi uses CoinGecko to enrich token identities, evaluate market conditions, understand liquidity, and produce transparent asset eligibility decisions.
A. Token identity and metadata
Use CoinGecko and GeckoTerminal data to:
Resolve supported Solana token identities.
Retrieve token metadata.
Match token records to Solana mint addresses.
Retrieve reference prices where available.
Identify supported assets.
Display relevant market information.
Avoid relying on token symbols alone.
The Solana mint address is the canonical on-chain token identifier.
A symbol such as USDC or SOL is never sufficient proof of token identity.
B. Reference pricing
Retrieve reference prices for eligible tokens.
Use cases:
Estimate wallet portfolio value.
Estimate the fiat value of assets.
Explain the value contribution of each asset.
Compare reference value with executable Jupiter quotes.
Identify significant discrepancies.
Display approximate remaining portfolio value.
CoinGecko prices are reference information, not executable swap prices.
Jupiter provides the executable quote.
C. Liquidity intelligence
Use GeckoTerminal on-chain pool data to retrieve relevant market information.
Where available, evaluate:
Pool liquidity.
Trading volume.
Transaction activity.
Pool activity.
Price movement.
Available historical OHLCV data.
Relevant pool information.
Nomi should use this information to determine whether an asset deserves consideration.
An asset with inadequate liquidity may be excluded even if its displayed reference value looks attractive.
D. Market behaviour
Historical OHLCV data can provide context about:
Recent price movement.
Volatility.
Unusual price behaviour.
Recent liquidity conditions.
Significant changes in trading activity.
This information helps Nomi make more informed eligibility decisions.
It does not predict future prices.
E. Token risk context
Where the API plan and endpoint provide the necessary data, retrieve:
Holder distribution.
Top-holder information.
Mint authority.
Freeze authority.
Relevant security indicators.
Token and pool metadata.
These indicators are signals, not proof that a token is safe.
A concentrated holder distribution does not automatically mean a token is malicious. An absent authority does not automatically mean a token is safe.
Nomi must explain the actual evidence rather than issue unsupported safety guarantees.
F. CoinGecko endpoint integration plan
Implement a server-side CoinGecko integration layer with endpoint selection based on the actual API plan and current documentation.
Required data categories:
Data category
Intended use
Coin search and token metadata
Identity enrichment
Coin market data
Reference valuation
On-chain token data
Solana asset information
On-chain pools
Liquidity and market context
On-chain OHLCV
Historical market behaviour
On-chain trades
Recent market activity
Holder data
Concentration signals
Security information
Risk context where available

Relevant official resources:
https://www.coingecko.com/en/api
https://docs.coingecko.com/
https://www.geckoterminal.com/dex-api
G. CoinGecko must influence actual decisions
Implement a transparent asset eligibility engine.
Example rules:
An asset may be:
Eligible.
Eligible with additional warning.
Restricted.
Excluded.
Unavailable due to insufficient data.
Possible reasons:
Insufficient liquidity.
Stale price information.
Token identity not verified.
Price discrepancy above threshold.
Merchant does not accept the asset.
User has prohibited the asset.
Available route fails execution constraints.
Required market data is unavailable.
Do not invent universal risk thresholds.
Thresholds must be configurable, justified, and tested against actual data.
H. CoinGecko attribution
Include clear CoinGecko and GeckoTerminal attribution wherever their data is presented, following the applicable API terms.
Do not redistribute raw data in ways prohibited by the applicable licence.
The API key must never be embedded in the Android application or committed to GitHub.
All requests must go through the backend proxy.
The hackathon’s complimentary Analyst API access must be checked and claimed before its deadline if the offer remains available.
The team must verify commercial-use permissions before any commercial launch after the promotional access expires.

Module 3: Spending Policy Engine
Purpose: Convert a customer’s preferences and merchant requirements into enforceable payment constraints.
Customer policies
Minimum SOL reserve.
Minimum USDC reserve.
Preferred spending order.
Prohibited assets.
Approved assets.
Maximum percentage of a holding to spend.
Maximum transaction cost.
Maximum price impact.
Maximum slippage.
Preference for stablecoins.
Preference for fewer asset conversions.
Additional confirmation for restricted assets.
Merchant policies
Required settlement currency.
Supported assets.
Minimum liquidity requirement.
Maximum acceptable price impact.
Minimum expected settlement output.
Invoice expiration.
Supported invoice currencies.
Merchant settlement wallet.
Payment confirmation policy.
Policy priority
Protocol-level safety requirements.
Customer hard restrictions.
Merchant acceptance constraints.
Transaction feasibility.
Customer soft preferences.
Cost optimization.
A hard restriction cannot be silently overridden by an optimization score.
Module 4: Portfolio Basket Optimizer
Purpose: Find the best valid payment combination.
This is the heart of Nomi.
The optimizer receives:
Invoice amount.
Wallet balances.
User policies.
Merchant policies.
CoinGecko market intelligence.
Jupiter executable quotes.
Current transaction constraints.
It produces:
Selected input assets.
Input amounts.
Expected output.
Expected fees.
Expected price impact.
Minimum output.
Remaining balances.
Policy compliance explanation.
Execution feasibility status.
Optimization objective
Nomi should minimize a configurable total payment cost while satisfying all hard constraints.
Conceptually:
Minimize:
Swap costs.
Network fees.
Price impact.
Excess asset conversion.
Preference penalties.
Unnecessary transaction complexity.
Subject to:
Required merchant settlement.
Sufficient wallet balance.
User reserve protection.
Approved asset requirements.
Merchant acceptance.
Liquidity constraints.
Slippage limits.
Transaction execution feasibility.
The optimizer must be deterministic and reproducible.
Do not use an LLM to calculate token amounts, evaluate signatures, or make final execution decisions.
Example
Invoice: $100.
Customer wallet:
$45 USDC.
$35 SOL.
$80 Token B.
Customer rules:
Preserve $25 USDC.
Preserve at least 0.5 SOL.
Token B is permitted only when its market conditions pass configured checks.
Maximum price impact is 1%.
Nomi evaluates eligible combinations.
It might construct a payment using:
$20 USDC.
A permitted quantity of SOL.
A permitted quantity of Token B.
The actual contribution amounts must be calculated from fresh balances and executable quotes.
If no valid plan exists, Nomi must explain why.
It must not claim that the customer can pay when the constraints cannot be satisfied.
Module 5: Transaction Validation Engine
Purpose: Ensure the proposed transaction does what Nomi says it does.
Before presenting a transaction for signing:
Inspect the transaction message.
Identify required signers.
Decode known instructions.
Identify programs being invoked.
Verify expected input token accounts.
Verify output token accounts.
Verify merchant destination.
Verify transfer amounts and minimum outputs.
Verify fee and compute-budget instructions.
Verify that no unexpected asset transfer is included.
Verify that user policy constraints remain satisfied.
Check transaction version support.
Simulate the transaction where supported.
Unknown or unexpected instructions must trigger rejection or an explicit, separately designed review path.
Never display a friendly payment summary while silently signing an unrelated transaction.

6. Complete Customer Experience
Nomi is designed around a simple customer journey.
6.1 First launch
The customer opens Nomi on a Seeker.
They see:
“Your wallet can do more than hold crypto.”
The onboarding explains:
Nomi does not custody funds.
Wallet authorization is required for payments.
Nomi reads balances to construct payment plans.
The customer controls spending policies.
The merchant receives the agreed settlement asset.
Nomi does not guarantee token prices or swap execution.
The customer connects a Solana wallet through the native wallet integration.
Nomi retrieves the public wallet address and balances after authorization.
6.2 Spending profile setup
The customer configures:
Spending priority
Stablecoins first.
Lowest estimated total cost.
Preserve selected assets.
Let Nomi optimize within my rules.
Protected balances
Minimum SOL.
Minimum USDC.
Protected token holdings.
Asset permissions
Allowed tokens.
Excluded tokens.
Additional confirmation requirements.
Risk preferences
Maximum price impact.
Maximum slippage.
Liquidity requirements.
Market-data freshness requirements.
The default profile should be conservative and understandable.
The customer can modify it later.
6.3 Wallet overview
The home screen presents:
Total portfolio reference value.
SOL balance.
USDC balance.
Eligible assets.
Protected assets.
Spending power under current rules.
Recent payments.
Spending profile summary.
The interface should distinguish total portfolio value from currently spendable value.
The customer should understand why the two numbers differ.
6.4 Invoice scanning
A customer scans a merchant’s QR code using the native camera experience.
The QR code opens a secure invoice reference.
The app retrieves the invoice from the backend.
It displays:
Merchant name.
Merchant verification status.
Invoice amount.
Fiat currency.
Settlement asset.
Invoice description.
Expiration.
Merchant identity and settlement details.
The application must not trust arbitrary payment destinations supplied by an unverified QR payload.
6.5 Payment planning
After wallet authorization, Nomi reads the current balances and generates a payment plan.
The interface shows:
How Nomi plans to pay
Asset contribution.
Amount to be used.
Expected value.
Estimated fees.
Expected output.
Remaining balance.
Protected balances.
Market-data timestamp.
The customer can choose:
Let Nomi decide.
Adjust the eligible asset selection.
Use a single eligible asset.
The plan is recalculated whenever relevant inputs change.
6.6 Transaction approval
Before signing, the customer sees a human-readable approval screen.
It must clearly explain:
Total invoice.
Assets being spent.
Amounts being spent.
Merchant receiving the funds.
Expected settlement.
Maximum acceptable slippage.
Estimated network fee.
Quote expiration.
Assets that will remain in the wallet.
The customer authorizes the complete transaction using their connected wallet.
No transaction should be executed merely because a customer scanned an invoice.
6.7 Confirmation and receipt
Nomi submits the transaction and independently verifies the resulting on-chain state.
When successful, the customer sees:
Payment completed.
Merchant.
Invoice reference.
Total paid.
Assets used.
Actual settlement.
Transaction signature.
Explorer link.
Timestamp.
Receipt reference.
When unsuccessful, Nomi must show the actual failure state.
It must not display a successful receipt merely because a transaction was submitted.

7. Merchant Experience
Nomi must be useful to merchants, not just wallet holders.
7.1 Merchant onboarding
Merchants:
Create an account.
Register their business details.
Connect their Solana wallet.
Select their settlement asset.
Configure accepted assets and policies.
Configure invoice currency.
Set invoice expiration defaults.
Merchant wallet ownership must be verified.
Changing a settlement destination should require re-verification and appropriate account security.
7.2 Merchant dashboard
The dashboard contains:
Total received.
Payments completed.
Pending invoices.
Failed payments.
Expired invoices.
Recent transactions.
Settlement history.
Merchant wallet details.
7.3 Invoice creation
Merchants can:
Enter an amount.
Select a supported fiat currency.
Add a description.
Add a reference.
Set an expiration.
Select settlement asset.
Generate an invoice QR code.
Share the payment link.
The backend calculates the target settlement amount using a defined reference conversion and records the rate and timestamp.
If the invoice is fiat-denominated, Nomi must clearly explain how the fiat amount translates into the required settlement amount.
The settlement target must be fixed for the invoice validity period or explicitly refreshed under a documented invoice policy.
7.4 Payment reconciliation
Merchants should never have to inspect swap instructions to determine whether they were paid.
Nomi records:
Invoice.
Payment intent.
Transaction signature.
Actual settlement amount.
Settlement destination.
Payment status.
Confirmation status.
Receipt.
The merchant receives a clear payment notification after verification.

8. Native Solana Architecture
Solana is not an afterthought or merely the network on which Nomi happens to settle.
It is the foundation of the payment execution model.
8.1 Network
Initial deployment: Solana Devnet for testing.
Production target: Solana Mainnet-Beta.
All application components must clearly identify the active cluster.
Never allow a devnet invoice or transaction to be presented as a mainnet payment.
8.2 Native transaction model
Nomi uses Solana transactions to compose eligible payment operations.
The desired basket transaction consists of:
Required compute-budget instructions.
Required associated token account setup, where necessary.
Jupiter swap instructions for each selected input asset.
USDC accumulation in the customer’s token account.
Final USDC transfer to the merchant.
Optional payment memo or traceability instruction, where appropriate.
The transaction must be assembled in a valid instruction order.
If an instruction fails, the transaction’s state changes must roll back atomically.
The customer pays the applicable network fee even if the transaction fails.
8.3 Jupiter integration
Use Jupiter Swap API V2.
Two execution paths must be evaluated.
Path A: /order + /execute
This path offers:
Competitive routing across supported routing engines.
A ready-to-sign transaction.
Jupiter-managed execution and landing.
This is appropriate for a conventional single-asset swap.
It must not be treated as an automatically composable multi-swap transaction.
Path B: /build
This path provides raw swap instructions.
Nomi can use these instructions as the basis of a custom composed transaction.
However:
It uses Metis routing.
It requires Nomi to assemble and validate the transaction.
Nomi must manage submission and confirmation.
It does not use the /execute managed landing flow.
Transaction size and compute constraints must be tested.
The technical feasibility sprint must prove whether the chosen multi-input payment can be executed in the supported transaction format and authorized by the Seeker wallet.
Do not assume it works simply because individual swap quotes succeed.
8.4 MWA authorization
Use Mobile Wallet Adapter for native wallet authorization and signing.
The customer must remain the authority over wallet spending.
Nomi must never request or store:
Seed phrases.
Private keys.
Wallet recovery phrases.
Wallet signing secrets.
The backend cannot authorize customer spending.
8.5 Transaction verification
After submission:
Retrieve the transaction.
Check its execution result.
Inspect relevant token transfers.
Verify the merchant destination.
Verify the settlement mint.
Verify the actual settlement amount.
Verify the transaction is associated with the intended payment.
Record its signature and final state.
Use independent on-chain verification rather than trusting a client callback.
8.6 Native Solana SDK
Use Solana Kit and the official Expo Kit Wallet foundation where appropriate.
Prefer the modern Solana Kit APIs rather than introducing multiple overlapping transaction libraries without a reason.
Use a consistent transaction-building and serialization implementation throughout the application.
Official foundation:
https://solana.com/developers/templates/expo-kit-wallet

9. Native Seeker Application
Nomi must be a genuine native Android application designed for the Solana Seeker experience.
It must not be a website displayed inside a WebView, a PWA, or a wrapped web application.
9.1 Application foundation
Start from the official Solana Mobile Expo Kit Wallet template.
Recommended foundation:
Expo development client.
React Native.
TypeScript.
Solana Kit.
Mobile Wallet Adapter.
Wallet UI integration where appropriate.
Native Android permissions.
Native camera access.
Native app navigation.
Native application lifecycle handling.
Do not build the wallet integration from scratch when the official foundation already provides supported wallet functionality.
9.2 Seeker Connect
Evaluate the official Seeker Connect React Native SDK as an enhanced wallet integration.
It is built on MWA infrastructure.
The application must preserve compatibility with standard MWA flows and supported external Solana wallets.
Do not make a Genesis Token or Seeker-specific feature mandatory for core checkout.
9.3 Seeker-native UX
Implement:
Native wallet discovery.
Wallet authorization.
Transaction signing.
Biometric wallet approval through the wallet’s supported experience.
Native QR scanning.
Native share sheet.
Deep links.
Android back navigation.
App resume and restoration.
Clear permission requests.
Accessible touch targets.
Responsive layouts.
Appropriate system-bar behaviour.
Native error and permission handling.
The application should remain usable when the wallet app temporarily takes foreground control.
9.4 Seeker device testing
Test on an actual Seeker device.
Required scenarios:
First-time installation.
Wallet discovery.
Wallet connection.
Account switching.
Wallet disconnection.
Transaction approval.
Transaction rejection.
Expired authorization.
App interruption.
App restoration.
Failed transaction.
Successful transaction.
QR scanning.
Deep-link handling.
Network switching.
An emulator test does not establish Seeker hardware compatibility.
9.5 Solana dApp Store readiness
Prepare:
Correct Android application identifier.
Signed release APK.
Application icon.
Screenshots.
Product description.
Privacy policy.
Permission disclosures.
Network disclosures.
Version information.
Support contact.
Release notes.
The app should be designed so that dApp Store submission can be completed without major architectural changes.

10. Product Interface and Information Architecture
Nomi should look like a premium financial product, not a generic crypto dashboard.
The interface should prioritize trust, clarity, and speed.
Customer navigation
Home
Wallet summary.
Spendable value.
Recent payments.
Quick scan action.
Wallet
Asset balances.
Eligible assets.
Protected assets.
Market context.
Spending Rules
Spending priority.
Protected balances.
Asset permissions.
Liquidity preferences.
Risk limits.
Activity
Payment history.
Pending payments.
Failed payments.
Receipts.
Settings
Wallet.
Network.
Security.
Notifications.
Privacy.
Merchant navigation
Overview
Total received.
Pending payments.
Recent activity.
Invoices
Create.
Active.
Paid.
Expired.
Cancelled.
Transactions
Settlement history.
Transaction details.
Explorer links.
Acceptance Rules
Accepted assets.
Settlement asset.
Market restrictions.
Payment limits.
Business Settings
Wallet.
Business information.
Security.
Notifications.
Visual direction
The design should communicate:
Precision.
Confidence.
Financial control.
Transparency.
Speed.
Solana-native technology.
Avoid generic Web3 dashboard styling, unnecessary gradients, token casino aesthetics, excessive charts, and AI-generated decorative elements.
Use a restrained, premium financial interface.
The payment approval screen deserves the greatest design attention.

11. Backend Architecture
11.1 Recommended architecture
Native Android application
React Native + Expo.
Responsibilities:
Onboarding.
Wallet connection.
Wallet balance presentation.
Spending preference configuration.
Invoice scanning.
Payment plan presentation.
Transaction review.
MWA authorization.
Receipt display.
Backend API
TypeScript service.
Responsibilities:
Authentication.
Merchant onboarding.
Invoice generation.
Payment intent creation.
CoinGecko proxy.
Jupiter integration.
Policy evaluation.
Payment orchestration.
Quote management.
Settlement verification.
Notifications.
Audit logging.
Supabase
Responsibilities:
PostgreSQL database.
Authentication.
Row Level Security.
Merchant and invoice records.
Payment records.
Audit events.
Realtime updates only where useful.
Solana RPC
Responsibilities:
Account state.
Balance reads.
Transaction simulation.
Transaction submission.
Confirmation.
Independent settlement verification.
External services
CoinGecko / GeckoTerminal.
Jupiter.
Solana RPC provider.
Notification provider where needed.
11.2 Database design
Create these tables.
users
id
email
created_at
account_status
merchants
id
user_id
business_name
business_description
verified_status
created_at
merchant_wallets
id
merchant_id
wallet_address
network
settlement_mint
verification_status
created_at
customer_wallets
id
user_id
wallet_address
network
connected_at
last_verified_at
Do not store wallet secrets.
spending_profiles
id
user_id
profile_name
preferred_strategy
max_slippage_bps
max_price_impact_bps
created_at
updated_at
spending_rules
id
profile_id
rule_type
asset_mint
rule_value
priority
is_enabled
merchant_acceptance_rules
id
merchant_id
accepted_mints
settlement_mint
minimum_liquidity
maximum_price_impact
maximum_slippage
policy_version
invoices
id
merchant_id
invoice_reference
amount
fiat_currency
settlement_amount
settlement_mint
exchange_rate
exchange_rate_timestamp
description
status
expires_at
created_at
payment_intents
id
invoice_id
customer_wallet
status
spending_profile_version
policy_snapshot
expected_settlement
actual_settlement
created_at
updated_at
payment_quotes
id
payment_intent_id
quote_data
asset_contributions
expected_output
minimum_output
estimated_fees
price_impact
quote_expiry
market_data_timestamp
created_at
transactions
id
payment_intent_id
signature
transaction_version
cluster
status
confirmation_status
error_code
created_at
confirmed_at
payment_receipts
id
payment_intent_id
transaction_id
merchant_id
customer_wallet
settlement_amount
settlement_mint
receipt_reference
verified_at
market_data_snapshots
id
mint_address
provider
reference_price
liquidity
volume
market_timestamp
fetched_at
data_quality_status
audit_events
id
actor_id
entity_type
entity_id
event_type
event_data
created_at
Use RLS for all user-accessible tables.
Never expose privileged Supabase credentials to the mobile application.
11.3 Payment state machine
Every payment must follow a formally defined state machine.
Created
 → AwaitingCustomerWallet
 → WalletConnected
 → ReadingBalances
 → GatheringMarketData
 → EvaluatingPolicies
 → GeneratingQuotes
 → BuildingPaymentPlan
 → ValidatingTransaction
 → AwaitingCustomerApproval
 → Submitted
 → Confirming
 → Settled
Additional states:
QuoteExpired.
Cancelled.
Rejected.
Failed.
ReconciliationRequired.
A transaction submission timeout must not automatically mean the payment failed.
The backend must check the transaction signature and chain state before retrying.
Never create a duplicate payment simply because the original request timed out.

12. Security and Trust Architecture
Security is a core product requirement.
12.1 Non-custodial model
Nomi never controls customer private keys.
The customer authorizes payments through their wallet.
No backend process may sign a transaction on behalf of the customer.
12.2 Invoice integrity
Invoices must be:
Generated server-side.
Identified by unique references.
Bound to a verified merchant wallet.
Bound to a settlement mint.
Protected against unauthorized modification.
Time-limited.
Versioned when their terms change.
12.3 Transaction integrity
Before authorization:
Verify the transaction signer.
Verify all relevant token mints.
Verify input token accounts.
Verify merchant destination.
Verify minimum outputs.
Verify instruction program IDs.
Verify fee parameters.
Reject unexpected instructions.
Recheck spending constraints.
12.4 Replay and duplicate protection
Implement:
Unique invoice references.
Idempotency keys.
Single active payment intent per invoice/customer attempt where appropriate.
Duplicate signature detection.
Transaction-state reconciliation.
Webhook signature verification.
Replay protection for signed application messages.
12.5 Market-data security
Treat external API responses as untrusted data.
Validate:
Response schemas.
Token addresses.
Timestamps.
Numeric precision.
Missing values.
Data freshness.
Provider errors.
Never allow market-data metadata to supply arbitrary transaction instructions.
12.6 API key security
CoinGecko keys, database service keys and any privileged service credentials remain server-side.
Use environment variables and deployment secrets.
Never commit real credentials.

13. Post-Quantum Cryptography
PQC can be a valuable additional security feature, but it must not displace the core payment implementation.
The proposed design is hybrid signing for Nomi-issued invoice records.
13.1 Proposed implementation
Use:
Ed25519 for conventional digital signatures.
ML-DSA-65 for post-quantum digital signatures.
A hybrid verification policy requiring both signatures for the protected Nomi-issued record.
The signed record should include:
Invoice ID.
Merchant ID.
Merchant destination.
Settlement mint.
Settlement amount.
Fiat amount.
Currency.
Expiry.
Invoice version.
Key identifier.
Canonical serialization version.
13.2 Important boundary
This protects Nomi’s own signed invoice records.
It does not make the underlying Solana transaction quantum-safe.
It does not replace MWA authorization or Solana’s existing transaction signatures.
The application must never claim that the complete payment network is post-quantum secure.
13.3 Key management
Implement:
Protected private-key storage.
Public-key publication.
Key IDs.
Rotation.
Revocation.
Verification.
Expiration.
Downgrade protection.
Canonical serialization.
Signature test vectors.
Use an audited cryptographic implementation.
Do not invent cryptographic algorithms.
If time is limited, complete and test core payment security first.

14. CoinGecko Data and Product Intelligence
CoinGecko must be visibly and functionally integrated into the product.
A judge should be able to see the exact point where its data changes Nomi’s decision.
Example: liquidity-based asset exclusion
Customer scans a $100 invoice.
Wallet Intelligence discovers three assets.
CoinGecko provides market and pool information for the eligible assets.
Nomi identifies that one token fails the configured liquidity requirement.
The token is excluded from the proposed basket.
Jupiter returns executable quotes for remaining assets.
Nomi constructs a payment plan.
The customer sees why the excluded token was not used.
This is a meaningful use of CoinGecko.
Example: reference price discrepancy
CoinGecko provides a reference price.
Jupiter returns an executable quote.
Nomi compares the expected values.
If the difference breaches a configured threshold, the quote is flagged.
Nomi either requests additional confirmation or rejects the plan.
Example: market-data freshness
Nomi retrieves market data.
It records the timestamp.
It evaluates whether the data satisfies the freshness policy.
If the data is stale, it refreshes or excludes the asset.
The customer sees the reason.
Example: market behaviour context
Historical OHLCV and trading activity can inform warnings and eligibility rules.
Nomi should not make claims that historical performance predicts future execution quality.

15. Reliability, Performance and Cost
Nomi must be fast without making unnecessary API calls.
The product should use server-side caching and event-driven updates where practical.
Performance targets
Initial engineering targets:
Warm application startup: under 2 seconds.
Existing invoice retrieval: under 1 second with a warm cache.
Wallet balance retrieval: under 2 seconds under normal RPC conditions.
Payment plan generation: under 3 seconds after required data is available.
Transaction recovery after app interruption: under 2 seconds for local state restoration.
Zero duplicate settlement records.
Zero unauthorized asset transfers.
These are targets, not current measured results.
API efficiency
Implement:
CoinGecko response caching.
Token metadata caching.
Market-data freshness windows.
Jupiter quote request deduplication.
RPC request batching where appropriate.
No aggressive polling.
No unnecessary Supabase realtime subscriptions.
Pagination for history.
Compact database queries.
Proper indexes.
The mobile app should not independently fetch the same market data repeatedly across multiple screens.
Observability
Track:
Invoice creation latency.
Wallet connection success.
Market-data latency.
Quote generation latency.
Transaction simulation failures.
MWA authorization rejection.
Transaction submission success.
Settlement verification latency.
Duplicate payment attempts.
API usage.
RPC errors.
Crash rate.
Do not log private credentials or sensitive authentication material.

16. Competitive Differentiation Strategy
Nomi must compete on decision quality and user control, not merely on asset count.
The differentiation pillars are:
Pillar 1: Financial intent
Users define what they want to preserve and how they want their assets used.
Pillar 2: Market-aware asset eligibility
CoinGecko and GeckoTerminal data affect asset inclusion and payment decisions.
Pillar 3: Portfolio-aware optimization
Nomi evaluates combinations rather than only ranking individual payment assets.
Pillar 4: Transparent execution
Every contribution, destination, cost and restriction is explained before authorization.
Pillar 5: Native Solana Mobile experience
The complete workflow is designed for wallet authorization and transaction execution on Seeker.
Pillar 6: Verifiable settlement
The merchant receives an independently verified settlement record.
Required competitor validation
Before making a novelty claim, compare Nomi’s actual implementation with:
Intents Checkout.
FragPay.
Settlematic Collect.
Other Solana and multi-chain payment routers.
Existing wallet portfolio and policy products.
Compare:
Multiple input assets.
Same-transaction basket execution.
Customer-defined reserves.
Asset exclusions.
Liquidity-aware selection.
Explainable payment decisions.
Merchant acceptance rules.
Native Seeker experience.
Transaction-level security.
Settlement verification.
Do not claim a capability is unique merely because a competitor’s landing page does not mention it.

17. The Most Important Technical Proof
Before building the entire application, build a small disposable technical proof.
This is the highest-priority engineering milestone.
Proof objective
Demonstrate that a customer can use two different input assets in a single supported Solana transaction, receive the necessary USDC output, and settle a merchant invoice with one wallet authorization.
Test setup
Solana Devnet.
Test wallet.
SOL.
A second supported SPL token.
Test merchant wallet.
USDC settlement target.
MWA.
Jupiter V2.
Solana RPC.
Use actual supported test assets and routes. Do not invent devnet liquidity.
If a usable route is unavailable on Devnet, document the limitation and use an explicitly labelled test environment or controlled mainnet test with small amounts and informed authorization.
Required tests
Connect wallet.
Read balances.
Retrieve CoinGecko market information.
Generate the first swap instructions.
Generate the second swap instructions.
Compose instructions.
Add final settlement transfer.
Simulate transaction.
Validate transaction contents.
Request one MWA authorization.
Submit transaction.
Verify actual merchant settlement.
Verify customer balances.
Verify transaction failure rollback.
Verify retry and duplicate protection.
Pass criteria
One customer authorization.
One supported transaction.
Two distinct input assets.
One merchant settlement asset.
Correct merchant destination.
Actual on-chain verification.
No unexpected transfers.
User-defined reserves respected.
All required state changes atomic.
If this cannot be demonstrated, do not present the product as having atomic multi-asset basket settlement.
Find a technically honest alternative and update the product claims.

18. Hackathon MVP Scope
Build a complete working product rather than a large collection of unfinished features.
P0 — Mandatory working product
Native Android Seeker application.
Solana wallet connection through MWA.
Wallet balance reading.
Merchant onboarding.
Merchant wallet verification.
Invoice creation.
QR scanning.
Customer payment flow.
CoinGecko API integration.
CoinGecko attribution.
Jupiter integration.
SOL and USDC payment support.
Spending rules.
Payment plan generation.
Transaction review.
Wallet signing.
Settlement verification.
Payment history.
Error handling.
Working release APK.
Public repository.
README.
Demo video.
P1 — Main differentiation
Multi-asset basket payment.
Portfolio-aware optimization.
Protected balance rules.
Liquidity-based asset eligibility.
Merchant acceptance policies.
Explainable asset selection.
Transaction introspection.
Hybrid invoice signatures.
Advanced receipts.
Recovery and reconciliation.
P2 — Post-MVP expansion
More SPL assets.
Advanced spending profiles.
Multiple merchant currencies.
Additional market-intelligence indicators.
More advanced analytics.
Seeker-specific enhancements.
dApp Store distribution.
Merchant integrations.
Do not sacrifice the working checkout for P2 features.

19. Three-Minute Hackathon Demo
The demo must show a working product rather than a slideshow.
0:00–0:20 — The problem
Show a wallet holding several assets.
Explain that the user should not have to manually figure out which assets to sell to complete a payment.
0:20–0:45 — Merchant invoice
Create a real invoice on the merchant interface.
Display its fiat amount and USDC settlement target.
Generate a QR code.
0:45–1:05 — Seeker customer flow
Open Nomi on a Seeker.
Scan the invoice.
Connect the wallet using MWA.
1:05–1:35 — Intelligence
Show the actual wallet balances.
Show CoinGecko market information.
Demonstrate an asset being included or excluded because of a real policy or market-data condition.
Show the generated payment plan.
1:35–2:05 — Payment approval
Display the exact contribution breakdown.
Show the transaction review.
Approve using the connected wallet.
2:05–2:35 — Execution
Show the actual Solana transaction signature.
Show the on-chain transaction.
Show the merchant receiving the expected settlement.
2:35–3:00 — Differentiation
Show the receipt.
Explain the protected-balance policy and why Nomi constructed this payment.
If hybrid invoice signing is implemented, show its verification evidence briefly.
Do not claim an unimplemented feature in the demo.

20. Implementation Roadmap
Phase 1 — Foundation and feasibility
Inspect the official Solana Mobile template.
Initialize the repository.
Verify Expo and Android build.
Verify MWA.
Test Fake Wallet.
Connect an actual wallet.
Read SOL and SPL balances.
Build a simple SOL-to-USDC flow.
Investigate multi-input transaction composition.
Document all technical blockers.
Exit condition: A working wallet connection and a proven transaction approach.
Phase 2 — Core architecture
Create backend.
Configure Supabase.
Implement database schema.
Implement authentication.
Implement merchant accounts.
Implement wallet registration.
Implement invoice lifecycle.
Implement audit logging.
Exit condition: A merchant can create and retrieve a valid invoice.
Phase 3 — CoinGecko intelligence
Build secure API proxy.
Implement token identity mapping.
Implement reference pricing.
Implement Solana pool data.
Implement liquidity evaluation.
Implement historical market context.
Implement data freshness.
Implement eligibility decisions.
Implement attribution.
Implement caching and usage monitoring.
Exit condition: Market data demonstrably changes asset eligibility or payment-plan construction.
Phase 4 — Spend Engine
Implement wallet intelligence.
Implement customer rules.
Implement merchant rules.
Implement deterministic optimizer.
Implement asset contribution calculation.
Implement route selection.
Implement transparent explanations.
Implement validation.
Exit condition: Repeatable test scenarios produce correct, policy-compliant plans.
Phase 5 — Transaction execution
Implement Jupiter V2 integration.
Implement transaction construction.
Implement instruction inspection.
Implement transaction simulation.
Implement MWA authorization.
Implement submission.
Implement settlement verification.
Implement recovery.
Exit condition: A verified end-to-end payment.
Phase 6 — Merchant and customer experience
Implement customer onboarding.
Implement spending profiles.
Implement wallet overview.
Implement QR scanner.
Implement checkout.
Implement merchant dashboard.
Implement receipts.
Implement transaction history.
Implement notifications.
Exit condition: A complete customer-to-merchant workflow.
Phase 7 — Security and hardening
Threat modelling.
Replay protection.
Idempotency.
Transaction inspection.
API protection.
RLS testing.
Error recovery.
PQC invoice signing if feasible.
Automated integration tests.
Exit condition: Critical security and failure tests pass.
Phase 8 — Seeker and submission readiness
Test on actual Seeker.
Validate wallet flows.
Validate camera and deep links.
Build release APK.
Verify installation.
Prepare README.
Prepare .env.example.
Prepare screenshots.
Record three-minute demo.
Publish GitHub release.
Prepare submission.
Exit condition: A judge can install the application, connect a wallet and reproduce the core payment flow.

21. Definition of Done
Nomi is not complete because screens have been implemented.
Nomi is complete when the following can be demonstrated.
Product
	☐	Customer understands Nomi.
	☐	Customer can configure spending rules.
	☐	Customer can scan a real invoice.
	☐	Customer sees a transparent payment plan.
	☐	Merchant can create an invoice.
	☐	Merchant can verify payment.
CoinGecko
	☐	Secure backend proxy.
	☐	Real API data.
	☐	Solana token identity mapping.
	☐	Reference pricing.
	☐	Liquidity data.
	☐	Market-data freshness.
	☐	Actual eligibility decisions based on data.
	☐	Attribution.
	☐	No API key in APK or repository.
Solana
	☐	Real wallet connection.
	☐	SOL and SPL balances.
	☐	Jupiter quotes.
	☐	Transaction construction.
	☐	Transaction inspection.
	☐	Simulation.
	☐	Wallet authorization.
	☐	Submission.
	☐	On-chain settlement verification.
Seeker
	☐	Native Android build.
	☐	MWA support.
	☐	Fake Wallet testing.
	☐	Seeker hardware testing.
	☐	Native QR scanning.
	☐	App restoration.
	☐	Release installation testing.
Reliability
	☐	Payment state machine.
	☐	Idempotency.
	☐	Duplicate prevention.
	☐	Quote expiry.
	☐	Transaction failure recovery.
	☐	Settlement reconciliation.
	☐	Automated tests.
Submission
	☐	Public GitHub repository.
	☐	Installable APK.
	☐	README.
	☐	Environment example.
	☐	CoinGecko integration explanation.
	☐	Solana Mobile integration explanation.
	☐	Screenshots.
	☐	Demo video.
	☐	Correct hackathon track.

22. Final Product Principle
Nomi should make a complicated financial operation feel simple without concealing its consequences.
It should not tell users that a token is safe when the data does not establish that.
It should not promise that a payment can execute when a route has not been tested.
It should not spend an asset the customer has protected.
It should not call a transaction successful before independently verifying settlement.
It should not use CoinGecko merely to decorate a screen.
It should not pretend that a generic Android application is Seeker-native.
Every important product claim must be supported by a real implementation and reproducible evidence.
The ultimate Nomi experience:
A customer walks into a merchant’s store, scans a QR code on their Seeker, and sees a $100 invoice.
Their wallet holds several different assets.
Nomi understands their balances, their spending rules, the available market conditions, and the merchant’s settlement requirements.
It constructs the best valid payment plan it can.
The customer sees exactly what will happen, approves it through their wallet, and the merchant receives the agreed settlement.
No manual token juggling. No confusing swap screens. No hidden spending decisions.
Nomi turns wallet ownership into usable purchasing power, while keeping the customer in control.

