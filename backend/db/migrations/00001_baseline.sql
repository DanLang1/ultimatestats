-- Baseline: the hosted Supabase schema as of December 2026, before migrations owned it. Production
-- already had all of this, so it was recorded as applied there without running.
--
-- The anon policies and `increment_*` functions serve app versions that still call Supabase directly;
-- drop them in a later migration once anon access is revoked.

-- +goose Up
create table shared_payloads (
  id text primary key,
  type text not null
    check (type in ('game', 'team', 'games', 'advanced-game', 'advanced-games')),
  payload jsonb not null
    constraint payload_size_limit check (pg_column_size(payload) < 4194304),
  created_at timestamptz default now(),
  expires_at timestamptz default (now() + interval '30 days'),
  view_count integer not null default 0,
  comments text
);

create index idx_shared_payloads_expires_at on shared_payloads (expires_at);

-- Curated example games, published by hand by setting `is_published`.
create table showcase_games (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  tags text[] not null default '{}',
  payload jsonb not null
    constraint showcase_games_payload_check
      check ((payload ->> 'type') in ('game', 'advanced-game')),
  created_at timestamptz not null default now(),
  is_published boolean not null default false,
  import_count integer not null default 0,
  game_id text not null unique
    constraint showcase_games_game_id_matches_payload
      check (game_id = (payload -> 'data') ->> 'id'),
  game_type text generated always as (payload ->> 'type') stored
);

create index showcase_games_list_idx on showcase_games (import_count desc, created_at desc)
  where is_published = true;

-- Row-level security for direct Supabase clients. The API's role bypasses it.
alter table shared_payloads enable row level security;
alter table showcase_games enable row level security;

create policy "Anyone can read" on shared_payloads for select using (true);

create policy "Anyone can insert" on shared_payloads for insert
  with check (
    char_length(id) = 6
    and id ~ '^[a-z0-9]{6}$'
    and view_count = 0
    and created_at = now()
    and expires_at = now() + interval '30 days'
  );

-- +goose StatementBegin
create function increment_view_count(share_id text) returns void
language sql security definer set search_path to 'public'
as $$
  update shared_payloads
  set view_count = view_count + 1
  where id = share_id;
$$;
-- +goose StatementEnd

-- +goose StatementBegin
create function increment_showcase_import_count(p_id uuid) returns void
language sql security definer set search_path to 'public'
as $$
  update public.showcase_games
  set import_count = import_count + 1
  where id = p_id
    and is_published = true;
$$;
-- +goose StatementEnd

-- Supabase-only pieces: the `anon` role and pg_cron exist only there, so plain Postgres skips them.
-- +goose StatementBegin
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    create policy "anon can read published games" on showcase_games for select to anon
      using (is_published = true);
  end if;

  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule(
      'cleanup-expired-payloads',
      '0 3 * * *',
      'DELETE FROM shared_payloads WHERE expires_at IS NOT NULL AND expires_at < now()'
    );
  end if;
end
$$;
-- +goose StatementEnd

-- No Down: undoing the baseline would mean dropping production's tables.
