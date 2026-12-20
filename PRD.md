# Carrybee InboundIQ CRM — Product Requirements Document

**Document version:** 3.3 (updated)
**Product:** Carrybee InboundIQ — “Smart Answers for Every Delivery”
**Status:** Current product baseline
**Last updated:** 2026-11-24

## 1. Product summary

Carrybee InboundIQ is an inbound contact-center CRM for recording merchant, customer, and delivery-agent calls; classifying contacts consistently; routing actionable issues to the appropriate operational team or Global Tracker; and tracking follow-ups through resolution and caller confirmation. It combines a call desk, callback and issue queues, team/supervisor views, management reporting, administration, and an optional browser extension that brings a narrowly scoped Hive order snapshot into the call desk.

The CRM is designed to help agents capture calls quickly while enforcing consistent taxonomy, routing, SLA, audit, and data-minimization rules. The CRM does not integrate with or control an IP phone; agents make and receive calls through their existing phone workflow and record the interaction in the CRM.

## 2. Goals and success criteria

### Goals
- Record incoming and outgoing calls with caller, outcome, reason, context, and follow-up details.
- Create consistent, auditable issue records and route them to the right internal queue.
- Make callback ownership and status visible and reduce duplicate callback attempts with a claim lock.
- Track issue progress, SLA attention, feedback attempts, reopenings, and closure evidence.
- Give each role the work queues and reporting needed for its responsibilities.
- Keep sensitive data access limited by role and collect only the approved Hive order fields.

### Success criteria
- An agent can capture a call and, when required fields are complete, save it to the call ledger and route a ticket.
- A callback can be claimed, called, and marked complete; claim ownership and expiration are visible.
- A routed issue can progress through the defined lifecycle and is not considered finally closed without applicable closure/confirmation steps.
- Administrators can govern user accounts and role-approved menu visibility; menu visibility does not substitute for server/database authorization.
- Hive data transfer works only for the exact matching, uniquely visible order and only includes the approved allowlist.

## 3. Users and access model

The supported roles are **Agent, Call PIC, Supervisor, Management, and Admin**. Role permissions govern the CRM workspace, navigation, exports, and administrative actions. Administrators may use the role-view switcher to inspect other role workspaces. Non-admin users must not see the role switcher and must not be able to change their effective role through the UI.

An Admin may assign an optional per-user menu allowlist within the user’s role-approved tabs. A null allowlist means the role’s default menu. Admin users must retain access to the admin access-settings menu. Menu configuration only controls navigation visibility; it is not an authorization boundary. API authorization, Supabase Row-Level Security, and Worker-side role checks remain authoritative.

### Role capabilities (high level)
- **Agent:** call desk, own work, callbacks, personal history, and role-permitted exports/actions.
- **Call PIC:** agent workflow plus designated call-desk coordination responsibilities.
- **Supervisor:** team follow-up, queue oversight, callback claim-lock oversight, rescue/escalation, QA and applicable team audit.
- **Management:** management BI and team health/operational reporting.
- **Admin:** user and access administration, configuration, and role-view inspection.

Exact menu access and backend permissions are determined by configured role definitions and policies, not this summary.

## 4. Product areas and requirements

### 4.1 Authentication and shell
- Authenticate provisioned users through Supabase; public self-registration is disabled.
- Display the signed-in user, team, role context, theme controls, and current time in the application shell.
- Support Light, Soft, and Dark visual themes and 12-hour AM/PM time presentation.
- Display the role switcher, Supabase connection/status indicator, test-caller presets, and the “Own Records · Exports Blocked” role context indicator to Admin only. These are visibility rules; existing server-side and role permission enforcement must be preserved.
- Non-admins must not see role choices or change role by manipulating the interface.

### 4.2 Call desk and call logging
- Provide a manual IP-phone tracking bar with incoming/outgoing direction, phone number entry, call timer, and manual timer start when needed.
- Auto-start/record call time on valid number entry where supported.
- Show caller/KAM lookup information, known-person matching, repeat-issue guard, and recent call history in a separately collapsible panel.
- Keep the call-entry sections as a **normal always-visible form layout**, not hide/show controls:
  1. Call Outcome.
  2. Caller Type and Sentiment.
  3. Issue Category, Sub Issue Category, and the taxonomy-derived Call Type.
  4. Consignment, multi-parcel context, and call narrative.
