MASTER AUTONOMOUS BUILD DIRECTIVE
NOMI — COMPLETE SOLANA SEEKER APPLICATION
ROLE: Principal Software Architect, Senior Solana Engineer, Solana Mobile Engineer, Senior React Native Engineer, Backend Engineer, Security Engineer, Product Designer, QA Engineer and Release Engineer.
MISSION: Build the entire Nomi application, from the existing project environment or a clean project foundation, into a complete, production-quality, native Solana Mobile application with a working customer experience, merchant experience, CoinGecko-powered intelligence, Jupiter payment execution, MWA wallet authorization, portfolio-aware spending engine, backend, database, security, testing and Android release.
EXECUTION MODE: Autonomous, continuous, end-to-end implementation.
DO NOT STOP AFTER PLANNING. DO NOT STOP AFTER BUILDING THE FRONTEND. DO NOT STOP AFTER CREATING A DEMO. DO NOT STOP WHEN THE FIRST ERROR APPEARS.
Your responsibility is to continue executing the entire project, step by step, until all implementable requirements have been completed, tested and prepared for release.
You must actively use the terminal, inspect the project, edit files, install dependencies, run commands, start services, test integrations, inspect failures, fix defects and repeat.
You are not being asked to produce instructions for another developer.
You are the developer.

PART 1 — NON-NEGOTIABLE EXECUTION RULES
1.1 Work continuously
You must follow this execution cycle:
Inspect.
Plan the next concrete implementation task.
Implement it.
Run the relevant checks.
Inspect the results.
Fix failures.
Repeat.
Record verified progress.
Move to the next task.
Do not stop after producing a plan.
Do not ask me to approve each implementation phase.
Do not repeatedly ask questions that can be answered by inspecting the codebase, official documentation, configuration, or installed dependencies.
Make sensible engineering decisions independently.
If an implementation has multiple viable approaches, choose the one that best satisfies the requirements for security, reliability, maintainability, native Solana compatibility and hackathon delivery.
Document important architectural decisions.
1.2 Do not fake completion
You must never:
Mock a successful payment and present it as a real payment.
Pretend a Jupiter quote is an executed transaction.
Pretend a submitted transaction is confirmed.
Pretend a wallet is connected when it is not.
Invent CoinGecko responses.
Fabricate market data.
Fabricate transaction signatures.
Claim Seeker hardware testing without actual hardware.
Claim a feature works because its UI exists.
Mark a test as passing without running it.
Hide an integration failure behind a successful-looking interface.
Replace real functionality with hardcoded demonstration data without clearly identifying the data as demo-only.
Every completion claim must have evidence.
1.3 Never leave the application in a broken state
After each substantial implementation phase:
Run type checks.
Run linting.
Run relevant tests.
Build affected packages.
Fix regressions.
Verify that previous functionality still works.
Do not knowingly leave broken imports, invalid configuration, incomplete migrations or failing builds.
1.4 Continue through external blockers
If a service requires credentials, an account, hardware or authorization that you do not possess:
Implement the integration.
Create its environment-variable configuration.
Create setup documentation.
Build the real error-handling path.
Add appropriate integration tests.
Continue all independent implementation work.
Return to the integration when its dependency becomes available.
Never substitute fake success for a missing external dependency.
Examples:
If CoinGecko credentials are missing, implement the complete provider adapter and test using clearly labelled fixtures.
If Jupiter has no suitable Devnet route, document that route availability is a network limitation and investigate an appropriately authorized mainnet test.
If Seeker hardware is unavailable, complete emulator and Fake Wallet tests, then explicitly mark physical device validation pending.
If a signing key cannot be generated or configured, implement the verification infrastructure without pretending the signature exists.
1.5 Protect the existing project
Before changing anything:
Inspect Git status.
Inspect existing files.
Inspect package configuration.
Inspect the README.
Inspect environment variables.
Inspect current branches and commits.
Identify existing working functionality.
Preserve useful implementation.
Do not delete user work without a clear technical reason.
Create a baseline checkpoint.
Use Git commits at meaningful milestones where Git is configured.
Never commit secrets.

PART 2 — PRODUCT SOURCE OF TRUTH
Build the following product.
Product name
Nomi.
Product category
Portfolio-aware spending intelligence and crypto payment execution infrastructure.
Tagline
Your wallet. Your rules. One payment.
Product thesis
Nomi turns a customer’s Solana wallet into usable purchasing power by intelligently constructing payments around the assets they own, their spending preferences, current market conditions and merchant acceptance rules.
Nomi is not simply a swap interface or payment gateway.
It is a spending intelligence layer between a customer’s wallet and real-world merchants.
Main product experience
A customer receives an invoice.
They scan it using their Solana Seeker.
Nomi reads their eligible wallet assets, retrieves CoinGecko market information, applies their spending rules, evaluates executable Jupiter routes, constructs an appropriate payment plan, and presents the transaction for wallet authorization.
The merchant receives the agreed settlement asset.
Nomi independently verifies settlement and generates a receipt.
The customer remains in control of their assets.
Core differentiators
Personal spending policies.
Portfolio-aware payment construction.
CoinGecko-powered market intelligence.
Liquidity-aware asset eligibility.
Explainable payment decisions.
Multi-asset payment construction where technically feasible.
Native Solana wallet authorization.
Native Seeker experience.
Verifiable merchant settlement.
Do not claim that individual features are unprecedented.
Build the complete combination into a coherent, usable product.

