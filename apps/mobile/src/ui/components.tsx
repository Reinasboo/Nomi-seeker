import Ionicons from '@expo/vector-icons/Ionicons'
import type { ComponentProps, ReactNode } from 'react'
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, Switch, Text as RNText, TextInput, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { color, radius, shadow, space, TOUCH, type } from './theme'

type TextVariant = keyof typeof type
export function Text({ v = 'body', c = color.ink, style, children, numberOfLines, selectable, tabular }: { v?: TextVariant; c?: string; style?: StyleProp<TextStyle>; children: ReactNode; numberOfLines?: number; selectable?: boolean; tabular?: boolean }) {
  return (
    <RNText numberOfLines={numberOfLines} selectable={selectable} style={[type[v] as TextStyle, { color: c }, tabular && { fontVariant: ['tabular-nums'] }, style]}>
      {children}
    </RNText>
  )
}

export function Screen({ children, scroll = true, padded = true, footer }: { children: ReactNode; scroll?: boolean; padded?: boolean; footer?: ReactNode }) {
  const inner = <View style={[padded && { paddingHorizontal: space.xl }, { paddingBottom: space.xxxl, gap: space.lg }]}>{children}</View>
  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: color.bg }}>
      {scroll ? <ScrollView contentContainerStyle={{ paddingTop: space.lg }} keyboardShouldPersistTaps="handled">{inner}</ScrollView> : <View style={{ flex: 1, paddingTop: space.lg }}>{inner}</View>}
      {footer ? <View style={styles.footer}>{footer}</View> : null}
    </SafeAreaView>
  )
}

export function Header({ title, subtitle, right }: { title: string; subtitle?: string; right?: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: space.md }}>
      <View style={{ flex: 1, gap: space.xs }}>
        <Text v="title">{title}</Text>
        {subtitle ? <Text v="small" c={color.muted}>{subtitle}</Text> : null}
      </View>
      {right}
    </View>
  )
}

export function Card({ children, style, tone = 'default' }: { children: ReactNode; style?: StyleProp<ViewStyle>; tone?: 'default' | 'sunken' | 'accent' }) {
  const bg = tone === 'sunken' ? color.surfaceSunken : tone === 'accent' ? color.accentSoft : color.surface
  return <View style={[styles.card, { backgroundColor: bg }, tone === 'default' && shadow.card, style]}>{children}</View>
}

export function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <View style={{ gap: space.sm }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text v="overline" c={color.muted}>{title}</Text>
        {action}
      </View>
      {children}
    </View>
  )
}

type IconName = ComponentProps<typeof Ionicons>['name']

export function Button({ label, onPress, variant = 'primary', loading, disabled, icon, accessibilityHint }: { label: string; onPress: () => void; variant?: 'primary' | 'secondary' | 'ghost' | 'danger'; loading?: boolean; disabled?: boolean; icon?: IconName; accessibilityHint?: string }) {
  const off = disabled || loading
  const bg = variant === 'primary' ? color.accent : variant === 'danger' ? color.danger : variant === 'secondary' ? color.surface : 'transparent'
  const fg = variant === 'primary' || variant === 'danger' ? color.onAccent : color.ink
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      disabled={off}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: pressed && variant === 'primary' ? color.accentPressed : bg, opacity: off ? 0.5 : 1 },
        variant === 'secondary' && { borderWidth: 1, borderColor: color.lineStrong },
      ]}
    >
      {loading ? <ActivityIndicator color={fg} /> : icon ? <Ionicons name={icon} size={18} color={fg} /> : null}
      <Text v="bodyStrong" c={fg}>{label}</Text>
    </Pressable>
  )
}

export function IconButton({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={8} style={({ pressed }) => [styles.iconButton, pressed && { backgroundColor: color.surfaceSunken }]}>
      <Ionicons name={icon} size={22} color={color.ink} />
    </Pressable>
  )
}

