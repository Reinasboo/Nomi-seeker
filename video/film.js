import gsap from 'gsap'
import { CUT, END, VO } from './timing.js'
import { createGL } from './gl.js'

const J = async (p) => (await fetch(p)).json()
const D = await J('data.json'), X = await J('data-extra.json'), SCRIPT = await J('script.json')
const words = {}
for (const [id] of SCRIPT) words[id] = (await J(`audio/${id}.json`)).words.map((w) => ({ t: w.t, s: w.s + VO[id], e: w.e + VO[id] }))
/** Absolute time the nth occurrence of a word is spoken. */
const norm = (x) => x.toLowerCase().replace(/[^a-z0-9-]/g, '')
const at = (id, word, n = 1) => { let k = 0; for (const w of words[id]) if (norm(w.t) === norm(word) && ++k === n) return w.s; throw new Error(`word ${id}:${word}#${n}`) }

// ── live data captured by capture-data.ts ──
const M = Object.fromEntries(D.market.map((m) => [m.mint, m])), P = D.result.plan
const [mSOL, mUSDC, mJUP, mMNGO] = D.holdings.map((h) => M[h.mint])
const cSOL = P.contributions.find((c) => c.route === 'swap'), cUSDC = P.contributions.find((c) => c.route === 'direct')
const un = (v, d, f = 6) => (Number(v) / 10 ** d).toLocaleString('en-US', { maximumFractionDigits: f })
const usd = (v, f = 2) => '$' + Number(v).toLocaleString('en-US', { minimumFractionDigits: f, maximumFractionDigits: f })
const bal = { SOL: 4.2, USDC: 37.5, JUP: 240, MNGO: 1200 }
const total = bal.SOL * mSOL.priceUsd + bal.USDC * mUSDC.priceUsd + bal.JUP * mJUP.priceUsd + bal.MNGO * mMNGO.priceUsd
const held = 0.06214428 * mSOL.priceUsd + 25 * mUSDC.priceUsd
const refV = Number(cSOL.referenceValueMicroUsd) / 1e6, exeV = refV - Number(P.estimatedSwapCostMicroUsd) / 1e6, gap = Math.round(((refV - exeV) / refV) * 1e4)
const mngoText = P.decisions.find((d) => d.mint === D.holdings[3].mint).explanation

const stage = document.getElementById('stage'), tl = gsap.timeline({ paused: true, defaults: { ease: 'power3.out' } })
const el = (p, html, css = '', cls = 'abs') => { const d = document.createElement('div'); d.className = cls; d.style.cssText = css; d.innerHTML = html; p.appendChild(d); return d }
const scene = (a, b) => { const s = el(stage, '', '', 'scene'); tl.set(s, { visibility: 'visible' }, a); if (b < END) tl.set(s, { visibility: 'hidden' }, b); return s }
const tok = (n, s) => `<img class="tok" src="assets/${n}.img" width="${s}" height="${s}">`
const q = (r, s) => r.querySelector(s), qa = (r, s) => [...r.querySelectorAll(s)]
/** Headline whose words rise as they are spoken. */
const kin = (p, id, from, html, css) => { const d = el(p, html.split(' ').map((w) => `<span class="w"><i>${w}</i></span>`).join(' '), css, 'abs big'); const i = words[id].findIndex((w) => w.s >= from - 0.02); qa(d, 'i').forEach((s, k) => tl.from(s, { yPercent: 125, duration: 0.55, ease: 'power4.out' }, (words[id][i + k]?.s ?? from + k * 0.12) - 0.1)); return d }
const rise = (p, t, o = {}) => tl.from(p, { y: 34, autoAlpha: 0, duration: 0.7, ...o }, t)
const fade = (p, t, d = 0.35) => tl.to(p, { autoAlpha: 0, duration: d, ease: 'power2.in' }, t)
const count = (node, from, to, t, dur, fmt) => { const o = { v: from }; node.textContent = fmt(from); tl.to(o, { v: to, duration: dur, ease: 'power2.out', onUpdate: () => (node.textContent = fmt(o.v)) }, t) }
const CG = (w = 210) => `<span style="display:inline-block;background:#fff;border-radius:16px;padding:11px 20px;line-height:0"><img src="assets/cg.png" width="${w}"></span>`

// ───────────────── 1 hook ─────────────────
{
  const s = scene(0, CUT.problem), css = 'left:0;right:0;top:470px;font-size:104px;text-align:center'
  const a = kin(s, 'hook', at('hook', "There's"), 'There’s money in your wallet.', css)
  fade(a, at('hook', 'So') - 0.22, 0.2)
  kin(s, 'hook', at('hook', 'So'), 'So why can’t you buy a coffee?', css)
}

// ───────────────── 2 problem ─────────────────
{
  const s = scene(CUT.problem, CUT.reveal), now = at('problem', 'now')
  const tag = (x, y, t, a, b) => { const d = el(s, `<div style="font-size:40px;font-weight:650;letter-spacing:-.02em">${a}</div><div class="sub" style="font-size:23px;margin-top:2px">${b}</div>`, `left:${x}px;top:${y}px;text-align:center;width:260px`); tl.from(d, { scale: 0.7, autoAlpha: 0, duration: 0.5, ease: 'back.out(2)' }, t); fade(d, now - 0.2) }
  tag(250, 470, at('problem', 'SOL'), '4.2 SOL', usd(bal.SOL * mSOL.priceUsd))
  tag(1372, 506, at('problem', 'dollars'), '37.50 USDC', usd(bal.USDC * mUSDC.priceUsd))
  tag(325, 908, at('problem', 'tokens'), '240 JUP', usd(bal.JUP * mJUP.priceUsd))
  tag(1345, 900, at('problem', 'tokens') + 0.2, '1,200 MNGO', usd(bal.MNGO * mMNGO.priceUsd))
  const inv = el(s, '<div class="sub" style="font-size:24px">Corner Café · invoice</div><div class="big" style="font-size:104px;margin:8px 0 10px">$24.50</div><span class="pill pg" style="font-size:24px">USDC only</span>', 'left:735px;top:388px;width:450px;padding:38px;text-align:center', 'glass')
  tl.from(inv, { scale: 0.8, autoAlpha: 0, duration: 0.6, ease: 'back.out(1.6)' }, at('problem', 'merchant') - 0.1)
  tl.to(inv, { scale: 0.86, autoAlpha: 0, duration: 0.35 }, now - 0.35)
  const tr = kin(s, 'problem', now, 'now you’re a trader, standing at a counter.', 'left:0;right:0;top:478px;font-size:86px;text-align:center')
  fade(tr, at('problem', 'Which') - 0.2, 0.18)
  const Q = [['Which', 'Which one do I sell?', 'left:290px;top:210px;font-size:98px', -3], ['How', 'How much?', 'left:1060px;top:440px;font-size:124px', 3], ['Will', 'Will it even go through?', 'left:330px;top:730px;font-size:106px;color:#FF8A7E', -1.5]]
  Q.forEach(([w, t, css, r], i) => {
    const o = el(s, '', css.replace(/font-size.*/, ''))
    const d = kin(o, 'problem', at('problem', w), t, `position:relative;white-space:nowrap;rotate:${r}deg;${css.match(/font-size.*/)[0]}`)
    tl.to(d, { scale: 0.04, x: () => 960 - o.offsetLeft - d.offsetWidth / 2, y: () => 540 - o.offsetTop - d.offsetHeight / 2, autoAlpha: 0, duration: 0.75, ease: 'power4.in' }, CUT.reveal - 0.95 + i * 0.05)
  })
}