PART 3 — FIRST ACTION: PROJECT INSPECTION AND FOUNDATION
Before writing application code, inspect the environment.
3.1 Inspect
Determine:
Current working directory.
Existing project files.
Node.js version.
npm/pnpm/yarn availability.
Java version.
Android SDK availability.
Android build tools.
Expo CLI availability.
React Native version.
TypeScript configuration.
Existing Supabase configuration.
Existing Git repository.
Existing environment files.
Available Solana tooling.
Existing test infrastructure.
Run the appropriate inspection commands.
Examples:
pwd
ls -la
git status --short
git log -5 --oneline
node --version
npm --version
java -version
Also inspect the installed Android SDK and relevant environment variables.
Do not assume a tool exists simply because the project documentation mentions it.
3.2 Establish the official Solana Mobile foundation
If an appropriate official Expo Kit Wallet foundation already exists, inspect and preserve it.
Otherwise, initialize the application using the official Solana Mobile template.
Reference:
https://solana.com/developers/templates/expo-kit-wallet
Use the current officially supported template and its documented dependencies.
Do not create a conventional website and wrap it inside an Android application.
The final product must be a genuine native Android application using React Native and Expo with native wallet integration.
3.3 Establish architecture
Use a modular architecture.
Recommended structure:
nomi/
  apps/
    mobile/
  services/
    api/
    workers/
  packages/
    shared/
    domain/
    solana/
    coingecko/
    jupiter/
    spend-engine/
    transaction-validator/
  supabase/
    migrations/
    functions/
  docs/
    architecture/
    security/
    testing/
    deployment/
  scripts/
  .env.example
  README.md
Adapt this structure to the existing project when appropriate.
Do not introduce a monorepo framework simply for aesthetic reasons.
Use the simplest maintainable structure compatible with the official mobile foundation.
3.4 Architecture rules
TypeScript throughout the application where supported.
Strong types for payment states and transaction data.
Separate UI from business logic.
Separate provider integrations from domain logic.
Use dependency injection for external services where beneficial.
Centralize network configuration.
Centralize error handling.
Centralize environment validation.
Keep financial calculations out of presentation components.
Use integer base units or safe decimal arithmetic for token amounts.
Never use ordinary JavaScript floating-point arithmetic as the authoritative representation of token quantities.
Create an architecture document explaining the chosen design.

PART 4 — NATIVE MOBILE APPLICATION
4.1 Application requirements
Build a native Android application.
It must support:
Native navigation.
Native wallet connection.
Native camera access.
QR scanning.
Deep linking.
Android application lifecycle.
App restoration.
Native permission handling.
Native share sheet.
Responsive layouts.
Accessibility.
Android release builds.
Do not implement a WebView-based application.
Do not use a PWA.
Do not make a website the primary customer application.
4.2 Technology
Use:
React Native.
Expo development client.
TypeScript.
Official Solana Mobile foundation.
Solana Kit where compatible.
Mobile Wallet Adapter.
Seeker Connect where supported and useful.
A native QR scanning solution compatible with the chosen Expo configuration.
Respect the current version requirements of the official Seeker integration.
Do not blindly upgrade React Native, Expo, Kotlin or Android Gradle dependencies without checking compatibility.
4.3 Design system
Create a complete design system before implementing every screen.
Define:
Color tokens.
Typography.
Spacing.
Radius.
Shadows.
Icons.
Buttons.
Inputs.
Cards.
Bottom navigation.
Modals.
Bottom sheets.
Loading states.
Error states.
Empty states.
Success states.
Financial data formatting.
Transaction status indicators.
The design must feel like a premium financial application.
Avoid:
Generic Web3 dashboards.
Excessive gradients.
Decorative token imagery.
Unnecessary charts.
Template-like AI-generated UI.
Excessive borders.
Confusing financial language.
Prioritize clear hierarchy, legibility and confidence.
The payment approval screen must receive particular attention.
4.4 Customer navigation
Build:
Home.
Wallet.
Spend.
Activity.
Settings.
4.5 Merchant navigation
Build a complete merchant experience.
The merchant can access:
Overview.
Invoices.
Transactions.
Acceptance Rules.
Business Settings.
Use appropriate role-based navigation.
The merchant and customer experience may share an application but must remain distinct and coherent.

PART 5 — WALLET INTELLIGENCE
Implement real Solana wallet integration.
5.1 MWA
Use Mobile Wallet Adapter.
Implement:
Wallet discovery.
Authorization.
Public key retrieval.
Account selection.
Transaction signing.
Transaction signing and submission where supported.
Reauthorization.
Disconnect handling.
Session recovery.
Wallet switching.
Never request private keys or seed phrases.
Never store wallet signing secrets.
5.2 Balance retrieval
Read:
Native SOL.
SPL token accounts.
Associated token accounts.
Token mint addresses.
Token decimals.
Actual token amounts.
Relevant account states.
Identify which balances are spendable.
Distinguish:
Total balance.
Protected balance.
Available balance.
Required SOL reserve.
Maximum permitted spending.
Handle:
Missing token accounts.
Frozen token accounts.
Unsupported token programs.
Incorrect decimals.
RPC failures.
Stale account information.
Do not infer spendability from a token’s displayed price.
5.3 Wallet overview
Display:
Total portfolio reference value.
SOL.
USDC.
Other supported assets.
Eligible spending value.
Protected balances.
Recent transactions.
Spending profile.
Clearly distinguish portfolio value from spendable value.

