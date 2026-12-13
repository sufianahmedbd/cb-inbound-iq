-- Provide a stable idempotency token for timeline events. Existing events remain
-- untouched (NULL event_key); new write paths can safely retry without duplicates.

begin;

alter table public.crm_ticket_events
  add column if not exists event_key text;

create unique index if not exists crm_ticket_events_event_key_key
  on public.crm_ticket_events (event_key)
  where event_key is not null;

comment on column public.crm_ticket_events.event_key is
  'Optional stable idempotency token used to prevent duplicate CRM timeline events on retries.';

commit;
