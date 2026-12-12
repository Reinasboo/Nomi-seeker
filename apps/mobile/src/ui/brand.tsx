import { useId } from 'react'
import Svg, { Circle, Defs, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg'
import { color } from './theme'

/**
 * The Nomi mark: three asset strands arch over and fuse into one payment stroke.
 * Same geometry as scripts/brand/build-brand.mjs (1024 grid, glyph box x 347–677, y 285–740).
 */
const PALETTES = {
  dark: { s: ['#2E9E78', '#7FE0B8', '#D5F6E8'], solid: '#7FE0B8' },
  light: { s: ['#5E9C8C', color.accent, '#9CC7BB'], solid: color.accent },
} as const

export function NomiMark({ size = 48, tone = 'light' }: { size?: number; tone?: 'light' | 'dark' }) {
  const id = `fuse${useId().replace(/[^a-zA-Z0-9]/g, '')}`
  const p = PALETTES[tone]
  const strand = (r: number, stroke: string) => <Path d={`M${512 - r} 740 V450 A${r} ${r} 0 0 1 ${512 + r} 450 V740`} stroke={stroke} strokeWidth={30} fill="none" />
  // Crop the viewBox to the glyph (with a little air) so `size` is the visual height.
  return (
    <Svg width={(size * 380) / 505} height={size} viewBox="322 260 380 505" accessibilityLabel="Nomi">
      <Defs>
        <LinearGradient id={id} x1="0" y1="450" x2="0" y2="540" gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor={p.solid} stopOpacity={0} />
          <Stop offset="1" stopColor={p.solid} stopOpacity={1} />
        </LinearGradient>
      </Defs>
      {strand(150, p.s[0])}
      {strand(110, p.s[1])}
      {strand(70, p.s[2])}
      <Rect x={566.5} y={450} width={111} height={290} fill={`url(#${id})`} />
    </Svg>
  )
}

/** Geometric "nomi" wordmark; the i's dot is the single-payment accent. */
export function NomiWordmark({ height = 28, tone = 'light' }: { height?: number; tone?: 'light' | 'dark' }) {
  const ink = tone === 'dark' ? color.bg : color.ink
  const dot = tone === 'dark' ? '#7FE0B8' : color.accent
  return (
    <Svg width={(height * 536) / 213} height={height} viewBox="0 0 536 213" accessibilityLabel="nomi">
      <G fill="none" stroke={ink} strokeWidth={26} strokeLinecap="round" strokeLinejoin="round">
        <Path d="M13 200 V140 A47 47 0 0 1 107 140 V200" />
        <Circle cx={208.5} cy={146.5} r={53.5} />
        <Path d="M310 200 V133 A40 40 0 0 1 390 133 V200 M390 133 A40 40 0 0 1 470 133 V200" />
        <Path d="M518 200 V93" />
      </G>
      <Circle cx={518} cy={40} r={17} fill={dot} />
    </Svg>
  )
}
