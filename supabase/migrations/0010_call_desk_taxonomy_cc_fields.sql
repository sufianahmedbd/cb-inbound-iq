ALTER TABLE public.issue_taxonomy_catalog
  ADD COLUMN IF NOT EXISTS call_type text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS priority_scale_inbound_cc text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS priority_category_inbound_cc text NOT NULL DEFAULT '';

ALTER TABLE public.crm_tickets
  ADD COLUMN IF NOT EXISTS inbound_cc_priority_scale text,
  ADD COLUMN IF NOT EXISTS inbound_cc_priority_category text,
  ADD COLUMN IF NOT EXISTS tracker_push_enabled boolean NOT NULL DEFAULT true;