// ───────────────── 3 reveal ─────────────────
const WM = (h, ink, dot) => `<svg width="${(h * 536) / 213}" height="${h}" viewBox="0 0 536 213" style="overflow:visible"><g fill="none" stroke="${ink}" stroke-width="26" stroke-linecap="round" stroke-linejoin="round"><path pathLength="1" class="ln" d="M13 200 V140 A47 47 0 0 1 107 140 V200"/><circle pathLength="1" class="ln" cx="208.5" cy="146.5" r="53.5"/><path pathLength="1" class="ln" d="M310 200 V133 A40 40 0 0 1 390 133 V200"/><path pathLength="1" class="ln" d="M390 133 A40 40 0 0 1 470 133 V200"/><path pathLength="1" class="ln" d="M518 200 V93"/></g><circle class="dot" cx="518" cy="40" r="17" fill="${dot}"/></svg>`
const writeWM = (d, t) => {
  qa(d, '.ln').forEach((l, i) => { l.style.strokeDasharray = 1; tl.fromTo(l, { strokeDashoffset: 1, autoAlpha: 0 }, { strokeDashoffset: 0, autoAlpha: 1, duration: 0.6, ease: 'power2.inOut' }, t + i * 0.09) })
  tl.from(q(d, '.dot'), { attr: { r: 0, cy: -60 }, duration: 0.6, ease: 'bounce.out' }, t + 0.62)
}
{
  const s = scene(CUT.reveal, CUT.flow)
  writeWM(el(s, WM(190, '#F6F5F1', '#7FE0B8'), 'left:800px;top:300px'), CUT.reveal + 1.65)
  kin(s, 'reveal', at('reveal', 'Many'), 'Many assets in.', 'left:796px;top:590px;font-size:74px;color:#A9B2BD')
  kin(s, 'reveal', at('reveal', 'One'), 'One payment out.', 'left:796px;top:680px;font-size:74px;color:#7FE0B8')
  tl.to(s, { autoAlpha: 0, scale: 1.06, duration: 0.4, ease: 'power2.in' }, CUT.flow - 0.4)
}

// ───────────────── phone UI (mirrors apps/mobile screens, copy and tokens) ─────────────────
const row = (l, v, sub) => `<div class="r"><span>${l}${sub ? `<small>${sub}</small>` : ''}</span><b>${v}</b></div>`
const tk = (n, l, v, sub) => `<div class="r"><span style="display:flex;gap:11px;align-items:center;color:var(--ink);font-size:15.5px;font-weight:600">${tok(n, 32)}<span>${l}${sub ? `<small>${sub}</small>` : ''}</span></span><b>${v}</b></div>`
const why = (n, tag, cls, txt) => `<div style="padding:8px 0"><div class="r" style="padding:0"><span style="display:flex;gap:9px;align-items:center;color:var(--ink);font-size:15px;font-weight:600">${tok(n, 25)}${n}</span><span class="p2 ${cls}">${tag}</span></div><div style="font-size:13px;color:#5B6270;margin-top:4px;line-height:1.38">${txt}</div></div>`
const V = {
  scan: '<div style="position:absolute;inset:0;background:radial-gradient(circle at 50% 42%,#39434a,#0b0e11 75%)"></div><div class="qr" style="position:absolute;left:78px;top:250px;width:244px;height:244px;background:#fff;border-radius:20px;padding:20px"></div><svg class="cr" style="position:absolute;left:50px;top:222px" width="300" height="300" fill="none" stroke="#7FE0B8" stroke-width="6" stroke-linecap="round"><path d="M3 60V26A23 23 0 0 1 26 3H60M240 3H274A23 23 0 0 1 297 26V60M297 240V274A23 23 0 0 1 274 297H240M60 297H26A23 23 0 0 1 3 274V240"/></svg><div class="bm" style="position:absolute;left:62px;top:236px;width:276px;height:4px;background:#7FE0B8;box-shadow:0 0 26px 7px rgba(127,224,184,.65)"></div><div style="position:absolute;left:0;right:0;top:590px;text-align:center;color:#fff;font-size:17px;font-weight:500">Point at the merchant’s Nomi QR code</div>',
  home: `<div class="r" style="padding:0 0 12px"><span class="ol" style="margin:0">Nomi</span><span class="p2 ac">Mainnet</span></div><div class="k"><div style="font-size:14px;color:#5B6270">Spendable under your rules</div><div class="amt n1"></div><div class="dv"></div>${row('Portfolio reference value', '<span class="n2"></span>')}${row('Held back by your rules', usd(held))}</div><div class="btn" style="margin-bottom:16px">Scan to pay</div><div class="ol">Assets</div><div class="k">${tk('SOL', 'SOL', '4.2')}${tk('USDC', 'USDC', '37.5')}${tk('JUP', 'JUP', '240')}${tk('MNGO', 'MNGO', '1,200')}</div>`,
  rules: `<div class="h">Spending rules</div><div class="ol">Spending priority</div><div class="k">${['Stablecoins first', 'Lowest cost', 'Prefer fewer conversions'].map((x, i) => `<div class="r"><span style="color:var(--ink);font-size:15.5px">${x}</span><div class="tg" data-i="${i}"><i></i></div></div>`).join('')}</div><div class="ol">Protected balances</div><div class="k"><div class="r"><span>Always keep at least</span><b class="keep" style="font-size:22px">25 USDC</b></div><div style="height:14px;border-radius:8px;overflow:hidden;display:flex;margin:8px 0 9px;background:#EFEDE7"><div class="b1" style="width:66.6%;background:#0F5B4F"></div><div style="width:33.4%;background:#7FE0B8"></div></div><div class="r" style="padding:0"><span><b style="color:#0F5B4F">25 protected</b></span><span><b style="color:#2E9E78">12.5 available</b></span></div></div><div class="ol">Asset permissions</div><div class="k"><div class="r"><span style="display:flex;gap:10px;align-items:center;color:var(--ink);font-size:15.5px">${tok('JUP', 28)}JUP · Never spend</span><div class="tg" data-i="3"><i></i></div></div></div><div class="ol">Minimum on-chain liquidity</div><div class="k">${row('CoinGecko / GeckoTerminal', '$50,000')}</div>`,
  plan: `<div class="h">Pay invoice</div><div class="k"><div class="r" style="padding:0"><b style="font-size:17px">Corner Café</b><span class="p2 ac">Mainnet</span></div><div class="amt" style="margin:5px 0 2px">$24.50</div><div style="font-size:13px;color:#1F6B3A;font-weight:600">✓ Settlement wallet verified</div></div><div class="ol">How Nomi plans to pay</div><div class="k"><div class="pa">${tk('USDC', un(cUSDC.inputAmount, 6) + ' USDC', '≈ ' + usd(cUSDC.referenceValueMicroUsd / 1e6), 'Paid directly')}</div><div class="pb">${tk('SOL', un(cSOL.inputAmount, 9) + ' SOL', '≈ ' + usd(refV), `At least ${un(cSOL.minimumOutput, 6)} USDC`)}</div><div class="dv"></div>${row('Guaranteed to merchant', '24.50 USDC')}</div><div class="ol">Why these assets</div><div class="k" style="padding-top:8px">${why('USDC', 'eligible', 'ok', 'The merchant’s settlement asset. No swap needed.')}${why('SOL', 'eligible', 'ok', 'Executable route within your slippage and price-impact limits.')}${why('JUP', 'excluded', 'no', 'Your rules say never to spend it.')}${why('MNGO', 'excluded', 'no', 'On-chain liquidity is below your $50,000 limit.')}</div><div style="font-size:12px;color:#8C919B;font-weight:500">Market data provided by CoinGecko and GeckoTerminal</div><div style="height:200px"></div>`,
  approve: `<div class="h">Approve payment</div><div style="background:#0E1116;color:#fff;border-radius:18px;padding:19px 20px;margin-bottom:16px"><div style="font-size:14px;color:#C9CCD2">You are paying</div><div class="amt">$24.50</div><div style="font-size:15.5px;color:#E7E8EB">to Corner Café</div></div><div class="ol">Assets leaving your wallet</div><div class="k">${tk('USDC', 'USDC', un(cUSDC.inputAmount, 6))}${tk('SOL', 'SOL', un(cSOL.inputAmount, 9, 9))}${row('Maximum slippage', '50 bps')}</div><div class="ol">Merchant receives</div><div class="k">${row('Amount', '24.5 USDC')}</div><div class="k" style="background:#E2EFEB;box-shadow:none"><b style="color:#0F5B4F;font-size:15.5px">✓ Transaction matches what you see</b><div style="font-size:13px;color:#2A2F38;margin-top:5px;line-height:1.4">Only your wallet signs · exactly 24.5 USDC to the verified merchant</div></div><div class="btn ap">Approve in wallet</div>`,
  paid: `<div style="text-align:center;padding-top:104px"><svg width="132" height="132" viewBox="0 0 132 132"><circle cx="66" cy="66" r="60" fill="#E2EFEB"/><circle class="ring" pathLength="1" cx="66" cy="66" r="60" fill="none" stroke="#0F5B4F" stroke-width="7" stroke-dasharray="1" transform="rotate(-90 66 66)"/><path class="ck" pathLength="1" stroke-dasharray="1" d="M42 68 L59 85 L92 50" fill="none" stroke="#0F5B4F" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/></svg><div class="amt" style="margin-top:22px">Paid $24.50</div><div style="color:#5B6270;font-size:16px;margin-top:4px">Corner Café</div></div><div class="k" style="margin-top:34px">${row('Merchant received', '24.50 USDC')}${row('From', un(cUSDC.inputAmount, 6, 2) + ' USDC + ' + un(cSOL.inputAmount, 9, 3) + ' SOL')}${row('Still protected', '25 USDC')}</div>`,
}
const phone = (p, css, ids) => el(p, `<div class="phone"><div class="scr"><div class="cam"></div><div class="st">9:41</div>${ids.map((i) => `<div class="v v-${i}">${V[i]}</div>`).join('')}<div class="gl"></div></div></div>`, css, 'persp')
const QR = await (await fetch('assets/qr.svg')).text()

