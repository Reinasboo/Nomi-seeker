// Original score for the film, synthesized from scratch. 100 BPM, A minor → C major, every section on a picture cut.
import { readFileSync, writeFileSync } from 'node:fs'
import { BAR, CUT, END } from './timing.js'
const C = JSON.parse(readFileSync('out/cues.json', 'utf8')).cues
const SR = 48000, N = Math.ceil((END + 1) * SR), beat = BAR / 4, TAU = Math.PI * 2
const bus = () => [new Float32Array(N), new Float32Array(N)]
const pad = bus(), plk = bus(), low = bus(), drm = bus(), key = bus()
const hz = (m) => 440 * 2 ** ((m - 69) / 12)
let sd = 5; const rnd = () => ((sd = (sd * 16807) % 2147483647) / 2147483647) * 2 - 1
const add = (b, i, l, r) => { if (i >= 0 && i < N) { b[0][i] += l; b[1][i] += r } }
// voices
function padChord(notes, t, d, cut, g) { for (const n of notes) for (const [det, pan] of [[-0.09, -0.7], [0.0, 0], [0.085, 0.7]]) { const f = hz(n + det), s0 = Math.floor(t * SR), len = Math.floor((d + 1.2) * SR); let ph = Math.abs(rnd()), y1 = 0, y2 = 0; for (let i = 0; i < len; i++) { const u = i / SR; ph += f / SR; ph -= Math.floor(ph); const saw = 2 * ph - 1, env = Math.min(1, u / 0.7) * (u > d ? Math.max(0, 1 - (u - d) / 1.2) : 1), fc = cut * (0.75 + 0.25 * Math.sin(u * 0.9 + n)), a = 1 - Math.exp(-TAU * fc / SR); y1 += a * (saw - y1); y2 += a * (y1 - y2); const v = y2 * env * g; add(pad, s0 + i, v * (0.5 - pan * 0.4), v * (0.5 + pan * 0.4)) } } }
function pluck(n, t, g, pan = 0, dec = 0.42) { const f = hz(n), s0 = Math.floor(t * SR); for (let i = 0; i < SR * dec * 4; i++) { const u = i / SR, e = Math.exp(-u / dec * 2.4), m = Math.sin(TAU * f * 2 * u) * 1.7 * Math.exp(-u * 16), v = Math.sin(TAU * f * u + m) * e * Math.min(1, u * 400) * g; add(plk, s0 + i, v * (1 - pan) * 0.6, v * (1 + pan) * 0.6) } }
function piano(n, t, g) { const f = hz(n), s0 = Math.floor(t * SR); for (let i = 0; i < SR * 3.4; i++) { const u = i / SR; let v = 0; for (let h = 1; h < 7; h++) v += Math.sin(TAU * f * h * (1 + 0.0004 * h * h) * u) * Math.exp(-u * (0.9 + h * 0.75)) / (h ** 1.55); v *= Math.min(1, u * 180) * g; add(key, s0 + i, v * 0.62, v * 0.54) } }
function sub(n, t, d, g) { const f = hz(n), s0 = Math.floor(t * SR); for (let i = 0; i < d * SR; i++) { const u = i / SR, e = Math.min(1, u * 70) * Math.min(1, (d - u) * 22), v = Math.tanh((Math.sin(TAU * f * u) + 0.22 * Math.sin(TAU * 2 * f * u)) * 1.3) * e * g; add(low, s0 + i, v, v) } }
const kicks = []
function kick(t, g = 1) { kicks.push(t); const s0 = Math.floor(t * SR); let ph = 0; for (let i = 0; i < SR * 0.34; i++) { const u = i / SR; ph += (46 + 120 * Math.exp(-u * 34)) / SR; const v = Math.sin(TAU * ph) * Math.exp(-u * 11) * g; add(drm, s0 + i, v, v) } }
function hat(t, g, open = 0) { const s0 = Math.floor(t * SR); let p = 0, pan = rnd() * 0.3; for (let i = 0; i < SR * (open ? 0.2 : 0.06); i++) { const w = rnd(), h = w - p; p = w; const v = h * Math.exp(-i / SR * (open ? 22 : 85)) * g; add(drm, s0 + i, v * (1 - pan), v * (1 + pan)) } }
function clap(t, g) { const s0 = Math.floor(t * SR); let lp = 0, hp = 0; for (let i = 0; i < SR * 0.22; i++) { const u = i / SR, w = rnd(); lp += 0.24 * (w - lp); hp += 0.06 * (lp - hp); const e = (u < 0.028 ? Math.abs(Math.sin(u * 330)) : 1) * Math.exp(-u * 21), v = (lp - hp) * e * g * 2.4; add(drm, s0 + i, v * (1 + 0.2 * rnd()), v) } }
// harmony: vi IV I V  |  resolve on I
const CH = [{ r: 33, n: [57, 60, 64, 71] }, { r: 29, n: [57, 60, 65, 69] }, { r: 36, n: [55, 60, 64, 67] }, { r: 31, n: [55, 59, 62, 67] }], ARP = [0, 2, 1, 3, 2, 1, 3, 2]
const bar = (t) => Math.round(t / BAR), B = Object.fromEntries(Object.entries(CUT).map(([k, v]) => [k, bar(v)]))
const stopBar = Math.floor(C.stops / BAR), awayBar = Math.floor(C.away / BAR)
for (let b = 0; b < 72; b++) {
  const t = b * BAR, c = CH[b % 4], hook = b < B.problem, prob = b >= B.problem && b < B.reveal, rev = b >= B.reveal && b < B.flow, gk = b >= B.gecko && b < B.gates, gone = b >= awayBar && b < B.tx, safe = b >= B.safety && b < B.proof, peak = b >= B.proof && b < B.close, end = b >= B.close, tx = b >= B.tx && b < B.safety
  const full = !(hook || prob || rev || gk || gone || safe || end), ch = end && b >= B.close + 4 ? CH[2] : c
  if (!(end && b >= B.close + 5)) padChord(hook || prob ? ch.n.slice(0, 2) : peak || rev ? [...ch.n, ch.n[0] + 12] : ch.n, t, end && b === B.close + 4 ? BAR * 3 : BAR, hook ? 420 : prob ? 480 + (b - 2) * 70 : rev ? 2100 : gone ? 330 : peak ? 2500 : tx ? 1700 + (b - B.tx) * 90 : end ? 1700 : 1150, hook || prob ? 0.05 : 0.044)
  if (hook) [0, 1.5, 3].forEach((x, i) => piano([69, 76, 72][i] - (b ? 0 : 0), t + x * beat, 0.16))
  if (prob) { [0, 2].forEach((x, i) => piano(c.n[(b + i) % 3] + 12, t + x * beat, 0.11)); for (let i = 0; i < 8; i++) sub(c.r, t + i * beat / 2, beat * 0.34, 0.12 + (b - 2) * 0.012); if (b >= 5 && b < 8) for (let i = 0; i < 8; i++) hat(t + i * beat / 2, 0.028 + (b - 5) * 0.012) }
  if (rev || end) { if (b < B.close + 5) sub(ch.r, t, BAR * 0.96, 0.3); ch.n.forEach((n, i) => b < B.close + 5 && piano(n + 12, t + i * beat * 0.5, 0.13)) }
  if (full || gk || safe) { const pat = safe || gk ? [0, 2.5] : [0, 1.5, 2, 3.5]; pat.forEach((x) => sub(c.r, t + x * beat, beat * (safe || gk ? 1.3 : 0.62), 0.27)) }
  if ((full || gk || safe || (rev && b > B.reveal) || (end && b < B.close + 4)) && !(safe && b >= stopBar)) for (let i = 0; i < 16; i++) { if ((gk || safe) && i % 2) continue; const n = ch.n[ARP[i % 8] % 4] + 12 + ((peak || tx) && i % 8 > 4 ? 12 : 0); pluck(n, t + i * beat / 4, (i % 4 ? 0.055 : 0.085) * (peak ? 1.15 : end ? 0.6 : 1), i % 2 ? 0.55 : -0.55) }
  if (full) { for (let i = 0; i < 4; i++) { kick(t + i * beat, i % 2 ? 0.42 : 0.55); hat(t + (i + 0.5) * beat, 0.06, 1) } ;[1, 3].forEach((i) => clap(t + i * beat, peak || tx ? 0.2 : 0.13)); for (let i = 0; i < 16; i++) if (i % 4 !== 2) hat(t + i * beat / 4, 0.022 + (i % 4 === 0 ? 0.01 : 0)) }
  if (safe && b < stopBar) { kick(t, 0.5); clap(t + 2 * beat, 0.15); for (let i = 0; i < 8; i++) hat(t + i * beat / 2, 0.03) }
  if (gk && b >= B.gates - 2) for (let i = 0; i < 4; i++) kick(t + i * beat, 0.3 + (b - B.gates + 2) * 0.12)
  // fills into sections
  if ([B.gates, B.mango, B.tx, B.proof].includes(b + 1)) for (let i = 8; i < 16; i++) clap(t + i * beat / 4, 0.03 + (i - 8) * 0.014)
  if (peak) [[0, 76], [1.5, 79], [2, 83], [3, 81]].forEach(([x, n]) => piano(n + (b % 2 ? -3 : 0), t + x * beat, 0.11))
}
// final resolve
;[48, 55, 60, 64, 67, 72].forEach((n, i) => piano(n, (B.close + 4) * BAR + i * 0.05, 0.2)); sub(24 + 12, (B.close + 4) * BAR, 5.5, 0.28)
// sidechain pump
const duck = new Float32Array(N).fill(1); for (const k of kicks) { const s = Math.floor(k * SR); for (let i = 0; i < SR * 0.3; i++) if (s + i < N) duck[s + i] = Math.min(duck[s + i], 0.5 + 0.5 * Math.min(1, i / (SR * 0.26))) }
// ping-pong delay on plucks + FDN reverb send
const D = Math.floor(beat * 0.75 * SR); for (let i = D; i < N; i++) { plk[0][i] += plk[1][i - D] * 0.34; plk[1][i] += plk[0][i - D] * 0.34 }
const L = [1493, 1867, 2237, 2693, 3163, 3571, 4111, 4663], q = L.map((n) => new Float32Array(n)), lpz = new Float32Array(8), wet = bus()
for (let i = 0; i < N; i++) { const inp = (pad[0][i] + pad[1][i]) * 0.22 + (plk[0][i] + plk[1][i]) * 0.3 + (key[0][i] + key[1][i]) * 0.36 + drm[0][i] * 0.035, o = q.map((b, k) => b[i % L[k]]); let sum = 0; for (let k = 0; k < 8; k++) sum += o[k]; sum *= 0.25; for (let k = 0; k < 8; k++) { const v = (o[k] - sum) * 0.885; lpz[k] += 0.42 * (v - lpz[k]); q[k][i % L[k]] = lpz[k] + inp } wet[0][i] = (o[0] + o[2] + o[4] + o[6]) * 0.3; wet[1][i] = (o[1] + o[3] + o[5] + o[7]) * 0.3 }
const out = Buffer.alloc(44 + N * 4); out.write('RIFF', 0); out.writeUInt32LE(36 + N * 4, 4); out.write('WAVEfmt ', 8); out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(2, 22); out.writeUInt32LE(SR, 24); out.writeUInt32LE(SR * 4, 28); out.writeUInt16LE(4, 32); out.writeUInt16LE(16, 34); out.write('data', 36); out.writeUInt32LE(N * 4, 40)
for (let i = 0; i < N; i++) { const t = i / SR; let m = 1; if (t > CUT.reveal - 0.3 && t < CUT.reveal) m = 0; if (t > C.stops - 0.02 && t < CUT.proof) m = 0.3; if (t > END - 3) m = Math.max(0, (END - t) / 3); for (let ch = 0; ch < 2; ch++) { const v = (pad[ch][i] * duck[i] + plk[ch][i] * (0.6 + 0.4 * duck[i]) + low[ch][i] * duck[i] + drm[ch][i] + key[ch][i] + wet[ch][i]) * m; out.writeInt16LE(Math.round(Math.tanh(v * 1.15) * 0.86 * 32767), 44 + i * 4 + ch * 2) } }
writeFileSync('audio/score.wav', out); console.log('score ok', (N / SR).toFixed(1) + 's')
