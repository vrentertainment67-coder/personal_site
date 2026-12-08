-- booking_notify.sql — fire the booking-notify edge function on every new
-- enquiry, server-side, so VIC is notified reliably (email + push) the instant
-- a row lands in public.bookings. Replaces the fragile client-side ntfy beacon.
--
-- Requires the pg_net extension (ships enabled on Supabase). The trigger POSTs
-- the new row to the edge function, which emails VIC via Resend + pushes ntfy.
--
-- SECURITY: __NOTIFY_SECRET__ and __ANON_KEY__ are placeholders. Substitute the
-- real values when running this (execute_sql / SQL editor). DO NOT commit the
-- real secret — this repo is PUBLIC. NOTIFY_SECRET must match the edge
-- function's env var of the same name.

create extension if not exists pg_net with schema extensions;

create or replace function public.notify_booking()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  perform net.http_post(
    url     := 'https://jftnhuutttmccmqnnybf.supabase.co/functions/v1/booking-notify',
    headers := jsonb_build_object(
      'Content-Type',    'application/json',
      'apikey',          '__ANON_KEY__',
      'x-notify-secret', '__NOTIFY_SECRET__'
    ),
    body    := jsonb_build_object('record', to_jsonb(NEW))
  );
  return NEW;
exception when others then
  -- Never let a notification failure roll back the enquiry insert.
  return NEW;
end;
$$;

drop trigger if exists trg_notify_booking on public.bookings;
create trigger trg_notify_booking
  after insert on public.bookings
  for each row execute function public.notify_booking();

notify pgrst, 'reload schema';
