-- Shared rate limiting for serverless instances (in-memory buckets are per process).
create table if not exists rate_limits (
  bucket text primary key,
  window_start timestamptz not null default now(),
  hits integer not null default 1
);
alter table rate_limits enable row level security;
create index if not exists rate_limits_window on rate_limits (window_start);