// ───────────────── 4 flow ─────────────────
{
  const s = scene(CUT.flow, CUT.gecko), ph = phone(s, 'left:1120px;top:74px', ['scan', 'home', 'rules', 'plan', 'approve', 'paid']), f = q(ph, '.phone')
  q(ph, '.qr').innerHTML = QR
  tl.fromTo(f, { rotateY: -58, rotateX: 14, x: 620, scale: 0.8 }, { rotateY: -17, rotateX: 5, x: 0, scale: 1, duration: 1.5, ease: 'power4.out' }, CUT.flow)
  tl.to(f, { rotateY: 13, rotateX: 2, duration: 19, ease: 'sine.inOut' }, CUT.flow + 1.5)
  ;[['home', 1.24, 120], ['rules', 1.2, 10], ['plan', 1.24, 60], ['approve', 1.2, 60], ['paid', 1.24, 60]].forEach(([k, sc, y]) => tl.to(q(ph, '.phone').parentNode, { scale: sc, y, x: 40, duration: 1.1, ease: 'power3.inOut' }, { home: at('flow', 'reads'), rules: at('flow', 'asked'), plan: at('flow', 'only'), approve: at('flow', 'sign'), paid: at('flow', 'receives') - 0.2 }[k]))
  tl.to(ph, { x: 700, autoAlpha: 0, duration: 0.55, ease: 'power3.in' }, CUT.gecko - 0.55)
  const T = { scan: CUT.flow, home: at('flow', 'reads') - 0.15, rules: at('flow', 'asked') - 0.15, plan: at('flow', 'only') - 0.1, approve: at('flow', 'sign') - 0.15, paid: at('flow', 'receives') - 0.35 }, ids = Object.keys(T)
  ids.forEach((k, i) => {
    const v = q(ph, '.v-' + k)
    if (i) { v.style.background = 'var(--paper)'; tl.fromTo(v, { xPercent: 101 }, { xPercent: 0, duration: 0.55, ease: 'power4.out' }, T[k]) }
    if (ids[i + 1]) tl.to(v, { xPercent: -28, duration: 0.5 }, T[ids[i + 1]])
  })
  tl.fromTo(q(ph, '.bm'), { y: 0 }, { y: 268, duration: 0.7, yoyo: true, repeat: 1, ease: 'sine.inOut' }, CUT.flow + 0.2)
  tl.to(q(ph, '.cr'), { scale: 0.92, transformOrigin: '50% 50%', duration: 0.25 }, at('flow', 'invoice') + 0.1)
  count(q(ph, '.n1'), 0, total - held, T.home + 0.2, 1.1, (v) => usd(v)); count(q(ph, '.n2'), 0, total, T.home + 0.2, 1.1, (v) => usd(v))
  qa(ph, '.v-rules .tg').forEach((g) => { const i = +g.dataset.i; if (i === 1) return; tl.to(g, { background: '#0F5B4F', duration: 0.25 }, T.rules + 0.45 + i * 0.22); tl.to(q(g, 'i'), { x: 17, duration: 0.25 }, T.rules + 0.45 + i * 0.22) })
  tl.from(q(ph, '.keep'), { scale: 1.6, color: '#2E9E78', transformOrigin: '100% 50%', duration: 0.5 }, at('flow', 'twenty-five')); tl.from(q(ph, '.b1'), { width: '0%', duration: 0.7 }, at('flow', 'twenty-five'))
  tl.from(q(ph, '.pa'), { x: 60, autoAlpha: 0, duration: 0.5 }, at('flow', 'above')); tl.from(q(ph, '.pb'), { x: 60, autoAlpha: 0, duration: 0.5 }, at('flow', 'little'))
  tl.to(q(ph, '.v-plan'), { y: -292, duration: 1.1, ease: 'power2.inOut' }, at('flow', 'Every') - 0.1)
  tl.to(q(ph, '.ap'), { scale: 0.95, background: '#0B463D', duration: 0.12, yoyo: true, repeat: 1 }, T.paid - 0.32)
  tl.from(q(ph, '.ring'), { strokeDashoffset: 1, duration: 0.6 }, T.paid + 0.2); tl.from(q(ph, '.ck'), { strokeDashoffset: 1, duration: 0.4 }, T.paid + 0.6)
  const H = [['Scan', 'Scan the invoice.', 'One QR code. No addresses to copy.'], ['reads', 'It reads your wallet.', 'Live balances, straight from Solana.'], ['asked', 'It follows your rules.', 'Reserves and never-spend lists are hard limits.'], ['only', 'It builds the payment.', `${un(cUSDC.inputAmount, 6, 2)} USDC + ${un(cSOL.inputAmount, 9, 3)} SOL`], ['Every', 'It explains every choice.', 'Before you sign. Not after.'], ['receives', 'The merchant gets $24.50.', 'In USDC. Exactly.']]
  H.forEach(([w, a, b], i) => {
    const t = at('flow', w) - 0.12, d = el(s, `<div class="over" style="margin-bottom:24px">${String(i + 1).padStart(2, '0')}</div><div class="big" style="font-size:84px;width:860px">${a}</div><div class="sub" style="font-size:35px;margin-top:22px;width:800px">${b}</div>`, 'left:150px;top:350px')
    tl.from(d, { y: 56, autoAlpha: 0, duration: 0.55 }, t)
    tl.to(d, { y: -46, autoAlpha: 0, duration: 0.24, ease: 'power2.in' }, (H[i + 1] ? at('flow', H[i + 1][0]) - 0.12 : CUT.gecko - 0.3) - 0.24)
  })
}

