-- Least-privilege login role for the Go API, used instead of `postgres`.
-- Run once in the Supabase SQL Editor after replacing the password placeholder.
-- Never commit a real password: this file keeps the placeholder.
--
-- The API enforces the share rules itself, so the role bypasses RLS; the grants
-- below are what limit it to the two tables it uses.

create role ustat_api with login bypassrls password 'REPLACE_WITH_A_LONG_RANDOM_PASSWORD';

-- Stop a runaway query instead of letting it hold a pooler connection.
alter role ustat_api set statement_timeout = '10s';

grant usage on schema public to ustat_api;

-- Viewing a share is an UPDATE ... RETURNING, which also needs SELECT.
grant select, insert, update on public.shared_payloads to ustat_api;
grant select, update on public.showcase_games to ustat_api;
