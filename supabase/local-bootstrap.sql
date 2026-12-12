-- LOCAL / TEST ONLY: emulate the parts of Supabase the migrations reference (auth schema, auth.uid()).
-- Never run against a real Supabase project (it already provides these).
create schema if not exists auth;
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
end $$;
