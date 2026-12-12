/**
 * Nomi brand system generator. Produces every brand asset from code so it is reproducible and versioned:
 *   - app icons (legacy, adaptive foreground/background/monochrome), splash, favicon  → apps/mobile/assets/images
 *   - mark, wordmark, lockups (SVG + PNG)                                              → assets/brand
 *   - store icon, feature graphic, social card, brand sheet                            → docs/media
 *   - design mockups of real app screens + store-listing frames                       → docs/media/mockups, docs/media/store
 *
 * Mockups are DESIGN MOCKUPS that mirror the app's actual screens, copy, tokens and icons (apps/mobile/src).
 * They use sample data and are not device captures. Usage: node scripts/brand/build-brand.mjs
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { Resvg } from '@resvg/resvg-js'

const require = createRequire(import.meta.url)
const QRCode = require('qrcode')
const IONICONS_TTF = 'node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts/Ionicons.ttf'
const GLYPHS = require('../../node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons/glyphmaps/Ionicons.json')

// ───────────────────────── tokens (mirror apps/mobile/src/ui/theme.ts) ─────────────────────────
const C = {
  ink: '#0E1116',
  inkSoft: '#2A2F38',
  paper: '#F6F5F1',
  surface: '#FFFFFF',
  sunken: '#EFEDE7',
  muted: '#5B6270',
  faint: '#8C919B',
  line: '#E4E1DA',
  lineStrong: '#CFCBC1',
  accent: '#0F5B4F',
  accentSoft: '#E2EFEB',
  mint: '#7FE0B8',
  mintDeep: '#2E9E78',
  mintPale: '#D5F6E8',
  positive: '#1F6B3A',
  positiveSoft: '#E5F2E8',
  warning: '#8A5300',
  warningSoft: '#FCF1DE',
  danger: '#A3261B',
  dangerSoft: '#FBE9E6',
  info: '#1F4E8C',
  infoSoft: '#E6EDF7',
}
const FONT = "'Segoe UI', Roboto, Arial, sans-serif"
const MONO = 'Consolas, monospace'

// ───────────────────────── rendering ─────────────────────────
function write(file, data) {
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, data)
}
function png(svg, file, width) {
  const r = new Resvg(svg, { fitTo: { mode: 'width', value: width }, font: { loadSystemFonts: true, fontFiles: [IONICONS_TTF], defaultFontFamily: 'Segoe UI' } })
  write(file, r.render().asPng())
  console.log('  ✓', file)
}
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const svgDoc = (w, h, body, bg) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${bg ? `<rect width="${w}" height="${h}" fill="${bg}"/>` : ''}${body}</svg>`

// ───────────────────────── the mark: three strands become one ─────────────────────────
// Designed on a 1024 grid. The n is a ribbon of three parallel strands (assets). They rise as separate lines on
// the left, arch over together, and fuse into one solid stroke on the right (the payment). Flat baseline.
// Glyph bounds: x 347–677, y 285–740 (centred on 512, 512).
const PALETTE = {
  dark: { s: ['#2E9E78', C.mint, C.mintPale], solid: C.mint },
  light: { s: ['#5E9C8C', C.accent, '#9CC7BB'], solid: C.accent },
  mono: (c) => ({ s: [c, c, c], solid: c }),
}
let markSeq = 0
function mark(x, y, size, pal) {
  const k = size / 1024
  const id = `fuse${markSeq++}`
  const c = 512
  const y0 = 450
  const base = 740
  const strand = (r, color) => `<path d="M${c - r} ${base} V${y0} A${r} ${r} 0 0 1 ${c + r} ${y0} V${base}" stroke="${color}" stroke-width="30" fill="none"/>`
  return `<g transform="translate(${x} ${y}) scale(${k})">
    <defs><linearGradient id="${id}" x1="0" y1="${y0}" x2="0" y2="${y0 + 90}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${pal.solid}" stop-opacity="0"/><stop offset="1" stop-color="${pal.solid}" stop-opacity="1"/></linearGradient></defs>
    ${strand(150, pal.s[0])}${strand(110, pal.s[1])}${strand(70, pal.s[2])}
    <rect x="${c + 54.5}" y="${y0}" width="111" height="${base - y0}" fill="url(#${id})"/>
  </g>`
}

// ───────────────────────── wordmark: geometric lowercase "nomi" ─────────────────────────
// Same stroke language as the mark; the i's dot is the "one payment" accent.
const WM_W = 536
const WM_H = 213
function wordmark(x, y, height, color, dot) {
  const k = height / WM_H
  return `<g transform="translate(${x} ${y}) scale(${k})" fill="none" stroke="${color}" stroke-width="26" stroke-linecap="round" stroke-linejoin="round">
    <path d="M13 200 V140 A47 47 0 0 1 107 140 V200"/>
    <circle cx="208.5" cy="146.5" r="53.5"/>
    <path d="M310 200 V133 A40 40 0 0 1 390 133 V200 M390 133 A40 40 0 0 1 470 133 V200"/>
    <path d="M518 200 V93"/>
    <circle cx="518" cy="40" r="17" fill="${dot}" stroke="none"/>
  </g>`
}
/** Lockup: glyph height matches the wordmark height (dot to baseline); (x, y) = top-left of the glyph. */
function lockup(x, y, h, theme) {
  const dark = theme === 'dark'
  const S = h / (455 / 1024)
  const glyphW = (330 / 1024) * S
  return mark(x - (347 / 1024) * S, y - (285 / 1024) * S, S, dark ? PALETTE.dark : PALETTE.light) + wordmark(x + glyphW + h * 0.32, y, h, dark ? C.paper : C.ink, dark ? C.mint : C.accent)
}

