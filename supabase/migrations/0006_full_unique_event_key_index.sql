-- A full unique index supports Supabase upsert(onConflict: 'event_key');
-- PostgreSQL still permits multiple NULL values in this unique index.
begin;
drop index if exists public.crm_ticket_events_event_key_key;
create unique index crm_ticket_events_event_key_key
  on public.crm_ticket_events (event_key);
commit;
