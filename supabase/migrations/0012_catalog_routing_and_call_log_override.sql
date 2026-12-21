-- Catalog-driven routing fields are the source of truth. Keep call-log override
-- state available to the frontend for both ticketed and log-only interactions.
ALTER TABLE public.call_logs
  ADD COLUMN IF NOT EXISTS routing_overridden boolean NOT NULL DEFAULT false;

-- Keep the catalog's Tracker priority separate from Inbound CC priority fields.
ALTER TABLE public.crm_tickets
  ADD COLUMN IF NOT EXISTS tracker_priority text;

-- Ensure PostgREST exposes the additive fields without waiting for a restart.
NOTIFY pgrst, 'reload schema';
