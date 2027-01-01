-- ============================================================
-- Event guest-list capture — FALLBACK / dedicated project
-- ============================================================
-- Created 2027-01-01 because the main site Supabase project
-- (jftnhuutttmccmqnnybf) hit its free-tier CACHED-EGRESS cap on
-- 2026-12-31 (HTTP 402 `exceed_cached_egress_quota`, driven by remix
-- MP3 downloads) and was silently dropping every event RSVP.
--
-- To keep guest-list capture alive and isolated from the main site's
-- egress, RSVPs now write to a separate, dedicated Supabase project:
--
--     Project ref : ytjjfjtcywdlgoyixeks   (org: vrentertainment67…)
--     URL         : https://ytjjfjtcywdlgoyixeks.supabase.co
--     Anon key    : sb_publishable_TBbIzdjQK7exOAN7jUc8CQ_0Jl5ouQg  (public, insert-only)
--
-- Writers repointed here (hardcoded, NOT import.meta.env, so the prod
-- build can't fall back to the capped project):
--   • src/components/EventRSVP.jsx      (/chamatkar inline RSVP)
--   • src/components/EventPopup.jsx     (chamatkar + filmy-fridays popup)
--   • src/components/WeekendPopup.astro (homepage "pick your night")
--   • src/pages/guestlist.astro         (front-desk door capture)
--   • src/layouts/Layout.astro          (generic data-sb-table="event_rsvps")
--
-- STILL on the main (capped) project until the cap is lifted / refills
-- Jan 24: /admin reads (AdminApp), self-check-in (chamatkar/checkin),
-- and the lucky draw/screen RPCs (chamatkar/draw, chamatkar/screen).
-- So captured rows live HERE, not in /admin, until those are migrated
-- or the main project is restored.
-- ============================================================

create table if not exists public.event_rsvps (
  id           uuid primary key default gen_random_uuid(),
  event        text not null,
  name         text not null,
  phone        text not null,
  guests       integer not null default 1,
  entry_type   text,
  instagram    text,
  email        text,
  source       text,
  paid         boolean,
  cover_amount integer,
  attended     boolean,
  user_agent   text,
  created_at   timestamptz not null default now()
);

create index if not exists event_rsvps_event_idx     on public.event_rsvps (event);
create index if not exists event_rsvps_created_at_idx on public.event_rsvps (created_at);

alter table public.event_rsvps enable row level security;

-- Insert-only for the public (anon + authenticated). No select/update/delete
-- policies => denied for anon. Owner reads via dashboard / service role.
drop policy if exists "anon insert rsvps" on public.event_rsvps;
create policy "anon insert rsvps"
  on public.event_rsvps
  for insert
  to anon, authenticated
  with check (true);