const glow = (id, cx = 0.28, cy = 0.22) =>
  `<defs><radialGradient id="${id}" cx="${cx}" cy="${cy}" r="0.95"><stop offset="0" stop-color="#17302C"/><stop offset="0.55" stop-color="#111A1D"/><stop offset="1" stop-color="${C.ink}"/></radialGradient></defs>`

// ───────────────────────── UI primitives for mockups (390 × 844 logical) ─────────────────────────
const W = 390
const H = 844
const PAD = 20
function text(x, y, s, o = {}) {
  const { size = 16, weight = 400, color = C.ink, anchor = 'start', family = FONT, ls = 0, opacity = 1 } = o
  return `<text x="${x}" y="${y}" font-family="${family}" font-size="${size}" font-weight="${weight}" fill="${color}" text-anchor="${anchor}" letter-spacing="${ls}" opacity="${opacity}">${esc(s)}</text>`
}
function icon(name, x, y, size, color) {
  const cp = GLYPHS[name]
  if (!cp) throw new Error('unknown icon ' + name)
  return `<text x="${x}" y="${y}" font-family="Ionicons" font-size="${size}" fill="${color}">&#x${cp.toString(16)};</text>`
}
const shadowDef = `<defs><filter id="sh" x="-10%" y="-10%" width="120%" height="130%"><feDropShadow dx="0" dy="2" stdDeviation="5" flood-color="#0E1116" flood-opacity="0.06"/></filter></defs>`
function card(y, h, o = {}) {
  const fill = o.tone === 'sunken' ? C.sunken : o.tone === 'accent' ? C.accentSoft : C.surface
  return `<rect x="${PAD}" y="${y}" width="${W - 2 * PAD}" height="${h}" rx="16" fill="${fill}" ${o.tone ? '' : 'filter="url(#sh)"'}/>`
}
function row(y, label, value, o = {}) {
  const x0 = PAD + 16
  const x1 = W - PAD - 16
  let s = text(x0, y + (o.sub ? 20 : 28), label, { size: 14, color: C.muted })
  if (o.sub) s += text(x0, y + 38, o.sub, { size: 12, color: C.faint, weight: 500 })
  const vy = o.sub ? y + 26 : y + 28
  if (Array.isArray(value)) value.forEach((v, i) => (s += text(x1, vy + i * 18 - (value.length - 1) * 9, v, { size: 13, family: MONO, anchor: 'end' })))
  else s += text(x1, vy, value, { size: o.mono ? 13 : 16, weight: o.strong ? 600 : 400, anchor: 'end', family: o.mono ? MONO : FONT })
  return s
}
const divider = (y) => `<rect x="${PAD + 16}" y="${y}" width="${W - 2 * PAD - 32}" height="0.8" fill="${C.line}"/>`
const TONES = { neutral: [C.sunken, C.inkSoft], positive: [C.positiveSoft, C.positive], warning: [C.warningSoft, C.warning], danger: [C.dangerSoft, C.danger], info: [C.infoSoft, C.info], accent: [C.accentSoft, C.accent] }
function pill(x, y, label, tone = 'neutral', anchor = 'start') {
  const [bg, fg] = TONES[tone]
  const w = label.length * 6.6 + 20
  const left = anchor === 'end' ? x - w : x
  return `<rect x="${left}" y="${y}" width="${w}" height="24" rx="12" fill="${bg}"/>` + text(left + w / 2, y + 16.5, label, { size: 12.5, weight: 500, color: fg, anchor: 'middle' })
}
function button(y, label, o = {}) {
  const { variant = 'primary', ic, x = PAD, w = W - 2 * PAD } = o
  const bg = variant === 'primary' ? C.accent : variant === 'secondary' ? C.surface : 'none'
  const fg = variant === 'primary' ? '#FFFFFF' : C.ink
  const tw = label.length * 8.6 + (ic ? 26 : 0)
  const cx = x + w / 2
  return (
    `<rect x="${x}" y="${y}" width="${w}" height="52" rx="12" fill="${bg}" ${variant === 'secondary' ? `stroke="${C.lineStrong}"` : ''}/>` +
    (ic ? icon(ic, cx - tw / 2, y + 33, 18, fg) : '') +
    text(cx + (ic ? 13 : 0), y + 32, label, { size: 16, weight: 600, color: fg, anchor: 'middle' })
  )
}
function statusBar(dark = false) {
  const c = dark ? '#FFFFFF' : C.ink
  return (
    text(26, 30, '9:41', { size: 15, weight: 600, color: c }) +
    `<g fill="${c}"><rect x="318" y="21" width="3" height="6" rx="1"/><rect x="323" y="18" width="3" height="9" rx="1"/><rect x="328" y="15" width="3" height="12" rx="1"/>
     <rect x="340" y="16" width="24" height="12" rx="3" fill="none" stroke="${c}" stroke-width="1.4"/><rect x="342.5" y="18.5" width="17" height="7" rx="1.5"/><rect x="365" y="20" width="2" height="4" rx="1"/></g>`
  )
}
function header(y, title, o = {}) {
  let s = text(PAD, y + 26, title, { size: 22, weight: 600 })
  if (o.subtitle) s += text(PAD, y + 48, o.subtitle, { size: 14, color: C.muted })
  if (o.close) s += icon('close', W - PAD - 26, y + 26, 24, C.ink)
  return s
}
function overline(y, label) {
  return text(PAD, y, label.toUpperCase(), { size: 11.5, weight: 600, color: C.muted, ls: 0.9 })
}
function tabBar(active, tabs) {
  const y = H - 72
  let s = `<rect x="0" y="${y}" width="${W}" height="72" fill="${C.surface}"/><rect x="0" y="${y}" width="${W}" height="0.8" fill="${C.line}"/>`
  const step = W / tabs.length
  tabs.forEach(([label, on, off], i) => {
    const cx = step * i + step / 2
    const c = label === active ? C.ink : C.faint
    s += icon(label === active ? on : off, cx - 11, y + 32, 22, c) + text(cx, y + 50, label, { size: 12, weight: 500, color: c, anchor: 'middle' })
  })
  return s + `<rect x="${W / 2 - 67}" y="${H - 9}" width="134" height="5" rx="2.5" fill="${C.ink}"/>`
}
const CUSTOMER_TABS = [
  ['Home', 'home', 'home-outline'],
  ['Wallet', 'wallet', 'wallet-outline'],
  ['Spend', 'scan', 'scan-outline'],
  ['Activity', 'time', 'time-outline'],
  ['Settings', 'settings', 'settings-outline'],
]
function footer(contentSvg, h) {
  const y = H - h
  return `<rect x="0" y="${y}" width="${W}" height="${h}" fill="${C.paper}"/><rect x="0" y="${y}" width="${W}" height="0.8" fill="${C.line}"/>${contentSvg(y)}<rect x="${W / 2 - 67}" y="${H - 9}" width="134" height="5" rx="2.5" fill="${C.ink}"/>`
}
const screen = (body, dark = false) => svgDoc(W, H, shadowDef + body + statusBar(dark), C.paper)

