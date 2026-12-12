import type { SpendingProfile, SpendingRule } from '@nomi/shared'
import { NomiError } from '@nomi/shared'
import { defaultSpendingProfile, validateSpendingProfile } from '@nomi/spend-engine'
import type { Db } from '../db'
import { audit } from './audit'

interface ProfileRow {
  id: string
  profile_name: string
  preferred_strategy: SpendingProfile['strategy']
  max_slippage_bps: number
  max_price_impact_bps: number
  max_price_discrepancy_bps: number
  sol_fee_reserve_lamports: string
  max_network_fee_lamports: string | null
  prefer_fewer_conversions: boolean
  is_active: boolean
  version: number
  updated_at: string | Date
}

async function rowToProfile(db: Db, r: ProfileRow): Promise<SpendingProfile & { isActive: boolean }> {
  const rules = await db.query<{ rule_value: SpendingRule | string; is_enabled: boolean }>('select rule_value, is_enabled from spending_rules where profile_id = $1 order by priority, rule_key', [r.id])
  return {
    id: r.id,
    version: r.version,
    name: r.profile_name,
    strategy: r.preferred_strategy,
    maxSlippageBps: r.max_slippage_bps,
    maxPriceImpactBps: r.max_price_impact_bps,
    maxPriceDiscrepancyBps: r.max_price_discrepancy_bps,
    solFeeReserveLamports: String(r.sol_fee_reserve_lamports),
    maxNetworkFeeLamports: r.max_network_fee_lamports === null ? null : String(r.max_network_fee_lamports),
    preferFewerConversions: r.prefer_fewer_conversions,
    rules: rules.map((x) => ({ ...(typeof x.rule_value === 'string' ? JSON.parse(x.rule_value) : x.rule_value), enabled: x.is_enabled })),
    updatedAt: new Date(r.updated_at).toISOString(),
    isActive: r.is_active,
  }
}

export async function listProfiles(db: Db, userId: string) {
  const rows = await db.query<ProfileRow>('select * from spending_profiles where user_id = $1 order by created_at', [userId])
  return Promise.all(rows.map((r) => rowToProfile(db, r)))
}

/** The active profile, creating the conservative default on first use. */
export async function getActiveProfile(db: Db, userId: string): Promise<SpendingProfile> {
  const rows = await db.query<ProfileRow>('select * from spending_profiles where user_id = $1 and is_active', [userId])
  if (rows[0]) return rowToProfile(db, rows[0])
  const created = await createProfile(db, userId, defaultSpendingProfile(), true)
  return created
}

export type ProfileInput = Omit<SpendingProfile, 'id' | 'version' | 'updatedAt'>

export async function createProfile(db: Db, userId: string, p: ProfileInput, makeActive: boolean): Promise<SpendingProfile> {
  const issues = validateSpendingProfile({ ...p, id: 'new', version: 1, updatedAt: new Date().toISOString() })
  if (issues.length) throw new NomiError('VALIDATION', 'Invalid spending profile', issues)
  return db.tx(async (t) => {
    if (makeActive) await t.query('update spending_profiles set is_active = false where user_id = $1 and is_active', [userId])
    const [row] = await t.query<ProfileRow>(
      `insert into spending_profiles (user_id, profile_name, preferred_strategy, max_slippage_bps, max_price_impact_bps, max_price_discrepancy_bps,
         sol_fee_reserve_lamports, max_network_fee_lamports, prefer_fewer_conversions, is_active)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning *`,
      [userId, p.name, p.strategy, p.maxSlippageBps, p.maxPriceImpactBps, p.maxPriceDiscrepancyBps, p.solFeeReserveLamports, p.maxNetworkFeeLamports, p.preferFewerConversions, makeActive],
    )
    await writeRules(t, row!.id, p.rules)
    await audit(t, userId, 'spending_profile', row!.id, 'created', { version: 1 })
    return rowToProfile(t, row!)
  })
}

/** Every update bumps the version; plans built under an older version cannot be submitted (build §7.4). */
export async function updateProfile(db: Db, userId: string, id: string, patch: Partial<ProfileInput> & { isActive?: boolean }): Promise<SpendingProfile> {
  return db.tx(async (t) => {
    const [cur] = await t.query<ProfileRow>('select * from spending_profiles where id = $1 and user_id = $2 for update', [id, userId])
    if (!cur) throw new NomiError('NOT_FOUND', 'Spending profile not found')
    const existing = await rowToProfile(t, cur)
    const next = { ...existing, ...patch }
    const issues = validateSpendingProfile(next)
    if (issues.length) throw new NomiError('VALIDATION', 'Invalid spending profile', issues)
    if (patch.isActive) await t.query('update spending_profiles set is_active = false where user_id = $1 and is_active and id <> $2', [userId, id])
    const [row] = await t.query<ProfileRow>(
      `update spending_profiles set profile_name=$3, preferred_strategy=$4, max_slippage_bps=$5, max_price_impact_bps=$6, max_price_discrepancy_bps=$7,
         sol_fee_reserve_lamports=$8, max_network_fee_lamports=$9, prefer_fewer_conversions=$10, is_active=$11, version = version + 1, updated_at = now()
       where id=$1 and user_id=$2 returning *`,
      [id, userId, next.name, next.strategy, next.maxSlippageBps, next.maxPriceImpactBps, next.maxPriceDiscrepancyBps, next.solFeeReserveLamports, next.maxNetworkFeeLamports, next.preferFewerConversions, patch.isActive ?? existing.isActive],
    )
    if (patch.rules) await writeRules(t, id, patch.rules)
    await audit(t, userId, 'spending_profile', id, 'updated', { version: row!.version })
    return rowToProfile(t, row!)
  })
}

export async function deleteProfile(db: Db, userId: string, id: string) {
  const r = await db.query('delete from spending_profiles where id = $1 and user_id = $2 returning id', [id, userId])
  if (!r.length) throw new NomiError('NOT_FOUND', 'Spending profile not found')
  await audit(db, userId, 'spending_profile', id, 'deleted')
}

async function writeRules(db: Db, profileId: string, rules: SpendingRule[]) {
  await db.query('delete from spending_rules where profile_id = $1', [profileId])
  let i = 0
  for (const r of rules) {
    const mint = 'mint' in r ? r.mint : null
    await db.query('insert into spending_rules (profile_id, rule_key, rule_type, asset_mint, rule_value, priority, is_enabled) values ($1,$2,$3,$4,$5,$6,$7)', [
      profileId,
      r.id,
      r.type,
      mint,
      r,
      i++,
      r.enabled,
    ])
  }
}
