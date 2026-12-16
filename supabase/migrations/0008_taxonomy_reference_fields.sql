ALTER TABLE public.issue_taxonomy_catalog
  ADD COLUMN IF NOT EXISTS responsible_end text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS accountable_end text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS routing_value text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS team_rest text NOT NULL DEFAULT '';
