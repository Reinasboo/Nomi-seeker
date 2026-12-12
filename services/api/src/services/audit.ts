import type { Db } from '../db'

/** Append-only audit log. Never put secrets or signed transaction bytes in event_data. */
export async function audit(db: Db, actorId: string | null, entityType: string, entityId: string, eventType: string, data: Record<string, unknown> = {}) {
  await db.query('insert into audit_events (actor_id, entity_type, entity_id, event_type, event_data) values ($1, $2, $3, $4, $5)', [
    actorId,
    entityType,
    entityId,
    eventType,
    JSON.parse(JSON.stringify(data, (_k, v) => (typeof v === 'bigint' ? v.toString() : v))),
  ])
}
