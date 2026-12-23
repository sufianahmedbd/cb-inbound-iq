-- Store the Global Tracker's summary response without collapsing its lifecycle
-- and team-owned workflow fields into InboundIQ's local status columns.
ALTER TABLE public.crm_tickets
  ADD COLUMN IF NOT EXISTS global_tracker_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb;
