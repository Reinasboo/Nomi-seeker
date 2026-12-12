import type { Cluster } from './cluster'
import type { PaymentState } from './payment-state'

/** Base-unit integer amount serialized as a decimal string (bigint-safe over JSON). */
export type BaseUnits = string
/** Micro-USD (6 dp) integer serialized as string. Reference valuation only. */
export type MicroUsd = string
export type IsoTimestamp = string

// ───────────────────────────── Wallet ─────────────────────────────

export interface TokenHolding {
  mint: string
  /** Token account address; for native SOL this is the wallet address. */
  account: string
  tokenProgram: string
  decimals: number
  amount: BaseUnits
  isNative: boolean
  frozen: boolean
}

export interface WalletSnapshot {
  owner: string
  cluster: Cluster
  slot: string
  fetchedAt: IsoTimestamp
  holdings: TokenHolding[]
}

// ───────────────────────────── Market ─────────────────────────────

export type DataQuality = 'OK' | 'PARTIAL' | 'STALE' | 'MISSING'

export interface MarketObservation {
  mint: string
  provider: 'coingecko' | 'geckoterminal' | 'fixture'
  coingeckoId: string | null
  symbol: string | null
  name: string | null
  /** Reference price in USD as a decimal string, or null when unavailable. */
  priceUsd: string | null
  priceTimestamp: IsoTimestamp | null
  /** Sum of reserve_in_usd across the token's top pools (GeckoTerminal). */
  liquidityUsd: string | null
  volume24hUsd: string | null
  priceChange24hPct: string | null
  topPoolAddress: string | null
  poolCount: number | null
  fetchedAt: IsoTimestamp
  dataQuality: DataQuality
  /** True when the response came from cache. */
  cached: boolean
  notes: string[]
}

// ───────────────────────────── Policies ─────────────────────────────

export type SpendingStrategy = 'STABLECOINS_FIRST' | 'LOWEST_COST' | 'PRESERVE_SELECTED' | 'OPTIMIZE_WITHIN_RULES'

export type SpendingRule =
  | { id: string; type: 'MIN_RESERVE'; mint: string; amount: BaseUnits; enabled: boolean }
  | { id: string; type: 'MAX_PERCENT_OF_HOLDING'; mint: string; bps: number; enabled: boolean }
  | { id: string; type: 'NEVER_SPEND'; mint: string; enabled: boolean }
  | { id: string; type: 'ALLOW_ONLY'; mints: string[]; enabled: boolean }
  | { id: string; type: 'SPEND_FIRST'; mint: string; enabled: boolean }
  | { id: string; type: 'REQUIRE_CONFIRMATION'; mint: string; enabled: boolean }
  | { id: string; type: 'MIN_LIQUIDITY_USD'; amountUsd: string; enabled: boolean }
  | { id: string; type: 'MAX_DATA_AGE_SECONDS'; seconds: number; enabled: boolean }

export type SpendingRuleType = SpendingRule['type']

export interface SpendingProfile {
  id: string
  version: number
  name: string
  strategy: SpendingStrategy
  maxSlippageBps: number
  maxPriceImpactBps: number
  /** Max acceptable |Jupiter executable value − CoinGecko reference value| in bps. */
  maxPriceDiscrepancyBps: number
  /** Lamports always kept for network fees / rent, on top of any MIN_RESERVE rule. */
  solFeeReserveLamports: BaseUnits
  /** Optional cap on the estimated total network fee (lamports). */
  maxNetworkFeeLamports: BaseUnits | null
  preferFewerConversions: boolean
  rules: SpendingRule[]
  updatedAt: IsoTimestamp
}

export interface MerchantAcceptancePolicy {
  version: number
  settlementMint: string
  /** Empty list = accept any asset that passes eligibility. */
  acceptedMints: string[]
  minLiquidityUsd: string
  maxPriceImpactBps: number
  maxSlippageBps: number
  minInvoiceUsd: string | null
  maxInvoiceUsd: string | null
}

// ───────────────────────────── Eligibility ─────────────────────────────

export type EligibilityStatus = 'ELIGIBLE' | 'ELIGIBLE_WITH_WARNING' | 'RESTRICTED' | 'EXCLUDED' | 'DATA_UNAVAILABLE'

export type EligibilityReason =
  | 'SETTLEMENT_ASSET'
  | 'USER_PROHIBITED'
  | 'NOT_IN_USER_ALLOWLIST'
  | 'MERCHANT_NOT_ACCEPTED'
  | 'IDENTITY_UNVERIFIED'
  | 'MARKET_DATA_MISSING'
  | 'MARKET_DATA_STALE'
  | 'LIQUIDITY_INSUFFICIENT'
  | 'LIQUIDITY_UNKNOWN'
  | 'PRICE_DISCREPANCY'
  | 'ACCOUNT_FROZEN'
  | 'UNSUPPORTED_TOKEN_PROGRAM'
  | 'NO_SPENDABLE_BALANCE'
  | 'REQUIRES_CONFIRMATION'
  | 'HIGH_VOLATILITY'
  | 'NO_ROUTE'
  | 'PRICE_IMPACT_EXCEEDED'
  | 'ROUTE_OK'