// ───────────────── 5 CoinGecko: the decision engine ─────────────────
{
  const s = scene(CUT.gecko, CUT.gates), tc = at('gecko', 'CoinGecko')
  const a = kin(s, 'gecko', at('gecko', 'But'), 'But how does Nomi know which tokens to trust?', 'left:190px;width:1540px;top:430px;font-size:96px;text-align:center'); fade(a, tc - 0.3, 0.22)
  const tick = el(s, `<div style="display:flex;gap:15px;align-items:center;font-size:28px;font-weight:600">${tok('SOL', 38)} SOL <span class="mono">${usd(mSOL.priceUsd)}</span></div>`, 'right:90px;top:80px;padding:19px 28px', 'glass')
  tl.from(tick, { y: -80, autoAlpha: 0, duration: 0.5 }, at('gecko', 'price') - 0.2); tl.to(tick, { rotate: 24, y: 1100, duration: 1.0, ease: 'power2.in' }, at('gecko', 'corner') + 0.3)
  tl.from(el(s, CG(300), 'left:0;right:0;top:150px;text-align:center'), { scale: 0.5, autoAlpha: 0, duration: 0.6, ease: 'back.out(1.8)' }, tc - 0.05)
  kin(s, 'gecko', at('gecko', 'decision'), 'decision engine.', 'left:0;right:0;top:790px;font-size:116px;text-align:center;color:#C9F0A8')
  const ep = [['tokens/multi', 'price · liquidity · volume'], ['tokens/{mint}/pools', 'pool depth'], ['tokens/{mint}/info', 'holders · authorities'], ['pools/{pool}/ohlcv', 'price history'], ['simple/price', 'EUR · GBP rates']]
  ep.forEach(([p, d], i) => { const L = i % 2 === 0, e = el(s, `<div class="mono" style="font-size:26px;color:#C9F0A8">${p}</div><div class="sub" style="font-size:22px;margin-top:3px">${d}</div>`, `${L ? 'left:110px' : 'right:110px;text-align:right'};top:${250 + i * 104}px`); tl.from(e, { x: L ? -90 : 90, autoAlpha: 0, duration: 0.55 }, at('gecko', 'And') + i * 0.28) })
  tl.fromTo(s, { scale: 1 }, { scale: 1.05, duration: 3, ease: 'sine.in' }, CUT.gates - 3)
}

// ───────────────── 6 four checks ─────────────────
{
  const s = scene(CUT.gates, CUT.mango)
  kin(s, 'gates', at('gates', 'Every'), 'Every asset has to pass four checks.', 'left:110px;top:92px;font-size:72px'); rise(el(s, CG(190), 'right:110px;top:98px'), CUT.gates + 0.3)
  const bar = (n, v, w, ok) => `<div style="margin:17px 0"><div style="display:flex;justify-content:space-between;font-size:21px;font-weight:600;margin-bottom:8px"><span>${n}</span><span class="mono" style="font-size:19px;color:${ok ? '#7FE0B8' : '#FF6B5E'}">${v}</span></div><div style="height:13px;border-radius:9px;background:rgba(255,255,255,.08)"><div class="br" style="height:13px;width:${w}%;border-radius:9px;background:${ok ? '#7FE0B8' : '#FF6B5E'}"></div></div></div>`
  const idr = (n, m, id) => `<div class="ir" style="display:flex;align-items:center;gap:13px;margin:14px 0">${tok(n, 42)}<div><div class="mono" style="font-size:17px;color:#8b96a1">${m.mint.slice(0, 6)}…${m.mint.slice(-4)}</div><div style="font-size:20px;font-weight:600">${id}</div></div><span style="margin-left:auto;color:#7FE0B8;font-size:27px">✓</span></div>`
  const G = [
    ['Identity', 'Matched by mint address', idr('USDC', mUSDC, mUSDC.coingeckoId) + idr('JUP', mJUP, 'jupiter-exchange…') + idr('MNGO', mMNGO, mMNGO.coingeckoId)],
    ['Liquidity', 'Real depth in on-chain pools', bar('USDC', '$' + (mUSDC.liquidityUsd / 1e6).toFixed(1) + 'M', 96, 1) + bar('JUP', '$' + (mJUP.liquidityUsd / 1e6).toFixed(1) + 'M', 64, 1) + bar('MNGO', '$' + (mMNGO.liquidityUsd / 1e3).toFixed(1) + 'K', 19, 0)],
    ['Freshness', 'Under two minutes old', `<div style="position:relative;height:205px;text-align:center"><svg width="196" height="196" viewBox="0 0 196 196" style="margin-top:8px"><circle cx="98" cy="98" r="84" fill="none" stroke="rgba(255,255,255,.1)" stroke-width="13"/><circle class="fr" pathLength="1" stroke-dasharray="1" cx="98" cy="98" r="84" fill="none" stroke="#7FE0B8" stroke-width="13" stroke-linecap="round" transform="rotate(-90 98 98)"/></svg><div class="abs" style="left:0;right:0;top:74px;font-size:37px;font-weight:650">120 s</div><div class="abs sub" style="left:0;right:0;top:118px;font-size:18px">limit</div></div><div class="mono sub c" style="font-size:18px;margin-top:9px">observed ${new Date(mUSDC.priceTimestamp).toISOString().slice(11, 19)} UTC</div>`],
    ['Fairness', 'Live quote vs reference', `<div style="margin-top:14px"><div class="sub" style="font-size:19px">CoinGecko reference</div><div style="font-size:45px;font-weight:650">${usd(refV)}</div><div class="sub" style="font-size:19px;margin-top:13px">Jupiter live quote</div><div class="f2" style="font-size:45px;font-weight:650">${usd(exeV)}</div><div class="fg pill pg" style="margin-top:17px">${(gap / 100).toFixed(2)}% apart · limit 3%</div></div>`],
  ]
  G.forEach(([n, sub, body], i) => {
    const tw = at('gates', n), c = el(s, `<div style="display:flex;justify-content:space-between;align-items:center"><span class="over" style="color:#8b96a1">Check ${i + 1}</span><span class="ck" style="width:40px;height:40px;border-radius:50%;background:#7FE0B8;color:#0E1116;display:grid;place-items:center;font-weight:800;font-size:23px">✓</span></div><div class="big" style="font-size:47px;margin-top:13px">${n}</div><div class="sub" style="font-size:21px;margin:7px 0 19px">${sub}</div><div class="bd" style="zoom:1.16">${body}</div>`, `left:${110 + i * 433}px;top:268px;width:401px;height:530px;padding:31px`, 'glass')
    const nx = G[i + 1] ? at('gates', G[i + 1][0]) : CUT.mango - 0.7
    tl.fromTo(c, { y: 130, opacity: 0 }, { y: 0, opacity: 0.45, duration: 0.8 }, CUT.gates + 0.5 + i * 0.12)
    tl.to(c, { y: -20, opacity: 1, borderColor: 'rgba(127,224,184,.75)', boxShadow: '0 40px 90px rgba(0,0,0,.5),0 0 60px rgba(127,224,184,.2)', duration: 0.45 }, tw - 0.05); tl.to(c, { y: 0, duration: 0.5 }, nx)
    tl.from(q(c, '.bd'), { autoAlpha: 0, y: 22, duration: 0.5 }, tw + 0.1); tl.from(q(c, '.ck'), { scale: 0, duration: 0.45, ease: 'back.out(2.6)' }, nx - 0.5)
    qa(c, '.ir').forEach((r, k) => tl.from(r, { x: -28, autoAlpha: 0, duration: 0.4 }, tw + 0.9 + k * 0.5)); qa(c, '.br').forEach((r, k) => tl.from(r, { width: '0%', duration: 0.9 }, tw + 0.5 + k * 0.3))
    if (q(c, '.fr')) tl.from(q(c, '.fr'), { strokeDashoffset: 1, duration: 2.6, ease: 'none' }, tw + 0.3)
    if (q(c, '.f2')) { tl.from(q(c, '.f2'), { x: 90, autoAlpha: 0, duration: 0.7 }, at('gates', 'live')); tl.from(q(c, '.fg'), { scale: 0.5, autoAlpha: 0, duration: 0.5, ease: 'back.out(2)' }, at('gates', 'reference') - 0.1) }
  })
  tl.to(s, { autoAlpha: 0, y: -50, duration: 0.45, ease: 'power2.in' }, CUT.mango - 0.45)
}

