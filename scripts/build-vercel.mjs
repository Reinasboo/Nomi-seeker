// Bundles the API into Vercel's Build Output format. Deploy with: npm run deploy:api
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { build } from 'esbuild'
const out = '.vercel/output', fn = out + '/functions/api.func'
rmSync(out, { recursive: true, force: true }); mkdirSync(fn, { recursive: true }); cpSync('services/api/public', out + '/static', { recursive: true })
await build({ entryPoints: ['services/api/src/vercel.ts'], outfile: fn + '/index.mjs', bundle: true, platform: 'node', target: 'node22', format: 'esm', external: ['pg-native', '@electric-sql/pglite'], banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" }, logLevel: 'warning' })
writeFileSync(fn + '/package.json', '{"type":"module"}')
writeFileSync(fn + '/.vc-config.json', JSON.stringify({ runtime: 'nodejs22.x', handler: 'index.mjs', launcherType: 'Nodejs', shouldAddHelpers: false, maxDuration: 60, regions: ['fra1'] }))
writeFileSync(out + '/config.json', JSON.stringify({ version: 3, routes: [{ handle: 'filesystem' }, { src: '/privacy', dest: '/privacy.html' }, { src: '/(.*)', dest: '/api' }] }))
