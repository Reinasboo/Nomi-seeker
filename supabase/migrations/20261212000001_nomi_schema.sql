-- Nomi core schema (vision §11.2, build §13.1)
-- Token amounts are stored as NUMERIC(39,0) base units (u64/u128 safe); never floating point.
-- The API connects with a privileged role (bypasses RLS). RLS protects any direct client access:
-- every user-accessible table is owner-scoped via auth.uid(). Anonymous access is denied by default.

-- gen_random_uuid() is built into PostgreSQL 13+ (Supabase and PGlite).

-- ───────────────────────────── users & wallets ─────────────────────────────
create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  email text unique,
  primary_wallet text unique,
  created_at timestamptz not null default now(),
  account_status text not null default 'active' check (account_status in ('active', 'suspended', 'closed'))
);

create table if not exists merchants (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references users(id) on delete cascade,
  business_name text not null check (char_length(business_name) between 2 and 120),
  business_description text not null default '' check (char_length(business_description) <= 500),
  verified_status text not null default 'wallet_verified' check (verified_status in ('unverified', 'wallet_verified', 'business_verified', 'suspended')),
  webhook_url text,
  webhook_secret text,
  created_at timestamptz not null default now()
);

create table if not exists merchant_wallets (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references merchants(id) on delete cascade,
  wallet_address text not null,
  network text not null check (network in ('devnet', 'mainnet-beta')),
  settlement_mint text not null,
  verification_status text not null check (verification_status in ('verified', 'revoked')),
  verification_signature text not null,
  verified_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
-- Exactly one active (verified) settlement wallet per merchant and network.
create unique index if not exists merchant_wallets_one_active on merchant_wallets (merchant_id, network) where verification_status = 'verified';

create table if not exists customer_wallets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  wallet_address text not null,
  network text not null check (network in ('devnet', 'mainnet-beta')),
  connected_at timestamptz not null default now(),
  last_verified_at timestamptz not null default now(),
  unique (wallet_address, network)
);