// ───────────────── 7 a real decision ─────────────────
{
  const s = scene(CUT.mango, CUT.tx), tL = at('mango', 'liquidity'), tR = at('mango', 'rule'), tO = at('mango', 'leaves'), tW = at('mango', 'exactly'), tB = at('mango', 'builds'), tE = at('mango', 'CoinGecko', 2), tA = at('mango', 'Take')
  const top = el(s, `<span style="display:inline-flex;align-items:center;gap:13px;font-size:25px;font-weight:600"><i style="width:13px;height:13px;border-radius:50%;background:#7FE0B8;box-shadow:0 0 18px #7FE0B8"></i>Live market data · ${new Date(D.capturedAt).toISOString().slice(0, 16).replace('T', ' ')} UTC</span>`, 'left:110px;top:88px'); rise(top, CUT.mango + 0.2)
  const clg = el(s, CG(190), 'right:110px;top:68px'); rise(clg, CUT.mango + 0.2)
  const cs = [...X.candles].reverse(), lo = Math.min(...cs.map((c) => c[3])), hi = Math.max(...cs.map((c) => c[2])), y = (v) => 330 - ((v - lo) / (hi - lo)) * 310
  const cw = el(s, `<svg width="1920" height="350" style="opacity:.2">${cs.map((c, i) => { const x = 20 + i * 21, col = c[4] >= c[1] ? '#7FE0B8' : '#FF8A7E'; return `<g class="cd" stroke="${col}" fill="${col}"><path d="M${x + 6} ${y(c[2])}V${y(c[3])}" stroke-width="2"/><rect x="${x}" y="${Math.min(y(c[1]), y(c[4]))}" width="12" height="${Math.max(2, Math.abs(y(c[1]) - y(c[4])))}"/></g>` }).join('')}</svg>`, 'left:0;top:715px'); tl.from(qa(cw, '.cd'), { opacity: 0, y: 40, duration: 0.5, stagger: 0.014 }, CUT.mango + 0.1)
  const A = el(s, `<div style="display:flex;gap:22px;align-items:center">${tok('MNGO', 84)}<div><div class="big" style="font-size:46px">Mango</div><div class="sub mono" style="font-size:20px;margin-top:4px">${mMNGO.coingeckoId}</div></div><span class="pill pr ex" style="margin-left:auto;font-size:25px;padding:11px 24px">Excluded</span></div><div class="sub ll" style="font-size:24px;margin-top:37px">On-chain liquidity</div><div class="big lq mono" style="font-size:92px;font-weight:600;letter-spacing:-.05em"></div><div class="lw" style="position:relative;height:23px;border-radius:14px;background:rgba(255,255,255,.08);margin-top:24px"><div class="lb" style="height:23px;border-radius:14px;width:${(mMNGO.liquidityUsd / 70000) * 100}%;background:linear-gradient(90deg,#ff9a7a,#FF6B5E)"></div><div class="th" style="position:absolute;left:${(5 / 7) * 100}%;top:-13px;width:4px;height:49px;background:#fff;border-radius:3px"></div></div><div class="tt" style="font-size:23px;font-weight:600;margin-top:21px;padding-left:${(5 / 7) * 100 - 15}%">Your rule: $50,000</div>`, 'left:110px;top:200px;width:810px;height:505px;padding:41px', 'glass')
  tl.from(A, { x: -130, autoAlpha: 0, duration: 0.8 }, CUT.mango + 0.35); count(q(A, '.lq'), 0, +mMNGO.liquidityUsd, tL - 1.1, 1.3, (v) => usd(v, 0)); tl.from(q(A, '.lb'), { width: '0%', duration: 1.3 }, tL - 1.1)
  tl.from([q(A, '.th'), q(A, '.tt')], { autoAlpha: 0, y: -26, duration: 0.5 }, tR); tl.from(q(A, '.ex'), { scale: 2.6, autoAlpha: 0, duration: 0.35, ease: 'power4.in' }, tO - 0.1); tl.to(A, { x: 7, duration: 0.05, yoyo: true, repeat: 5 }, tO + 0.25)
  // the real request and the fields Nomi reads from the response
  const api = el(A, [['GET', '/networks/solana/tokens/multi/MangoC…xLac', '#8DC647'], ['', '"coingecko_coin_id": "' + mMNGO.coingeckoId + '"'], ['', '"price_usd": "' + (+mMNGO.priceUsd).toFixed(6) + '"'], ['', '"volume_usd.h24": "' + (+mMNGO.volume24hUsd).toFixed(2) + '"'], ['', '"total_reserve_in_usd": "' + (+mMNGO.liquidityUsd).toFixed(2) + '"', '#FFB59E']].map(([m, x, c]) => `<div class="al" style="white-space:nowrap;color:${c ?? '#C5CCD3'}">${m ? '<b>' + m + '</b> ' : '&nbsp;&nbsp;'}${x}</div>`).join(''), 'left:41px;top:166px;font-size:25px;line-height:1.95', 'abs mono')
  qa(api, '.al').forEach((l, k) => tl.from(l, { opacity: 0, x: -22, duration: 0.3 }, CUT.mango + 1.1 + k * 0.62)); tl.to(api, { autoAlpha: 0, y: -18, duration: 0.3 }, tL - 1.45)
  tl.from([q(A, '.lq'), q(A, '.ll'), q(A, '.lw')], { autoAlpha: 0, y: 18, duration: 0.35 }, tL - 1.2)
  const wl = (n, v, i) => `<div class="p${i}" style="position:relative;display:flex;align-items:center;gap:20px;padding:15px 0;border-bottom:1px solid rgba(255,255,255,.07);font-size:30px;font-weight:600">${tok(n, 52)}${n}<span class="vl" style="margin-left:auto;font-size:27px">${v}</span><span class="na pill pn abs" style="right:0;opacity:0">No market data · not used</span></div>`
  const B = el(s, `<div class="over">Payment plan · $24.50</div><div style="margin-top:13px">${wl('USDC', un(cUSDC.inputAmount, 6), 0)}${wl('SOL', un(cSOL.inputAmount, 9), 1)}${wl('JUP', '<span style="color:#FF8A7E">never spend</span>', 2)}${wl('MNGO', '<span style="color:#FF8A7E">low liquidity</span>', 3)}</div><div class="gt" style="display:flex;justify-content:space-between;font-size:30px;font-weight:650;margin-top:25px"><span>Merchant receives</span><span style="color:#7FE0B8">24.50 USDC</span></div>`, 'left:970px;top:200px;width:840px;height:505px;padding:37px 41px', 'glass')
  tl.from(B, { x: 130, autoAlpha: 0, duration: 0.8 }, CUT.mango + 0.5); tl.from(qa(B, '.vl'), { opacity: 0, duration: 0.4, stagger: 0.16 }, tB); tl.from(q(B, '.gt'), { opacity: 0, y: 20, duration: 0.5 }, tB + 0.9); tl.to([q(B, '.p2'), q(B, '.p3')], { opacity: 0.5, duration: 0.4 }, tB)
  const ex = el(s, '<span class="ty"></span>', 'left:110px;right:110px;top:762px;font-size:37px;font-weight:550;text-align:center'), ty = q(ex, '.ty'), o = { n: 0 }
  tl.to(o, { n: mngoText.length, duration: 2.3, ease: 'none', onUpdate: () => (ty.textContent = mngoText.slice(0, Math.round(o.n))) }, tW - 0.5); fade(ex, tE - 0.3)
  const fx = el(s, [['€', 24.5 / X.fx['usd-coin'].eur], ['£', 24.5 / X.fx['usd-coin'].gbp]].map(([c, v]) => `<div class="fx" style="display:inline-flex;align-items:center;gap:26px;background:rgba(14,19,24,.92);border:1px solid rgba(255,255,255,.12);border-radius:24px;padding:23px 38px;margin:0 16px;font-size:44px;font-weight:650">${c}24.50<span style="color:#8DC647">→</span><span style="color:#7FE0B8">${v.toFixed(2)} USDC</span></div>`).join(''), 'left:0;right:0;top:752px;text-align:center')
  tl.from(qa(fx, '.fx'), { y: 55, opacity: 0, duration: 0.55, stagger: 0.28, ease: 'back.out(1.5)' }, at('mango', 'euro') - 0.15); fade(fx, tA - 0.15)
  // take CoinGecko away
  tl.to(clg, { y: -190, rotate: -13, duration: 0.6, ease: 'power3.in' }, tA + 0.15); tl.to([A, cw, top], { autoAlpha: 0, duration: 0.5 }, tA + 0.5); tl.to(B, { x: -430, scale: 1.1, duration: 0.8, ease: 'power3.inOut' }, tA + 0.5); tl.to(q(B, '.gt'), { opacity: 0, duration: 0.2 }, tA + 0.6)
  ;[1, 2, 3].forEach((i, k) => { const r = q(B, '.p' + i), t = tA + 0.85 + k * 0.14; tl.to(r, { opacity: 0.45, filter: 'grayscale(1)', duration: 0.3 }, t); tl.to(q(r, '.vl'), { opacity: 0, duration: 0.2 }, t); tl.to(q(r, '.na'), { opacity: 1, duration: 0.3 }, t + 0.1) })
  const nd = el(s, 'No data. No guessing.', 'left:0;right:0;top:800px;font-size:76px;text-align:center', 'abs big'); tl.from(nd, { y: 50, autoAlpha: 0, duration: 0.6 }, at('mango', 'volatile') - 0.1)
  tl.to(s, { autoAlpha: 0, duration: 0.35 }, CUT.tx - 0.35)
}

