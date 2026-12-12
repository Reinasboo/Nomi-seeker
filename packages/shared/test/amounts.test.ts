import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import {
  AmountError,
  amountForMicroUsd,
  applyBps,
  formatUsd,
  fromBaseUnits,
  minOutAfterSlippage,
  mulDivCeil,
  numberToPlainString,
  priceToMicroUsd,
  toBaseUnits,
  toBaseUnitsRounded,
  valueMicroUsd,
} from '../src'

describe('toBaseUnits / fromBaseUnits', () => {
  it('parses decimals exactly', () => {
    expect(toBaseUnits('1', 9)).toBe(1_000_000_000n)
    expect(toBaseUnits('0.000000001', 9)).toBe(1n)
    expect(toBaseUnits('12.5', 6)).toBe(12_500_000n)
    expect(toBaseUnits('0.10000000', 6)).toBe(100_000n)
  })
  it('rejects excess precision, negatives and garbage', () => {
    expect(() => toBaseUnits('0.0000001', 6)).toThrow(AmountError)
    expect(() => toBaseUnits('-1', 6)).toThrow(AmountError)
    expect(() => toBaseUnits('1e3', 6)).toThrow(AmountError)
    expect(() => toBaseUnits('', 6)).toThrow(AmountError)
  })
  it('rounds when asked', () => {
    expect(toBaseUnitsRounded('1.0000019', 6, 'floor')).toBe(1_000_001n)
    expect(toBaseUnitsRounded('1.0000011', 6, 'ceil')).toBe(1_000_002n)
    expect(toBaseUnitsRounded('1.0000010', 6, 'ceil')).toBe(1_000_001n)
  })
  it('formats', () => {
    expect(fromBaseUnits(1_500_000_000n, 9)).toBe('1.5')
    expect(fromBaseUnits(1n, 9)).toBe('0.000000001')
    expect(fromBaseUnits(5_000_000n, 6, 2)).toBe('5.00')
    expect(fromBaseUnits(0n, 6)).toBe('0')
  })
  it('round-trips for any amount and decimals (property)', () => {
    fc.assert(
      fc.property(fc.bigInt({ min: 0n, max: 10n ** 30n }), fc.integer({ min: 0, max: 18 }), (amt, d) => {
        expect(toBaseUnits(fromBaseUnits(amt, d), d)).toBe(amt)
      }),
    )
  })
})

describe('bps and slippage', () => {
  it('applies bps with floor', () => {
    expect(applyBps(10_000n, 50)).toBe(50n)
    expect(applyBps(199n, 50)).toBe(0n)
  })
  it('minimum out never exceeds expected (property)', () => {
    fc.assert(
      fc.property(fc.bigInt({ min: 0n, max: 10n ** 20n }), fc.integer({ min: 0, max: 10_000 }), (out, bps) => {
        const m = minOutAfterSlippage(out, bps)
        expect(m <= out).toBe(true)
        expect(m >= 0n).toBe(true)
      }),
    )
  })
  it('rejects invalid bps', () => {
    expect(() => applyBps(1n, 10_001)).toThrow()
    expect(() => applyBps(1n, 1.5)).toThrow()
  })
})

describe('USD valuation', () => {
  it('values SOL at a reference price', () => {
    const p = priceToMicroUsd('150.25')
    expect(p).toBe(150_250_000n)
    expect(valueMicroUsd(2_000_000_000n, 9, p)).toBe(300_500_000n)
  })
  it('amountForMicroUsd covers at least the target (property)', () => {
    fc.assert(
      fc.property(
        fc.bigInt({ min: 1n, max: 10n ** 12n }),
        fc.integer({ min: 0, max: 12 }),
        fc.bigInt({ min: 1n, max: 10n ** 12n }),
        (usd, d, price) => {
          const a = amountForMicroUsd(usd, d, price)
          expect(valueMicroUsd(a, d, price) >= usd).toBe(true)
        },
      ),
    )
  })
  it('handles exponent numbers from JSON', () => {
    expect(numberToPlainString(1.2e-7)).toBe('0.00000012')
    expect(priceToMicroUsd(0.00002345)).toBe(23n)
  })
  it('formats USD', () => {
    expect(formatUsd(1_234_567_890n)).toBe('$1,234.57')
    expect(formatUsd(5n)).toBe('$0.00')
  })
  it('mulDivCeil', () => {
    expect(mulDivCeil(10n, 1n, 3n)).toBe(4n)
    expect(mulDivCeil(9n, 1n, 3n)).toBe(3n)
  })
})
