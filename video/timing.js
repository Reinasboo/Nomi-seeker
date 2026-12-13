// 100 BPM, 4/4: one bar = 2.4 s. Every cut sits on a bar line.
export const BAR = 2.4
export const END = 172.8
export const CUT = { hook: 0, problem: 2 * BAR, reveal: 9 * BAR, flow: 12 * BAR, gecko: 21 * BAR, gates: 26 * BAR, mango: 36 * BAR, tx: 46 * BAR, safety: 54 * BAR, proof: 60 * BAR, close: 65 * BAR, end: END }
// Narration start (absolute seconds) per take.
export const VO = { hook: 0.9, problem: 5.5, reveal: 22.7, flow: 29.2, gecko: 51.0, gates: 62.9, mango: 86.9, tx: 110.9, safety: 130.1, proof: 144.4, close: 157.4 }
