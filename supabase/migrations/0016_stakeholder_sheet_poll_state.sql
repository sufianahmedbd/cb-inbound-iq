-- Pull-based stakeholder sheet sync state.
-- The Worker polls each team sheet's Issues tab (Cols T-W/X/Z/AA) every minute
-- and applies changes to crm_tickets. `sig` is the last processed signature of
-- the editable cells, so unchanged rows are skipped without duplicate events.
-- This replaces the Apps Script push webhook, which cannot resolve
-- *.workers.dev from Google Apps Script (UrlFetchApp DNS error).

create table if not exists public.stakeholder_sheet_poll_state (
  ticket_id text primary key references public.crm_tickets (ticket_id) on delete cascade,
  sig text not null,
  row_number integer,
  updated_at timestamptz not null default now()
);

alter table public.stakeholder_sheet_poll_state enable row level security;

drop policy if exists "stakeholder_sheet_poll_state_all" on public.stakeholder_sheet_poll_state;
create policy "stakeholder_sheet_poll_state_all"
  on public.stakeholder_sheet_poll_state
  for all
  using (true)
  with check (true);