// ───────────────── 8 one transaction ─────────────────
{
  const s = scene(CUT.tx, CUT.safety), tS = at('tx', 'Simulated'), tNone = at('tx', 'none')
  kin(s, 'tx', at('tx', 'Then'), 'Then everything becomes one Solana transaction.', 'left:110px;top:88px;font-size:66px')
  const bx = el(s, '<div class="over" style="position:absolute;left:34px;top:-44px">One atomic transaction</div>', 'left:110px;top:296px;width:860px;height:560px', 'glass'); tl.from(bx, { scale: 0.9, autoAlpha: 0, duration: 0.6 }, CUT.tx + 0.3)
  const T = [['Compute budget', '', at('tx', 'becomes')], ['Token accounts', '', at('tx', 'becomes') + 0.2], ['Swap SOL → USDC', 'SOL', at('tx', 'Two')], ['Swap JUP → USDC', 'JUP', at('tx', 'swaps') + 0.15], ['Pay merchant', 'USDC', at('tx', 'payment')], ['Invoice memo', '', at('tx', 'signature') - 0.1]]
  T.forEach(([n, k, t], i) => {
    const d = el(bx, `${k ? tok(k, 42) : '<span style="width:42px;height:42px;border-radius:13px;background:rgba(255,255,255,.09)"></span>'}<span>${n}</span><span class="dn" style="margin-left:auto;color:#7FE0B8;font-size:27px">✓</span>`, `left:30px;right:30px;top:${28 + i * 85}px;height:74px;display:flex;align-items:center;gap:20px;padding:0 24px;border-radius:19px;font-size:28px;font-weight:600;background:${k ? 'linear-gradient(90deg,rgba(46,158,120,.42),rgba(46,158,120,.14))' : 'rgba(255,255,255,.055)'};border:1px solid ${k ? 'rgba(127,224,184,.36)' : 'rgba(255,255,255,.06)'}`)
    tl.from(d, { x: -1000, rotate: -5, duration: 0.7, ease: 'power4.out' }, t - 0.15); tl.from(q(d, '.dn'), { scale: 0, duration: 0.3, ease: 'back.out(3)' }, at('tx', 'Either') + 0.1 + i * 0.12)
    tl.to(d, { opacity: 0.22, scale: 0.97, duration: 0.22 }, tNone + i * 0.03); tl.to(d, { opacity: 1, scale: 1, duration: 0.4 }, tS - 0.35 + i * 0.04)
  })
  const R = el(s, `<span class="pill pg" style="font-size:22px">Simulated against live Solana mainnet</span><div class="sub" style="font-size:29px;margin-top:42px">Merchant balance</div><div class="big mb mono" style="font-size:96px;font-weight:600;letter-spacing:-.06em;color:#7FE0B8"></div><div class="sub" style="font-size:27px;margin-top:2px">USDC · invoice 1.000000</div><div style="height:1px;background:rgba(255,255,255,.1);margin:38px 0 30px"></div><div style="display:flex;justify-content:space-between;font-size:26px;font-weight:600"><span>Transaction size</span><span class="mono">1,114 / 1,232 bytes</span></div><div style="height:15px;border-radius:9px;background:rgba(255,255,255,.08);margin-top:15px"><div class="sb" style="height:15px;border-radius:9px;background:#7FE0B8;width:${(1114 / 1232) * 100}%"></div></div>`, 'left:1020px;top:296px;width:790px;height:560px;padding:43px', 'glass')
  tl.from(R, { x: 160, autoAlpha: 0, duration: 0.7 }, tS - 0.35); count(q(R, '.mb'), 0, 1, at('tx', 'rises') - 0.1, 1.9, (v) => '+' + v.toFixed(6)); tl.from(q(R, '.sb'), { width: '0%', duration: 1.4 }, tS + 0.6); tl.to(q(R, '.mb'), { scale: 1.07, transformOrigin: '0 50%', duration: 0.18, yoyo: true, repeat: 1 }, at('tx', 'decimal'))
  const jp = el(s, '', 'left:1060px;top:400px')
  ;[['Two', 'Two swaps.', '#F6F5F1'], ['payment', 'One payment.', '#F6F5F1'], ['signature', 'One signature.', '#7FE0B8']].forEach(([w, t, c]) => { const d = el(jp, t, `position:relative;font-size:80px;color:${c}`, 'big'); tl.from(d, { autoAlpha: 0, y: 40, duration: 0.5 }, at('tx', w) - 0.15) })
  tl.from(el(jp, 'Routed through Jupiter. Atomic on Solana.', 'position:relative;margin-top:28px;font-size:31px', 'sub'), { autoAlpha: 0, duration: 0.5 }, at('tx', 'Jupiter')); tl.to(jp, { autoAlpha: 0, y: -44, duration: 0.3 }, tS - 0.6)
  tl.to(s, { autoAlpha: 0, scale: 0.96, duration: 0.35 }, CUT.safety - 0.35)
}

