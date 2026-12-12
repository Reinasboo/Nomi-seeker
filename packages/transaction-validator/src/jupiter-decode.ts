/**
 * Decoders for Jupiter V6 swap instructions. Layouts verified against a live /build response
 * (2026-12-12): route_v2 = disc(8) | in_amount u64 | quoted_out_amount u64 | slippage_bps u16 |
 * platform_fee_bps u16 | positive_slippage_bps u16 | route_plan vec.
 * shared_accounts_route_v2 adds a leading `id: u8` after the discriminator.
 * Unknown discriminators are rejected (fail closed).
 */
export const JUPITER_DISCRIMINATORS = {
  route_v2: 'bb64facc31c4af14',
  shared_accounts_route_v2: 'd19853937cfed8e9',
} as const

export interface DecodedJupiterSwap {
  variant: keyof typeof JUPITER_DISCRIMINATORS
  inAmount: bigint
  quotedOutAmount: bigint
  slippageBps: number
  platformFeeBps: number
  minimumOutput: bigint
}

export function decodeJupiterSwap(data: Uint8Array): DecodedJupiterSwap | null {
  if (data.length < 8 + 22) return null
  const disc = hex(data.subarray(0, 8))
  let variant: DecodedJupiterSwap['variant']
  let off: number
  if (disc === JUPITER_DISCRIMINATORS.route_v2) {
    variant = 'route_v2'
    off = 8
  } else if (disc === JUPITER_DISCRIMINATORS.shared_accounts_route_v2) {
    variant = 'shared_accounts_route_v2'
    off = 9
  } else return null
  if (data.length < off + 22) return null
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength)
  const inAmount = dv.getBigUint64(off, true)
  const quotedOutAmount = dv.getBigUint64(off + 8, true)
  const slippageBps = dv.getUint16(off + 16, true)
  const platformFeeBps = dv.getUint16(off + 18, true)
  if (slippageBps > 10_000) return null
  const minimumOutput = (quotedOutAmount * BigInt(10_000 - slippageBps)) / 10_000n
  return { variant, inAmount, quotedOutAmount, slippageBps, platformFeeBps, minimumOutput }
}

export function hex(b: Uint8Array): string {
  let s = ''
  for (const x of b) s += x.toString(16).padStart(2, '0')
  return s
}
