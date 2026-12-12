import { serve } from '@hono/node-server'
import { createApp } from './app'
import { bootstrap } from './bootstrap'
import { startWorker } from './worker'

const ctx = await bootstrap()
const app = createApp(ctx)
const stop = startWorker(ctx)
const server = serve({ fetch: app.fetch, port: ctx.env.PORT }, (info) => {
  console.log(`[nomi-api] listening on :${info.port} (cluster=${ctx.env.SOLANA_CLUSTER}, market=${ctx.market.name}, swaps=${ctx.quotes.name}, db=${ctx.db.kind})`)
})

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, async () => {
    stop()
    server.close()
    await ctx.db.close()
    process.exit(0)
  })
}
