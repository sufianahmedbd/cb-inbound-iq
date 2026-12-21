-- Keep the live call_logs validation aligned with catalog-defined Call Types
-- and the current Caller Type choices. Retain Delivery Agent for historical rows;
-- frontend persistence normalizes new values to S&C.
ALTER TABLE public.call_logs
  DROP CONSTRAINT IF EXISTS call_logs_call_type_check,
  DROP CONSTRAINT IF EXISTS call_logs_user_type_check;

ALTER TABLE public.call_logs
  ADD CONSTRAINT call_logs_call_type_check
    CHECK (call_type IN ('Issue', 'Request', 'Inquiry', 'Complaint', 'None')),
  ADD CONSTRAINT call_logs_user_type_check
    CHECK (user_type IN ('Existing Merchant', 'New Merchant', 'Potential Merchant', 'Customer', 'Churn Merchant', 'LE', 'Undefined', 'S&C', 'Delivery Agent'));
