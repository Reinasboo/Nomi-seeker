// Vitest 5 on Windows intermittently reuses a stale module instance after source edits
// ("Cannot read properties of undefined (reading 'config')"). Clearing its caches before each run fixes it.
import { rmSync } from 'node:fs'
for (const d of ['node_modules/.vite', 'node_modules/.vite-temp', 'node_modules/.vitest-cache']) rmSync(d, { recursive: true, force: true })
