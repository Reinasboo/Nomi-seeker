import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['packages/*/test/**/*.test.ts', 'services/*/test/**/*.test.ts', 'apps/mobile/test/**/*.test.ts'],
    exclude: ['**/*.live.test.ts', '**/node_modules/**'],
    testTimeout: 20_000,
    // The fs module cache intermittently served a stale vitest instance on Windows ("reading 'config'").
    fsModuleCache: false,
    pool: 'forks',
  },
})
