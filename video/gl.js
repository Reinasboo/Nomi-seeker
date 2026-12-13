// 3D layer: token coins, dust, data streams into an engine core, and the Nomi mark built from three tubes.
import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { CUT } from './timing.js'

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
const ease = (x) => { x = clamp(x); return x * x * x * (x * (x * 6 - 15) + 10) }
const out = (x) => 1 - Math.pow(1 - clamp(x), 4)
const back = (x) => { x = clamp(x); const c = 1.6; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2) }
const win = (t, a, b, f = 0.5) => Math.min(ease((t - a) / f), 1 - ease((t - (b - f)) / f))
let seed = 11
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)

export async function createGL(canvas, W) {
  const R = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true })
  R.setSize(1920, 1080, false); R.toneMapping = THREE.NeutralToneMapping; R.toneMappingExposure = 1.0
  const S = new THREE.Scene(); S.background = new THREE.Color('#07090c'); S.fog = new THREE.FogExp2('#07090c', 0.028)
  S.environment = new THREE.PMREMGenerator(R).fromScene(new RoomEnvironment(), 0.04).texture; S.environmentIntensity = 0.45
  const cam = new THREE.PerspectiveCamera(38, 16 / 9, 0.1, 200)
  const key = new THREE.DirectionalLight('#dffbef', 2.2); key.position.set(4, 6, 8); S.add(key)
  const rim = new THREE.PointLight('#2E9E78', 120, 60); rim.position.set(-14, 5, -9); S.add(rim)
  const comp = new EffectComposer(R, new THREE.WebGLRenderTarget(1920, 1080, { type: THREE.HalfFloatType, samples: 4 })); comp.setSize(1920, 1080); comp.addPass(new RenderPass(S, cam))
  const bloom = new UnrealBloomPass(new THREE.Vector2(1920, 1080), 0.3, 0.55, 0.8); comp.addPass(bloom); comp.addPass(new OutputPass())

  // ambient glow card
  const gcv = document.createElement('canvas'); gcv.width = gcv.height = 256; const g = gcv.getContext('2d')
  const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,.28)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 256, 256)
  const glowT = new THREE.CanvasTexture(gcv)
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowT, color: '#14463b', transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending })); halo.scale.set(34, 24, 1); halo.position.set(0, 0, -14); S.add(halo)

  // dust
  const N = 900, dp = new Float32Array(N * 3); for (let i = 0; i < N; i++) { dp[i * 3] = (rnd() - 0.5) * 40; dp[i * 3 + 1] = (rnd() - 0.5) * 24; dp[i * 3 + 2] = (rnd() - 0.5) * 26 }
  const dust = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(dp, 3)), new THREE.PointsMaterial({ map: glowT, size: 0.075, color: '#9fd9c3', transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending })); S.add(dust)

  // coins
  const loadImg = (n) => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.src = `assets/${n}.img` })
  const coins = {}
  for (const n of ['SOL', 'USDC', 'JUP', 'MNGO', 'BONK', 'RAY', 'WIF']) {
    const im = await loadImg(n), cv = document.createElement('canvas'); cv.width = cv.height = 512; const x = cv.getContext('2d')
    x.fillStyle = n === 'SOL' ? '#000' : '#10161b'; x.fillRect(0, 0, 512, 512); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, 512, 512)
    const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 16
    const grp = new THREE.Group()
    const edge = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.2, 96, 1, true), new THREE.MeshStandardMaterial({ color: '#b9c7c2', metalness: 1, roughness: 0.28 })); edge.rotation.x = Math.PI / 2
    const ring = (z) => { const m = new THREE.Mesh(new THREE.TorusGeometry(0.965, 0.045, 20, 96), new THREE.MeshStandardMaterial({ color: '#dfe9e5', metalness: 1, roughness: 0.2 })); m.position.z = z; return m }
    const face = (z, ry) => { const m = new THREE.Mesh(new THREE.CircleGeometry(0.95, 96), new THREE.MeshStandardMaterial({ map: tx, metalness: 0.15, roughness: 0.42, emissive: '#ffffff', emissiveMap: tx, emissiveIntensity: 0.16 })); m.position.z = z; m.rotation.y = ry; return m }
    grp.add(edge, ring(0.1), ring(-0.1), face(0.101, 0), face(-0.101, Math.PI)); S.add(grp); coins[n] = grp
  }

  // mark: three arches (tubes) that fuse into one leg
  const mark = new THREE.Group(); S.add(mark)
  const arch = (r) => { const c = new THREE.CurvePath(); c.add(new THREE.LineCurve3(new THREE.Vector3(-r, -2.9, 0), new THREE.Vector3(-r, 0, 0))); const p = []; for (let i = 0; i <= 40; i++) { const a = Math.PI - (i / 40) * Math.PI; p.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, 0)) } c.add(new THREE.CatmullRomCurve3(p)); c.add(new THREE.LineCurve3(new THREE.Vector3(r, 0, 0), new THREE.Vector3(r, -2.9, 0))); return c }
  const ribs = [[1.5, '#2E9E78'], [1.1, '#7FE0B8'], [0.7, '#D5F6E8']].map(([r, col]) => {
    const geo = new THREE.TubeGeometry(arch(r), 260, 0.155, 20, false)
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.22, metalness: 0.1, roughness: 0.4 })); m.userData.n = geo.index.count; mark.add(m)
    const tip = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowT, color: col, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); tip.scale.setScalar(0.9); mark.add(tip); m.userData.tip = tip; m.userData.curve = arch(r); return m })
  const fcv = document.createElement('canvas'); fcv.width = 4; fcv.height = 256; const fg = fcv.getContext('2d'), fl = fg.createLinearGradient(0, 0, 0, 256); fl.addColorStop(0, '#000'); fl.addColorStop(0.36, '#fff'); fl.addColorStop(1, '#fff'); fg.fillStyle = fl; fg.fillRect(0, 0, 4, 256); const fadeT = new THREE.CanvasTexture(fcv)
  const leg = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.9, 0.32), new THREE.MeshStandardMaterial({ color: '#7FE0B8', emissive: '#7FE0B8', emissiveIntensity: 0.22, roughness: 0.4, transparent: true, alphaMap: fadeT })); leg.geometry.translate(0, 1.45, 0); mark.add(leg); leg.position.set(1.1, -2.9, 0)
  const drawMark = (p, fuse) => { ribs.forEach((m, i) => { const q = clamp(p * 1.18 - i * 0.09); m.geometry.setDrawRange(0, Math.floor((m.userData.n / 120) * ease(q)) * 120); const pt = m.userData.curve.getPoint(clamp(ease(q), 0, 0.999)); m.userData.tip.position.copy(pt); m.userData.tip.material.opacity = q > 0 && q < 1 ? clamp((1 - q) * 4) : 0 }); leg.visible = fuse > 0.001; leg.scale.y = Math.max(0.001, out(fuse)) }

  // data streams → core
  const core = new THREE.Group(); S.add(core)
  const ico = new THREE.Mesh(new THREE.IcosahedronGeometry(1.25, 1), new THREE.MeshBasicMaterial({ color: '#7FE0B8', wireframe: true, transparent: true, opacity: 0.55 }))
  const inner = new THREE.Mesh(new THREE.IcosahedronGeometry(0.72, 4), new THREE.MeshStandardMaterial({ color: '#8DC647', emissive: '#8DC647', emissiveIntensity: 0.75, roughness: 0.3 }))
  const cg = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowT, color: '#4f8f3a', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); cg.scale.setScalar(6); core.add(ico, inner, cg)
  const M = 1500, sp = new Float32Array(M * 3), sd = []; for (let i = 0; i < M; i++) { const l = i % 5; sd.push({ l, o: rnd(), j: [(rnd() - 0.5) * 0.34, (rnd() - 0.5) * 0.34, (rnd() - 0.5) * 0.34], v: 0.16 + rnd() * 0.07 }) }
  const streams = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(sp, 3)), new THREE.PointsMaterial({ map: glowT, size: 0.13, color: '#a9ec8f', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); S.add(streams); streams.frustumCulled = false
  const curves = [-3.4, -1.7, 0, 1.7, 3.4].map((y) => new THREE.CubicBezierCurve3(new THREE.Vector3(-15, y * 1.25, -2), new THREE.Vector3(-8, y * 1.3, 0), new THREE.Vector3(-4.2, y * 0.35, 0), new THREE.Vector3(0, 0, 0)))

  const put = (n, x, y, z, s, rx, ry) => { const c = coins[n]; c.visible = s > 0.002; c.position.set(x, y, z); c.scale.setScalar(Math.max(s, 0.001)); c.rotation.set(rx, ry, 0) }
  const names = Object.keys(coins)
  const open = { SOL: [-4.6, 3.0, 0.4, 1.15], USDC: [4.4, 3.0, 0, 1.1], JUP: [-3.3, -3.1, 0.6, 0.95], MNGO: [3.6, -3.1, 0.4, 0.9], BONK: [-8.6, -2.6, -3, 0.95], RAY: [8.7, -2.4, -3, 0.95], WIF: [0, 4.6, -4, 0.95] }
  const home = { SOL: [-5.6, 1.9, 0, 1.25], USDC: [5.4, 1.6, -1, 1.15], JUP: [-4.5, -2.2, 1, 0.95], MNGO: [4.7, -2.3, 0.6, 0.9], BONK: [-9, -0.3, -5, 1], RAY: [8.8, -0.5, -5, 1], WIF: [0.8, 4.3, -6, 1] }

  return (t) => {
    const { hook, problem, reveal, flow, gecko, gates, mango, tx, safety, proof, close, end } = CUT
    halo.material.color.set(t >= gecko && t < tx ? '#1f3d17' : '#14463b'); halo.material.opacity = 0.8
    dust.rotation.y = t * 0.012; dust.position.y = Math.sin(t * 0.12) * 0.4; dust.material.opacity = 0.42
    cam.position.set(Math.sin(t * 0.11) * 0.5, Math.cos(t * 0.09) * 0.28, 15); cam.lookAt(0, 0, 0)
    mark.visible = core.visible = streams.visible = false; names.forEach((n) => (coins[n].visible = false)); bloom.strength = 0.22

    if (t < reveal) {
      // coins drift in; "scattered" pushes them apart; then they collapse to a point before the reveal
      const sc = out((t - W.scattered) / 1.1), collapse = ease((t - (reveal - 1.15)) / 1.1), hits = { SOL: W.sol, USDC: W.dollars, JUP: W.tokens, MNGO: W.tokens + 0.18 }
      const stress = ease((t - W.trader) / 2) * (1 - collapse)
      names.forEach((n, i) => {
        const far = !hits[n], H = home[n], O = open[n], mix = (a) => O[a] + (H[a] - O[a]) * sc, inn = back((t - 0.15 - i * 0.12) / 1.5), k = (far ? 1 + sc * 1.6 : 1) * (1 - collapse), dim = ease((t - W.trader + 0.6) / 0.8)
        const x = mix(0) * (1 + dim * 1.3), y = mix(1) * (1 + dim * 1.5), z = mix(2) - dim * 9, s = mix(3)
        const pop = hits[n] ? Math.exp(-Math.pow((t - hits[n]) * 3.2, 2)) * 0.2 : 0
        const jx = Math.sin(t * 17 + i * 9) * 0.035 * stress, jy = Math.cos(t * 19 + i * 5) * 0.035 * stress
        put(n, x * k + jx, (y + Math.sin(t * 0.7 + i * 1.7) * 0.22) * k + jy, z + (1 - inn) * -10, s * clamp(inn, 0, 1.1) * (1 + pop) * (1 - collapse * 0.96), Math.sin(t * 0.5 + i) * 0.22, Math.sin(t * 0.42 + i * 2) * 0.55 + collapse * 9)
      })
      bloom.strength = 0.2 + collapse * 0.4
    } else if (t < flow) {
      const u = t - reveal; mark.visible = true; drawMark((u - 0.02) / 1.5, (u - 1.15) / 0.5)
      const settle = ease((u - 1.55) / 0.85); mark.scale.setScalar(1.12 - settle * 0.36); mark.position.set(-settle * 4.1, 0.75 + settle * 0.15, 0); mark.rotation.y = (1 - out(u / 3.4)) * -1.1 + Math.sin(t * 0.8) * 0.06
      cam.position.z = 15 - out(u / 5) * 1.2; bloom.strength = 0.22 + Math.exp(-Math.pow((u - 1.35) * 3, 2)) * 0.4
    } else if (t >= gecko && t < gates) {
      const on = ease((t - W.engine + 0.25) / 1.0); core.visible = streams.visible = true
      core.position.set(0, 0.35, 0); core.scale.setScalar(0.001 + back((t - W.coingecko) / 0.9) * (0.9 + on * 0.42)); ico.rotation.set(t * 0.4, t * 0.55, 0); inner.rotation.y = -t * 0.4
      flowStreams(t, 0.25 + on * 0.75, 0, 0.35); bloom.strength = 0.26 + on * 0.16
    } else if (t >= gates && t < mango) { dust.material.opacity = 0.3 }
    else if (t >= mango && t < tx) {
      const cut = ease((t - W.away) / 0.7); streams.visible = cut < 0.99; flowStreams(t, 0.35 * (1 - cut), 0, -8.5); dust.material.opacity = 0.35 * (1 - cut * 0.7); halo.material.opacity = 0.8 * (1 - cut * 0.85)
    } else if (t >= close) {
      const u = t - close; mark.visible = true; drawMark(u / 2.0, (u - 1.7) / 0.5); mark.scale.setScalar(0.74); mark.position.set(0, 2.5, 0); mark.rotation.y = Math.sin(t * 0.7) * 0.2 + (1 - out(u / 2.6)) * 1.2
      bloom.strength = 0.22 + Math.exp(-Math.pow((u - 2.0) * 2.4, 2)) * 0.35
      ;['SOL', 'USDC', 'JUP', 'RAY', 'BONK', 'WIF', 'MNGO'].forEach((n, i) => { const a = (i / 7) * Math.PI * 2 + t * 0.12, q = back((u - 0.3 - i * 0.09) / 1.5); const cx = Math.cos(a) * 12; put(n, cx, Math.sin(a) * 2.6, Math.sin(a) * 5 - 8, 0.95 * clamp(q, 0, 1.1) * ease((Math.abs(cx) - 9.2) / 1.8), 0.1, t * 0.5 + i) })
    }
    function flowStreams(t, amount, cx, cy) { const p = new THREE.Vector3(); for (let i = 0; i < M; i++) { const d = sd[i], u = (d.o + t * d.v) % 1; if (i / M > amount) { sp[i * 3 + 1] = 999; continue } curves[d.l].getPoint(u, p); const f = 1 - u * 0.75; const s = i % 2 ? 1 : -1; sp[i * 3] = (p.x + d.j[0] * f) * s + cx; sp[i * 3 + 1] = p.y + d.j[1] * f + cy; sp[i * 3 + 2] = p.z + d.j[2] * f } streams.geometry.attributes.position.needsUpdate = true }
    comp.render()
  }
}
