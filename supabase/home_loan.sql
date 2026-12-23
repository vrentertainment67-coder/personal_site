-- Private home-loan figures for the admin's Home loan tab.
-- This repo is PUBLIC: never commit the figures. They are entered in the
-- Supabase SQL editor only. Read-only from the app, and only for the owner.
create table if not exists public.home_loan (
  owner uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.home_loan enable row level security;
alter table public.home_loan force row level security;
revoke all on public.home_loan from anon, authenticated;
grant select on public.home_loan to authenticated;
drop policy if exists "owner reads own loan" on public.home_loan;
create policy "owner reads own loan" on public.home_loan
  for select to authenticated using ((select auth.uid()) = owner);