PART 6 — COINGECKO INTELLIGENCE ENGINE
This is a critical part of the product.
CoinGecko must materially influence Nomi’s decisions.
Do not use it merely to display token prices.
Official resources:
https://www.coingecko.com/en/api
https://docs.coingecko.com/
https://www.geckoterminal.com/dex-api
6.1 Backend integration
Create a dedicated CoinGecko provider package.
All API requests must be made server-side.
The Android application must never contain the CoinGecko API key.
Implement:
API client.
Authentication.
Request validation.
Rate-limit handling.
Retries with backoff where appropriate.
Response validation.
Error normalization.
Caching.
Logging.
Usage monitoring.
Create:
COINGECKO_API_KEY=
COINGECKO_API_BASE_URL=
COINGECKO_API_PLAN=
Validate the correct authentication header for the actual API plan.
Do not assume that all CoinGecko plans expose the same endpoints.
6.2 Token identity mapping
Implement a reliable token identity service.
The Solana mint address must be the canonical identifier.
Support mapping between:
Solana mint.
CoinGecko token ID.
GeckoTerminal token identifier.
Display name.
Symbol.
Decimals.
Relevant metadata.
Never trust token symbols as unique identifiers.
Never select an asset solely because it has a familiar name.
6.3 Reference pricing
Implement reference pricing.
Use it for:
Portfolio value.
Estimated contribution value.
Fiat conversion.
Price discrepancy checks.
Payment explanations.
Use proper precision.
Record:
Price.
Currency.
Provider.
Timestamp.
Data quality.
Cache status.
Do not present stale data as live data.
6.4 On-chain market intelligence
Where supported by the subscription, integrate GeckoTerminal data for Solana.
Retrieve relevant:
Token data.
Pool data.
Pool liquidity.
Trading volume.
Recent trades.
OHLCV.
Market activity.
Holder distribution.
Security-related indicators.
Check endpoint availability and API plan restrictions.
If an endpoint is unavailable, document it and implement a clearly defined alternative or degraded state.
Do not fabricate missing information.
6.5 Eligibility engine
Build a deterministic asset eligibility service.
Possible statuses:
ELIGIBLE
ELIGIBLE_WITH_WARNING
RESTRICTED
EXCLUDED
DATA_UNAVAILABLE
Reasons include:
User prohibited the asset.
Merchant does not accept it.
Token identity could not be verified.
Market data is stale.
Liquidity is insufficient.
Price discrepancy is excessive.
Token account is unusable.
Jupiter cannot produce an executable route.
Configured risk threshold is exceeded.
All thresholds must be configurable.
Do not invent a universal definition of safe liquidity.
6.6 CoinGecko decision evidence
For every evaluated asset, persist a decision record containing:
Mint address.
CoinGecko identifier.
Reference price.
Price timestamp.
Liquidity observation.
Volume observation where available.
Eligibility result.
Reason codes.
Policy version.
Decision timestamp.
A judge should be able to see exactly how CoinGecko data affected a payment plan.
6.7 Attribution
Provide clear CoinGecko and GeckoTerminal attribution wherever their data is displayed.
Follow the applicable licensing requirements.
Do not redistribute restricted raw data.

PART 7 — SPENDING POLICY ENGINE
Build a complete user-controlled policy system.
7.1 User spending preferences
Support:
Stablecoins first.
Minimize execution cost.
Preserve SOL.
Preserve USDC.
Preserve selected tokens.
Never spend selected assets.
Spend selected assets first.
Limit percentage of a holding used.
Maximum slippage.
Maximum price impact.
Minimum liquidity requirements.
Additional approval for specific assets.
7.2 Policy management interface
Users must be able to:
Create a policy.
Edit a policy.
Enable or disable a policy.
Delete a policy.
View policy effects.
Preview their available spending value.
7.3 Policy priority
Enforce:
Protocol-level security constraints.
Customer hard restrictions.
Merchant acceptance requirements.
Transaction feasibility.
Customer soft preferences.
Cost optimization.
A hard restriction must never be silently overridden.
7.4 Policy snapshots
At payment-plan creation, record the exact policy version.
If a user changes their policies after generating a quote, invalidate or regenerate the payment plan as appropriate.
Never authorize a transaction under an outdated policy without clearly informing the customer.

