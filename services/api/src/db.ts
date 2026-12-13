import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

/** Minimal SQL interface shared by the production (node-postgres → Supabase) and local/test (PGlite) adapters. */
export interface Db {
  query<T = any>(sql: string, params?: unknown[]): Promise<T[]>
  /** Run `fn` in a transaction; rolls back on throw. */
  tx<T>(fn: (db: Db) => Promise<T>): Promise<T>
  close(): Promise<void>
  readonly kind: 'pg' | 'pglite'
}

const migrationsDir = () => fileURLToPath(new URL('../../../supabase/migrations/', import.meta.url))
const bootstrapFile = () => fileURLToPath(new URL('../../../supabase/local-bootstrap.sql', import.meta.url))

export async function createPgliteDb(dataDir?: string): Promise<Db> {
  const { PGlite } = await import('@electric-sql/pglite')
  const pg = dataDir ? new PGlite(dataDir) : new PGlite()
  await pg.waitReady
  const wrap = (q: { query: (s: string, p?: unknown[]) => Promise<{ rows: unknown[] }> }, inTx: boolean): Db => ({
    kind: 'pglite',
    async query<T>(sql: string, params: unknown[] = []) {
      return (await q.query(sql, params.map(toParam))).rows as T[]
    },
    async tx<T>(fn: (db: Db) => Promise<T>) {
      if (inTx) return fn(wrap(q, true))
      return pg.transaction((t) => fn(wrap(t as any, true))) as Promise<T>
    },
    async close() {
      if (!inTx) await pg.close()
    },
  })
  return wrap(pg as any, false)
}

/** TLS is always verified. `ca` is the Supabase root certificate (its database certificates are privately issued). */
export async function createPgDb(connectionString: string, ca?: string): Promise<Db> {
  const { default: pg } = await import('pg')
  // NUMERIC → string (never JS number) to keep base-unit amounts exact.
  pg.types.setTypeParser(1700, (v: string) => v)
  pg.types.setTypeParser(20, (v: string) => v)
  const pool = new pg.Pool({ connectionString, max: Number(process.env.DATABASE_POOL_MAX ?? 10), idleTimeoutMillis: 10_000, ssl: /@(localhost|127\.0\.0\.1)[:/]/.test(connectionString) ? undefined : { ca: ca ?? undefined, rejectUnauthorized: true } })
  const make = (client: { query: (s: string, p?: unknown[]) => Promise<{ rows: unknown[] }> } | null): Db => ({
    kind: 'pg',
    async query<T>(sql: string, params: unknown[] = []) {
      const r = await (client ?? pool).query(sql, params.map(toParam))
      return r.rows as T[]
    },
    async tx<T>(fn: (db: Db) => Promise<T>) {
      if (client) return fn(make(client))
      const c = await pool.connect()
      try {
        await c.query('begin')
        const out = await fn(make(c))
        await c.query('commit')
        return out
      } catch (e) {
        await c.query('rollback')
        throw e
      } finally {
        c.release()
      }
    },
    async close() {
      if (!client) await pool.end()
    },
  })
  return make(null)
}

function toParam(v: unknown): unknown {
  if (typeof v === 'bigint') return v.toString()
  if (v !== null && typeof v === 'object' && !(v instanceof Date) && !Array.isArray(v)) return JSON.stringify(v)
  return v
}

/** Apply pending migrations (tracked in schema_migrations). PGlite additionally gets the local auth bootstrap. */
export async function migrate(db: Db): Promise<string[]> {
  if (db.kind === 'pglite') await execScript(db, readFileSync(bootstrapFile(), 'utf8'))
  await db.query('create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())')
  // RLS with no policies: invisible and immutable to Supabase anon/authenticated roles.
  await db.query('alter table schema_migrations enable row level security')
  const done = new Set((await db.query<{ name: string }>('select name from schema_migrations')).map((r) => r.name))
  const files = readdirSync(migrationsDir()).filter((f) => f.endsWith('.sql')).sort()
  const applied: string[] = []
  for (const f of files) {
    if (done.has(f)) continue
    await db.tx(async (t) => {
      await execScript(t, readFileSync(join(migrationsDir(), f), 'utf8'))
      await t.query('insert into schema_migrations (name) values ($1)', [f])
    })
    applied.push(f)
  }
  return applied
}

async function execScript(db: Db, sql: string) {
  // Split on semicolons that end a statement, respecting $$ blocks.
  const parts: string[] = []
  let buf = ''
  let inDollar = false
  for (const line of sql.split('\n')) {
    const trimmed = line.trim()
    if (trimmed.startsWith('--') && !inDollar) continue
    buf += line + '\n'
    const count = (line.match(/\$\$/g) ?? []).length
    if (count % 2 === 1) inDollar = !inDollar
    if (!inDollar && trimmed.endsWith(';')) {
      parts.push(buf)
      buf = ''
    }
  }
  if (buf.trim()) parts.push(buf)
  for (const p of parts) await db.query(p)
}
