import { defineConfig } from 'vitest/config'

/** Live integration tests: hit real CoinGecko / GeckoTerminal / Jupiter / Solana RPC endpoints. */
export default defineConfig({
  test: {
    include: ['packages/*/test/**/*.live.test.ts', 'services/*/test/**/*.live.test.ts'],
    testTimeout: 60_000,
    fsModuleCache: false,
    pool: 'forks',
    fileParallelism: false,
  },
})
