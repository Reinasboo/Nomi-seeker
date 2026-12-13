import { createHmac } from 'node:crypto'
import type { AppContext } from './context'
import { assertPublicHttpsUrl } from './net-guard'
import { expireInvoices } from './services/invoices'
import { reconcileAll } from './services/payments'

/**
 * Background loop: reconciles in-flight payments from chain state, expires invoices and delivers merchant
 * webhooks (only for verified settlements, HMAC-signed). Controlled polling; never resubmits transactions.
 */
/** One pass of background work. Safe to run concurrently: state changes are guarded by row versions. */
export async function runBackgroundWork(ctx: AppContext) {
  const r = await reconcileAll(ctx)
  const expired = await expireInvoices(ctx.db)
  await ctx.db.query("delete from auth_nonces where expires_at < now() - interval '1 hour'")
  await ctx.db.query("delete from idempotency_keys where created_at < now() - interval '24 hours'")
  await ctx.db.query("delete from rate_limits where window_start < now() - interval '1 hour'")
  await deliverWebhooks(ctx)
  return { ...r, expired }
}

export function startWorker(ctx: AppContext): () => void {
  let running = false
  const tick = async () => {
    if (running) return
    running = true
    try {
      const r = await runBackgroundWork(ctx)
      if (r.changed) console.log(`[worker] reconciled ${r.changed}/${r.checked} payments`)
    } catch (e) {
      console.error('[worker]', (e as Error).message)
    } finally {
      running = false
    }
  }
  const h = setInterval(tick, ctx.env.RECONCILE_INTERVAL_MS)
  return () => clearInterval(h)
}

export async function deliverWebhooks(ctx: AppContext, fetchImpl: typeof fetch = fetch) {
  const pending = await ctx.db.query(
    `select n.id, n.kind, n.payload, n.created_at, m.webhook_url, m.webhook_secret from notifications n join merchants m on m.id = n.merchant_id
      where n.delivered_at is null and n.delivery_attempts < 8 and m.webhook_url is not null order by n.created_at limit 20`,
  )
  for (const n of pending) {
    const body = JSON.stringify({ id: n.id, kind: n.kind, payload: typeof n.payload === 'string' ? JSON.parse(n.payload) : n.payload, createdAt: n.created_at })
    const ts = Math.floor(Date.now() / 1000).toString()
    const sig = createHmac('sha256', n.webhook_secret).update(`${ts}.${body}`).digest('hex')
    try {
      await assertPublicHttpsUrl(n.webhook_url)
      const r = await fetchImpl(n.webhook_url, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/json', 'x-nomi-timestamp': ts, 'x-nomi-signature': `v1=${sig}`, 'x-nomi-event-id': n.id }, body, signal: AbortSignal.timeout(5_000) })
      if (r.ok) await ctx.db.query('update notifications set delivered_at = now(), delivery_attempts = delivery_attempts + 1 where id = $1', [n.id])
      else await ctx.db.query('update notifications set delivery_attempts = delivery_attempts + 1 where id = $1', [n.id])
    } catch {
      await ctx.db.query('update notifications set delivery_attempts = delivery_attempts + 1 where id = $1', [n.id])
    }
  }
}

// Standalone mode: `npm run reconcile -w @nomi/api`
if (process.argv[1] && /worker\.ts$/.test(process.argv[1])) {
  const { bootstrap } = await import('./bootstrap')
  const ctx = await bootstrap()
  startWorker(ctx)
  console.log('[worker] running')
}
