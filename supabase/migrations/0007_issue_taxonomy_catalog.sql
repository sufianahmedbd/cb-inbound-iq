CREATE TABLE IF NOT EXISTS public.issue_taxonomy_catalog (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_name text NOT NULL,
  subcategory_name text NOT NULL DEFAULT '',
  lifecycle_status text NOT NULL DEFAULT 'draft' CHECK (lifecycle_status IN ('draft', 'active')),
  route_class text NOT NULL DEFAULT 'unconfigured' CHECK (route_class IN ('unconfigured', 'tracker', 'business_sheet', 'supply_sheet', 'internal', 'log_only')),
  resolution_rule text NOT NULL DEFAULT '',
  priority text NOT NULL DEFAULT '',
  sla_isd text NOT NULL DEFAULT '',
  sla_osd text NOT NULL DEFAULT '',
  sla_ctg text NOT NULL DEFAULT '',
  tracker_supported boolean NOT NULL DEFAULT false,
  source_reference text NOT NULL DEFAULT 'CRM Admin',
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (category_name, subcategory_name)
);

CREATE INDEX IF NOT EXISTS issue_taxonomy_catalog_status_idx
  ON public.issue_taxonomy_catalog (lifecycle_status, category_name);

ALTER TABLE public.issue_taxonomy_catalog ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users read taxonomy catalog" ON public.issue_taxonomy_catalog;
CREATE POLICY "Authenticated users read taxonomy catalog"
  ON public.issue_taxonomy_catalog FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Admins manage taxonomy catalog" ON public.issue_taxonomy_catalog;
CREATE POLICY "Admins manage taxonomy catalog"
  ON public.issue_taxonomy_catalog FOR ALL TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid() AND lower(p.role) = 'admin' AND p.is_active = true
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid() AND lower(p.role) = 'admin' AND p.is_active = true
  ));
