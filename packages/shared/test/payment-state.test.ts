import { describe, expect, it } from 'vitest'
import {
  allowedTransitions,
  assertTransition,
  canTransition,
  InvalidTransitionError,
  mayHaveBeenBroadcast,
  PAYMENT_STATES,
  TERMINAL_STATES,
} from '../src'

describe('payment state machine', () => {
  it('follows the happy path', () => {
    const path = [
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
    ] as const
    for (let i = 1; i < path.length; i++) expect(canTransition(path[i - 1]!, path[i]!)).toBe(true)
  })
  it('terminal states have no exits', () => {
    for (const s of TERMINAL_STATES) expect(allowedTransitions(s)).toHaveLength(0)
  })
  it('cannot skip from approval straight to settled', () => {
    expect(() => assertTransition('AWAITING_APPROVAL', 'SETTLED')).toThrow(InvalidTransitionError)
  })
  it('a submitted payment can never be cancelled or re-planned (no duplicate payment)', () => {
    for (const s of ['SUBMITTED', 'CONFIRMING', 'RECONCILIATION_REQUIRED'] as const) {
      expect(canTransition(s, 'CANCELLED')).toBe(false)
      expect(canTransition(s, 'READING_BALANCES')).toBe(false)
      expect(mayHaveBeenBroadcast(s)).toBe(true)
    }
  })
  it('every state is defined', () => {
    for (const s of PAYMENT_STATES) expect(Array.isArray(allowedTransitions(s))).toBe(true)
  })
})