export interface AssetDecision {
  mint: string
  symbol: string | null
  status: EligibilityStatus
  reasons: EligibilityReason[]
  /** Human explanation derived only from the reasons + evidence below. */
  explanation: string
  evidence: {
    coingeckoId: string | null
    referencePriceUsd: string | null
    priceTimestamp: IsoTimestamp | null
    liquidityUsd: string | null
    volume24hUsd: string | null
    dataQuality: DataQuality
    provider: string
  }
  balance: {
    total: BaseUnits
    protected: BaseUnits
    feeReserve: BaseUnits
    maxSpendable: BaseUnits
  }
  policyVersion: number
  merchantPolicyVersion: number
  decidedAt: IsoTimestamp
}

// ───────────────────────────── Quotes & plan ─────────────────────────────

export interface SwapQuote {
  inputMint: string
  outputMint: string
  inAmount: BaseUnits
  outAmount: BaseUnits
  /** Minimum output after slippage. */
  otherAmountThreshold: BaseUnits
  slippageBps: number
  /** Price impact in basis points (non-negative). */
  priceImpactBps: number
  routeLabels: string[]
  provider: 'jupiter-build' | 'jupiter-order' | 'direct' | 'fixture'
  quoteId: string
  fetchedAt: IsoTimestamp
}

export interface Contribution {
  inputMint: string
  symbol: string | null
  inputAmount: BaseUnits
  decimals: number
  expectedOutput: BaseUnits
  minimumOutput: BaseUnits
  referenceValueMicroUsd: MicroUsd
  priceImpactBps: number
  /** "direct" when the input already is the settlement asset (no swap). */
  route: 'direct' | 'swap'
  quoteId: string
  /** Jupiter maxAccounts used for this route (null = default). The same value must be used when building. */
  maxAccounts: number | null
}

export interface PaymentPlan {
  planId: string
  invoiceId: string
  walletAddress: string
  cluster: Cluster
  settlementMint: string
  requiredSettlementAmount: BaseUnits
  contributions: Contribution[]
  /** Sum of minimumOutput across contributions; always >= requiredSettlementAmount for a feasible plan. */
  guaranteedSettlementOutput: BaseUnits
  expectedSettlementOutput: BaseUnits
  estimatedNetworkFeeLamports: BaseUnits
  estimatedSwapCostMicroUsd: MicroUsd
  totalExpectedCostMicroUsd: MicroUsd
  remainingBalances: Array<{ mint: string; amount: BaseUnits; protected: BaseUnits }>
  protectedBalancesSatisfied: boolean
  merchantPolicySatisfied: boolean
  executionFeasible: boolean
  requiresAdditionalConfirmation: boolean
  decisions: AssetDecision[]
  decisionReasons: string[]
  objectiveScore: string
  spendingProfileVersion: number
  merchantPolicyVersion: number
  marketDataTimestamp: IsoTimestamp | null
  quoteExpiry: IsoTimestamp
  createdAt: IsoTimestamp
}

export type PlanFailureCode =
  | 'INSUFFICIENT_SPENDABLE_BALANCE'
  | 'NO_ELIGIBLE_ASSETS'
  | 'NO_EXECUTABLE_ROUTES'
  | 'MERCHANT_POLICY_UNSATISFIABLE'
  | 'INVOICE_EXPIRED'
  | 'TRANSACTION_CONSTRAINTS'

export interface PlanFailure {
  code: PlanFailureCode
  message: string
  decisions: AssetDecision[]
  blockingConstraints: string[]
  shortfallSettlementUnits: BaseUnits | null
}

export type PlanResult = { ok: true; plan: PaymentPlan; alternatives: PaymentPlan[] } | { ok: false; failure: PlanFailure }

// ───────────────────────────── Invoices & payments ─────────────────────────────

export type InvoiceStatus = 'OPEN' | 'PAID' | 'EXPIRED' | 'CANCELLED'

export interface Invoice {
  id: string
  reference: string
  version: number
  merchantId: string
  merchantName: string
  merchantVerified: boolean
  merchantWallet: string
  cluster: Cluster
  fiatAmount: string
  fiatCurrency: string
  settlementMint: string
  settlementAmount: BaseUnits
  settlementDecimals: number
  exchangeRate: string
  exchangeRateSource: string
  exchangeRateTimestamp: IsoTimestamp
  description: string
  status: InvoiceStatus
  expiresAt: IsoTimestamp
  createdAt: IsoTimestamp
  signature: InvoiceSignatureEnvelope | null
}

export interface InvoiceSignatureEnvelope {
  serializationVersion: number
  keyId: string
  algorithms: ['ed25519', 'ml-dsa-65']
  ed25519: string
  mlDsa65: string
  payloadDigest: string
}

export interface PaymentIntentSummary {
  id: string
  invoiceId: string
  customerWallet: string
  state: PaymentState
  planId: string | null
  signature: string | null
  updatedAt: IsoTimestamp
}

export interface PaymentReceipt {
  receiptReference: string
  paymentIntentId: string
  invoiceId: string
  invoiceReference: string
  merchantId: string
  merchantName: string
  customerWallet: string
  cluster: Cluster
  signature: string
  settlementMint: string
  settlementAmount: BaseUnits
  merchantDestination: string
  assetsUsed: Array<{ mint: string; amount: BaseUnits }>
  verifiedAt: IsoTimestamp
  slot: string
}
