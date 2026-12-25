-- BookByBook sync schema (ADR 0004). Run once in the Supabase SQL editor.
-- Stores only small JSON records (progress, bookmarks, book titles). Never audio or book files.

create sequence if not exists public.sync_seq;

create table if not exists public.sync_records (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null check (kind in ('work', 'playback', 'reading', 'bookmark')),
  key text not null check (char_length(key) between 1 and 200),
  hlc text not null check (char_length(hlc) between 1 and 100),
  deleted boolean not null default false,
  data jsonb check (data is null or pg_column_size(data) <= 20000),
  server_seq bigint not null default nextval('public.sync_seq'),
  updated_at timestamptz not null default now(),
  primary key (user_id, kind, key)
);

create index if not exists sync_records_user_seq on public.sync_records (user_id, server_seq);

-- Explicit grants (newer Supabase projects no longer grant public tables to API roles by default).
revoke all on public.sync_records from anon;
grant select, insert, update on public.sync_records to authenticated;
grant usage on sequence public.sync_seq to authenticated;

-- Row Level Security: each user sees and writes only their own rows.
alter table public.sync_records enable row level security;

drop policy if exists "own rows: select" on public.sync_records;
create policy "own rows: select" on public.sync_records
  for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists "own rows: insert" on public.sync_records;
create policy "own rows: insert" on public.sync_records
  for insert to authenticated with check (user_id = (select auth.uid()));

drop policy if exists "own rows: update" on public.sync_records;
create policy "own rows: update" on public.sync_records
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Push: keep the record with the higher HLC (last writer wins); every accepted
-- write gets a new server_seq so other devices pull it. Runs as the caller (RLS applies).
create or replace function public.push_records(records jsonb)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  accepted integer := 0;
  r jsonb;
begin
  if jsonb_typeof(records) <> 'array' or jsonb_array_length(records) > 500 then
    raise exception 'records must be an array of at most 500 items';
  end if;
  if (select count(*) from public.sync_records where user_id = auth.uid()) > 50000 then
    raise exception 'too many records';
  end if;
  for r in select * from jsonb_array_elements(records) loop
    insert into public.sync_records as s (user_id, kind, key, hlc, deleted, data)
    values (auth.uid(), r->>'kind', r->>'key', r->>'hlc', coalesce((r->>'deleted')::boolean, false), r->'data')
    on conflict (user_id, kind, key) do update
      set hlc = excluded.hlc,
          deleted = excluded.deleted,
          data = excluded.data,
          server_seq = nextval('public.sync_seq'),
          updated_at = now()
      where excluded.hlc > s.hlc;
    if found then accepted := accepted + 1; end if;
  end loop;
  return accepted;
end;
$$;

-- Pull: rows after the cursor, oldest first. Rows written in the last 5 seconds
-- are left for the next pull: a push still committing may hold a lower sequence
-- number than one already visible, and the cursor must not skip it.
create or replace function public.pull_records(cursor bigint, max_rows integer)
returns setof public.sync_records
language sql
stable
security invoker
set search_path = ''
as $$
  select * from public.sync_records
  where user_id = auth.uid()
    and server_seq > coalesce(cursor, 0)
    and updated_at < now() - interval '5 seconds'
  order by server_seq
  limit least(greatest(max_rows, 1), 1000);
$$;

revoke all on function public.push_records(jsonb) from public, anon;
revoke all on function public.pull_records(bigint, integer) from public, anon;
grant execute on function public.push_records(jsonb) to authenticated;
grant execute on function public.pull_records(bigint, integer) to authenticated;