// ───────────────────────── sample data (consistent with app logic) ─────────────────────────
// Wallet: 14.20 SOL @ $57.97, 37.50 USDC (25 protected), 1,240 JUP (never spend). Invoice $24.50 → 24.5 USDC.
// Stablecoins-first plan: 12.5 USDC direct (above the 25 USDC reserve) + SOL swap guaranteeing ≥ 12.000431 USDC.
const MERCHANT_WALLET = 'CaFe7nQzR2mWb9Lx4kPsdT8vYhJ3uGeN6oXa1VtBqZr5'
const REF = 'NOMI-7K3Q-9XWD'

function homeScreen() {
  let s = text(PAD, 72, 'NOMI', { size: 11.5, weight: 600, color: C.muted, ls: 0.9 }) + pill(W - PAD, 56, 'Mainnet', 'accent', 'end')
  s += card(92, 262)
  s += text(PAD + 16, 124, 'Spendable under your rules', { size: 14, color: C.muted })
  s += text(PAD + 16, 166, '$1,072.48', { size: 36, weight: 600, ls: -0.6 })
  s += divider(186)
  s += row(190, 'Portfolio reference value', '$1,101.03')
  s += row(234, 'Held back by your rules and fee reserve', '$28.55')
  s += text(PAD + 16, 300, 'The difference is protected balances, network-fee reserves', { size: 12.5, color: C.faint, weight: 500 })
  s += text(PAD + 16, 317, 'and assets excluded by your rules or market checks.', { size: 12.5, color: C.faint, weight: 500 })
  s += text(PAD + 16, 340, 'Market data provided by CoinGecko and GeckoTerminal', { size: 12.5, color: C.faint, weight: 500 })
  s += button(370, 'Scan to pay', { ic: 'scan-outline' })
  s += overline(448, 'Assets')
  s += card(460, 166)
  s += row(462, 'SOL', '14.2', { sub: '0.062144 protected' })
  s += row(514, 'USDC', '37.5', { sub: '25 protected' })
  s += row(566, 'JUP', '1,240', { sub: 'never spend' })
  s += overline(650, 'Recent payments')
  s += card(662, 100)
  const pay = (y, m, when, amt) => text(PAD + 16, y + 22, m, { size: 16, weight: 600 }) + text(PAD + 16, y + 40, when, { size: 12.5, color: C.faint, weight: 500 }) + text(W - PAD - 16, y + 22, amt, { size: 16, weight: 600, anchor: 'end' }) + pill(W - PAD - 16, y + 28, 'Paid', 'positive', 'end')
  s += pay(668, 'Lumen Books', 'Dec 11, 18:02', '$18.00') + pay(714, 'Corner Café', 'Dec 10, 08:47', '$9.75')
  return screen(s + tabBar('Home', CUSTOMER_TABS))
}

