# Nomi brand

![Brand sheet](media/brand-sheet.png)

## Idea
**Many assets in, one payment out.** The mark is a lowercase *n* drawn as a ribbon of three parallel strands — the assets in your wallet. They rise separately, arch over together, and fuse into one solid stroke: the single payment the merchant receives. Flat baseline, no ornament.

## Assets
All assets are generated from code by `node scripts/brand/build-brand.mjs` (never edit PNGs by hand).

| Asset | File |
|---|---|
| App icon (legacy, 1024) | `apps/mobile/assets/images/icon.png` |
| Adaptive icon foreground / background / monochrome | `apps/mobile/assets/images/android-icon-*.png` |
| Splash mark | `apps/mobile/assets/images/splash-icon.png` (on Ink `#0E1116`) |
| Mark (light / dark, SVG + PNG) | `assets/brand/nomi-mark-*.{svg,png}` |
| Wordmark (ink / paper) | `assets/brand/nomi-wordmark-*.{svg,png}` |
| Lockup (light / dark) | `assets/brand/nomi-lockup-*.{svg,png}` |
| Store icon 512 | `docs/media/store-icon-512.png` |
| Feature graphic 1024×500 | `docs/media/feature-graphic-1024x500.png` |
| Social card 1200×630 | `docs/media/social-card-1200x630.png` |
| In-app components | `apps/mobile/src/ui/brand.tsx` (`NomiMark`, `NomiWordmark`) |

## Colour
| Name | Hex | Use |
|---|---|---|
| Ink | `#0E1116` | Text, dark surfaces, icon background |
| Paper | `#F6F5F1` | App background |
| Nomi Green | `#0F5B4F` | The one action colour on light surfaces (approve, primary buttons) |
| Signal Mint | `#7FE0B8` | Brand accent on dark surfaces only |
| Line | `#E4E1DA` | Hairlines, borders |
| Muted | `#5B6270` | Secondary text |

Status colours (positive, warning, danger, info) are reserved for status. Never decorate with them.

## Type
System sans (Roboto on Android), tabular figures for every amount, sentence case, no all-caps except small overlines. Money is always the largest thing on a money screen.

## Rules
- Clear space around the mark ≥ the width of one strand-gap pair (~⅓ of the glyph width).
- Minimum size: mark 16 px tall; lockup 20 px wordmark height.
- Light backgrounds use the Nomi Green palette; dark backgrounds use the Mint palette; single-colour contexts use the monochrome mark.
- Don't recolour individual strands, add gradients beyond the built-in fusion, rotate, outline, or place the mark on busy imagery.
- Wordmark is always lowercase `nomi`; in running text write “Nomi”.

## Voice
Plain, precise, calm. Say what will happen and what it costs. Never promise prices, safety or execution that the product cannot guarantee.
