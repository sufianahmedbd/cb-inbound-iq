# Live Supabase schema audit

**Project:** `cvgrryozzonwfnwpjxuf`  
**Scope:** Read-only inspection of live table metadata, keys, indexes, and row counts; no schema or data changes were made during this audit.

## Live state

| Table | Rows | Observations |
|---|---:|---|
| `crm_tickets` | 8 | 84 columns. Primary key is `ticket_id`; unique idempotency key. Six IDs are `SAMPLE-*`, two are `INB-*`. Two records have a `global_issue_id`. No `external_id` column. |
| `call_logs` | 7 | 39 columns. Primary key is UUID `id`; unique business key is nullable `call_ref`. Three records have `linked_ticket_id`; two have callback status. |
| `crm_ticket_events` | 6 | FK to `crm_tickets.ticket_id`; event rows already exist. |
| `sync_outbox` | 0 | Has ticket FK and unique idempotency key; no queued work is present now. |
| `sync_cursors` | 0 | Primary key is `sync_key`. |

Relevant indexes already exist for ticket idempotency, ticket/phone/consignment/queue lookups, call reference, callback due/status, and phone history. The database uses existing `ticket_id` / `global_issue_id` fields rather than a separate external ID. This is consistent with preserving the established CRM ID as the primary key and treating the Tracker ID as a separate nullable reference.

## Application/live-schema mismatches (blockers)

`src/liveSync.ts` currently uses a previous naming contract which does not match the live database:

- Call-log read sorts by `started_at`, but the live field is `call_started_at`; it then reads `call_id`, `direction`, `duration_sec`, and `caller_phone_raw`, while live fields include `id` / `call_ref`, `call_direction`, `handle_time_seconds`, and `caller_phone_norm`.
- Call-log writes target the absent `call_id`, `direction`, `started_at`, `caller_phone_raw`, `reason_label`, `specific_theme`, `duration_sec`, `call_notes`, `callback_due_at`, and `routing_override` fields. The matching live names include `call_ref`, `call_direction`, `call_started_at`, `caller_phone_norm`, `contact_reason`, `theme`, `handle_time_seconds`, `additional_context`, `callback_scheduled_at`, and `routing_overridden`.
- Ticket reads/writes use absent fields including `caller_phone`, `business_name`, `is_unverified`, `hub_name`, `zone`, `parcel_snapshot`, `reason_id`, `reason_name`, `specific_theme`, `responsible_team`, `routing_override`, `global_subcategory`, `sla_hours`, and `followup_reminder_at`. The live table instead has equivalents such as `caller_phone_norm`, `caller_name`, `delivery_hub`, `delivery_zone`, `matrix_id`, `contact_reason`, `theme`, `owner_queue`, `routing_overridden`, `global_sub_category`, and `sla_due_at`.
- The current call claim update targets `.eq('call_id', ...)`; in live data the stable business key is `call_ref` (or the UUID primary key `id`).

These mismatches risk failed reads and silent failed writes because several Supabase client calls do not inspect returned `error` values. A production-readiness fix should map through the live columns and explicitly surface/log every write error before any success UI is shown.

## Recommended safe sequence

1. **Do not split or rename tables and do not add a parallel external ID just to match the old frontend.** Preserve the current primary keys and data.
2. Add a typed persistence adapter that maps the CRM domain model to the existing live schema. Use `call_ref` as the call upsert conflict key; keep database UUID `id` internal. Use `ticket_id` as CRM identity and `global_issue_id` as Tracker identity.
3. Correct all select/order/update column names; map `matrix_id` to taxonomy reason IDs and keep the existing zone/hub and call-summary fields.
4. Check every Supabase `{ data, error }` result; report failure rather than claiming persistence. Avoid duplicate ticket events on retries by adding a stable event idempotency strategy before enabling automatic retries.
5. Add an additive-only migration only for truly required fields that have no current equivalent, with nullable/default-safe rollout and backfill verification. Do not perform a table split until the PRD's record ownership and sync authority are explicitly modeled.
6. Validate against seeded and representative live records in staging, then verify one create/read/update cycle for call, ticket, event, callback claim, and outbox before production rollout.

## Caveat

This audit did not change production data or schema and did not exercise authenticated end-user RLS behavior. The live system has only a small sample set, so it does not establish all historical variants of stored values. Migration 0003 is an additive policy change already applied separately; this audit does not revise it.