-- ───────────────────────────── policies ─────────────────────────────
create table if not exists spending_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  profile_name text not null,
  preferred_strategy text not null check (preferred_strategy in ('STABLECOINS_FIRST', 'LOWEST_COST', 'PRESERVE_SELECTED', 'OPTIMIZE_WITHIN_RULES')),
  max_slippage_bps integer not null check (max_slippage_bps between 0 and 5000),
  max_price_impact_bps integer not null check (max_price_impact_bps between 0 and 5000),
  max_price_discrepancy_bps integer not null default 300 check (max_price_discrepancy_bps between 0 and 5000),
  sol_fee_reserve_lamports numeric(39, 0) not null default 10000000 check (sol_fee_reserve_lamports >= 0),
  max_network_fee_lamports numeric(39, 0) check (max_network_fee_lamports >= 0),
  prefer_fewer_conversions boolean not null default true,
  is_active boolean not null default true,
  version integer not null default 1 check (version >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists spending_profiles_one_active on spending_profiles (user_id) where is_active;

create table if not exists spending_rules (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references spending_profiles(id) on delete cascade,
  rule_key text not null,
  rule_type text not null check (rule_type in ('MIN_RESERVE', 'MAX_PERCENT_OF_HOLDING', 'NEVER_SPEND', 'ALLOW_ONLY', 'SPEND_FIRST', 'REQUIRE_CONFIRMATION', 'MIN_LIQUIDITY_USD', 'MAX_DATA_AGE_SECONDS')),
  asset_mint text,
  rule_value jsonb not null default '{}'::jsonb,
  priority integer not null default 0,
  is_enabled boolean not null default true,
  unique (profile_id, rule_key)
);

create table if not exists merchant_acceptance_rules (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references merchants(id) on delete cascade,
  accepted_mints text[] not null default '{}',
  settlement_mint text not null,
  minimum_liquidity numeric(30, 2) not null default 25000 check (minimum_liquidity >= 0),
  maximum_price_impact integer not null default 150 check (maximum_price_impact between 0 and 5000),
  maximum_slippage integer not null default 100 check (maximum_slippage between 0 and 5000),
  min_invoice_usd numeric(30, 2),
  max_invoice_usd numeric(30, 2),
  policy_version integer not null default 1 check (policy_version >= 1),
  is_current boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index if not exists merchant_acceptance_one_current on merchant_acceptance_rules (merchant_id) where is_current;

-- ───────────────────────────── invoices & payments ─────────────────────────────
create table if not exists invoices (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references merchants(id) on delete restrict,
  merchant_wallet_id uuid not null references merchant_wallets(id),
  invoice_reference text not null unique,
  invoice_version integer not null default 1,
  network text not null check (network in ('devnet', 'mainnet-beta')),
  amount numeric(30, 2) not null check (amount > 0),
  fiat_currency text not null check (fiat_currency in ('USD', 'EUR', 'GBP')),
  settlement_amount numeric(39, 0) not null check (settlement_amount > 0),
  settlement_mint text not null,
  settlement_decimals integer not null check (settlement_decimals between 0 and 18),
  exchange_rate numeric(30, 12) not null check (exchange_rate > 0),
  exchange_rate_source text not null,
  exchange_rate_timestamp timestamptz not null,
  description text not null default '' check (char_length(description) <= 280),
  merchant_reference text check (char_length(merchant_reference) <= 64),
  status text not null default 'OPEN' check (status in ('OPEN', 'PAID', 'EXPIRED', 'CANCELLED')),
  signature_envelope jsonb,
  expires_at timestamptz not null,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  check (expires_at > created_at)
);
create index if not exists invoices_merchant_created on invoices (merchant_id, created_at desc);
create index if not exists invoices_status_expires on invoices (status, expires_at);

create table if not exists payment_intents (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references invoices(id) on delete restrict,
  customer_user_id uuid not null references users(id),
  customer_wallet text not null,
  status text not null check (status in ('CREATED','AWAITING_WALLET','WALLET_CONNECTED','READING_BALANCES','GATHERING_MARKET_DATA','EVALUATING_POLICIES','GENERATING_QUOTES','BUILDING_PAYMENT_PLAN','VALIDATING_TRANSACTION','AWAITING_APPROVAL','SUBMITTED','CONFIRMING','SETTLED','QUOTE_EXPIRED','CANCELLED','REJECTED','FAILED','RECONCILIATION_REQUIRED')),
  spending_profile_version integer,
  merchant_policy_version integer,
  policy_snapshot jsonb,
  current_plan_id text,
  expected_settlement numeric(39, 0),
  actual_settlement numeric(39, 0),
  failure jsonb,
  row_version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- One active (non-terminal) intent per invoice and wallet; and at most one SETTLED intent per invoice.
create unique index if not exists payment_intents_one_active on payment_intents (invoice_id, customer_wallet)
  where status not in ('SETTLED', 'CANCELLED', 'REJECTED', 'FAILED', 'QUOTE_EXPIRED');
create unique index if not exists payment_intents_one_settled on payment_intents (invoice_id) where status = 'SETTLED';
create index if not exists payment_intents_reconcile on payment_intents (status, updated_at) where status in ('SUBMITTED', 'CONFIRMING', 'RECONCILIATION_REQUIRED');
create index if not exists payment_intents_customer on payment_intents (customer_user_id, created_at desc);

create table if not exists payment_quotes (
  id uuid primary key default gen_random_uuid(),
  payment_intent_id uuid not null references payment_intents(id) on delete cascade,
  plan_id text not null unique,
  quote_data jsonb not null,
  asset_contributions jsonb not null,
  decision_records jsonb not null,
  expected_output numeric(39, 0) not null,
  minimum_output numeric(39, 0) not null,
  estimated_fees numeric(39, 0) not null,
  price_impact integer not null,
  unsigned_transaction text,
  transaction_expectation jsonb,
  last_valid_block_height numeric(39, 0),
  quote_expiry timestamptz not null,
  market_data_timestamp timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists transactions (
  id uuid primary key default gen_random_uuid(),
  payment_intent_id uuid not null references payment_intents(id) on delete restrict,
  signature text not null unique,
  transaction_version text not null default '0',
  cluster text not null check (cluster in ('devnet', 'mainnet-beta')),
  status text not null check (status in ('SUBMITTED', 'CONFIRMED', 'FINALIZED', 'FAILED', 'NOT_FOUND', 'MISMATCH')),
  confirmation_status text,
  last_valid_block_height numeric(39, 0) not null,
  error_code text,
  error_detail jsonb,
  slot numeric(39, 0),
  created_at timestamptz not null default now(),
  confirmed_at timestamptz
);
create index if not exists transactions_intent on transactions (payment_intent_id);

create table if not exists payment_receipts (
  id uuid primary key default gen_random_uuid(),
  payment_intent_id uuid not null unique references payment_intents(id),
  transaction_id uuid not null unique references transactions(id),
  invoice_id uuid not null unique references invoices(id),
  merchant_id uuid not null references merchants(id),
  customer_wallet text not null,
  settlement_amount numeric(39, 0) not null,
  settlement_mint text not null,
  merchant_destination text not null,
  assets_used jsonb not null,
  receipt_reference text not null unique,
  slot numeric(39, 0) not null,
  verified_at timestamptz not null default now()
);
create index if not exists receipts_merchant on payment_receipts (merchant_id, verified_at desc);

create table if not exists market_data_snapshots (
  id uuid primary key default gen_random_uuid(),
  payment_intent_id uuid references payment_intents(id) on delete cascade,
  mint_address text not null,
  provider text not null,
  coingecko_id text,
  reference_price numeric(38, 18),
  liquidity numeric(30, 2),
  volume numeric(30, 2),
  market_timestamp timestamptz,
  fetched_at timestamptz not null,
  data_quality_status text not null check (data_quality_status in ('OK', 'PARTIAL', 'STALE', 'MISSING')),
  eligibility_status text,
  reason_codes text[] not null default '{}',
  policy_version integer,
  created_at timestamptz not null default now()
);
create index if not exists market_snapshots_intent on market_data_snapshots (payment_intent_id);

create table if not exists audit_events (
  id bigserial primary key,
  actor_id uuid,
  entity_type text not null,
  entity_id text not null,
  event_type text not null,
  event_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists audit_entity on audit_events (entity_type, entity_id, created_at);

-- ───────────────────────────── infrastructure ─────────────────────────────
create table if not exists idempotency_keys (
  user_id uuid not null,
  idem_key text not null,
  route text not null,
  request_hash text not null,
  response_status integer,
  response_body jsonb,
  created_at timestamptz not null default now(),
  primary key (user_id, route, idem_key)
);

create table if not exists auth_nonces (
  nonce text primary key,
  wallet_address text not null,
  purpose text not null check (purpose in ('login', 'merchant_wallet')),
  expires_at timestamptz not null,
  used_at timestamptz
);

create table if not exists notifications (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references merchants(id) on delete cascade,
  kind text not null,
  payload jsonb not null,
  delivered_at timestamptz,
  delivery_attempts integer not null default 0,
  created_at timestamptz not null default now(),
  unique (merchant_id, kind, payload)
);

-- ───────────────────────────── Row Level Security ─────────────────────────────
alter table users enable row level security;
alter table merchants enable row level security;
alter table merchant_wallets enable row level security;
alter table customer_wallets enable row level security;
alter table spending_profiles enable row level security;
alter table spending_rules enable row level security;
alter table merchant_acceptance_rules enable row level security;
alter table invoices enable row level security;
alter table payment_intents enable row level security;
alter table payment_quotes enable row level security;
alter table transactions enable row level security;
alter table payment_receipts enable row level security;
alter table market_data_snapshots enable row level security;
alter table audit_events enable row level security;
alter table idempotency_keys enable row level security;
alter table auth_nonces enable row level security;
alter table notifications enable row level security;

-- Ownership helpers. SECURITY DEFINER functions read the underlying tables without re-entering RLS, which
-- avoids policy recursion (invoices ↔ payment_intents). They expose only a boolean for the calling user.
create schema if not exists nomi_private;

create or replace function nomi_private.owns_merchant(m uuid) returns boolean
  language sql stable security definer set search_path = public as $$
  select exists (select 1 from merchants where id = m and user_id = auth.uid())
$$;

create or replace function nomi_private.owns_invoice_as_merchant(inv uuid) returns boolean
  language sql stable security definer set search_path = public as $$
  select exists (select 1 from invoices i join merchants mm on mm.id = i.merchant_id where i.id = inv and mm.user_id = auth.uid())
$$;

create or replace function nomi_private.paid_invoice(inv uuid) returns boolean
  language sql stable security definer set search_path = public as $$
  select exists (select 1 from payment_intents where invoice_id = inv and customer_user_id = auth.uid())
$$;

create or replace function nomi_private.owns_intent(p uuid) returns boolean
  language sql stable security definer set search_path = public as $$
  select exists (select 1 from payment_intents where id = p and customer_user_id = auth.uid())
$$;

create or replace function nomi_private.owns_intent_as_merchant(p uuid) returns boolean
  language sql stable security definer set search_path = public as $$
  select exists (select 1 from payment_intents pi join invoices i on i.id = pi.invoice_id join merchants mm on mm.id = i.merchant_id
                  where pi.id = p and mm.user_id = auth.uid())
$$;

create or replace function nomi_private.owns_profile(pr uuid) returns boolean
  language sql stable security definer set search_path = public as $$
  select exists (select 1 from spending_profiles where id = pr and user_id = auth.uid())
$$;

-- Owner-only read policies. Writes go through the API (service role); no client insert/update policies exist.
create policy users_self on users for select using (id = auth.uid());
create policy merchants_owner on merchants for select using (user_id = auth.uid());
create policy merchant_wallets_owner on merchant_wallets for select using (nomi_private.owns_merchant(merchant_id));
create policy customer_wallets_owner on customer_wallets for select using (user_id = auth.uid());
create policy profiles_owner on spending_profiles for select using (user_id = auth.uid());
create policy rules_owner on spending_rules for select using (nomi_private.owns_profile(profile_id));
create policy acceptance_owner on merchant_acceptance_rules for select using (nomi_private.owns_merchant(merchant_id));
create policy invoices_merchant on invoices for select using (nomi_private.owns_merchant(merchant_id));
create policy invoices_payer on invoices for select using (nomi_private.paid_invoice(id));
create policy intents_customer on payment_intents for select using (customer_user_id = auth.uid());
create policy intents_merchant on payment_intents for select using (nomi_private.owns_invoice_as_merchant(invoice_id));
create policy quotes_customer on payment_quotes for select using (nomi_private.owns_intent(payment_intent_id));
create policy tx_customer on transactions for select using (nomi_private.owns_intent(payment_intent_id));
create policy tx_merchant on transactions for select using (nomi_private.owns_intent_as_merchant(payment_intent_id));
create policy receipts_merchant on payment_receipts for select using (nomi_private.owns_merchant(merchant_id));
create policy receipts_customer on payment_receipts for select using (nomi_private.owns_intent(payment_intent_id));
create policy snapshots_customer on market_data_snapshots for select using (nomi_private.owns_intent(payment_intent_id));
create policy notifications_merchant on notifications for select using (nomi_private.owns_merchant(merchant_id));
revoke all on schema nomi_private from public;
grant usage on schema nomi_private to authenticated;
-- audit_events, idempotency_keys, auth_nonces: no client policies (service role only).
