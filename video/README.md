# Nomi film

The 2:53 submission film, built from code: Three.js and GSAP, rendered frame by frame in Chrome, with an original synthesized score.

| Step | Command |
|---|---|
| Live engine data (CoinGecko, GeckoTerminal, Jupiter) | `npx tsx video/capture-data.ts` from the repo root. With a paid key: `COINGECKO_API_PLAN=pro COINGECKO_API_KEY=...` |
| Narration and effects (ElevenLabs CLI) | `node make-voice.mjs`, `node make-sfx.mjs` |
| Score | `node make-score.mjs` |
| Stills | `node render.mjs still 42.4 93` |
| Picture | `node render.mjs video 0 86.4 out/a.mp4` and `node render.mjs video 86.4 172.8 out/b.mp4` |
| Mix, captions, final file | `node make-mix.mjs && bash assemble.sh` |

`timing.js` holds the cut list. One bar is 2.4 s and every cut is on a bar line. Animations are keyed to narration word timestamps.
Generated audio, token logos and renders are not committed.
