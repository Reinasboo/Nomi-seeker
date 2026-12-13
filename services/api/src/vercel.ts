import { getRequestListener } from '@hono/node-server'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { createApp } from './app'
import { bootstrap } from './bootstrap'

/** Vercel entry point. Context is created once per warm instance; a failed cold start is retried on the next request. */
let listener: Promise<ReturnType<typeof getRequestListener>> | null = null
export default async function handler(req: IncomingMessage, res: ServerResponse) {
  listener ??= bootstrap().then((ctx) => getRequestListener(createApp(ctx).fetch))
  try {
    await (await listener)(req, res)
  } catch (e) {
    listener = null
    console.error('[vercel] startup failed', (e as Error).message)
    if (!res.headersSent) res.writeHead(503, { 'content-type': 'application/json' }).end(JSON.stringify({ error: { code: 'INTERNAL', message: 'Service starting, please retry' } }))
  }
}
