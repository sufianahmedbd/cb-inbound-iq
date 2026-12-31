-- Cached snapshot of the Global Tracker reference data
-- (GET /api/crm/reference: Hub Master hubs + active requester category pairs).
-- The Worker refreshes this hourly and uses it to pre-validate concern_hub and
-- category pairs before queueing GLOBAL_API pushes, instead of failing
-- permanently at flush time when the tracker rejects an unknown hub/pair.

create table if not exists public.tracker_reference_cache (
  id int primary key default 1 check (id = 1),
  hubs jsonb not null default '[]'::jsonb,
  category_pairs jsonb not null default '[]'::jsonb,
  generated_at text,
  fetched_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.tracker_reference_cache enable row level security;

drop policy if exists "tracker_reference_cache_all" on public.tracker_reference_cache;
create policy "tracker_reference_cache_all"
  on public.tracker_reference_cache
  for all
  using (true)
  with check (true);