function invoiceCard(y) {
  let s = card(y, 226)
  s += text(PAD + 16, y + 30, 'Corner Café', { size: 17, weight: 600 })
  s += icon('shield-checkmark', PAD + 16, y + 50, 14, C.positive) + text(PAD + 34, y + 50, 'Settlement wallet verified', { size: 12.5, color: C.positive, weight: 500 })
  s += pill(W - PAD - 16, y + 18, 'Mainnet', 'accent', 'end')
  s += text(PAD + 16, y + 98, '$24.50', { size: 36, weight: 600, ls: -0.6 })
  s += text(PAD + 16, y + 120, 'Flat white ×2, almond croissant', { size: 14, color: C.muted })
  s += divider(y + 134)
  s += row(y + 136, 'Merchant receives', '24.5 USDC', { sub: 'rate 1 USD/USDC · USD settles 1:1' })
  s += row(y + 180, 'Expires in', '13m 42s')
  return s
}

function planScreen() {
  let s = header(48, 'Pay invoice', { close: true })
  s += invoiceCard(96)
  s += overline(352, 'How Nomi plans to pay')
  s += `<rect x="${PAD}" y="364" width="${W - 2 * PAD}" height="46" rx="12" fill="${C.sunken}"/><rect x="${PAD + 3}" y="367" width="113" height="40" rx="8" fill="${C.surface}" filter="url(#sh)"/>`
  s += text(PAD + 59, 392, 'Let Nomi decide', { size: 13.5, weight: 600, anchor: 'middle' }) + text(PAD + 175, 392, 'One asset', { size: 13.5, color: C.muted, anchor: 'middle' }) + text(PAD + 291, 392, 'Choose', { size: 13.5, color: C.muted, anchor: 'middle' })
  s += card(420, 200)
  s += text(PAD + 16, 450, '12.5 USDC', { size: 16, weight: 600 }) + text(W - PAD - 16, 450, '≈ $12.48', { size: 16, anchor: 'end' })
  s += text(PAD + 16, 469, 'Paid directly as the settlement asset', { size: 12.5, color: C.muted, weight: 500 })
  s += text(PAD + 16, 502, '0.207842 SOL', { size: 16, weight: 600 }) + text(W - PAD - 16, 502, '≈ $12.05', { size: 16, anchor: 'end' })
  s += text(PAD + 16, 521, 'Swapped for at least 12.000431 USDC · impact 1 bps', { size: 12.5, color: C.muted, weight: 500 })
  s += divider(536)
  s += row(538, 'Guaranteed to merchant', '24.500431 USDC', { sub: 'any excess stays with you' })
  s += row(574, 'Estimated network fee', '0.00214428 SOL')
  s += overline(644, 'Why these assets')
  s += card(656, 120)
  s += text(PAD + 16, 682, 'JUP', { size: 16, weight: 600 }) + pill(W - PAD - 16, 666, 'excluded', 'danger', 'end')
  s += text(PAD + 16, 702, 'JUP is excluded because your rules say never to', { size: 14, color: C.muted })
  s += text(PAD + 16, 720, 'spend it.', { size: 14, color: C.muted })
  s += text(PAD + 16, 752, 'SOL', { size: 16, weight: 600 }) + pill(W - PAD - 16, 736, 'eligible', 'positive', 'end')
  s += footer((y) => button(y + 14, 'Review payment'), 82)
  return screen(s)
}