// ───────────────── 9 safety ─────────────────
{
  const s = scene(CUT.safety, CUT.proof), ph = phone(s, 'left:190px;top:74px', ['approve']), f = q(ph, '.phone'), tC = at('safety', 'Change')
  tl.fromTo(f, { rotateY: 42, x: -620 }, { rotateY: 15, rotateX: 3, x: 0, duration: 1.2, ease: 'power4.out' }, CUT.safety); tl.to(f, { rotateY: 4, duration: 12, ease: 'sine.inOut' }, CUT.safety + 1.2)
  const beam = el(q(ph, '.scr'), '', 'left:0;right:0;top:0;height:150px;background:linear-gradient(180deg,transparent,rgba(46,158,120,.34));border-bottom:4px solid #2E9E78;z-index:55'); tl.fromTo(beam, { y: -160 }, { y: 880, duration: 2.5, repeat: 1, ease: 'sine.inOut' }, at('safety', 'phone') - 0.2)
  kin(s, 'safety', at('safety', 'your', 2), 'Your phone inspects every instruction.', 'left:790px;top:130px;width:1050px;font-size:76px')
  ;[['merchant', 'Right merchant', 'Verified settlement wallet'], ['amount', 'Right amount', '24.500000 USDC, not a unit more'], ['Nothing', 'Nothing hidden', 'Unknown programs are rejected']].forEach(([w, a, b], i) => {
    const d = el(s, `<span style="width:58px;height:58px;border-radius:50%;background:#7FE0B8;color:#0E1116;display:grid;place-items:center;font-size:31px;font-weight:800">✓</span><div><div style="font-size:40px;font-weight:650;letter-spacing:-.02em">${a}</div><div class="sub" style="font-size:26px">${b}</div></div>`, `left:790px;top:${372 + i * 112}px;display:flex;gap:26px;align-items:center`)
    tl.fromTo(d, { x: 80, opacity: 0 }, { x: 0, opacity: 1, duration: 0.5, ease: 'back.out(1.5)' }, at('safety', w) - 0.15); tl.to(d, { opacity: 0.35, duration: 0.3 }, tC + 0.3)
  })
  const wire = Array.from({ length: 96 }, (_, i) => ((i * 73 + 41) ^ (i * 29)) % 256), H = el(s, wire.map((b) => `<span style="display:inline-block;width:43px;text-align:center">${b.toString(16).padStart(2, '0')}</span>`).join(''), 'left:790px;top:742px;width:1034px;font-size:25px;line-height:1.5;color:#7b8792', 'abs mono'); tl.from(H, { opacity: 0, duration: 0.5 }, tC - 0.2)
  const by = H.children[40]; tl.to(by, { color: '#fff', background: '#FF6B5E', borderRadius: 6, scale: 1.5, duration: 0.15 }, at('safety', 'byte'))
  tl.from(el(s, 'Blocked. Nothing is sent.', 'left:790px;top:738px;width:1034px;height:158px;background:#E9574A;color:#fff;border-radius:24px;display:grid;place-items:center;font-size:54px;font-weight:700;letter-spacing:-.02em'), { clipPath: 'inset(0 100% 0 0 round 24px)', duration: 0.3, ease: 'power4.out' }, at('safety', 'stops') - 0.05)
  tl.to(s, { autoAlpha: 0, duration: 0.35 }, CUT.proof - 0.35)
}

// ───────────────── 10 proof ─────────────────
{
  const s = scene(CUT.proof, CUT.close)
  rise(el(s, '<div class="big" style="font-size:66px">100 simulated wallets. Same invoices.</div>', 'left:0;right:0;top:78px;text-align:center'), CUT.proof + 0.25)
  const grid = (x, name, n, col, tn, bad, tb) => {
    const c = el(s, `<div style="display:flex;justify-content:space-between;align-items:flex-end"><div><div style="font-size:31px;font-weight:600;color:#C5CCD3">${name}</div><div class="big nn" style="font-size:124px;color:${col}"></div></div><div style="text-align:right;margin-bottom:17px" class="vb"><div class="big" style="font-size:66px;color:${bad ? '#FF6B5E' : '#7FE0B8'}">${bad}</div><div class="sub" style="font-size:23px">payments broke a rule</div></div></div><div style="display:grid;grid-template-columns:repeat(10,1fr);gap:9px;margin-top:16px">${Array.from({ length: 100 }, (_, i) => `<i style="height:25px;border-radius:8px;background:rgba(255,255,255,.07);display:block;position:relative">${i < n ? `<b style="position:absolute;inset:0;border-radius:8px;background:${col}"></b>` : ''}</i>`).join('')}</div>`, `left:${x}px;top:205px;width:830px;height:630px;padding:36px`, 'glass')
    tl.from(c, { y: 90, autoAlpha: 0, duration: 0.7 }, CUT.proof + 0.4); tl.from(qa(c, 'b'), { scale: 0, duration: 0.3, stagger: 1.0 / n, ease: 'back.out(2)' }, tn - 0.75); count(q(c, '.nn'), 0, n, tn - 0.75, 1.1, (v) => Math.round(v) + ' paid'); tl.from(q(c, '.vb'), { scale: 0.4, autoAlpha: 0, duration: 0.5, ease: 'back.out(2)' }, tb)
  }
  grid(110, 'Single-token router', 60, '#8b96a1', at('proof', 'sixty'), 14, at('proof', 'never') + 0.2); grid(980, 'Nomi', 77, '#7FE0B8', at('proof', 'seventy-seven'), 0, at('proof', 'never'))
  tl.to(s, { autoAlpha: 0, duration: 0.4 }, CUT.close - 0.4)
}

