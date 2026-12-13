// Windows: started from a lowercase drive ("c:\\..."), Vitest loads itself under two different module URLs and every suite
// fails with "Cannot read properties of undefined (reading 'config')". Running from the canonical path avoids it.
import { spawnSync } from 'node:child_process'
import { realpathSync } from 'node:fs'

const cwd = realpathSync.native(process.cwd()).replace(/^[a-z]:/, (d) => d.toUpperCase())
const r = spawnSync(process.execPath, ['node_modules/vitest/vitest.mjs', 'run', ...process.argv.slice(2)], { cwd, stdio: 'inherit' })
process.exit(r.status ?? 1)