function approveScreen() {
  let s = header(48, 'Approve payment', { close: true })
  s += `<rect x="${PAD}" y="94" width="${W - 2 * PAD}" height="164" rx="16" fill="${C.ink}"/>`
  s += text(PAD + 20, 124, 'You are paying', { size: 14, color: '#C9CCD2' })
  s += text(PAD + 20, 168, '$24.50', { size: 36, weight: 600, color: '#FFFFFF', ls: -0.6 })
  s += text(PAD + 20, 194, 'to Corner Café', { size: 16, color: '#E7E8EB' })
  s += pill(PAD + 20, 214, 'Mainnet', 'accent') + pill(PAD + 108, 214, 'Quote valid 24s', 'neutral')
  s += overline(284, 'Assets leaving your wallet')
  s += card(296, 186)
  s += row(298, 'USDC', '12.5', { sub: 'direct', strong: true })
  s += row(344, 'SOL', '0.207842', { sub: 'min 12.000431 USDC after slippage', strong: true })
  s += row(392, 'Network fee (est.)', '0.00214428 SOL')
  s += row(434, 'Maximum slippage', '50 bps')
  s += overline(506, 'Merchant receives')
  s += card(518, 108)
  s += row(520, 'Amount', '24.5 USDC', { strong: true })
  s += row(564, 'Destination wallet', ['CaFe7nQzR2mWb9Lx4kPsdT8', 'vYhJ3uGeN6oXa1VtBqZr5'])
  s += overline(650, 'Checked on this device')
  s += card(662, 92, { tone: 'accent' })
  s += icon('shield-checkmark', PAD + 16, 694, 20, C.accent) + text(PAD + 44, 692, 'Transaction matches what you see', { size: 16, weight: 600, color: C.accent })
  s += text(PAD + 16, 716, '11 instructions · only your wallet signs · exactly', { size: 13.5, color: C.inkSoft })
  s += text(PAD + 16, 734, '24.5 USDC to the verified merchant · simulated', { size: 13.5, color: C.inkSoft })
  s += footer((y) => button(y + 12, 'Approve in wallet', { ic: 'finger-print-outline' }), 80)
  return screen(s)
}

function receiptScreen() {
  let s = header(48, 'Payment complete', { close: true })
  s += card(94, 80, { tone: 'accent' })
  s += icon('checkmark-circle', PAD + 16, 144, 30, C.positive) + text(PAD + 56, 128, 'Paid $24.50', { size: 17, weight: 600 }) + text(PAD + 56, 150, 'Settlement verified on-chain', { size: 14, color: C.muted })
  s += overline(200, 'Details')
  s += card(212, 330)
  s += row(214, 'Merchant', 'Corner Café')
  s += row(258, 'Invoice', REF)
  s += row(302, 'Total', '$24.50')
  s += row(346, 'Merchant received', '24.5 USDC', { strong: true })
  s += row(390, 'Destination', 'CaFe7n…BqZr5', { mono: true })
  s += row(434, 'Verified', 'Dec 12, 09:39', { sub: 'slot 480,661,212' })
  s += row(486, 'Receipt', 'RCPT-4F9A1C2E')
  s += overline(566, 'Assets used')
  s += card(578, 108)
  s += row(580, 'USDC', '12.5', { sub: 'direct' })
  s += row(632, 'SOL', '0.207842', { sub: 'swapped to USDC' })
  s += button(708, 'View on Solana Explorer', { variant: 'secondary', ic: 'open-outline' })
  s += text(W / 2, 800, 'Share receipt', { size: 16, weight: 600, anchor: 'middle' }) + icon('share-outline', W / 2 - 72, 801, 18, C.ink)
  return screen(s)
}