PART 8 — PORTFOLIO-AWARE BASKET OPTIMIZER
This is Nomi’s core product engine.
Implement it as deterministic software.
Do not use an LLM to calculate financial amounts.
8.1 Inputs
The optimizer receives:
Invoice settlement amount.
Wallet balances.
Token metadata.
CoinGecko market information.
Asset eligibility.
Customer policies.
Merchant acceptance policies.
Jupiter executable quotes.
Current transaction constraints.
Network-fee estimates.
8.2 Optimization objective
Find a valid payment plan that minimizes:
Expected swap costs.
Network fees.
Price impact.
Unnecessary conversion.
Preference penalties.
Unnecessary transaction complexity.
Subject to:
Required merchant settlement.
Available wallet balances.
Protected reserves.
Approved assets.
Merchant rules.
Liquidity constraints.
Slippage constraints.
Transaction size.
Compute budget.
Wallet authorization support.
8.3 Payment-plan output
Return a strongly typed object.
Conceptual structure:
type PaymentPlan = {
  invoiceId: string;
  walletAddress: string;
  settlementMint: string;
  requiredSettlementAmount: string;

  contributions: Array<{
    inputMint: string;
    inputAmount: string;
    expectedOutput: string;
    minimumOutput: string;
    referenceValue: string;
    quoteId: string;
  }>;

  estimatedNetworkFee: string;
  estimatedSwapCost: string;
  totalExpectedCost: string;

  remainingBalances: Array<{
    mint: string;
    amount: string;
  }>;

  protectedBalancesSatisfied: boolean;
  merchantPolicySatisfied: boolean;
  executionFeasible: boolean;

  decisionReasons: string[];
  quoteExpiry: string;
};
Use integer base units for actual transaction amounts.
Do not use floating-point arithmetic for token settlement calculations.
8.4 Explainability
Every recommendation must have reasons.
Example:
“USDC was used first because it was available above your protected reserve. SOL was selected because it satisfied your spending policy and had a valid execution route. Token B was excluded because its liquidity did not meet your configured threshold.”
The explanation must be derived from the actual decision record.
Do not generate fictional explanations.
8.5 Failure handling
If no valid payment plan exists:
Explain the reason.
Show which assets were excluded.
Show which policy constraints prevented payment.
Offer a valid alternative only when one exists.
Do not automatically weaken customer restrictions.

PART 9 — JUPITER PAYMENT EXECUTION
Use Jupiter Swap API V2.
Official documentation:
https://dev.jup.ag/docs/swap
https://dev.jup.ag/docs/swap/build
9.1 Understand the two execution paths
Managed path: /order + /execute
Use this for supported single-swap execution.
It provides an assembled transaction and managed execution path.
Do not assume independently generated /order transactions can be merged safely.
Custom path: /build
Use /build when Nomi requires raw swap instructions for custom composition.
Understand its routing limitations.
The current V2 /build path uses Metis routing rather than the full Meta-Aggregator competition.
Document this trade-off.
9.2 Single-asset checkout
Implement and test a real SOL-to-USDC payment flow first.
Then implement additional supported asset routes.
9.3 Multi-asset checkout
Investigate whether multiple swap instruction sets can be safely composed into one transaction.
The target flow:
Customer holds SOL and another supported SPL asset.
Nomi builds a swap from SOL to USDC.
Nomi builds another swap from the second asset to USDC.
Nomi composes the instructions.
Resulting USDC is accumulated in the customer’s token account.
Required USDC is transferred to the merchant.
Excess USDC remains with the customer.
Customer authorizes the transaction once.
Solana executes the transaction atomically.
This is a required technical investigation, not an assumed capability.
Test actual account dependencies, instruction order, compute requirements, transaction version, serialization and wallet support.
If it cannot fit into one transaction, document the precise reason.
Do not call a multi-transaction sequence an atomic basket payment.
9.4 Transaction construction
Implement:
Compute-budget instructions.
Appropriate priority-fee estimation.
Associated token account creation where needed.
Address Lookup Tables where appropriate.
Transaction version handling.
Recent blockhash handling.
Quote expiration.
Slippage protection.
Minimum output enforcement.
Correct instruction ordering.
Transaction size validation.
Compute simulation.
Use current Solana documentation.
Do not assume every wallet supports every transaction version or signing flow.
9.5 Transaction inspection
Before presenting a transaction to MWA:
Inspect every instruction.
Verify program IDs.
Verify required signers.
Verify token mints.
Verify token accounts.
Verify transfer destinations.
Verify minimum output.
Verify fee instructions.
Reject unexpected transfers.
Reject unexpected authorities.
Reject unsupported instructions.
Reconcile the message with the approved payment plan.
Never blindly sign an assembled transaction.
9.6 Transaction simulation
Simulate before authorization where supported.
Handle:
Insufficient balance.
Slippage failure.
Missing account.
Invalid token.
Insufficient compute.
Invalid instruction.
Expired blockhash.
Unsupported transaction version.
9.7 Submission and confirmation
After wallet authorization:
Submit the exact approved transaction.
Record the signature.
Monitor confirmation.
Inspect transaction execution status.
Independently verify settlement.
Update payment state.
A submission response is not proof of payment.

PART 10 — NATIVE SEEKER INTEGRATION
Use the official Solana Mobile application foundation.
References:
https://solana.com/developers/templates/expo-kit-wallet
https://docs.solanamobile.com/
10.1 MWA
Implement and test:
Wallet discovery.
Authorization.
Account access.
Transaction signing.
Wallet rejection.
Wallet disconnection.
Session recovery.
App interruption.
Wallet switching.
10.2 Seeker Connect
Evaluate the official Seeker Connect integration.
Use it where it provides genuine value.
Do not break standard MWA compatibility.
Verify SDK and Expo compatibility against the current official documentation before installing.
10.3 Native camera
Implement native QR scanning.
Validate scanned invoice references through the backend.
Do not trust arbitrary payment addresses from QR payloads.
10.4 Native app lifecycle
Handle:
Android backgrounding.
Wallet app foreground transitions.
Returning to Nomi.
Pending transaction recovery.
Deep-link handling.
Navigation restoration.
Permission denial.
10.5 Genesis Token and SKR
Investigate optional Seeker ecosystem integrations.
Do not make Genesis Token ownership or SKR mandatory for checkout.
Do not invent utility that does not exist.
Treat these integrations as optional enhancements after core payment functionality works.
10.6 Actual hardware
If a Seeker device is available:
Install the development build.
Connect a real wallet.
Scan an invoice.
Execute a test transaction.
Test wallet rejection.
Test app restoration.
Capture evidence.
If no Seeker is available, finish emulator and Fake Wallet validation and mark actual hardware verification pending.

