-- Per-user visible CRM navigation. NULL means use the full menu for the user's role.
-- Access to data/API operations remains governed by role and Supabase RLS; this controls navigation visibility only.
alter table public.profiles
  add column if not exists allowed_tabs text[];

comment on column public.profiles.allowed_tabs is
  'Optional admin-managed allowlist of navigation tab IDs for this profile. NULL uses role defaults.';