function toggle(x, y, on) {
  return `<rect x="${x}" y="${y}" width="40" height="24" rx="12" fill="${on ? C.accent : C.lineStrong}"/><circle cx="${on ? x + 28 : x + 12}" cy="${y + 12}" r="9" fill="#FFFFFF"/>`
}
function rulesScreen() {
  let s = header(48, 'Spending rules', { subtitle: 'Profile “Balanced (default)” · version 3', close: true })
  s += overline(132, 'Spending priority')
  s += card(144, 298)
  const t = (y, label, sub, on) => text(PAD + 16, y + 22, label, { size: 16 }) + text(PAD + 16, y + 40, sub, { size: 12.5, color: C.muted, weight: 500 }) + toggle(W - PAD - 56, y + 12, on)
  s += t(150, 'Stablecoins first', 'Use stablecoins above your reserves first.', true)
  s += t(208, 'Lowest cost', 'Minimize estimated swap and network costs.', false)
  s += t(266, 'Preserve selected', 'Assets with reserve rules are used last.', false)
  s += t(324, 'Let Nomi optimize', 'Balance cost and simplicity within rules.', false)
  s += t(382, 'Prefer fewer conversions', 'Simpler payments, slightly higher cost.', true)
  s += overline(466, 'Protected balances')
  s += card(478, 196)
  const field = (y, label, value, hint) =>
    text(PAD + 16, y + 16, label, { size: 14, color: C.muted }) +
    `<rect x="${PAD + 16}" y="${y + 24}" width="${W - 2 * PAD - 32}" height="48" rx="12" fill="${C.surface}" stroke="${C.lineStrong}"/>` +
    text(PAD + 28, y + 54, value, { size: 16 }) +
    (hint ? text(PAD + 16, y + 90, hint, { size: 12.5, color: C.faint, weight: 500 }) : '')
  s += field(488, 'Always keep at least (SOL)', '0.05', 'A separate 0.01 SOL network-fee reserve is always kept.')
  s += field(586, 'Always keep at least (USDC)', '25', '')
  s += overline(698, 'Asset permissions')
  s += card(710, 50)
  s += text(PAD + 16, 741, 'JUP · Never spend', { size: 16 }) + toggle(W - PAD - 56, 723, true)
  s += footer((y) => button(y + 14, 'Save rules'), 82)
  return screen(s)
}

function qrMatrix(value) {
  const q = QRCode.create(value, { errorCorrectionLevel: 'M' })
  return { size: q.modules.size, get: (x, y) => q.modules.get(y, x) }
}
function merchantInvoiceScreen() {
  let s = header(48, REF, { subtitle: 'Flat white ×2, almond croissant', close: true })
  s += pill(PAD, 112, 'Open', 'accent') + pill(PAD + 62, 112, 'Mainnet', 'accent')
  s += card(150, 360)
  const qr = qrMatrix(`nomi://pay/${REF}`)
  const qs = 220
  const cell = qs / qr.size
  const qx = W / 2 - qs / 2
  const qy = 172
  let modules = ''
  for (let yy = 0; yy < qr.size; yy++) for (let xx = 0; xx < qr.size; xx++) if (qr.get(xx, yy)) modules += `<rect x="${(qx + xx * cell).toFixed(2)}" y="${(qy + yy * cell).toFixed(2)}" width="${(cell + 0.3).toFixed(2)}" height="${(cell + 0.3).toFixed(2)}"/>`
  s += `<g fill="${C.ink}">${modules}</g>`
  s += text(W / 2, 444, '$24.50', { size: 36, weight: 600, anchor: 'middle', ls: -0.6 })
  s += text(W / 2, 474, 'Expires in 13m 42s', { size: 14, color: C.muted, anchor: 'middle' })
  s += overline(536, 'Details')
  s += card(548, 182)
  s += row(550, 'Settlement', '24.5 USDC', { strong: true })
  s += row(594, 'Rate', '1 USD/USDC')
  s += row(638, 'Destination', 'CaFe7n…BqZr5', { mono: true })
  s += row(682, 'Signed record', 'Ed25519 + ML-DSA-65')
  s += button(752, 'Share payment link', { ic: 'share-outline' })
  return screen(s)
}

// ───────────────────────── store frames ─────────────────────────
function phone(innerSvg, x, y, width) {
  const k = width / W
  const h = H * k
  const b = 14
  const inner = innerSvg.replace(/^<svg ([^>]*?)width="[^"]*" height="[^"]*"/, `<svg $1x="${x}" y="${y}" width="${width}" height="${h}"`)
  return (
    `<rect x="${x - b}" y="${y - b}" width="${width + 2 * b}" height="${h + 2 * b}" rx="${58 * k + b}" fill="#05070A"/>` +
    `<clipPath id="scr${x}${y}"><rect x="${x}" y="${y}" width="${width}" height="${h}" rx="${50 * k}"/></clipPath>` +
    `<g clip-path="url(#scr${x}${y})">${inner}</g>` +
    `<circle cx="${x + width / 2}" cy="${y + 22 * k}" r="${9 * k}" fill="#05070A"/>`
  )
}
function storeFrame(screenSvg, title, sub, theme) {
  const dark = theme === 'dark'
  const Wd = 1080
  const Hd = 1920
  const bg = dark ? `${glow('sg', 0.2, 0.05)}<rect width="${Wd}" height="${Hd}" fill="url(#sg)"/>` : `<rect width="${Wd}" height="${Hd}" fill="${C.paper}"/>`
  const fg = dark ? C.paper : C.ink
  const subc = dark ? '#B8BEC6' : C.muted
  const body =
    bg +
    mark(Wd / 2 - 120, 64 - 0.278 * 240, 240, dark ? PALETTE.dark : PALETTE.light) +
    text(Wd / 2, 262, title, { size: 64, weight: 600, color: fg, anchor: 'middle', ls: -1 }) +
    sub.map((l, i) => text(Wd / 2, 324 + i * 44, l, { size: 34, color: subc, anchor: 'middle' })).join('') +
    phone(screenSvg, Wd / 2 - 330, 470, 660)
  return svgDoc(Wd, Hd, body)
}

