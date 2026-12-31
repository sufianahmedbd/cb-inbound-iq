# CarryBee InboundIQ — Operations Runbook

Day-to-day operations for the Inbound Contact Center CRM. For architecture and
feature overview see `README.md`; for product requirements see `PRD.md`.

## Deploy

Production deploys run via GitHub Actions (manual dispatch):

1. `npm test && npx tsc --noEmit && npm run build` locally — all must pass.
2. Commit + push to the working branch.
3. GitHub → **Actions → Deploy frontend and Worker → Run workflow** on that branch
   (`.github/workflows/deploy-cloudflare.yml`).
4. Wait for the run to succeed, then hard-refresh the CRM (Ctrl+Shift+R).

Rollback: dispatch the workflow again from the previous good commit/branch state.
Local alternative: `npm run deploy` (needs `wrangler login` + secrets below).

## Secrets & environment (names only — values live in Cloudflare/Supabase)

Worker secrets: `CRM_SUPABASE_SERVICE_ROLE_KEY`, `GOOGLE_SERVICE_ACCOUNT_JSON`,
`SHEETS_WEBHOOK_HMAC_SECRET`, `MX_API_KEY` (Global Tracker create),
`CRM_READ_API_KEY` (tracker read-back), plus the tracker base URL variable if set.
Non-secret sheet IDs live in `wrangler.toml` (`SHEET_*`). Local shape:
`.env.example`.

## Sync health — where to look

- **Admin → Sheets Registry**: live per-sheet sync status from `sync_cursors`
  (stakeholder sheets polled every minute; KAM master on demand).
- **Admin → Sync Failures**: failed outbox rows with per-row **Requeue** and
  **Retry all failed**, the tracker read cursor (`GLOBAL_MX_READ`), and
  tracker reference-cache freshness (hubs/pairs).
- `sync_cursors` keys: `GLOBAL_MX_READ`, `KAM_MASTER`, `STAKEHOLDER_<TEAM>`
  (one per stakeholder sheet: BUSINESS_KAM, TECH_PRODUCT, ACCOUNTS, ACTIVATION,
  SUPPLY_SAFETY, ISSUE_RESOLUTION, CENTRAL_TNL).

Cron triggers (`wrangler.toml`): `* * * * *` (outbox flush + tracker read +
reference refresh + stakeholder sheet poll), `*/2 * * * *` (SLA watchdog),
`*/15 * * * *` (maintenance).

## Merchant KAM Master (sheet-driven)

Source of truth: workbook **Merchant KAM Master- Backend**
(`1tt47C7F_vt6Jsi1UcG4w80OwJ6UIVth9m9gUTkim5bI`), tab **`KAM_Merchants`** only —
the other tabs in that workbook are working/helper tabs and are never read by
the CRM.

Columns A–F (do not rename/reorder): Business ID · Business Name · Reg Number ·
KAM Name · Responsible Team · Merchant Status.

- **Regular updates** (new registrations, daily) → Merchant Status `New Merchant`
- **Funnel updates** (monthly) → Merchant Status `Existing Merchant`

To publish changes: edit the tab, then **Admin → Merchant KAM Master → Sync from
sheet now**. Sync is upsert-only by Reg Number (bottom duplicate row wins),
preserves previously recorded trip counts, and reports synced / new / updated /
invalid-skipped. **Rows with a blank or invalid Reg Number are skipped** — fill
Column C to include a merchant. The workbook must stay shared (Viewer) with the
Worker service account `inbound-cc-data-push@coherent-ascent-498912-c3.iam.gserviceaccount.com`.

## Stakeholder sheets & taxonomy

8 workbooks (7 team + Hub fallback; IDs in `wrangler.toml` / Admin → Sheets
Registry). The Worker polls each team's `Issues!A2:AC2000` every minute and
reads back status columns T/U/W/X/Z/AA.

Closure gate: a sheet row marked **Resolved** is accepted only with a 243-pair
catalog value in column X and a resolution note of 20+ chars in column Z;
otherwise the ticket is flagged `VALIDATION_REJECTED` until the sheet row is fixed.

The 243-pair catalog in `issue_taxonomy_catalog` (DB) is authoritative and is
synced into every sheet's `_Dropdowns!D2:D244`. Never edit the catalog in sheets
directly — update the DB and re-sync.

## Global Tracker (MX) integration

Tickets needing escalation are queued through the Worker outbox
(`POST /api/outbox/queue`) and delivered by cron to
`https://carrybee-escalation-tracker.vercel.app`. Retries reconcile first
(GET before POST when `attempts > 0`) so a ticket never gets two global IDs.
Read-back of tracker status runs via the `GLOBAL_MX_READ` cursor.

## Troubleshooting

| Symptom | Likely cause / fix |
|---|---|
| KAM sync reports many “invalid skipped” | Blank/invalid Reg Numbers in `KAM_Merchants` Column C — expected; fill numbers and re-sync. |
| KAM sync fails reading the sheet | Workbook not shared with the Worker service account, or `GOOGLE_SERVICE_ACCOUNT_JSON` secret issue. Re-share as Viewer. |
| Sheets Registry shows “Awaiting first poll” | Worker cron not running or Google token failing — check Cloudflare Workers logs for “Sheet poll failed”. |
| Ticket stuck `VALIDATION_REJECTED` | Sheet row needs catalog pair in X + 20+ char note in Z (see closure gate above). |
| Tracker delivery failed | Admin → Sync Failures → Requeue (or Retry all). Permanent 4xx in `last_error` usually means payload validation — open the ticket and fix, then requeue. |
| Agent sees stale data | Hard-refresh; realtime incremental sync may be paused on a hidden tab — switch back to the tab. |

## Before every deploy

```bash
npm test          # logic unit tests (tests/unit.mjs)
npx tsc --noEmit  # typecheck (app + Worker)
npm run build     # Vite production build
```