- Caller Type options include Existing Merchant, New Merchant, Potential Merchant, Customer, Churn Merchant, LE (Law Enforcement), Undefined, and S&C (Supply and Compliance). Complaint is a Call Type only, never a Caller Type. Use S&C in place of Delivery Agent as a Caller Type.
- Capture outcomes including connected, outgoing, dropped, callback requested, and no answer/unreachable. Fast outcomes may use the reduced fields appropriate to the outcome.
- Record caller type, sentiment, churn risk, call type, exact contact reason, theme, action taken, priority, relevant consignment IDs, and narrative context.
- Apply the configured minimum-context validation for ticketed interactions; reject digit-only narratives where prohibited. Display missing required fields before save.
- Support reset and save actions, including save-and-raise-another where allowed.
- Auto-save recoverable call drafts locally and permit recovery after a refresh/session interruption.
- Restrict Test Caller sample presets to Admin.

### 4.3 Taxonomy, routing, and issue creation
- Use the CRM Import tab as the source of truth for Issue Category and Sub Issue Category. Import its Call Type and Inbound CC priority fields into the CRM catalog; agents must see active catalog entries in both issue dropdowns.
- Derive Call Type from the selected subcategory. Store Inbound CC priority scale/category on the CRM case; do not include either field in Global Issue Escalation Tracker payloads.
- Preserve reviewed CRM routing decisions when refreshing taxonomy reference data from CRM Import.
- Support the configured routing tracks:
  - **Track A:** Global Tracker / Global Ops mapping.
  - **Track B:** stakeholder/team issue queue.
  - **Dual:** urgent safety case pushed to both the designated safety queue and Global Tracker where applicable.
  - **Log-only:** record the call without creating an operational ticket or pushing an issue.
- Show a live routing preview in a separately collapsible panel. The preview must reflect the selected outcome/reason, target owner, SLA, and mapped payload.
- For Track A, display the Global category/subcategory mapping, applicable zone, Concern Hub, and submission preview. Require the agent to manually select the zone; a suggestion may be shown.
- For applicable cases, provide an explicit agent-controlled choice to submit or skip Global Issue Escalation Tracker submission. Skipping must still retain the CRM case and call log; it must not enqueue or send a Tracker payload.
- Permit the configured E-14 override only with a mandatory auditable reason and preserve appropriate role gating.
- Preserve edge-case behavior represented in the taxonomy, including multi-parcel (E-03), merchant classification (E-04), store approval (E-05), payment inquiry (E-06), technical issue (E-07), merchant-side redirect (E-08), safety dual push (E-09), delivery-agent payment dispute (E-10), repeat/open-ticket linking (E-11), churn flag (E-12), non-service/log-only (E-13), routing override (E-14), and feedback failure/reopen (E-16), where configured.

### 4.4 Hive order bridge and data minimization
- Provide a Chrome Manifest V3 extension that observes the already-rendered authenticated Hive Orders page; do not make Hive API/network requests or create Hive load.
- Capture only when exactly one matching consignment result is visible on the Hive search/results page and the requested consignment matches.
- Supported consignment formats include legacy `CB` identifiers and `F`, `E`, or `R` identifiers followed by ten alphanumeric characters, as implemented.
- Transfer the matched snapshot locally between the extension and CRM within the same browser/profile. Do not upload the snapshot to the CRM Worker backend.
- Extract only these six groups and approved fields:
  1. **Consignment Info:** Consignment ID, Created Ago, Created At.
  2. **Business Info:** Business Name, Business ID, Business Owner Number.
  3. **Receiver Info:** Customer Name, Customer Number, Customer Address.
  4. **Order Status:** Delivery Attempt Count, Current Parcel Status.
  5. **Hub Info:** Pickup Hub, Current Hub, LMH Hub.
  6. **COD & Fees:** Parcel Amount, COD Amount.
- Reject extraction when zero or multiple matching visible order rows are present. Do not bypass Hive authentication or reveal orders the signed-in Hive user cannot access.
- The call desk may automatically request the saved matching snapshot and also offers a manual retry. Extraction must be verified in a real authenticated Hive session before operational reliance.