// ───────────────────────── build ─────────────────────────
const APP = 'apps/mobile/assets/images'
const BRAND = 'assets/brand'
const MEDIA = 'docs/media'

console.log('Nomi brand build')

// App icons
const iconSvg = svgDoc(1024, 1024, glow('ig') + `<rect width="1024" height="1024" fill="url(#ig)"/>` + mark(512 - 598, 512 - 598, 1196, PALETTE.dark))
write(join(BRAND, 'nomi-app-icon.svg'), iconSvg)
png(iconSvg, join(APP, 'icon.png'), 1024)
png(iconSvg, join(MEDIA, 'store-icon-512.png'), 512)
png(iconSvg, join(APP, 'favicon.png'), 48)
png(svgDoc(1024, 1024, glow('bg') + `<rect width="1024" height="1024" fill="url(#bg)"/>`), join(APP, 'android-icon-background.png'), 1024)
png(svgDoc(1024, 1024, mark(512 - 500, 512 - 500, 1000, PALETTE.dark)), join(APP, 'android-icon-foreground.png'), 1024)
png(svgDoc(1024, 1024, mark(512 - 500, 512 - 500, 1000, PALETTE.mono('#FFFFFF'))), join(APP, 'android-icon-monochrome.png'), 1024)
// Splash: glyph cropped to fill ~80% of the image so imageWidth in app.json is the visual size.
png(svgDoc(1024, 1024, mark(512 - 920, 512 - 920, 1840, PALETTE.dark)), join(APP, 'splash-icon.png'), 512)

// Identity
const markLight = svgDoc(1024, 1024, mark(0, 0, 1024, PALETTE.light))
const markDark = svgDoc(1024, 1024, mark(0, 0, 1024, PALETTE.dark))
write(join(BRAND, 'nomi-mark-light.svg'), markLight)
write(join(BRAND, 'nomi-mark-dark.svg'), markDark)
png(markLight, join(BRAND, 'nomi-mark-light.png'), 1024)
png(markDark, join(BRAND, 'nomi-mark-dark.png'), 1024)
const wmInk = svgDoc(WM_W, WM_H, wordmark(0, 0, WM_H, C.ink, C.accent))
const wmPaper = svgDoc(WM_W, WM_H, wordmark(0, 0, WM_H, C.paper, C.mint))
write(join(BRAND, 'nomi-wordmark-ink.svg'), wmInk)
write(join(BRAND, 'nomi-wordmark-paper.svg'), wmPaper)
png(wmInk, join(BRAND, 'nomi-wordmark-ink.png'), 1072)
png(wmPaper, join(BRAND, 'nomi-wordmark-paper.png'), 1072)
const lockLight = svgDoc(1400, 440, lockup(380, 130, 180, 'light'), C.paper)
const lockDark = svgDoc(1400, 440, glow('lg') + `<rect width="1400" height="440" fill="url(#lg)"/>` + lockup(380, 130, 180, 'dark'))
write(join(BRAND, 'nomi-lockup-light.svg'), lockLight)
write(join(BRAND, 'nomi-lockup-dark.svg'), lockDark)
png(lockLight, join(BRAND, 'nomi-lockup-light.png'), 1400)
png(lockDark, join(BRAND, 'nomi-lockup-dark.png'), 1400)

// Mockups
const screens = {
  '01-home': homeScreen(),
  '02-payment-plan': planScreen(),
  '03-approve': approveScreen(),
  '04-receipt': receiptScreen(),
  '05-spending-rules': rulesScreen(),
  '06-merchant-invoice': merchantInvoiceScreen(),
}
for (const [name, svg] of Object.entries(screens)) png(svg, join(MEDIA, 'mockups', `${name}.png`), 1170)

