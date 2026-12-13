// Narration: one ElevenLabs take per scene, with character timestamps for word-accurate animation.
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
const S = JSON.parse(readFileSync('script.json', 'utf8'))
S.forEach(([id, text], i) => {
  if (existsSync(`audio/${id}.json`)) return
  const body = { text, model_id: 'eleven_multilingual_v2', voice_settings: { stability: 0.45, similarity_boost: 0.8, style: 0.25, use_speaker_boost: true, speed: 1.0 }, previous_text: S[i - 1]?.[1], next_text: S[i + 1]?.[1] }
  const cli = join(process.env.APPDATA, "npm/node_modules/@elevenlabs/cli/bin/cli.js")
  const out = execFileSync(process.execPath, [cli, "text-to-speech", "convert_with_timestamps", "--voice-id", "JBFqnCBsd6RMkjVDRZzb", "--json", "-", "--format", "json"], { encoding: "utf8", maxBuffer: 1e8, input: JSON.stringify(body) })
  const j = JSON.parse(out)
  writeFileSync(`audio/${id}.mp3`, Buffer.from(j.audio_base64, 'base64'))
  const a = j.alignment, words = []
  let w = null
  a.characters.forEach((c, k) => { if (/\s/.test(c)) { w = null; return } if (!w) words.push((w = { t: '', s: a.character_start_times_seconds[k], e: 0 })); w.t += c; w.e = a.character_end_times_seconds[k] })
  writeFileSync(`audio/${id}.json`, JSON.stringify({ text, words }))
  console.log(id, words.at(-1).e.toFixed(2) + 's')
})
