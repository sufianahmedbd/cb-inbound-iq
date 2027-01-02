-- Generic app UI settings KV store (single-row settings written by Admin via Worker service role).
-- First use: ui_theme_palettes -> {"light":{"v1":true,"v2":true,"v3":true},"dark":{"v1":true,"v2":true,"v3":true}}
create table if not exists public.app_ui_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_by uuid,
  updated_at timestamptz not null default now()
);

alter table public.app_ui_settings enable row level security;

-- No anon/authenticated policies: direct client access is denied by default.
-- The Worker accesses this table with the service role key, which bypasses RLS.
comment on table public.app_ui_settings is 'App UI settings KV (Admin-managed via Worker API, e.g. theme palette enablement).';