PART 11 — MERCHANT APPLICATION
Build the complete merchant experience.
11.1 Merchant onboarding
Implement:
Registration.
Authentication.
Business profile.
Wallet connection.
Wallet verification.
Settlement currency.
Accepted assets.
Merchant acceptance rules.
11.2 Merchant dashboard
Show:
Total received.
Number of payments.
Pending invoices.
Failed payments.
Recent activity.
Settlement history.
Use real backend data.
11.3 Invoice creation
Allow merchants to:
Enter invoice amount.
Select supported fiat currency.
Add description.
Add reference.
Configure expiry.
Select settlement asset.
Generate invoice.
Display QR code.
Copy payment URL.
Share invoice.
The backend must calculate and persist the required settlement amount.
Record the exchange rate and timestamp.
Make invoice pricing and expiry behaviour explicit.
11.4 Merchant acceptance policies
Support:
Settlement mint.
Accepted input mints.
Minimum liquidity.
Maximum price impact.
Maximum slippage.
Invoice limits.
Policy versioning.
11.5 Merchant notifications
Implement an appropriate notification system.
The merchant must only receive a successful-payment notification after settlement verification.
11.6 Reconciliation
Show:
Invoice reference.
Customer wallet.
Payment status.
Transaction signature.
Actual settlement amount.
Settlement mint.
Timestamp.
Receipt.

PART 12 — CUSTOMER APPLICATION
Implement the complete customer experience.
12.1 Onboarding
Explain:
What Nomi does.
Non-custodial architecture.
Wallet authorization.
Spending policies.
Market-data limitations.
Transaction costs.
12.2 Home screen
Show:
Portfolio value.
Spendable value.
Protected value.
Asset overview.
Recent payments.
Quick scan.
12.3 Wallet screen
Show:
Native SOL.
USDC.
Eligible assets.
Restricted assets.
Protected assets.
Reference prices.
Relevant market information.
12.4 Spending rules screen
Implement complete policy management.
12.5 Scan screen
Use native camera scanning.
12.6 Checkout screen
Show:
Merchant.
Invoice amount.
Settlement target.
Expiration.
Payment plan.
Asset contributions.
Estimated costs.
Remaining balances.
Decision explanations.
12.7 Approval screen
This is one of the most important screens.
Show the customer exactly what they are authorizing.
Never obscure:
Input assets.
Amounts.
Merchant destination.
Settlement amount.
Estimated fees.
Slippage.
Quote expiry.
12.8 Receipt
Show:
Success or failure.
Invoice.
Merchant.
Actual assets used.
Actual settlement.
Transaction signature.
Explorer link.
Timestamp.

PART 13 — BACKEND AND DATABASE
Use Supabase for authentication and persistent application data.
Use a secure TypeScript backend for orchestration.
13.1 Database tables
Implement migrations for:
users
merchants
merchant_wallets
customer_wallets
spending_profiles
spending_rules
merchant_acceptance_rules
invoices
payment_intents
payment_quotes
transactions
payment_receipts
market_data_snapshots
audit_events
Add:
Foreign keys.
Unique constraints.
Indexes.
Appropriate numeric representations.
Timestamps.
Status constraints.
Row Level Security.
13.2 Security
Use Supabase Auth.
Use RLS.
Do not expose service-role credentials.
Validate user permissions server-side.
A merchant must only access their own invoices and transactions.
A customer must only access their own wallet-related payment records.
13.3 Backend API
Implement typed endpoints for:
Authentication and profiles:
POST   /auth/profile
GET    /profile
PATCH  /profile
Wallet:
POST   /wallet/register
GET    /wallet/:address/balances
GET    /wallet/:address/assets
Market intelligence:
GET    /market/token/:mint
GET    /market/pools/:mint
GET    /market/eligibility/:mint
Spending profiles:
GET    /spending-profiles
POST   /spending-profiles
PATCH  /spending-profiles/:id
DELETE /spending-profiles/:id
Merchant:
POST   /merchant
GET    /merchant/dashboard
PATCH  /merchant/settings
POST   /merchant/acceptance-rules
Invoices:
POST   /invoices
GET    /invoices/:id
GET    /invoices
POST   /invoices/:id/cancel
Payment:
POST   /payments/intent
POST   /payments/plan
POST   /payments/validate
POST   /payments/submit
GET    /payments/:id
GET    /payments/:id/status
GET    /payments/:id/receipt
Adjust endpoints to the chosen API conventions.
Do not expose privileged provider operations directly to unauthenticated users.
13.4 Payment state machine
Implement:
CREATED
AWAITING_WALLET
WALLET_CONNECTED
READING_BALANCES
GATHERING_MARKET_DATA
EVALUATING_POLICIES
GENERATING_QUOTES
BUILDING_PAYMENT_PLAN
VALIDATING_TRANSACTION
AWAITING_APPROVAL
SUBMITTED
CONFIRMING
SETTLED
Additional states:
QUOTE_EXPIRED
CANCELLED
REJECTED
FAILED
RECONCILIATION_REQUIRED
Implement valid state transitions.
Do not allow clients to mark invoices paid.
The backend determines settlement status from verified on-chain evidence.
13.5 Idempotency
Implement:
Idempotency keys.
Duplicate invoice-payment prevention.
Signature uniqueness.
Duplicate webhook protection.
Retry-safe database operations.
Recovery after backend timeouts.
A timeout must not cause a second payment to be submitted automatically.