// ───────────────── 11 close ─────────────────
{
  const s = scene(CUT.close, END), t3 = at('close', 'Nomi'), tb = at('close', 'Built')
  const wrap = el(s, '', 'left:0;right:0;top:560px;text-align:center;font-size:84px', 'abs big')
  ;[['wallet', 'Your wallet.'], ['rules', 'Your rules.'], ['payment', 'One payment.']].forEach(([w, t], i) => { const d = document.createElement('span'); d.textContent = t; d.style.cssText = `display:inline-block;margin:0 15px;${i === 2 ? 'color:#7FE0B8' : ''}`; wrap.appendChild(d); tl.from(d, { y: 48, autoAlpha: 0, duration: 0.5 }, at('close', w) - 0.3) })
  tl.to(wrap, { y: 148, scale: 0.52, duration: 0.9, ease: 'power3.inOut' }, t3 - 0.35)
  writeWM(el(s, WM(150, '#F6F5F1', '#7FE0B8'), 'left:771px;top:520px'), t3 - 0.1)
  rise(el(s, `<span style="font-size:31px;font-weight:600">Built for Solana Seeker</span><span style="width:1px;height:42px;background:rgba(255,255,255,.2)"></span><span style="font-size:24px;color:#A9B2BD">Market data by</span>${CG(180)}`, 'left:0;right:0;top:818px;display:flex;gap:28px;justify-content:center;align-items:center'), tb - 0.1)
  rise(el(s, 'github.com/Reinasboo/Nomi-seeker', 'left:0;right:0;top:922px;text-align:center;font-size:25px;color:#C5CCD3', 'abs mono'), tb + 1.1)
  rise(el(s, `Interface sequences animated for film. Market data captured live from CoinGecko and GeckoTerminal, ${new Date(D.capturedAt).toUTCString().slice(5, 16)}. Voice and effects: ElevenLabs.`, 'left:0;right:0;top:1006px;text-align:center;font-size:19px;color:#8a95a0'), tb + 1.6)
  tl.to('#flash', { opacity: 1, background: '#000', duration: 1.5, ease: 'power1.in' }, END - 1.5)
}

// flashes on the big musical hits
for (const [t, o] of [[CUT.reveal, 0.75], [CUT.reveal + 1.3, 0.22], [at('gecko', 'engine') - 0.1, 0.3]]) tl.fromTo('#flash', { opacity: o, background: '#DFFBEF' }, { opacity: 0, background: '#DFFBEF', duration: 0.6, ease: 'power2.out', immediateRender: false }, t)

// captions (hidden where the headline already shows the words)
const caps = []
for (const [id] of SCRIPT) {
  // one caption per sentence; long sentences split into balanced halves/thirds so no line is left with a stray word
  let sent = []
  for (const w of words[id]) { sent.push(w); if (/[.?!]$/.test(w.t)) { const L = sent.map((x) => x.t).join(' ').length, parts = Math.ceil(L / 46), per = L / parts; let cur = null, used = 0; for (const x of sent) { if (!cur || (used >= per * (cur.k + 1) - x.t.length / 2 && cur.k < parts - 1)) { cur = { id, s: x.s, txt: '', k: cur ? cur.k + 1 : 0 }; caps.push(cur) } cur.txt += (cur.txt ? ' ' : '') + x.t; cur.e = x.e; used += x.t.length + 1 } sent = [] } }
}
caps.forEach((c, i) => { const n = caps[i + 1]; c.e = n && n.id === c.id ? Math.min(n.s - 0.02, c.e + 0.6) : c.e + 0.35 })
const capEl = document.getElementById('cap'), noCap = new Set(['hook', 'reveal', 'close'])
const mute = [[at('problem', 'So'), CUT.reveal], [CUT.gecko, at('gecko', 'CoinGecko') + 0.6], [at('gecko', 'CoinGecko', 2), CUT.gates], [CUT.gates, at('gates', 'Identity') - 0.1], [CUT.tx, at('tx', 'Two') - 0.1], [CUT.safety, at('safety', 'Right') - 0.1]]
window.CAPS = caps
window.CUES = { ...CUT, sol: at('problem', 'SOL'), dollars: at('problem', 'dollars'), tokens: at('problem', 'tokens'), merchant: at('problem', 'merchant'), which: at('problem', 'Which'), how: at('problem', 'How'), will: at('problem', 'Will'), scanOk: at('flow', 'invoice') + 0.1, homeS: at('flow', 'reads'), rulesS: at('flow', 'asked'), planS: at('flow', 'only'), little: at('flow', 'little'), approveS: at('flow', 'sign'), paid: at('flow', 'receives') - 0.15, coingecko: at('gecko', 'CoinGecko'), engine: at('gecko', 'engine'), g1: at('gates', 'Identity'), g2: at('gates', 'Liquidity'), g3: at('gates', 'Freshness'), g4: at('gates', 'fairness'), liq: at('mango', 'liquidity') - 1.1, excluded: at('mango', 'leaves') + 0.2, why: at('mango', 'exactly') - 0.5, builds: at('mango', 'builds'), away: at('mango', 'Take') + 0.3, two: at('tx', 'Two'), swaps: at('tx', 'swaps'), payment: at('tx', 'payment'), signature: at('tx', 'signature'), rises: at('tx', 'rises'), decimal: at('tx', 'decimal'), inspect: at('safety', 'phone'), s1: at('safety', 'merchant'), s2: at('safety', 'amount'), s3: at('safety', 'Nothing'), byte: at('safety', 'byte'), stops: at('safety', 'stops'), sixty: at('proof', 'sixty'), seven: at('proof', 'seventy-seven'), never: at('proof', 'never'), nomi: at('close', 'Nomi') }

const gl = await createGL(document.getElementById('gl'), { ...window.CUES, scattered: at('problem', 'scattered'), trader: at('problem', 'trader') })
let capNow = null
window.seek = (t) => {
  tl.time(t, false)
  const c = caps.find((c) => t >= c.s - 0.04 && t <= c.e), txt = c && !noCap.has(c.id) && !mute.some(([a, b]) => c.s >= a - 0.05 && c.s < b) ? `<span>${c.txt}</span>` : ''
  if (txt !== capNow) { capEl.innerHTML = capNow = txt; capEl.className = c?.id === 'flow' ? 'L' : '' }
  gl(t)
  return true
}
await document.fonts.load('600 40px Inter'); await document.fonts.load('600 40px JB')
await Promise.all([...document.images].map((i) => i.decode().catch(() => {})))
window.seek(0)
window.READY = true
