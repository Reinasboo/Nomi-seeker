// node render.mjs still 12.5 30 ...            stills in out/
// node render.mjs video <from> <to> <file>     deterministic frame-by-frame render piped to ffmpeg
import { spawn } from 'node:child_process'
import { createReadStream, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join } from 'node:path'
import puppeteer from 'puppeteer-core'

const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png', '.img': 'image/png' }
const srv = createServer((q, r) => { const f = join(process.cwd(), decodeURIComponent(q.url.split('?')[0])); if (!existsSync(f)) { r.writeHead(404); return r.end() } r.writeHead(200, { 'content-type': types[extname(f)] ?? 'application/octet-stream' }); createReadStream(f).pipe(r) }).listen(0, '127.0.0.1')
await new Promise((r) => srv.once('listening', r))
const FPS = 30, [mode, ...a] = process.argv.slice(2)
mkdirSync('out', { recursive: true })
const b = await puppeteer.launch({ executablePath: process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, protocolTimeout: 300000, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars', '--force-color-profile=srgb', '--window-size=1920,1080'], defaultViewport: { width: 1920, height: 1080 } })
const p = await b.newPage()
p.on('pageerror', (e) => console.log('PAGEERR', e.message, e.stack?.split('\n')[1]))
p.on('console', (m) => ['error', 'warn'].includes(m.type()) && console.log(m.type(), m.text().slice(0, 300)))
await p.goto(`http://127.0.0.1:${srv.address().port}/index.html`)
await p.waitForFunction('window.READY', { timeout: 90000 })
writeFileSync('out/cues.json', JSON.stringify(await p.evaluate('({cues:CUES,caps:CAPS})'), null, 1))
const c = await p.createCDPSession()
const shot = async (t) => { await p.evaluate((t) => window.seek(t), t); return Buffer.from((await c.send('Page.captureScreenshot', { format: 'jpeg', quality: 96 })).data, 'base64') }
if (mode === 'still') for (const t of a) writeFileSync(`out/s${t}.jpg`, await shot(+t))
else {
  const [from, to, file] = a, n0 = Math.round(+from * FPS), n1 = Math.round(+to * FPS), st = Date.now()
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-', '-vf', 'scale=in_range=pc:out_range=tv:out_color_matrix=bt709', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '14', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', file], { stdio: ['pipe', 'inherit', 'inherit'] })
  for (let n = n0; n < n1; n++) { if (!ff.stdin.write(await shot(n / FPS))) await new Promise((r) => ff.stdin.once('drain', r)); if ((n - n0) % 150 === 149) console.log(file, n - n0 + 1, '/', n1 - n0, ((Date.now() - st) / (n - n0 + 1)).toFixed(0) + 'ms/f') }
  ff.stdin.end(); await new Promise((r) => ff.on('close', r))
}
await b.close(); srv.close()