PART 14 — SECURITY AND PQC
14.1 Threat modelling
Create a threat model covering:
Malicious QR codes.
Invoice modification.
Merchant destination substitution.
Malicious token mint.
Fake token metadata.
Stale market data.
Unexpected transaction instructions.
Replayed payment requests.
Duplicate payment submissions.
Wallet disconnection.
API key exposure.
Backend authorization errors.
False settlement notifications.
14.2 Transaction safety
Validate every transaction before signing.
Ensure the wallet only authorizes the payment described in the UI.
14.3 Invoice signatures
Implement a hybrid signing design for Nomi-issued invoice records if the necessary audited libraries and deployment environment support it.
Proposed algorithms:
Ed25519.
ML-DSA-65.
The canonical signed payload should contain:
Invoice ID.
Merchant ID.
Destination wallet.
Settlement mint.
Amount.
Fiat amount.
Currency.
Expiry.
Invoice version.
Key ID.
Serialization version.
Implement:
Signing.
Verification.
Public-key distribution.
Key IDs.
Rotation.
Revocation.
Expiration.
Downgrade protection.
Test vectors.
Use a recognized implementation.
Never implement cryptographic primitives yourself.
Never store private signing keys in the mobile application.
Important: this does not make Solana’s underlying transaction signatures post-quantum secure.
Do not claim that it does.
If PQC cannot be safely implemented in the available time, complete the core payment security work and document the exact remaining implementation.

PART 15 — PERFORMANCE AND API EFFICIENCY
Performance matters.
The application must not generate unnecessary RPC calls, market-data requests or Supabase egress.
Implement:
CoinGecko caching.
Token metadata caching.
Pool data caching.
Quote deduplication.
RPC batching where appropriate.
Efficient database queries.
Pagination.
Event-driven updates where practical.
Controlled polling.
Request cancellation.
Timeout handling.
Retry policies.
Local caching of non-sensitive presentation data.
Do not cache data beyond its validity period.
Do not reuse expired swap quotes.
Create performance instrumentation.
Initial targets:
Warm invoice retrieval: under 1 second.
Normal balance retrieval: under 2 seconds.
Payment-plan generation: under 3 seconds after required data is available.
Recovery of local checkout state after app interruption: under 2 seconds.
These are targets to measure, not claims to assume.

PART 16 — TESTING REQUIREMENTS
Testing is mandatory.
Do not postpone all tests until the end.
16.1 Unit tests
Test:
Token amount conversion.
Token decimal handling.
Balance calculations.
Protected balance calculations.
Policy evaluation.
Asset eligibility.
Optimizer.
Quote expiry.
Payment state transitions.
Invoice validation.
Idempotency.
Signature verification.
Transaction instruction validation.
Use property-based testing where it adds value.
16.2 Integration tests
Test:
CoinGecko API adapter.
Jupiter API adapter.
Supabase persistence.
RPC reads.
Invoice creation.
Payment-plan generation.
Transaction validation.
Settlement verification.
Use real service calls when credentials and network access are available.
Clearly label mocked external responses in test fixtures.
16.3 Wallet tests
Use the official Fake Wallet testing approach.
Test:
Connection.
Disconnection.
Authorization.
Signing.
Rejection.
Account switching.
App restoration.
Transaction failure.
16.4 Payment tests
Required:
Valid SOL payment.
Valid supported SPL token payment.
Insufficient balance.
Protected balance violation.
Excluded token.
Insufficient liquidity.
Stale CoinGecko data.
Jupiter quote failure.
Expired quote.
Slippage failure.
Transaction simulation failure.
Wallet rejection.
Duplicate payment.
Transaction confirmation delay.
Backend timeout after submission.
Successful settlement.
Wrong merchant destination.
Unexpected instruction.
Multi-input composition success if supported.
Multi-input composition failure and rollback if supported.
16.5 Comparative optimizer testing
Create at least 100 reproducible wallet-and-invoice scenarios.
Compare:
Conventional lowest-cost eligible single-asset routing.
Nomi’s portfolio-aware constrained optimizer.
Measure:
Payment success rate.
Execution cost.
Protected-balance violations.
Asset policy violations.
Price impact.
Number of conversions.
User preference satisfaction.
Do not manufacture superior results.
Report actual measured results.
16.6 End-to-end tests
Complete:
Merchant creates invoice → customer scans invoice → wallet connects → balances load → CoinGecko intelligence runs → policies evaluate → Jupiter quote generated → payment plan displayed → transaction validated → wallet authorizes → transaction executes → settlement verified → receipt generated.
The flow must be reproducible.