### 4.5 Callback queue
- Callback-requested, dropped, and other configured interactions may create callback records with due time and status.
- Show the pending callback quick-call queue on the call desk when callbacks exist; it may be collapsed by the user.
- The Follow-Ups view shows the **Active Callback Follow-Up Queue expanded by default**, with a Show/Hide toggle.
- Each callback card shows caller, phone, outcome, agent, due time/overdue state, note, and claim status as applicable.
- Provide Claim & Call/Resume, Done, and Supervisor Release Lock actions where permitted.
- Enforce a 10-minute agent claim lock to reduce duplicate dialing. Persist claim owner/expiry and completion status through the backend when available.

### 4.6 Follow-ups, issue lifecycle, and team queues
- Provide a searchable issue list, filters for all/needs follow-up/feedback/reopened, and a selected issue detail timeline.
- Provide **Queues by Team** summary cards, expanded by default with a Show/Hide toggle.
- Provide callback and team queue panels without hiding the primary issue-list workflow.
- Track issue status through the configured lifecycle: Raised, Acknowledged, In Progress, Resolved, Closed. Track reopen state and count.
- Display owner, priority, SLA state/due time, ticket/global identifiers, caller, summary, and follow-up steps.
- Support reminders, ticket timeline, owner/queue updates, escalation, resolution details, and feedback call attempts.
- Enforce configured hard closure requirements, including root cause selection and minimum resolution-summary context when required.
- If the caller does not confirm resolution under the configured policy, allow the E-16 reopen/escalation workflow and record an audit event.

### 4.7 Call logs and activity
- Maintain a call ledger for ticketed and log-only calls with call ID/time, direction/outcome, caller, reason/note, linked ticket, agent, callback state, and relevant metadata.
- Support filtering by ticketed/log-only, callbacks, dropped/no answer, and outgoing calls.
- Provide activity stream visibility and supervisor floor monitoring according to role.
- Export CSV with UTF-8 BOM where authorized. Apply role-based export controls, record export audit events, and retain backend authorization for export APIs.
- For non-admin Agent UI, do not show the “Own Records · Exports Blocked” header indicator; maintain the actual export restriction and corresponding authorization behavior.

### 4.8 Supervisor, management, and administration
- Supervisor views include operational floor/queue visibility, overdue callbacks, dropped calls, reopenings, feedback calls, SLA rescue/escalations, and taxonomy QA indicators as configured.
- Management views provide business/operational BI, team health, and SLA/volume reporting based on available data.
- Admin views support user/account administration, role management, access menu assignments, KAM/master data and integration/configuration views, and relevant audit/configuration functions.
- User creation, role changes, access updates, email/password changes, and deactivation must be authorized and audited through approved backend functions/endpoints.
- Do not expose service-role keys or other server secrets in the browser or repository.

## 5. Data and integrations

### Core data
- User profiles, role/team, optional menu allowlist.
- Call logs and callback state/claim locks.
- Tickets, status history/events, SLA and reminder data, routing metadata, resolution/root-cause fields.
- Taxonomy, root causes, teams/sheets registry, Global Tracker mappings, hub/zone configuration, KAM/business directory and churn configuration.
- Audit records for administrative actions, CSV exports, and workflow overrides.

### Systems
- **Frontend:** Vite + TypeScript single-page application.
- **Backend/API:** Cloudflare Workers with Hono; Google Sheets API integration, webhook/outbox processing, audit/export guards, and scheduled tasks as configured.
- **Database/Auth/Realtime:** Supabase Auth, PostgreSQL, Row-Level Security, and Realtime subscriptions.
- **Operations sheets:** Google Sheets / stakeholder Apps Script webhooks for configured Track B workflows.
- **Hive:** authenticated page DOM through a same-browser extension bridge only; no Hive API calls.

System-of-record behavior, retry strategy, and exact synchronization guarantees must follow the deployed Worker/Supabase configuration. UI success messaging must not imply persistence where a backend write failed.

