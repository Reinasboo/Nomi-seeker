import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
const cli = join(process.env.APPDATA, 'npm/node_modules/@elevenlabs/cli/bin/cli.js')
const FX = {
  impact: ['Deep cinematic sub impact with long dark reverb tail, clean, modern trailer', 4],
  riser: ['Smooth cinematic riser, airy synth and reversed shimmer building tension, ends abruptly', 3],
  whoosh: ['Fast soft air whoosh transition, clean, modern motion graphics', 1],
  tap: ['Single soft premium user interface tap click, subtle, warm', 0.5],
  scan: ['Short clean digital scanner confirmation beep, modern phone', 0.6],
  success: ['Elegant payment success chime, two warm bell notes, premium app', 1.6],
  reject: ['Short low muted error thud, denied, soft digital buzz, refined', 1],
  lock: ['Solid metal vault latch locking, close, precise, satisfying', 1],
  data: ['Fast subtle digital data ticking, light computer readout, quiet', 3],
  powerdown: ['Electronic power down, energy drains away, short', 1.5],
  shimmer: ['Magical glassy shimmer sparkle, light particles converging, elegant', 2.5],
}
for (const [n, [text, d]] of Object.entries(FX)) {
  if (existsSync(`audio/fx-${n}.mp3`)) continue
  try { execFileSync(process.execPath, [cli, 'text-to-sound-effects', 'convert', '--text', text, '--duration-seconds', String(d), '--prompt-influence', '0.5', '--output', `audio/fx-${n}.mp3`], { stdio: ['ignore', 'ignore', 'pipe'] }); console.log('ok', n) } catch (e) { console.log('FAIL', n, String(e.stdout ?? '').slice(0, 200), String(e.stderr).slice(0, 300)) }
}
