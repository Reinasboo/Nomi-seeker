/** Formal payment state machine (vision §11.3, build §13.4). */
export const PAYMENT_STATES = [
  'CREATED',
  'AWAITING_WALLET',
  'WALLET_CONNECTED',
  'READING_BALANCES',
  'GATHERING_MARKET_DATA',
  'EVALUATING_POLICIES',
  'GENERATING_QUOTES',
  'BUILDING_PAYMENT_PLAN',
  'VALIDATING_TRANSACTION',
  'AWAITING_APPROVAL',
  'SUBMITTED',
  'CONFIRMING',
  'SETTLED',
  'QUOTE_EXPIRED',
  'CANCELLED',
  'REJECTED',
  'FAILED',
  'RECONCILIATION_REQUIRED',
] as const

export type PaymentState = (typeof PAYMENT_STATES)[number]

/** Terminal: no further transitions. FAILED/REJECTED are retryable (chain-confirmed non-settlement). */
export const TERMINAL_STATES: ReadonlySet<PaymentState> = new Set(['SETTLED', 'CANCELLED'])

/** States in which a fresh plan may be (re)built. */
const PLANNING: PaymentState[] = [
  'READING_BALANCES',
  'GATHERING_MARKET_DATA',
  'EVALUATING_POLICIES',
  'GENERATING_QUOTES',
  'BUILDING_PAYMENT_PLAN',
  'VALIDATING_TRANSACTION',
]

const T: Record<PaymentState, PaymentState[]> = {
  CREATED: ['AWAITING_WALLET', 'CANCELLED'],
  AWAITING_WALLET: ['WALLET_CONNECTED', 'CANCELLED'],
  WALLET_CONNECTED: ['READING_BALANCES', 'CANCELLED'],
  READING_BALANCES: ['GATHERING_MARKET_DATA', 'FAILED', 'CANCELLED'],
  GATHERING_MARKET_DATA: ['EVALUATING_POLICIES', 'FAILED', 'CANCELLED'],
  EVALUATING_POLICIES: ['GENERATING_QUOTES', 'REJECTED', 'FAILED', 'CANCELLED'],
  GENERATING_QUOTES: ['BUILDING_PAYMENT_PLAN', 'REJECTED', 'FAILED', 'CANCELLED'],
  // A customer may adjust the selection and re-plan while reviewing the plan.
  BUILDING_PAYMENT_PLAN: ['VALIDATING_TRANSACTION', 'READING_BALANCES', 'REJECTED', 'FAILED', 'CANCELLED'],
  VALIDATING_TRANSACTION: ['AWAITING_APPROVAL', 'REJECTED', 'FAILED', 'CANCELLED'],
  AWAITING_APPROVAL: ['SUBMITTED', 'QUOTE_EXPIRED', 'REJECTED', 'CANCELLED', 'READING_BALANCES'],
  SUBMITTED: ['CONFIRMING', 'SETTLED', 'FAILED', 'RECONCILIATION_REQUIRED'],
  CONFIRMING: ['SETTLED', 'FAILED', 'RECONCILIATION_REQUIRED'],
  SETTLED: [],
  QUOTE_EXPIRED: ['READING_BALANCES', 'CANCELLED'],
  CANCELLED: [],
  REJECTED: ['READING_BALANCES', 'CANCELLED'],
  FAILED: ['READING_BALANCES', 'CANCELLED'],
  // Reconciliation resolves only from chain evidence.
  RECONCILIATION_REQUIRED: ['SETTLED', 'FAILED', 'CONFIRMING'],
}

export function canTransition(from: PaymentState, to: PaymentState): boolean {
  return T[from].includes(to)
}

export function assertTransition(from: PaymentState, to: PaymentState): void {
  if (!canTransition(from, to)) throw new InvalidTransitionError(from, to)
}

export function allowedTransitions(from: PaymentState): readonly PaymentState[] {
  return T[from]
}

export function isPlanningState(s: PaymentState): boolean {
  return PLANNING.includes(s)
}

/**
 * Once a signed transaction may have been broadcast, the payment must never be retried blindly:
 * the chain is checked first (vision §11.3).
 */
export function mayHaveBeenBroadcast(s: PaymentState): boolean {
  return s === 'SUBMITTED' || s === 'CONFIRMING' || s === 'RECONCILIATION_REQUIRED' || s === 'SETTLED'
}

export class InvalidTransitionError extends Error {
  override name = 'InvalidTransitionError'
  constructor(
    readonly from: PaymentState,
    readonly to: PaymentState,
  ) {
    super(`Invalid payment state transition ${from} -> ${to}`)
  }
}