## 6. Security, privacy, and audit requirements
- Apply least privilege by role to database rows, Worker endpoints, export paths, and administrative operations.
- Treat hidden controls and menu allowlists as usability controls, not substitutes for authorization.
- Keep credentials and API secrets server-side and out of source control.
- Minimize personal and order data. Hive integration is constrained to the explicit 16-field allowlist and local same-browser transfer.
- Record important actions, including CSV export, role/menu changes, overrides, callback claims/completion/release, issue status transitions, resolution, and reopen, where supported.
- Avoid exposing customer/order data to unrelated roles or external destinations.

## 7. UX and accessibility
- Use responsive layouts suitable for desktop call-center workstations and smaller screens.
- Keep the call-entry form readable and immediately available; numbered sections 1–4 are not collapsible.
- Use clear status, due/overdue, ownership, validation, and action labels; do not rely on color alone.
- Any collapsible queue/panel must have an accessible summary/button, visible open/closed state, keyboard operation, and a sensible default state.
- Callback queue and team summary cards on Follow-Ups start expanded; users may collapse them.
- Caller/KAM lookup, routing preview, and call-desk pending callback quick queue may be independently collapsed.
- Preserve theme options, consistent time formatting, and clear confirmation/error feedback.

## 8. Non-functional requirements
- TypeScript typecheck and production build must pass for release candidates.
- UI should remain usable when optional integrations are unavailable, with a clear warning and no false success claims.
- Realtime refreshes should not discard active form content or unsaved call drafts.
- Minimize unnecessary backend/network traffic; Hive extraction must remain DOM-only.
- Support auditability, recoverability, and operational troubleshooting without exposing secrets or unnecessary PII.

## 9. Deployment and operational prerequisites
- Apply all required Supabase migrations before enabling dependent features.
- Configure Cloudflare Worker secrets for Supabase service-role operations, Google service account, and webhook HMAC validation as applicable. Never put these in frontend environment variables.
- Configure Supabase RLS and role mappings consistently with the UI role model.
- Build and deploy the static frontend/Worker through the repository’s Cloudflare deployment scripts.
- Install/reload the Chrome extension in the same browser profile used for Hive and CRM; validate extraction on the authenticated Hive Orders search/results page.
- Verify admin-only UI visibility, non-admin switching denial, role/API/RLS enforcement, callback claims, exports, and data synchronization in staging before production rollout.

## 10. Release acceptance checklist
- [ ] Non-admin users cannot see or operate the role switcher; Admin can inspect role views.
- [ ] Supabase Live status, Test Caller presets, and Own Records/Exports Blocked indicator are Admin-only in the header/desk UI.
- [ ] Numbered call-entry sections 1–4 remain visible form sections without hide/show controls.
- [ ] Caller/KAM lookup, routing preview, and call-desk callback queue toggles work independently.
- [ ] Follow-Up Active Callback queue and Queues by Team are visible/open on initial render and can be collapsed/expanded.
- [ ] Role-specific menus, server authorization, and Supabase RLS agree.
- [ ] Callback claim locks, completion, and supervisor release behave correctly.
- [ ] Ticket validation, routing, SLA, hard closure gate, feedback, and reopen flows pass representative tests.
- [ ] CRM Import taxonomy loads active categories/subcategories in the deployed Call Desk; Complaint is Call Type only, and Churn Merchant, LE, Undefined, and S&C Caller Types are available.
- [ ] Agent can skip Tracker submission while the CRM case and call log persist; Inbound CC priority fields never appear in Tracker payloads.
- [ ] Deployed frontend and Worker versions are verified together; an unrelated optional-feed error cannot abort taxonomy hydration.
- [ ] Hive extension rejects zero/multiple matches and transfers only the approved allowlist locally.
- [ ] CSV export authorization and audit logging behave correctly by role.
- [ ] Typecheck, production build, migration checks, Worker dry-run, and deployment checks pass.

## 11. Open verification notes
- Hive DOM selectors and field extraction must be validated against a real authenticated Hive order; the repository environment cannot inspect the user’s authenticated Hive DOM.
- Supabase schema migrations, RLS policies, Worker secrets, Google Sheets permissions/webhooks, Cron Triggers, and production deployment status must be verified in the target environment. This PRD describes product requirements and repository architecture, not proof that every external service is currently configured or deployed.
- Exact routing, SLA, and menu rules should be reconciled against the maintained Taxonomy v4 and current backend configuration whenever those master rules change.
