/**
 * Nomi design tokens. Restrained financial palette: warm paper background, ink text, one deep-green accent used
 * for money-moving confirmation. Status colours are reserved for status, never decoration.
 */
export const color = {
  bg: '#F6F5F1',
  surface: '#FFFFFF',
  surfaceSunken: '#EFEDE7',
  ink: '#0E1116',
  inkSoft: '#2A2F38',
  muted: '#5B6270',
  faint: '#8C919B',
  line: '#E4E1DA',
  lineStrong: '#CFCBC1',
  accent: '#0F5B4F',
  accentPressed: '#0B463D',
  accentSoft: '#E2EFEB',
  onAccent: '#FFFFFF',
  positive: '#1F6B3A',
  positiveSoft: '#E5F2E8',
  warning: '#8A5300',
  warningSoft: '#FCF1DE',
  danger: '#A3261B',
  dangerSoft: '#FBE9E6',
  info: '#1F4E8C',
  infoSoft: '#E6EDF7',
  overlay: 'rgba(14,17,22,0.55)',
} as const

export const space = { xxs: 2, xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24, xxxl: 32, huge: 48 } as const

export const radius = { sm: 8, md: 12, lg: 16, xl: 22, pill: 999 } as const

export const type = {
  display: { fontSize: 36, lineHeight: 42, fontWeight: '600' as const, letterSpacing: -0.6 },
  title: { fontSize: 22, lineHeight: 28, fontWeight: '600' as const, letterSpacing: -0.2 },
  heading: { fontSize: 17, lineHeight: 22, fontWeight: '600' as const },
  body: { fontSize: 16, lineHeight: 22, fontWeight: '400' as const },
  bodyStrong: { fontSize: 16, lineHeight: 22, fontWeight: '600' as const },
  small: { fontSize: 14, lineHeight: 19, fontWeight: '400' as const },
  caption: { fontSize: 12.5, lineHeight: 17, fontWeight: '500' as const, letterSpacing: 0.2 },
  overline: { fontSize: 11.5, lineHeight: 15, fontWeight: '600' as const, letterSpacing: 0.9, textTransform: 'uppercase' as const },
  mono: { fontSize: 13, lineHeight: 18, fontFamily: 'monospace' },
} as const

export const shadow = {
  card: { shadowColor: '#0E1116', shadowOpacity: 0.05, shadowRadius: 10, shadowOffset: { width: 0, height: 2 }, elevation: 1 },
} as const

/** Minimum touch target (Android guidance: 48dp). */
export const TOUCH = 48
