ALTER TABLE public.issue_taxonomy_catalog
  ADD COLUMN IF NOT EXISTS when_to_select text NOT NULL DEFAULT '';

ALTER TABLE public.issue_taxonomy_catalog
  DROP CONSTRAINT IF EXISTS issue_taxonomy_catalog_route_class_check;

ALTER TABLE public.issue_taxonomy_catalog
  ADD CONSTRAINT issue_taxonomy_catalog_route_class_check
  CHECK (route_class IN (
    'unconfigured', 'tracker', 'business_sheet', 'supply_sheet',
    'activation_sheet', 'internal', 'log_only'
  ));
