-- The taxonomy is non-sensitive reference data used by the Call Desk and the
-- Worker fallback when there is no configured service-role key. Keep this
-- policy in source control so deployed RLS behavior matches the app contract.
GRANT SELECT ON TABLE public.issue_taxonomy_catalog TO anon, authenticated;

DROP POLICY IF EXISTS "Public read issue taxonomy reference" ON public.issue_taxonomy_catalog;
CREATE POLICY "Public read issue taxonomy reference"
  ON public.issue_taxonomy_catalog
  FOR SELECT
  TO anon
  USING (lifecycle_status = 'active');
