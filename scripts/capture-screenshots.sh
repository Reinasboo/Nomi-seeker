#!/usr/bin/env bash
# Capture REAL screenshots from a connected Android device/emulator running Nomi (adb required).
# Navigate to each screen when prompted; files go to docs/media/screenshots/<name>.png.
# Then frame them for the store with: node scripts/brand/build-brand.mjs (mockups) or use them directly.
set -euo pipefail
OUT="docs/media/screenshots"
mkdir -p "$OUT"
command -v adb >/dev/null || { echo "adb not found (install Android platform-tools)"; exit 1; }
adb get-state >/dev/null || { echo "no device connected"; exit 1; }
# Clean status bar for store screenshots (Android demo mode).
adb shell settings put global sysui_demo_allowed 1
adb shell am broadcast -a com.android.systemui.demo -e command enter >/dev/null
adb shell am broadcast -a com.android.systemui.demo -e command clock -e hhmm 0941 >/dev/null
adb shell am broadcast -a com.android.systemui.demo -e command battery -e level 100 -e plugged false >/dev/null
for name in 01-home 02-payment-plan 03-approve 04-receipt 05-spending-rules 06-merchant-invoice; do
  read -r -p "Open the '$name' screen on the device, then press Enter… " _
  adb exec-out screencap -p > "$OUT/$name.png"
  echo "  saved $OUT/$name.png"
done
adb shell am broadcast -a com.android.systemui.demo -e command exit >/dev/null
echo "Done. These are real device captures; record the device model and build in docs/DEVICE_VALIDATION.md."
