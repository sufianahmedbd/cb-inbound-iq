-- Preserve the CRM's original call_type (including Complaint) while storing the
-- normalized classification sent to Global Issue Tracker separately.
ALTER TABLE public.crm_tickets
  ADD COLUMN IF NOT EXISTS tracker_call_type text;

UPDATE public.crm_tickets
SET tracker_call_type = CASE
  WHEN call_type IN ('Issue', 'Complaint') THEN 'Issue'
  ELSE call_type
END
WHERE tracker_call_type IS NULL;

NOTIFY pgrst, 'reload schema';
