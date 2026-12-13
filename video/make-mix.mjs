// Final mix: narration chain + score ducked under it + effects on picture cues, mastered to -14 LUFS / -1 dBTP.
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { BAR, CUT, END, VO } from './timing.js'
const { cues: C, caps } = JSON.parse(readFileSync('out/cues.json', 'utf8'))
// [effect, time, gain dB, pan]
const FX = [
  ['shimmer', 0.1, -13], ['tap', C.sol, -3, -0.6], ['tap', C.dollars, -3, 0.6], ['tap', C.tokens, -3, -0.4], ['whoosh', C.merchant - 0.35, -15], ['whoosh', C.which - 0.3, -15, -0.5], ['whoosh', C.how - 0.3, -15, 0.5], ['whoosh', C.will - 0.3, -13],
  ['riser', CUT.reveal - 3.05, -13], ['impact', CUT.reveal, -5], ['shimmer', CUT.reveal + 0.2, -9], ['lock', CUT.reveal + 1.3, -15],
  ['whoosh', CUT.flow - 0.2, -13], ['scan', C.scanOk, -1, 0.3], ...['homeS', 'rulesS', 'planS', 'approveS'].map((k) => ['whoosh', C[k] - 0.35, -19, 0.3]), ['tap', C.rulesS + 0.45, -5, 0.3], ['tap', C.rulesS + 0.9, -5, 0.3], ['tap', C.little, -5, 0.3], ['tap', C.paid - 0.5, 0, 0.3], ['success', C.paid + 0.2, -8, 0.2],
  ['whoosh', CUT.gecko - 0.4, -13], ['impact', C.coingecko - 0.02, -13], ['data', C.coingecko + 0.6, -15], ['riser', C.engine - 2.95, -17], ['impact', C.engine, -8],
  ...['g1', 'g2', 'g3', 'g4'].flatMap((k, i) => [['tap', C[k], 1, -0.6 + i * 0.4], ['whoosh', C[k] - 0.3, -20, -0.6 + i * 0.4]]), ['data', C.g1 + 0.8, -18, -0.5], ['data', C.g2 + 0.5, -18], ['tap', C.g2 - 0.5, -3, -0.6], ['tap', C.g3 - 0.5, -3, -0.2], ['tap', C.g4 - 0.5, -3, 0.2],
  ['whoosh', CUT.mango - 0.35, -13], ['data', CUT.mango + 1.1, -15, -0.3], ['data', C.liq, -14, -0.3], ['reject', C.excluded, 9, -0.3], ['tap', C.builds, -3, 0.4], ['tap', C.builds + 0.17, -3, 0.4], ['powerdown', C.away, -9],
  ['whoosh', CUT.tx - 0.3, -13], ['tap', C.two - 0.3, 0, -0.4], ['tap', C.two + 0.2, 0, -0.4], ['lock', C.two + 0.15, -13, -0.4], ['lock', C.swaps + 0.3, -13, -0.4], ['lock', C.payment + 0.15, -11, -0.4], ['lock', C.signature + 0.05, -9, -0.4], ['data', C.rises, -15, 0.4], ['success', C.decimal + 0.1, -10, 0.3],
  ['whoosh', CUT.safety - 0.3, -13], ['data', C.inspect, -17, -0.4], ['tap', C.s1, 0, 0.3], ['tap', C.s2, 0, 0.3], ['tap', C.s3, 0, 0.3], ['reject', C.byte, 7, 0.3], ['lock', C.stops, -6, 0.2], ['impact', C.stops, -11],
  ['whoosh', CUT.proof - 0.3, -13], ['data', C.sixty - 0.75, -15, -0.5], ['data', C.seven - 0.75, -13, 0.5], ['success', C.seven + 0.35, -11, 0.4], ['tap', C.never, 1],
  ['shimmer', CUT.close + 0.1, -10], ['impact', C.nomi - 0.15, -7], ['tap', C.nomi + 1.0, -2],
]
const inp = [], f = []; let n = 0; const input = (p) => (inp.push('-i', p), n++)
const vo = Object.entries(VO).map(([k, t]) => { const i = input(`audio/${k}.mp3`); f.push(`[${i}]aresample=48000,aformat=channel_layouts=mono,adelay=${Math.round(t * 1000)}[v${i}]`); return `[v${i}]` })
f.push(`${vo.join('')}amix=inputs=${vo.length}:normalize=0,highpass=f=75,equalizer=f=220:t=q:w=1:g=-1.5,equalizer=f=3800:t=q:w=1.1:g=2.2,equalizer=f=11000:t=h:w=4000:g=1.5,acompressor=threshold=-21dB:ratio=3:attack=6:release=120:makeup=2.2,deesser=i=0.25,aformat=channel_layouts=stereo,apad=whole_dur=${END},asplit=3[vox][key][key2]`)
const m = input('audio/score.wav'); f.push(`[${m}]atrim=0:${END},volume=-9dB,equalizer=f=1800:t=q:w=0.7:g=-4,volume='if(lt(t,162.6),1,max(0.5,1-(t-162.6)*0.5))':eval=frame[mus0]`, `[mus0][key]sidechaincompress=threshold=0.016:ratio=7:attack=20:release=520:makeup=1[mus]`)
const fx = FX.map(([k, t, g, p = 0]) => { const i = input(`audio/fx-${k}.mp3`); f.push(`[${i}]aresample=48000,aformat=channel_layouts=stereo,volume=${g}dB,stereotools=balance_out=${p},adelay=${Math.max(0, Math.round(t * 1000))}:all=1[f${i}]`); return `[f${i}]` })
f.push(`${fx.join('')}amix=inputs=${fx.length}:normalize=0,volume=-8.5dB[sfx0]`, `[sfx0][key2]sidechaincompress=threshold=0.05:ratio=2.5:attack=10:release=250[sfx]`, `[vox][mus][sfx]amix=inputs=3:normalize=0,atrim=0:${END},alimiter=limit=0.95[out]`)
writeFileSync('out/mix.txt', f.join(';\n'))
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...inp, '-/filter_complex', 'out/mix.txt', '-map', '[out]', '-ar', '48000', 'out/premaster.wav'], { stdio: 'inherit' })
// stems: voice and bed, for the balance report
const G = readFileSync('out/mix.txt', 'utf8'), A3 = '[vox][mus][sfx]amix=inputs=3:normalize=0'
for (const [k, r] of [['bed', '[vox]anullsink;[mus][sfx]amix=inputs=2:normalize=0'], ['vox', '[mus]anullsink;[sfx]anullsink;[vox]anull']]) { writeFileSync(`out/${k}.txt`, G.replace(A3, r)); execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...inp, '-/filter_complex', `out/${k}.txt`, '-map', '[out]', '-ar', '48000', `out/${k}.wav`], { stdio: 'inherit' }) }

const ln = 'loudnorm=I=-14:TP=-1.2:LRA=9', { spawnSync } = await import('node:child_process')
const s = JSON.parse(spawnSync('ffmpeg', ['-i', 'out/premaster.wav', '-af', ln + ':print_format=json', '-f', 'null', '-'], { encoding: 'utf8' }).stderr.match(/\{[\s\S]+\}/)[0])
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', 'out/premaster.wav', '-af', `${ln}:measured_I=${s.input_i}:measured_TP=${s.input_tp}:measured_LRA=${s.input_lra}:measured_thresh=${s.input_thresh}:offset=${s.target_offset}:linear=true`, '-ar', '48000', 'out/master.wav'], { stdio: 'inherit' })
console.log('pre', s.input_i, 'TP', s.input_tp, 'LRA', s.input_lra)
const ts = (x) => new Date(x * 1000).toISOString().slice(11, 23).replace('.', ',')
writeFileSync('out/nomi-film.srt', caps.map((c, i) => `${i + 1}\n${ts(c.s)} --> ${ts(c.e)}\n${c.txt}\n`).join('\n'))