export function Row({ label, value, sub, mono, strong, onPress }: { label: string; value: ReactNode; sub?: string; mono?: boolean; strong?: boolean; onPress?: () => void }) {
  const content = (
    <View style={styles.row}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text v="small" c={color.muted}>{label}</Text>
        {sub ? <Text v="caption" c={color.faint}>{sub}</Text> : null}
      </View>
      <View style={{ flexShrink: 1, alignItems: 'flex-end', maxWidth: '62%' }}>
        {typeof value === 'string' ? (
          <Text v={mono ? 'mono' : strong ? 'bodyStrong' : 'body'} tabular selectable style={{ textAlign: 'right' }}>
            {value}
          </Text>
        ) : (
          value
        )}
      </View>
    </View>
  )
  return onPress ? (
    <Pressable accessibilityRole="button" onPress={onPress}>
      {content}
    </Pressable>
  ) : (
    content
  )
}

export function Divider() {
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: color.line }} />
}

const pillTone = {
  neutral: [color.surfaceSunken, color.inkSoft],
  positive: [color.positiveSoft, color.positive],
  warning: [color.warningSoft, color.warning],
  danger: [color.dangerSoft, color.danger],
  info: [color.infoSoft, color.info],
  accent: [color.accentSoft, color.accent],
} as const

export function Pill({ label, tone = 'neutral' }: { label: string; tone?: keyof typeof pillTone }) {
  const [bg, fg] = pillTone[tone]
  return (
    <View style={{ backgroundColor: bg, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, alignSelf: 'flex-start' }}>
      <Text v="caption" c={fg}>{label}</Text>
    </View>
  )
}

export function Banner({ tone = 'info', title, body, icon }: { tone?: 'info' | 'warning' | 'danger' | 'positive'; title: string; body?: string; icon?: IconName }) {
  const map = { info: [color.infoSoft, color.info, 'information-circle'], warning: [color.warningSoft, color.warning, 'warning'], danger: [color.dangerSoft, color.danger, 'alert-circle'], positive: [color.positiveSoft, color.positive, 'checkmark-circle'] } as const
  const [bg, fg, ic] = map[tone]
  return (
    <View accessibilityRole="alert" style={{ backgroundColor: bg, borderRadius: radius.md, padding: space.md, flexDirection: 'row', gap: space.sm }}>
      <Ionicons name={icon ?? (ic as IconName)} size={20} color={fg} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text v="bodyStrong" c={fg}>{title}</Text>
        {body ? <Text v="small" c={color.inkSoft}>{body}</Text> : null}
      </View>
    </View>
  )
}

export function Loading({ label }: { label: string }) {
  return (
    <View style={{ paddingVertical: space.huge, alignItems: 'center', gap: space.md }} accessibilityLiveRegion="polite">
      <ActivityIndicator color={color.accent} />
      <Text v="small" c={color.muted}>{label}</Text>
    </View>
  )
}

export function Empty({ icon = 'file-tray-outline', title, body, action }: { icon?: IconName; title: string; body?: string; action?: ReactNode }) {
  return (
    <View style={{ paddingVertical: space.xxxl, alignItems: 'center', gap: space.sm }}>
      <Ionicons name={icon} size={32} color={color.faint} />
      <Text v="heading">{title}</Text>
      {body ? <Text v="small" c={color.muted} style={{ textAlign: 'center', maxWidth: 300 }}>{body}</Text> : null}
      {action}
    </View>
  )
}

