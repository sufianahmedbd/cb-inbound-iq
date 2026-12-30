-- P11 fallback importer: allow Admin users to insert rows into merchant_business_fallback.
-- Mirrors merchant_kam_directory kam_dir_admin_write (fn_current_role() = 'Admin').
-- Previously the table only had ref_fb_read (SELECT), so browser inserts were denied by RLS.

CREATE POLICY ref_fb_admin_insert
  ON public.merchant_business_fallback
  FOR INSERT
  TO authenticated
  WITH CHECK (fn_current_role() = 'Admin'::text);
