-- Home loan tab: saved entries (figure updates, extra payments, bank quotes,
-- settings) and a view-only sign-in. Run after home_loan.sql.
-- This repo is PUBLIC: never commit figures, names or passwords.

-- 1. Entries. Nothing is ever edited or erased from the app: an entry can only
--    be marked removed, so the table doubles as the audit trail.
create table if not exists public.home_loan_entries (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references public.home_loan(owner) on delete cascade,
  kind text not null check (kind in ('update', 'payment', 'quote', 'settings')),
  on_date date not null,
  data jsonb not null check (jsonb_typeof(data) = 'object' and pg_column_size(data) < 4000),
  created_at timestamptz not null default now(),
  removed_at timestamptz
);
create index if not exists home_loan_entries_owner on public.home_loan_entries (owner, on_date);
alter table public.home_loan_entries enable row level security;
alter table public.home_loan_entries force row level security;
revoke all on public.home_loan_entries from public, anon, authenticated;
grant select, insert (kind, on_date, data), update (removed_at) on public.home_loan_entries to authenticated;
drop policy if exists "owner reads entries" on public.home_loan_entries;
create policy "owner reads entries" on public.home_loan_entries
  for select to authenticated using ((select auth.uid()) = owner);
drop policy if exists "owner adds entries" on public.home_loan_entries;
create policy "owner adds entries" on public.home_loan_entries
  for insert to authenticated with check ((select auth.uid()) = owner);
drop policy if exists "owner removes entries" on public.home_loan_entries;
create policy "owner removes entries" on public.home_loan_entries
  for update to authenticated using ((select auth.uid()) = owner) with check ((select auth.uid()) = owner);

-- 2. View-only sign-in. Deliberately NOT a Supabase user: every other admin
--    table and edge function trusts any signed-in user, so a real login would
--    open bookings, contacts and mail. The password opens home_loan_view() only.
create table if not exists public.home_loan_viewer (
  owner uuid primary key references public.home_loan(owner) on delete cascade,
  name text not null unique check (name = lower(trim(name)) and length(name) between 2 and 40),
  pass_hash text not null,
  fails int not null default 0,
  locked_until timestamptz,
  last_seen timestamptz,
  created_at timestamptz not null default now()
);
alter table public.home_loan_viewer enable row level security;
revoke all on public.home_loan_viewer from public, anon, authenticated;

create or replace function public.home_loan_set_viewer(p_name text, p_pass text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.home_loan where owner = auth.uid()) then raise exception 'not allowed'; end if;
  if p_pass is null or length(p_pass) < 12 or octet_length(p_pass) > 72 then raise exception 'password must be 12 to 72 characters'; end if;
  insert into public.home_loan_viewer (owner, name, pass_hash)
  values (auth.uid(), lower(trim(p_name)), extensions.crypt(p_pass, extensions.gen_salt('bf', 10)))
  on conflict (owner) do update set name = excluded.name, pass_hash = excluded.pass_hash,
    fails = 0, locked_until = null, last_seen = null, created_at = now();
end $$;

create or replace function public.home_loan_remove_viewer() returns void
language sql security definer set search_path = '' as $$
  delete from public.home_loan_viewer where owner = auth.uid();
$$;

create or replace function public.home_loan_viewer_status() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('name', name, 'last_seen', last_seen, 'since', created_at)
  from public.home_loan_viewer where owner = auth.uid();
$$;

-- Returns null for a wrong name, a wrong password or a locked sign-in alike.
-- Five wrong passwords lock it for 15 minutes.
create or replace function public.home_loan_view(p_name text, p_pass text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v public.home_loan_viewer;
begin
  select * into v from public.home_loan_viewer where name = lower(trim(p_name)) for update;
  if not found or p_pass is null or octet_length(p_pass) > 72 or v.locked_until > now() then return null; end if;
  if extensions.crypt(p_pass, v.pass_hash) <> v.pass_hash then
    update public.home_loan_viewer set
      fails = case when v.fails >= 4 then 0 else v.fails + 1 end,
      locked_until = case when v.fails >= 4 then now() + interval '15 minutes' end
    where owner = v.owner;
    return null;
  end if;
  update public.home_loan_viewer set fails = 0, locked_until = null, last_seen = now() where owner = v.owner;
  return jsonb_build_object(
    'data', (select data - 'links' from public.home_loan where owner = v.owner),
    'entries', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'on_date', on_date, 'data', data, 'created_at', created_at, 'removed_at', removed_at) order by on_date, created_at)
      from public.home_loan_entries where owner = v.owner), '[]'::jsonb));
end $$;

revoke all on function public.home_loan_set_viewer(text, text), public.home_loan_remove_viewer(), public.home_loan_viewer_status(), public.home_loan_view(text, text) from public, anon, authenticated;
grant execute on function public.home_loan_set_viewer(text, text), public.home_loan_remove_viewer(), public.home_loan_viewer_status() to authenticated;
grant execute on function public.home_loan_view(text, text) to anon;
