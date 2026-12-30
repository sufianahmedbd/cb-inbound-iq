-- Merchant Status from the KAM_Merchants sheet (Merchant Type column):
--   'New Merchant'      = regular update (new business registrations, daily)
--   'Existing Merchant' = funnel update (monthly)
-- Authoritative for New/Existing classification in the CRM (takes precedence
-- over the legacy completed_trips heuristic in lookupPhone / Admin views).

ALTER TABLE public.merchant_kam_directory
  ADD COLUMN IF NOT EXISTS merchant_status text;

COMMENT ON COLUMN public.merchant_kam_directory.merchant_status
  IS 'Sheet Merchant Status: New Merchant (regular update) / Existing Merchant (funnel update)';