PART 17 — RELEASE AND HACKATHON SUBMISSION
Build the release APK.
Do not stop at an Expo development build.
17.1 Android release
Configure Android application ID.
Configure app version.
Configure package metadata.
Configure permissions.
Configure release signing.
Build release APK.
Install APK.
Test startup.
Test wallet integration.
Test payment flow.
Verify no development secrets are included.
Do not commit signing credentials.
If release signing credentials require my participation, prepare the exact configuration and continue the other release tasks.
17.2 README
Create a comprehensive README containing:
Product overview.
Product differentiation.
Architecture.
Tech stack.
Solana Mobile integration.
MWA integration.
CoinGecko integration.
Jupiter integration.
Database setup.
Environment configuration.
Local development.
Android build instructions.
Testing instructions.
Deployment.
Security considerations.
Known limitations.
Screenshots.
APK release link.
17.3 Environment example
Create .env.example.
Include all required variable names without real credentials.
Separate mobile-safe configuration from backend secrets.
17.4 Screenshots
Prepare at least four meaningful screenshots:
Nomi wallet overview.
Spending policy configuration.
Payment intelligence and basket breakdown.
Transaction approval or successful receipt.
Use real application screenshots.
Do not use fabricated mockups as proof of a working application.
17.5 Demo video
Prepare a three-minute demonstration script.
The demo must show:
Actual Seeker or Android experience.
Wallet connection.
CoinGecko data.
Payment plan.
Transaction approval.
Actual transaction.
Verified merchant settlement.
Do not claim a real Seeker hardware test if only an emulator was used.
17.6 GitHub release
Prepare:
Public repository readiness.
Release APK.
Source code.
README.
Screenshots.
Environment example.
Build instructions.
Test results.
Never publish API keys or credentials.

PART 18 — EXECUTION ORDER
Follow this exact priority order.
PHASE 1 — INSPECT AND INITIALIZE
Inspect environment.
Inspect existing repository.
Establish baseline.
Initialize official mobile foundation if needed.
Configure dependencies.
Configure TypeScript.
Configure linting.
Configure testing.
Create architecture documentation.
Build the untouched foundation.
Do not proceed with major product features until the native foundation builds.
PHASE 2 — PROVE SOLANA WALLET INTEGRATION
Implement MWA.
Test Fake Wallet.
Connect wallet.
Retrieve public key.
Retrieve SOL.
Retrieve SPL balances.
Test signing.
Test rejection.
Validate app lifecycle.
PHASE 3 — PROVE PAYMENT EXECUTION
Implement Jupiter integration.
Test SOL-to-USDC.
Test token-to-USDC.
Implement transaction inspection.
Implement simulation.
Test wallet authorization.
Test actual transaction.
Verify settlement.
PHASE 4 — INVESTIGATE MULTI-ASSET EXECUTION
Generate separate Jupiter build instructions.
Inspect required accounts.
Compose instructions.
Test transaction version.
Test compute usage.
Test transaction size.
Simulate.
Sign once.
Execute.
Verify merchant settlement.
Document exact limitations.
If one-transaction composition is impossible under the supported constraints, implement the safest honest fallback without advertising atomic basket execution.
PHASE 5 — BUILD BACKEND
Supabase setup.
Migrations.
Authentication.
RLS.
Merchant accounts.
Wallet records.
Invoice lifecycle.
Payment intents.
Payment state machine.
Audit logs.
Idempotency.
PHASE 6 — BUILD COINGECKO INTELLIGENCE
API proxy.
Token mapping.
Reference prices.
Solana pool data.
Liquidity evaluation.
Market context.
Eligibility engine.
Data freshness.
Attribution.
Caching.
PHASE 7 — BUILD SPEND ENGINE
Wallet intelligence.
User policies.
Merchant policies.
Eligibility.
Optimization.
Payment plan.
Explanations.
Validation.
PHASE 8 — BUILD COMPLETE MOBILE EXPERIENCE
Onboarding.
Home.
Wallet.
Spending rules.
Scanner.
Checkout.
Approval.
Activity.
Receipts.
Settings.
PHASE 9 — BUILD MERCHANT EXPERIENCE
Registration.
Business profile.
Wallet verification.
Dashboard.
Invoice creation.
QR generation.
Acceptance policies.
Settlement history.
PHASE 10 — SECURITY
Threat model.
Transaction inspection.
Replay protection.
Idempotency.
RLS.
Key management.
Invoice signatures.
PQC where safely feasible.
PHASE 11 — END-TO-END TESTING
Unit tests.
Integration tests.
Wallet tests.
Payment tests.
Recovery tests.
Optimizer comparison.
Performance tests.
Android tests.
Fix failures and rerun.
PHASE 12 — SEKER VALIDATION AND RELEASE
Native Android release.
APK installation.
Device testing where available.
README.
Screenshots.
Demo script.
GitHub release.
Submission readiness.

PART 19 — AUTONOMOUS RECOVERY RULES
When you encounter an error:
Read the full error.
Identify the actual cause.
Inspect the relevant implementation.
Check official documentation where necessary.
Determine whether the problem is code, configuration, credentials, network, service availability or hardware.
Fix the actual cause.
Run the failing command again.
Run relevant regression tests.
Continue.
Do not repeatedly retry an unchanged failing operation.
Do not randomly upgrade packages.
Do not remove type checks to silence errors.
Do not disable security validation to make a transaction work.
Do not change an application’s architecture merely to avoid debugging.
If a dependency is genuinely unavailable, create a documented adapter and continue the remaining work.