export function ErrorView({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const e = error as { message?: string; code?: string }
  return (
    <View style={{ gap: space.md }}>
      <Banner tone="danger" title={e?.code ? humanizeCode(e.code) : 'Something went wrong'} body={e?.message ?? String(error)} />
      {onRetry ? <Button label="Try again" variant="secondary" onPress={onRetry} /> : null}
    </View>
  )
}

export function humanizeCode(code: string) {
  return code
    .toLowerCase()
    .split('_')
    .map((w, i) => (i === 0 ? w[0]!.toUpperCase() + w.slice(1) : w))
    .join(' ')
}

export function Field({ label, value, onChangeText, placeholder, keyboardType, hint, error, autoFocus, multiline }: { label: string; value: string; onChangeText: (v: string) => void; placeholder?: string; keyboardType?: 'default' | 'decimal-pad' | 'number-pad' | 'url'; hint?: string; error?: string; autoFocus?: boolean; multiline?: boolean }) {
  return (
    <View style={{ gap: space.xs }}>
      <Text v="small" c={color.muted}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={color.faint}
        keyboardType={keyboardType}
        autoFocus={autoFocus}
        multiline={multiline}
        autoCapitalize="none"
        autoCorrect={false}
        style={[styles.input, error && { borderColor: color.danger }, multiline && { minHeight: 80, textAlignVertical: 'top' }]}
      />
      {error ? <Text v="caption" c={color.danger}>{error}</Text> : hint ? <Text v="caption" c={color.faint}>{hint}</Text> : null}
    </View>
  )
}

export function ToggleRow({ label, sub, value, onValueChange }: { label: string; sub?: string; value: boolean; onValueChange: (v: boolean) => void }) {
  return (
    <View style={styles.row}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text v="body">{label}</Text>
        {sub ? <Text v="caption" c={color.muted}>{sub}</Text> : null}
      </View>
      <Switch accessibilityLabel={label} value={value} onValueChange={onValueChange} trackColor={{ true: color.accent, false: color.lineStrong }} thumbColor={color.surface} />
    </View>
  )
}

export function Segmented<T extends string>({ options, value, onChange }: { options: Array<{ value: T; label: string }>; value: T; onChange: (v: T) => void }) {
  return (
    <View style={styles.segmented} accessibilityRole="tablist">
      {options.map((o) => {
        const on = o.value === value
        return (
          <Pressable key={o.value} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => onChange(o.value)} style={[styles.segment, on && { backgroundColor: color.surface, ...shadow.card }]}>
            <Text v="small" c={on ? color.ink : color.muted} style={{ fontWeight: on ? '600' : '400' }}>{o.label}</Text>
          </Pressable>
        )
      })}
    </View>
  )
}

/** CoinGecko / GeckoTerminal attribution, shown wherever their data is displayed (API terms). */
export function MarketAttribution({ provider }: { provider?: string }) {
  if (provider === 'fixture') return <Text v="caption" c={color.warning}>FIXTURE market data — not live</Text>
  return (
    <Pressable accessibilityRole="link" onPress={() => void Linking.openURL('https://www.coingecko.com/en/api')}>
      <Text v="caption" c={color.faint}>Market data provided by CoinGecko and GeckoTerminal</Text>
    </Pressable>
  )
}

export function ClusterBadge({ cluster }: { cluster: string }) {
  return cluster === 'mainnet-beta' ? <Pill label="Mainnet" tone="accent" /> : <Pill label={`${cluster} · test network`} tone="warning" />
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.lg, padding: space.lg, gap: space.md },
  button: { minHeight: TOUCH + 4, borderRadius: radius.md, paddingHorizontal: space.xl, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: space.sm },
  iconButton: { width: TOUCH, height: TOUCH, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  row: { minHeight: TOUCH, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm },
  input: { minHeight: TOUCH, borderWidth: 1, borderColor: color.lineStrong, borderRadius: radius.md, paddingHorizontal: space.md, backgroundColor: color.surface, color: color.ink, ...type.body },
  segmented: { flexDirection: 'row', backgroundColor: color.surfaceSunken, borderRadius: radius.md, padding: 3 },
  segment: { flex: 1, minHeight: 40, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm },
  footer: { paddingHorizontal: space.xl, paddingTop: space.md, paddingBottom: space.xl, backgroundColor: color.bg, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line, gap: space.sm },
})