// Store listing frames
const frames = [
  ['01-home', 'Spend what you own.', ['Nomi shows what is spendable under', 'your rules — not just what you hold.'], 'light'],
  ['02-payment-plan', 'Many assets. One payment.', ['Nomi builds the payment around your', 'wallet and explains every choice.'], 'dark'],
  ['03-approve', 'See exactly what you sign.', ['Every transaction is checked on your', 'phone before your wallet opens.'], 'light'],
  ['04-receipt', 'Verified on-chain.', ['Receipts are issued only after', 'settlement is independently confirmed.'], 'dark'],
  ['05-spending-rules', 'Your wallet. Your rules.', ['Protect balances, exclude tokens, set', 'limits. Nomi never overrides them.'], 'light'],
  ['06-merchant-invoice', 'Accept tokens. Receive USDC.', ['Create an invoice, show the QR,', 'get verified settlement.'], 'dark'],
]
for (const [name, title, sub, theme] of frames) png(storeFrame(screens[name], title, sub, theme), join(MEDIA, 'store', `${name}.png`), 1080)

// Feature graphic (Google Play 1024×500) and social card (1200×630)
function hero(Wd, Hd, phoneX, phoneY, phoneW) {
  return svgDoc(
    Wd,
    Hd,
    glow('hg', 0.2, 0.3) +
      `<rect width="${Wd}" height="${Hd}" fill="url(#hg)"/>` +
      lockup(Hd * 0.2, Hd * 0.14, Hd * 0.2, 'dark') +
      text(Hd * 0.2 - 4, Hd * 0.62, 'Your wallet. Your rules.', { size: Hd * 0.072, weight: 600, color: C.paper, ls: -0.5 }) +
      text(Hd * 0.2 - 4, Hd * 0.62 + Hd * 0.09, 'One payment.', { size: Hd * 0.072, weight: 600, color: C.mint, ls: -0.5 }) +
      text(Hd * 0.2 - 2, Hd * 0.86, 'Pay any merchant with the assets you already own, on Solana Seeker.', { size: Hd * 0.032, color: '#B8BEC6' }) +
      phone(screens['03-approve'], phoneX, phoneY, phoneW),
  )
}
png(hero(1024, 500, 700, 64, 240), join(MEDIA, 'feature-graphic-1024x500.png'), 1024)
png(hero(1200, 630, 820, 70, 290), join(MEDIA, 'social-card-1200x630.png'), 1200)

// Brand sheet
function brandSheet() {
  const Wd = 1600
  const Hd = 1080
  let s = `<rect width="${Wd}" height="${Hd}" fill="${C.paper}"/>`
  s += text(80, 110, 'Nomi — brand system', { size: 44, weight: 600, ls: -0.6 })
  s += text(80, 152, 'Many assets in, one payment out. Three asset strands merge into a single stroke that becomes the n.', { size: 20, color: C.muted })
  // Mark panels
  s += `<rect x="80" y="200" width="420" height="420" rx="36" fill="${C.ink}"/>` + mark(80 - 15, 200 - 15, 450, PALETTE.dark)
  s += `<rect x="530" y="200" width="420" height="420" rx="36" fill="${C.surface}" stroke="${C.line}"/>` + mark(530 - 15, 200 - 15, 450, PALETTE.light)
  s += `<rect x="980" y="200" width="540" height="200" rx="28" fill="${C.surface}" stroke="${C.line}"/>` + lockup(1132, 267, 66, 'light')
  s += glow('bs') + `<rect x="980" y="420" width="540" height="200" rx="28" fill="url(#bs)"/>` + lockup(1132, 487, 66, 'dark')
  // Palette
  const sw = [
    ['Ink', C.ink, '#FFFFFF'],
    ['Paper', C.paper, C.ink],
    ['Nomi Green', C.accent, '#FFFFFF'],
    ['Signal Mint', C.mint, C.ink],
    ['Line', C.line, C.ink],
    ['Muted', C.muted, '#FFFFFF'],
  ]
  s += text(80, 690, 'COLOUR', { size: 14, weight: 600, color: C.muted, ls: 1.2 })
  sw.forEach(([n, hex, fg], i) => {
    const x = 80 + i * 245
    s += `<rect x="${x}" y="710" width="225" height="150" rx="20" fill="${hex}" ${hex === C.paper ? `stroke="${C.line}"` : ''}/>` + text(x + 20, 800, n, { size: 20, weight: 600, color: fg }) + text(x + 20, 830, hex, { size: 16, color: fg, family: MONO, opacity: 0.85 })
  })
  s += text(80, 920, 'TYPE', { size: 14, weight: 600, color: C.muted, ls: 1.2 })
  s += text(80, 975, '$1,072.48', { size: 52, weight: 600, ls: -1 }) + text(390, 975, 'Spendable under your rules', { size: 26, color: C.muted })
  s += text(80, 1025, 'System sans (Roboto on Android) · tabular figures for every amount · sentence case · restrained colour: status hues only for status.', { size: 18, color: C.muted })
  return svgDoc(Wd, Hd, s)
}
png(brandSheet(), join(MEDIA, 'brand-sheet.png'), 1600)
console.log('done')