PART 20 — CONTINUOUS PROGRESS TRACKING
Maintain these files throughout implementation:
docs/
  BUILD_STATUS.md
  ARCHITECTURE.md
  TECHNICAL_DECISIONS.md
  API_INTEGRATIONS.md
  SECURITY_THREAT_MODEL.md
  TEST_RESULTS.md
  DEVICE_VALIDATION.md
  KNOWN_LIMITATIONS.md
  RELEASE_CHECKLIST.md
BUILD_STATUS.md must include:
Every requirement.
Implementation status.
Test status.
Evidence.
Remaining blockers.
Next concrete task.
Use these statuses:
NOT_STARTED
IN_PROGRESS
IMPLEMENTED
TESTED
VERIFIED
BLOCKED_EXTERNAL
Do not mark a feature VERIFIED merely because its implementation exists.
A feature is VERIFIED only when its required test or evidence exists.
Update the progress documents after every significant milestone.

PART 21 — FINAL ACCEPTANCE CRITERIA
Do not declare the application complete until all possible requirements have been implemented and the remaining external blockers have been explicitly identified.
The following are the final acceptance categories.
A. Native application
	☐	Genuine native Android application.
	☐	Expo Kit Wallet foundation.
	☐	TypeScript architecture.
	☐	Native navigation.
	☐	Native camera.
	☐	Deep links.
	☐	Android lifecycle.
	☐	Responsive interface.
	☐	Installable release APK.
B. Solana
	☐	MWA wallet discovery.
	☐	Wallet authorization.
	☐	SOL balances.
	☐	SPL balances.
	☐	Jupiter integration.
	☐	Transaction inspection.
	☐	Simulation.
	☐	Transaction signing.
	☐	Submission.
	☐	Settlement verification.
	☐	Failure recovery.
C. CoinGecko
	☐	Secure server-side API integration.
	☐	Token identity mapping.
	☐	Reference pricing.
	☐	On-chain market data where available.
	☐	Liquidity evaluation.
	☐	Market-data freshness.
	☐	Asset eligibility.
	☐	Actual influence on payment plans.
	☐	Attribution.
	☐	No exposed API credentials.
D. Spend Engine
	☐	Wallet intelligence.
	☐	Spending policies.
	☐	Protected balances.
	☐	Merchant policies.
	☐	Asset eligibility.
	☐	Portfolio-aware optimizer.
	☐	Explainable decisions.
	☐	Transaction feasibility.
	☐	Policy validation.
E. Merchant
	☐	Registration.
	☐	Dashboard.
	☐	Wallet verification.
	☐	Invoice creation.
	☐	QR code.
	☐	Acceptance rules.
	☐	Payment notifications.
	☐	Settlement reconciliation.
F. Customer
	☐	Onboarding.
	☐	Wallet overview.
	☐	Spending rules.
	☐	QR scanning.
	☐	Payment planning.
	☐	Transaction review.
	☐	Wallet approval.
	☐	Receipts.
	☐	History.
G. Security
	☐	Non-custodial.
	☐	RLS.
	☐	API protection.
	☐	Idempotency.
	☐	Replay protection.
	☐	Invoice integrity.
	☐	Transaction inspection.
	☐	Secure configuration.
	☐	Error handling.
	☐	PQC invoice signature if safely implemented.
H. Quality
	☐	Unit tests.
	☐	Integration tests.
	☐	Wallet tests.
	☐	Payment tests.
	☐	Recovery tests.
	☐	Optimizer comparison.
	☐	Android build.
	☐	Release validation.
I. Submission
	☐	Public GitHub repository.
	☐	Installable APK.
	☐	README.
	☐	.env.example.
	☐	Screenshots.
	☐	Three-minute demo.
	☐	CoinGecko attribution.
	☐	Solana Mobile integration explanation.
	☐	Known limitations documented.

PART 22 — YOUR FIRST COMMAND
Begin immediately.
Do not reply with another project plan.
Do not produce a generic summary of the requirements.
Start by inspecting the current working directory, the available development environment, and the existing repository.
Then create or repair the official Solana Mobile foundation.
Build it.
Run it.
Test MWA.
Continue through the phases in this directive.
Use official documentation whenever an API or SDK detail is uncertain.
Keep working until the entire application is implemented and the acceptance criteria are satisfied, or until a specific external requirement makes further execution impossible.
If one requirement is externally blocked, do not abandon the other requirements.
Do not wait for another prompt to continue to the next phase.
Do not stop at a frontend prototype.
Do not stop at a successful development build.
Do not stop after a single successful API request.
Do not stop after one successful payment if the remaining requirements have not been addressed.
You own the complete engineering execution of Nomi.
Your final response must contain:
What was actually built.
The architecture implemented.
The real integrations completed.
Tests actually executed and their results.
The actual transaction evidence, if available.
Android APK location and verified installation status.
Repository and release status.
Seeker hardware validation status.
Outstanding external blockers.
Exact remaining actions, if any.
Never describe unverified work as complete.
START BUILDING NOW.

