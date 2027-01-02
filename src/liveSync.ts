import { supabase, callWorkerApi, ADMIN_MANAGE_USER_URL } from './supabaseClient';

export const ROLE_TO_UI: Record<string, string> = {
  Agent: 'agent',
  'Call PIC': 'call_pic',
  Supervisor: 'supervisor',
  Management: 'management',
  Admin: 'admin',
};

export const UI_TO_DB_ROLE: Record<string, string> = {
  agent: 'Agent',
  call_pic: 'Call PIC',
  supervisor: 'Supervisor',
  management: 'Management',
  admin: 'Admin',
};

export interface LiveWorkspaceBundle {
  profiles: Array<{
    id: string;
    email: string;
    username: string;
    password?: string;
    role: string;
    team: string;
    active: boolean;
    preProvisioned?: boolean;
    allowedTabs?: string[] | null;
  }>;
  kamDirectory: Array<Record<string, any>>;
  businessFallback: Array<Record<string, any>>;
  parcels: Record<string, any>;
  sheetRegistry: Array<{ name: string; id: string; tabs: string; status: string }>;
  overflowLog: Array<{ id: string; globalId: string; zone: string; sheetRow: number; status: string; at: Date }>;
  churnWeights: Record<string, { label: string; pts: number }>;
  auditLogs: Array<{ at: Date; actor: string; role: string; action: string; scope: string }>;
  callLogs: Array<Record<string, any>>;
  issues: Array<Record<string, any>>;
  globalFeed: Array<{ issueId: string; caller: string; kind: string; by: string; at: Date; text: string }>;
  issueTaxonomyCatalog?: Array<Record<string, any>>;
  issueTaxonomyLoadError?: string;
}

const PRE_PASSWORDS: Record<string, string> = {
  'golam.muktadir@carrybee.com': '123456Carrybee',
  'sazzad.haider@carrybee.com': 'InboundIQ86139',
  'mahmud.hasan@carrybee.com': 'InboundIQ84258',
  'rakib.c@carrybee.com': 'InboundIQ84625',
  'foysal.tamim@carrybee.com': 'InboundIQ84882',
  'touhidur.rahman@carrybee.com': 'InboundIQ85089',
  'ankon.das@carrybee.com': 'InboundIQ85141',
  'samim.mia@carrybee.com': 'InboundIQ85140',
  'sufian.ahmed@carrybee.com': 'CarrybeeAdmin124',
  'sufi26bd@gmail.com': 'CarrybeeAdmin123',
};

const SHEET_DISPLAY: Record<string, { name: string; tabs: string }> = {
  MASTER_FALLBACK_HUB: {
    name: '01 · Master Inbound Fallback Hub',
    tabs: 'All_Issues_Fallback · Call_Logs · Taxonomy_v4_Ref · Sync_Watch',
  },
  TEAM_BUSINESS_KAM: {
    name: '02 · Business Team (KAM) Sheet',
    tabs: 'Issues (29 cols) · Config_Lists (64 RCs)',
  },
  TEAM_TECH_PRODUCT: {
    name: '03 · Tech & Product Team Sheet',
    tabs: 'Issues (29 cols) · Config_Lists (64 RCs)',
  },
  TEAM_ACCOUNTS: {
    name: '04 · Accounts / Finance Team Sheet',
    tabs: 'Issues (29 cols) · Config_Lists (64 RCs)',
  },
  TEAM_ACTIVATION: {
    name: '05 · Activation Team Sheet',
    tabs: 'Issues (29 cols) · Config_Lists (64 RCs)',
  },
  TEAM_SUPPLY_SAFETY: {
    name: '06 · Supply & Safety Team Sheet',
    tabs: 'Issues (29 cols) · Config_Lists (64 RCs)',
  },
  TEAM_ISSUE_RESOLUTION: {
    name: '07 · Issue Resolution Escalations Sheet',
    tabs: 'Issues (29 cols) · Config_Lists (64 RCs)',
  },
  MERCHANT_KAM_MASTER: {
    name: '08 · Merchant KAM Master (Strict 5-Col)',
    tabs: 'KAM_Merchants (Col A..E only)',
  },
};

function mapKamRow(m: any) {
  return {
    dbId: m.id,
    bizId: m.business_id,
    bizName: m.business_name,
    phone: m.reg_number_norm || m.reg_number_raw,
    kamName: m.kam_name,
    team: m.responsible_team,
    completedTrips: m.completed_trips ?? 0,
    merchantStatus: m.merchant_status || '',
    area: m.area || 'Dhaka',
    health: m.health_status || 'Healthy',
    sentiment: m.last_sentiment || 'Neutral',
    complaints30d: m.complaints_30d ?? 0,
  };
}

function mapOverflowRow(o: any, idx: number) {
  return {
    id: o.overflow_id || `OVF-0${idx + 1}`,
    globalId: o.global_issue_id || o.ticket_id,
    zone: o.zone || 'OSD',
    sheetRow: 2211 + idx,
    status: o.recovery_status || 'Bypassed Sheet -> Supabase Verified',
    at: new Date(o.detected_at || o.created_at || o.cleared_at || Date.now()),
  };
}

function mapCallLogRow(l: any) {
  return {
    dbId: l.id,
    id: l.call_ref || l.id,
    direction: l.call_direction,
    outcome: l.call_outcome,
    startedAt: new Date(l.call_started_at),
    durationSec: l.handle_time_seconds || 0,
    agent: l.agent_name,
    callerType: l.user_type,
    callerName: l.caller_name || `Caller (${l.caller_phone_norm})`,
    phone: l.caller_phone_norm,
    reasonName: l.contact_reason || l.call_outcome,
    theme: l.theme || '',
    overrideUsed: Boolean(l.routing_overridden),
    ticketId: l.linked_ticket_id || null,
    sentiment: l.sentiment || 'Neutral',
    callbackAt: l.callback_scheduled_at ? new Date(l.callback_scheduled_at) : null,
    callbackStatus: l.callback_status || null,
    claimedBy: l.claimed_by_name || null,
    claimedUntil: l.claimed_until ? new Date(l.claimed_until) : null,
    note: l.additional_context || '',
  };
}

function buildEventsByTicket(evResData: any[]) {
const eventsByTicket = new Map<string, Array<{ kind: string; by: string; at: Date; text: string }>>();
for (const ev of evResData || []) {
  const list = eventsByTicket.get(ev.ticket_id) || [];
  const kMap: Record<string, string> = {
    CALL_LOGGED: 'call',
    GLOBAL_PUSHED: 'push',
    TICKET_RAISED: 'raise',
    STAKEHOLDER_SHEET_SYNC: 'sheet',
    GLOBAL_FINAL_RESPONSE: 'resolved',
    CALLER_CONFIRMED_CLOSED: 'closed',
    E16_REOPEN: 'reopen',
    SUPERVISOR_ESCALATE: 'reopen',
    VALIDATION_REJECTED: 'chase',
  };
  list.push({
    kind: kMap[ev.event_type] || 'note',
    by: ev.actor,
    at: new Date(ev.created_at),
    text: ev.note,
  });
  eventsByTicket.set(ev.ticket_id, list);
}

  return eventsByTicket;
}
function mapTicketRow(t: any, tl: any[] = [], feed?: any[]) {
  const isAwaiting = t.crm_status === 'Resolved - Awaiting Caller Confirm';
  const snapshot = t.global_tracker_snapshot || {};
  const trackerIssueStatus = String(snapshot.issue_status || '').trim().toLowerCase();
  const trackerOpsIssueStatus = String(snapshot.ops_issue_status || '').trim().toLowerCase();
  const trackerOpsStatus = String(snapshot.ops_status || '').trim().toLowerCase();
  const hasLayerResponse = Boolean(t.global_layer1_response || snapshot.layer1_response || snapshot.layer2_response || snapshot.layer3_response || snapshot.final_response);
  const kamFeedback = String(snapshot.kam_feedback_status || '').trim().toLowerCase();
  const hasKamFeedback = Boolean(kamFeedback && !['pending', 'waiting', 'not started'].includes(kamFeedback));
  const kamFeedbackPending = !kamFeedback || ['pending', 'waiting', 'not started'].includes(kamFeedback);
  // Tracker's documented ops_issue_status values include New, Picked, In Progress, On Hold, Resolved and Unresolved.
  const pickStatus = String(snapshot.ops_issue_status || '').trim().toLowerCase();
  const pickAcknowledgedExplicit = pickStatus === 'picked';
  const trackerKam = String(snapshot.kam_name || '').trim();
  const assignedKam = String(t.assigned_kam || '').trim();
  const hasKamOwner = Boolean(trackerKam || assignedKam) && !['cm', 'complaint management', 'none', 'unassigned'].includes((trackerKam || assignedKam).toLowerCase());
  // These are Tracker-owned fields from the read API, not inferred from age or CRM timers.
  const pickMissed = snapshot.pick_missed === true;
  const trackerPickAt = snapshot.issue_pick_time || snapshot.business_pick_time || null;
  const pickAcknowledged = Boolean(trackerPickAt) || hasKamOwner || pickAcknowledgedExplicit;
  const trackerResolved = trackerOpsIssueStatus === 'resolved' || trackerOpsStatus === 'completed';
  const hasTrackerFeedbackPhase = (Boolean(snapshot.final_response) && kamFeedbackPending) || (hasKamFeedback && !trackerResolved);
  const trackerUiStatus = hasTrackerFeedbackPhase ? 'KAM feedback'
    : hasLayerResponse || ['in progress', 'picked', 'on hold'].includes(trackerOpsIssueStatus) || ['in progress', 'reopened'].includes(trackerIssueStatus) ? 'In Progress'
    : pickMissed || pickAcknowledged ? 'Acknowledged'
    : trackerResolved ? 'Resolved' : null;
  // CRM closure belongs to InboundIQ; a Tracker issue_status=Closed never closes the CRM ticket.
  const uiStatus = t.crm_status === 'Resolved - Awaiting Caller Confirm' ? 'Resolved'
    : t.crm_status === 'Reopened' ? 'In Progress'
    : t.crm_status === 'Closed' ? 'Closed'
    : t.global_issue_id && trackerUiStatus ? trackerUiStatus : t.crm_status;
  const trackerResolutionDueMs = Date.parse(String(snapshot.sla_resolution_due_at || ''));
  const displayDueAt = t.global_issue_id && Number.isFinite(trackerResolutionDueMs)
    ? new Date(trackerResolutionDueMs)
    : t.sla_due_at ? new Date(t.sla_due_at) : null;
  if (!tl || !tl.length) tl = [
    {
      kind: 'raise',
      by: t.created_by_name || 'System',
      at: new Date(t.created_at),
      text: t.issue_details,
    },
  ];
  if (feed) for (const ev of tl) {
    feed.push({
      issueId: t.ticket_id,
      caller: t.caller_name || t.caller_phone_norm,
      kind: ev.kind,
      by: ev.by,
      at: ev.at,
      text: ev.text,
    });
  }
  const isTrackA = t.track === 'GLOBAL_MX' || t.track === 'DUAL_PUSH';
  return {
    id: t.ticket_id,
    globalId: t.global_issue_id || null,
    track: t.track === 'GLOBAL_MX' ? 'A' : t.track === 'STAKEHOLDER_SHEET' ? 'B' : 'DUAL',
    owner: t.owner_queue,
    callerType: t.user_type,
    callerName: t.caller_name || `Caller (${t.caller_phone_norm})`,
    phone: t.caller_phone_norm,
    kam: t.assigned_kam || 'Complaint Management',
    reasonCode: `M#${String(t.matrix_id || 1).padStart(2, '0')}`,
    reasonName: t.contact_reason,
    callType: t.call_type || '',
    trackerCallType: t.tracker_call_type || '',
    theme: t.theme || 'Other',
    actionTaken: t.action_taken || '',
    gCat: t.global_category || null,
    gSub: t.global_sub_category || null,
    gIssueType: t.global_issue_type || null,
    trackerPushEnabled: t.tracker_push_enabled !== false,
    opsMeta: isTrackA
      ? {
          validation: t.global_validation || 'Pending',
          opsCategory: t.global_ops_category || 'Pending Ops Triage',
          cmAssigned: t.global_cm_assigned || 'Auto-assigning',
          duplicateOf: t.global_duplicate_of || null,
          finalResponse: t.global_final_response || '',
          trackerIssueStatus: t.global_tracker_snapshot?.issue_status || '',
          trackerOpsIssueStatus: t.global_tracker_snapshot?.ops_issue_status || '',
          trackerOpsStatus: t.global_tracker_snapshot?.ops_status || '',
          trackerKamFeedbackStatus: t.global_tracker_snapshot?.kam_feedback_status || '',
          trackerPriorityScale: snapshot.priority_scale || '',
          trackerResolutionDueAt: snapshot.sla_resolution_due_at || '',
          trackerFeedbackDueAt: snapshot.feedback_due_at || '',
          trackerPickDueAt: snapshot.pick_due_at || '',
          trackerPickAt: snapshot.issue_pick_time || snapshot.business_pick_time || '',
          trackerPickMissed: snapshot.pick_missed === true,
        }
      : null,
    prio: t.priority_scale || 'P2',
    trackerPriority: t.tracker_priority || '',
    inboundCcPriorityScale: t.inbound_cc_priority_scale || '',
    inboundCcPriorityCategory: t.inbound_cc_priority_category || '',
    status: uiStatus,
    trackerPickMissed: pickMissed,
    trackerPicked: pickAcknowledged,
    awaitingConfirm: isAwaiting,
    reopened: Boolean(t.reopen_count > 0 && t.crm_status !== 'Closed'),
    reopenCount: t.reopen_count || 0,
    feedbackAttempts: t.feedback_attempts || 0,
    threatChurn: Boolean(t.threat_to_churn),
    overrideReason: t.override_reason || '',
    consignment: t.consignment_id || '',
    extraConsignments: t.extra_consignment_ids || [],
    hub: t.delivery_hub || 'Uttara Hub',
    zone: t.delivery_zone || 'ISD',
    summary: t.issue_details,
    createdAt: new Date(t.created_at),
    dueAt: displayDueAt,
    slaHours: displayDueAt ? Math.max(1, Math.round((displayDueAt.getTime() - new Date(t.created_at).getTime()) / 3600000)) : 2,
    slaLabel: t.sla_label || 'SLA',
    reminderAt: t.reminder_at ? new Date(t.reminder_at) : null,
    reminderNote: t.reminder_note || t.progress_note || '',
    revampPair: t.global_category && t.global_sub_category ? `${t.global_category} › ${t.global_sub_category}` : '',
    accountability: t.derived_accountability || '',
    resolutionSummary: t.resolution_summary || t.global_final_response || '',
    parcelSnapshot: null,
    opsLayers: isTrackA
      ? (() => {
          const layer1 = t.global_layer1_response || snapshot.layer1_response || '';
          const layer2 = t.global_layer2_response || snapshot.layer2_response || '';
          const layer3 = t.global_layer3_response || snapshot.layer3_response || '';
          const finalResponse = t.global_final_response || snapshot.final_response || '';
          const earlierLayerAnswered = (index: number) => index > 0 && (index === 1 ? Boolean(layer1) : Boolean(layer1 || layer2));
          return [
            {
              layer: 'Layer 1 · Hub response',
              by: layer1 ? 'Tracker team' : 'Pending',
              at: snapshot.layer1_response_time ? new Date(snapshot.layer1_response_time) : null,
              text: layer1 || `Awaiting Tracker response${t.global_issue_id ? ` for ${t.global_issue_id}` : ''}.`,
            },
            {
              layer: 'Layer 2 · Cluster Lead',
              by: layer2 ? 'Tracker team' : earlierLayerAnswered(1) ? 'Not needed' : 'Pending',
              at: snapshot.layer2_response_time ? new Date(snapshot.layer2_response_time) : null,
              text: layer2 || (earlierLayerAnswered(1) ? 'Not reached. An earlier layer answered.' : 'Awaiting cluster lead response.'),
            },
            {
              layer: 'Layer 3 · Regional Lead',
              by: layer3 ? 'Tracker team' : earlierLayerAnswered(2) ? 'Not needed' : 'Pending',
              at: snapshot.layer3_response_time ? new Date(snapshot.layer3_response_time) : null,
              text: layer3 || (earlierLayerAnswered(2) ? 'Not reached. An earlier layer answered.' : 'Awaiting regional lead response.'),
            },
            {
              layer: 'Final response',
              by: finalResponse ? 'Tracker team' : 'Pending',
              at: snapshot.final_response_time ? new Date(snapshot.final_response_time) : null,
              text: finalResponse || 'Awaiting Tracker final response.',
            },
          ];
        })()
      : null,
    timeline: tl,
  };
}

// B3: narrowed column lists for workspace reads (mapper-used, real schema columns only).
// crm_tickets + profiles + taxonomy intentionally stay select('*'): their mappers
// use ~50 fields (incl. the tracker snapshot jsonb) and the row counts are small.
const KAM_COLS = 'id,business_id,business_name,reg_number_raw,reg_number_norm,kam_name,responsible_team,completed_trips,merchant_status';
const FALLBACK_COLS = 'business_id,business_name,reg_number_norm,completed_trips';
const CALL_LOG_COLS = 'id,call_ref,agent_name,user_type,caller_name,caller_phone_norm,contact_reason,theme,routing_overridden,linked_ticket_id,sentiment,callback_scheduled_at,callback_status,claimed_by_name,claimed_until,additional_context,call_direction,call_outcome,call_started_at,handle_time_seconds';
const EVENT_COLS = 'ticket_id,event_type,actor,note,created_at';
const AUDIT_COLS = 'actor_name,actor_role,action,scope,created_at';
const CHURN_COLS = 'signal_code,signal_label,weight_points,description';
const SHEET_COLS = 'registry_key,sheet_title,owner_queue,spreadsheet_id,tab_name,sync_status';
const PARCEL_COLS = 'consignment_id,merchant_name,merchant_phone,customer_name,customer_phone,delivery_hub,delivery_zone,last_parcel_status,cod_amount,discrepancy_hint';
const OVERFLOW_COLS = 'overflow_id,ticket_id,global_issue_id,zone,recovery_status,cleared_at';

export async function fetchWorkspaceBundle(): Promise<Partial<LiveWorkspaceBundle>> {
  const [
    profRes,
    kamRes,
    fbRes,
    parcelRes,
    sheetRes,
    ovfRes,
    cwRes,
    auditRes,
    clRes,
    tktRes,
    evRes,
    taxonomyRes,
  ] = await Promise.all([
    supabase.from('profiles').select('*').order('created_at', { ascending: true }),
    supabase.from('merchant_kam_directory').select(KAM_COLS).order('business_id', { ascending: true }),
    supabase.from('merchant_business_fallback').select(FALLBACK_COLS).order('business_id', { ascending: true }),
    supabase.from('parcel_lookup_cache').select(PARCEL_COLS),
    supabase.from('sheet_registry').select(SHEET_COLS),
    // This table has no detected_at column in the deployed schema; avoid a
    // PostgREST 400 and sort the stable overflow identifier instead.
    supabase.from('global_overflow_watch').select(OVERFLOW_COLS).order('overflow_id', { ascending: false }),
    supabase.from('churn_score_config').select(CHURN_COLS),
    supabase.from('audit_logs').select(AUDIT_COLS).order('created_at', { ascending: false }).limit(50),
    supabase.from('call_logs').select(CALL_LOG_COLS).order('call_started_at', { ascending: false }).limit(200),
    supabase.from('crm_tickets').select('*').order('created_at', { ascending: false }).limit(200),
    supabase.from('crm_ticket_events').select(EVENT_COLS).order('created_at', { ascending: true }).limit(500),
    supabase.from('issue_taxonomy_catalog').select('*').order('category_name').order('subcategory_name'),
  ]);

  // Keep failures in adjacent CRM feeds from aborting independent reference data.
  // In particular, the Call Desk taxonomy must still hydrate if a ticket/event
  // query fails because of an unrelated schema or policy issue.
  if (clRes.error) console.warn('Could not load call logs:', clRes.error.message);
  if (tktRes.error) console.warn('Could not load tickets:', tktRes.error.message);
  if (evRes.error) console.warn('Could not load ticket events:', evRes.error.message);

  const out: Partial<LiveWorkspaceBundle> = {};
  // Prefer the same-origin Worker read: it is the production data path and can
  // use the server-side Supabase key, avoiding browser-session/RLS differences.
  // Fall back to the authenticated browser read if the Worker is unavailable or
  // returns no rows, so a stale Worker config cannot hide a working DB catalog.
  let workerFailure = '';
  try {
    const response = await callWorkerApi('/api/taxonomy/catalog', { cache: 'no-store' });
    if (!response.ok) throw new Error(`Catalog API returned HTTP ${response.status}`);
    const payload = await response.json() as { rows?: Array<Record<string, any>>; count?: number; project?: string };
    const workerRows = Array.isArray(payload.rows) ? payload.rows : [];
    if (workerRows.length) {
      out.issueTaxonomyCatalog = workerRows;
      out.issueTaxonomyLoadError = '';
      console.info(`Loaded ${workerRows.length} active issue taxonomy entries from Worker project ${payload.project || 'unknown'}.`);
    } else {
      workerFailure = `Worker project ${payload.project || 'unknown'} returned 0 active rows.`;
    }
  } catch (error) {
    workerFailure = error instanceof Error ? error.message : String(error);
  }
  if (!out.issueTaxonomyCatalog) {
    const directRows = (taxonomyRes.data || []).filter((row: any) => row.lifecycle_status === 'active');
    out.issueTaxonomyCatalog = directRows;
    out.issueTaxonomyLoadError = directRows.length
      ? ''
      : `No active taxonomy rows returned. ${workerFailure || 'Worker returned no rows.'} Direct Supabase read: ${taxonomyRes.error?.message || `${(taxonomyRes.data || []).length} rows, 0 active`}.`;
    if (!directRows.length) console.error('Could not load issue taxonomy catalog:', out.issueTaxonomyLoadError);
  }

  if (profRes.data && profRes.data.length > 0) {
    out.profiles = profRes.data.map((p: any) => ({
      id: p.id,
      email: p.email,
      username: p.username,
      password: PRE_PASSWORDS[String(p.email).toLowerCase()] || '••••••••••••',
      role: ROLE_TO_UI[p.role] || 'agent',
      team: p.team_id || 'Inbound Desk A',
      active: Boolean(p.is_active),
      preProvisioned: true,
      allowedTabs: Array.isArray(p.allowed_tabs) ? p.allowed_tabs : null,
    }));
  }

  if (kamRes.data && kamRes.data.length > 0) {
    out.kamDirectory = kamRes.data.map(mapKamRow);
  }

  if (fbRes.data && fbRes.data.length > 0) {
    out.businessFallback = fbRes.data.map((m: any) => ({
      bizId: m.business_id,
      bizName: m.business_name,
      phone: m.reg_number_norm,
      completedTrips: m.completed_trips ?? 0,
      area: m.area || 'Dhaka',
      health: m.health_status || 'Onboarding',
      sentiment: m.last_sentiment || 'Neutral',
      complaints30d: m.complaints_30d ?? 0,
    }));
  }

  if (parcelRes.data && parcelRes.data.length > 0) {
    const pmap: Record<string, any> = {};
    for (const p of (parcelRes.data as any[])) {
      pmap[p.consignment_id] = {
        id: p.consignment_id,
        bizName: p.business_name,
        recipient: p.recipient_name,
        recPhone: p.recipient_phone,
        hub: p.hub_name,
        zone: p.zone,
        cod: Number(p.cod_amount || 0),
        status: p.current_status,
        rider: p.rider_info,
        otp: p.otp_state,
      };
    }
    out.parcels = pmap;
  }

  if (sheetRes.data && sheetRes.data.length > 0) {
    out.sheetRegistry = sheetRes.data.map((s: any) => {
      const disp = SHEET_DISPLAY[s.sheet_key] || { name: s.sheet_name, tabs: s.tab_name };
      return {
        name: disp.name,
        id: s.spreadsheet_id,
        tabs: disp.tabs,
        status: s.status || 'Connected',
      };
    });
  }

  if (ovfRes.data && ovfRes.data.length > 0) {
    out.overflowLog = ovfRes.data.map(mapOverflowRow);
  }

  if (cwRes.data && cwRes.data.length > 0) {
    const cw: Record<string, { label: string; pts: number }> = {};
    for (const c of (cwRes.data as any[])) {
      const shortMap: Record<string, string> = {
        THREAT_CHURN: 'T',
        RECURRING_30D: 'R',
        REPEAT_NEG_SENTIMENT: 'N',
        SLA_BREACHED_OPEN: 'U',
        FAILED_CALLBACK_STREAK: 'F',
        DECLINING_TRIPS: 'D',
      };
      // Older or partially migrated churn rows may not have signal_key. Do not
      // let an unrelated config row throw and abort the entire workspace bundle
      // after the taxonomy has already loaded successfully.
      const signalKey = String(c.signal_key || '').trim();
      if (!signalKey) continue;
      const code = shortMap[signalKey] || signalKey.slice(0, 1);
      cw[code] = { label: c.label, pts: Number(c.points) };
    }
    out.churnWeights = cw;
  }

  if (auditRes.data && auditRes.data.length > 0) {
    out.auditLogs = auditRes.data.map((a: any) => ({
      at: new Date(a.created_at),
      actor: a.actor_name,
      role: a.actor_role,
      action: a.action,
      scope: a.scope,
    }));
  }

  if (clRes.data && clRes.data.length > 0) {
    out.callLogs = clRes.data.map(mapCallLogRow);
  }

  if (tktRes.data && tktRes.data.length > 0) {
    const eventsByTicket = buildEventsByTicket(evRes.data || []);
    const feed: Array<{ issueId: string; caller: string; kind: string; by: string; at: Date; text: string }> = [];

    out.issues = tktRes.data.map((t: any) => mapTicketRow(t, eventsByTicket.get(t.ticket_id) || [], feed));

    feed.sort((a, b) => b.at.getTime() - a.at.getTime());
    out.globalFeed = feed;
  }

  return out;
}

export interface LiveChange { table: string; id: string; }

export async function fetchIncrementalBundle(changes: LiveChange[]): Promise<{ bundle: Partial<LiveWorkspaceBundle>; deletions: LiveChange[] }> {
  const bundle: Partial<LiveWorkspaceBundle> = {};
  const deletions: LiveChange[] = [];
  const idsByTable = new Map<string, string[]>();
  for (const c of changes) {
    const list = idsByTable.get(c.table) || [];
    if (!list.includes(c.id)) list.push(c.id);
    idsByTable.set(c.table, list);
  }
  const jobs: Array<Promise<void>> = [];

  const ticketIds = idsByTable.get('crm_tickets');
  if (ticketIds?.length) {
    jobs.push((async () => {
      const [tRes, eRes] = await Promise.all([
        supabase.from('crm_tickets').select('*').in('ticket_id', ticketIds),
        supabase.from('crm_ticket_events').select(EVENT_COLS).in('ticket_id', ticketIds).order('created_at', { ascending: true }),
      ]);
      if (tRes.error) throw new Error(tRes.error.message);
      const eventsByTicket = buildEventsByTicket(eRes.data || []);
      const feed: Array<{ issueId: string; caller: string; kind: string; by: string; at: Date; text: string }> = [];
      bundle.issues = (tRes.data || []).map((t: any) => mapTicketRow(t, eventsByTicket.get(t.ticket_id) || [], feed));
      bundle.globalFeed = feed;
      const found = new Set((tRes.data || []).map((t: any) => String(t.ticket_id)));
      for (const id of ticketIds) if (!found.has(id)) deletions.push({ table: 'crm_tickets', id });
    })());
  }

  const callIds = idsByTable.get('call_logs');
  if (callIds?.length) {
    jobs.push((async () => {
      const { data, error } = await supabase.from('call_logs').select(CALL_LOG_COLS).in('id', callIds).order('call_started_at', { ascending: false });
      if (error) throw new Error(error.message);
      bundle.callLogs = (data || []).map(mapCallLogRow);
      const found = new Set((data || []).map((l: any) => String(l.id)));
      for (const id of callIds) if (!found.has(id)) deletions.push({ table: 'call_logs', id });
    })());
  }

  const kamIds = idsByTable.get('merchant_kam_directory');
  if (kamIds?.length) {
    jobs.push((async () => {
      const { data, error } = await supabase.from('merchant_kam_directory').select(KAM_COLS).in('id', kamIds).order('business_id', { ascending: true });
      if (error) throw new Error(error.message);
      bundle.kamDirectory = (data || []).map(mapKamRow);
      const found = new Set((data || []).map((m: any) => String(m.id)));
      for (const id of kamIds) if (!found.has(id)) deletions.push({ table: 'merchant_kam_directory', id });
    })());
  }

  const ovfIds = idsByTable.get('global_overflow_watch');
  if (ovfIds?.length) {
    jobs.push((async () => {
      const { data, error } = await supabase.from('global_overflow_watch').select(OVERFLOW_COLS).in('overflow_id', ovfIds).order('overflow_id', { ascending: false });
      if (error) throw new Error(error.message);
      bundle.overflowLog = (data || []).map(mapOverflowRow);
      const found = new Set((data || []).map((o: any) => String(o.overflow_id)));
      for (const id of ovfIds) if (!found.has(id)) deletions.push({ table: 'global_overflow_watch', id });
    })());
  }

  await Promise.all(jobs);
  return { bundle, deletions };
}

export async function searchTicketsOnServer(term: string): Promise<any[]> {
  const t = String(term || '').trim();
  if (t.length < 3) return [];
  let safe = t.replace(/[%_,()*]/g, ' ').trim();
  if (!safe) return [];
  const termDigits = safe.replace(/\D/g, '');
  if (/^8801\d{9}$/.test(termDigits)) safe = '01' + termDigits.slice(4);
  const pattern = `"%${safe}%"`;
  const orFilter = ['ticket_id', 'global_issue_id', 'caller_phone_norm', 'consignment_id', 'caller_name']
    .map(c => `${c}.ilike.${pattern}`).join(',');
  const { data, error } = await supabase.from('crm_tickets').select('*').or(orFilter).order('created_at', { ascending: false }).limit(20);
  if (error) throw new Error(error.message);
  if (!data?.length) return [];
  const ids = data.map((r: any) => r.ticket_id);
  const { data: evData } = await supabase.from('crm_ticket_events').select(EVENT_COLS).in('ticket_id', ids).order('created_at', { ascending: true });
  const eventsByTicket = buildEventsByTicket(evData || []);
  return data.map((r: any) => mapTicketRow(r, eventsByTicket.get(r.ticket_id) || [], undefined));
}

function assertSaved(operation: string, error: { message: string } | null, count?: number | null) {
  if (error) {
    console.error(`[InboundIQ] ${operation} failed`, error);
    window.dispatchEvent(new CustomEvent('inboundiq:persistence-error', { detail: { operation, message: error.message } }));
    throw new Error(`${operation} failed: ${error.message}`);
  }
  if (count === 0) {
    const message = 'No matching row was updated (it may be hidden by permissions or no longer exist).';
    window.dispatchEvent(new CustomEvent('inboundiq:persistence-error', { detail: { operation, message } }));
    throw new Error(`${operation} failed: ${message}`);
  }
}

function dbTrack(track: string) {
  return track === 'A' || track === 'GLOBAL_MX' ? 'GLOBAL_MX'
    : track === 'B' || track === 'STAKEHOLDER_SHEET' ? 'STAKEHOLDER_SHEET' : 'DUAL_PUSH';
}

function dbPriorityScale(value: string) {
  return ['P1', 'P2', 'P3', 'P4'].includes(value) ? value : 'P2';
}

function dbPriority(value: string) {
  const scale = dbPriorityScale(value);
  return scale === 'P1' ? 'Urgent' : scale === 'P2' ? 'High' : scale === 'P3' ? 'Medium' : 'Low';
}

function dbCallOutcome(value: string, direction: string) {
  if (value === 'outgoing' || (direction === 'Outgoing' && value === 'Successfully Connected')) return 'Outgoing Call';
  if (value === 'dropped') return 'Call Dropped After Answer';
  if (value === 'callback') return 'Callback Requested';
  if (value === 'no_answer') return 'No Answer / Unreachable';
  if (value === 'connected' || value === 'Successfully Connected') return 'Successfully Connected';
  return ['Successfully Connected', 'Call Dropped After Answer', 'Callback Requested', 'Outgoing Call', 'No Answer / Unreachable'].includes(value) ? value : 'Successfully Connected';
}

export async function persistCallLog(log: Record<string, any>, profileId?: string, teamId = 'Inbound Desk A'): Promise<string> {
  const phone = String(log.phone || 'Unknown');
  const norm = phone.replace(/\D/g, '').replace(/^8801/, '01') || phone;
  const callType = ['Issue', 'Request', 'Inquiry', 'Complaint', 'None'].includes(log.callType) ? log.callType : log.ticketId ? 'Issue' : 'Inquiry';
  const rawUserType = String(log.callerType || '').replace(' (Unverified E-02)', '');
  const allowedUserTypes = ['Existing Merchant', 'New Merchant', 'Potential Merchant', 'Customer', 'Churn Merchant', 'LE', 'Undefined', 'S&C'];
  const userType = rawUserType === 'Delivery Agent' ? 'S&C' : allowedUserTypes.includes(rawUserType) ? rawUserType : 'Existing Merchant';
  const row = {
    call_ref: String(log.id || `CALL-${Date.now()}`),
    agent_id: profileId || null,
    agent_name: log.agent || 'Agent',
    team_id: teamId,
    call_direction: log.direction === 'Outgoing' ? 'Outgoing' : 'Incoming',
    call_outcome: dbCallOutcome(log.outcome || '', log.direction || 'Incoming'),
    call_started_at: (log.startedAt instanceof Date ? log.startedAt : new Date(log.startedAt || Date.now())).toISOString(),
    caller_phone_norm: norm,
    caller_name: log.callerName || null,
    user_type: userType,
    user_type_unverified: Boolean(log.userTypeUnverified),
    merchant_id: log.merchantId || null,
    merchant_tier: log.merchantTier || 'N/A',
    assigned_kam: log.kam || null,
    responsible_team: log.responsibleTeam || null,
    sentiment: ['Positive','Neutral','Concerned','Dissatisfied'].includes(log.sentiment) ? log.sentiment : 'Neutral',
    call_type: callType,
    matrix_id: Number(log.matrixId || String(log.reasonCode || '').replace(/\D/g, '')) || null,
    contact_reason: log.reasonName || 'Unclassified',
    theme: log.theme || 'Other',
    action_taken: log.actionTaken || 'Call logged',
    routing_outcome: ['GLOBAL_API', 'STAKEHOLDER_SHEET', 'DUAL_PUSH', 'FCR_NO_TICKET', 'REDIRECT_TO_MERCHANT', 'LINKED_FOLLOWUP', 'LOG_ONLY_OUTCOME'].includes(log.routingOutcome)
      ? log.routingOutcome
      : log.ticketId ? 'GLOBAL_API' : 'LOG_ONLY_OUTCOME',
    linked_ticket_id: log.ticketId || null,
    additional_context: log.note || '',
    handle_time_seconds: Number(log.durationSec || 0),
    threat_to_churn: Boolean(log.threatToChurn),
    callback_scheduled_at: log.callbackAt ? new Date(log.callbackAt).toISOString() : null,
    callback_status: log.callbackStatus || null,
    routing_overridden: Boolean(log.overrideUsed),
  };
  const { data, error } = await supabase.from('call_logs').upsert(row, { onConflict: 'call_ref' }).select('id').single();
  assertSaved('Save call log', error);
  if (!data?.id) throw new Error('Save call log failed: Supabase did not return the call record ID.');
  return data.id;
}

export interface CallbackMutationResult {
  ok: boolean;
  reason?: string;
  claimed_by?: string | null;
  claimed_by_name?: string | null;
  claimed_until?: string | null;
  callback_status?: string | null;
  callback_scheduled_at?: string | null;
}

export async function persistCallbackClaim(
  callId: string,
  claimedByName: string | null,
  claimedById: string | null,
  claimedUntil: Date | null,
  callbackStatus?: string
): Promise<CallbackMutationResult> {
  const action = callbackStatus === 'Completed' ? 'complete' : claimedById && claimedUntil ? 'claim' : 'release';
  const { data, error } = await supabase.rpc('fn_manage_callback', {
    p_call_ref: callId,
    p_action: action,
    p_claimed_by_name: claimedByName,
  });
  if (error) {
    assertSaved('Update callback', error);
    return { ok: false, reason: error.message };
  }
  const result = data as CallbackMutationResult;
  if (!result?.ok && result?.reason !== 'locked' && result?.reason !== 'not_found' && result?.reason !== 'not_active' && result?.reason !== 'not_claim_owner_or_inactive' && result?.reason !== 'not_claimed_or_inactive') {
    assertSaved('Update callback', { message: 'Unexpected response from callback service.' });
  }
  return result;
}

export async function persistCallbackSnooze(callId: string): Promise<CallbackMutationResult> {
  const { data, error } = await supabase.rpc('fn_manage_callback', {
    p_call_ref: callId,
    p_action: 'snooze',
    p_claimed_by_name: null,
  });
  if (error) {
    assertSaved('Snooze callback', error);
    return { ok: false, reason: error.message };
  }
  return (data || { ok: false, reason: 'no_response' }) as CallbackMutationResult;
}

export async function persistNewTicket(issue: Record<string, any>, profileId?: string, teamId = 'Inbound Desk A', callLogId?: string): Promise<void> {
  const phone = String(issue.phone || 'Unknown');
  const norm = phone.replace(/\D/g, '').replace(/^8801/, '01') || phone;
  const matrixId = Number(String(issue.reasonCode || 'M#01').replace(/\D/g, '')) || 1;
  const track = dbTrack(issue.track);
  const dueAt = issue.dueAt ? new Date(issue.dueAt).toISOString() : new Date(Date.now() + 2 * 3600000).toISOString();
  const priorityScale = dbPriorityScale(issue.prio || 'P2');
  const row = {
    ticket_id: issue.id,
    call_log_id: callLogId || null,
    created_by: profileId || null,
    created_by_name: issue.timeline?.[0]?.by || 'Agent',
    team_id: teamId,
    caller_phone_norm: norm,
    caller_name: issue.callerName || null,
    user_type: (() => { const value = String(issue.callerType || 'Existing Merchant').replace(' (Unverified E-02)', ''); const allowed = ['Existing Merchant', 'New Merchant', 'Potential Merchant', 'Customer', 'Churn Merchant', 'LE', 'Undefined', 'S&C']; return value === 'Delivery Agent' ? 'S&C' : allowed.includes(value) ? value : 'Existing Merchant'; })(),
    assigned_kam: issue.kam || null,
    consignment_id: issue.consignment || null,
    extra_consignment_ids: issue.extraConsignments || [],
    delivery_hub: issue.hub || null,
    delivery_zone: issue.zone || null,
    call_type: issue.callType || 'Issue',
    tracker_call_type: issue.trackerCallType || (['Issue', 'Complaint'].includes(String(issue.callType || '')) ? 'Issue' : issue.callType || null),
    tracker_priority: issue.trackerPriority || null,
    inbound_cc_priority_scale: issue.inboundCcPriorityScale || null,
    inbound_cc_priority_category: issue.inboundCcPriorityCategory || null,
    matrix_id: matrixId,
    contact_reason: issue.reasonName || 'Unclassified',
    theme: issue.theme || 'Other',
    contact_reason_theme: `${issue.reasonName || 'Unclassified'} › ${issue.theme || 'Other'}`,
    action_taken: issue.actionTaken || null,
    issue_details: issue.summary || 'Issue raised from call desk',
    priority: dbPriority(priorityScale),
    priority_scale: priorityScale,
    threat_to_churn: Boolean(issue.threatChurn),
    track,
    owner_queue: issue.owner || 'Operations',
    routing_overridden: Boolean(issue.overrideReason),
    override_reason: issue.overrideReason || null,
    handover_status: 'Handed Over',
    handed_over_at: new Date().toISOString(),
    global_issue_id: issue.globalId || null,
    global_category: issue.gCat || null,
    global_sub_category: issue.gSub || null,
    global_issue_type: issue.gIssueType || null,
    tracker_push_enabled: issue.trackerPushEnabled !== false,
    global_sync_status: issue.pushBlocked ? 'FAILED' : (track === 'GLOBAL_MX' || track === 'DUAL_PUSH') ? (issue.trackerPushEnabled === false ? 'SKIPPED' : 'PENDING') : null,
    global_validation: issue.pushBlocked || null,
    global_ops_status: (track === 'GLOBAL_MX' || track === 'DUAL_PUSH') && issue.trackerPushEnabled !== false ? 'Open' : null,
    target_sheet_key: issue.routeClass !== 'internal' && (track === 'STAKEHOLDER_SHEET' || track === 'DUAL_PUSH') ? mapOwnerToSheetKey(issue.owner || '') : null,
    sheet_sync_status: issue.routeClass === 'internal' ? null : (track === 'STAKEHOLDER_SHEET' || track === 'DUAL_PUSH') ? 'PENDING' : null,
    crm_status: 'Open',
    sla_due_at: dueAt,
    sla_label: issue.slaLabel || '2h SLA',
    reminder_at: issue.reminderAt ? new Date(issue.reminderAt).toISOString() : null,
    reminder_note: issue.reminderNote || null,
    idempotency_key: issue.idempotencyKey || `CRM-${issue.id}`,
  };
  const { error } = await supabase.from('crm_tickets').upsert(row, { onConflict: 'ticket_id' });
  assertSaved('Save ticket', error);

  if (issue.timeline?.length) {
    const events = issue.timeline.map((ev: any, index: number) => ({
      ticket_id: issue.id,
      event_key: `${issue.id}:initial:${index}`,
      event_type: ev.kind === 'push' ? 'GLOBAL_PUSHED' : ev.kind === 'call' ? 'CALL_LOGGED' : 'TICKET_RAISED',
      actor: ev.by || 'Agent',
      note: ev.text || '',
    }));
    const { error: eventError } = await supabase.from('crm_ticket_events').upsert(events, { onConflict: 'event_key', ignoreDuplicates: true });
    assertSaved('Save ticket timeline', eventError);
  }

  if (!issue.pushBlocked && issue.trackerPushEnabled !== false && (
    track === 'GLOBAL_MX' || track === 'DUAL_PUSH' ||
    (issue.routeClass !== 'internal' && track === 'STAKEHOLDER_SHEET')
  )) {
    // The Worker verifies ticket ownership and queues through its service-role client.
    // Never write sync_outbox directly from this browser session: user RLS is intentionally restrictive.
    callWorkerApi('/api/outbox/queue', { method: 'POST', body: JSON.stringify({ ticket_id: issue.id }) }).then(async (response) => {
      if (!response.ok) {
        const detail = await response.json().catch(() => null) as { error?: string; code?: string; detail?: string } | null;
        const suffix = detail?.code ? ` (${detail.code})` : detail?.detail ? `: ${detail.detail}` : detail?.error ? `: ${detail.error}` : '';
        const message = `Outbox queue request failed: HTTP ${response.status}${suffix}`;
        console.error(`[InboundIQ] ${message}`);
        window.dispatchEvent(new CustomEvent('inboundiq:persistence-error', { detail: { operation: 'Start external sync', message } }));
      }
    }).catch((error) => {
      const message = error instanceof Error ? error.message : String(error);
      console.error('[InboundIQ] Outbox queue request failed', error);
      window.dispatchEvent(new CustomEvent('inboundiq:persistence-error', { detail: { operation: 'Start external sync', message } }));
    });
  }
}

function mapOwnerToSheetKey(owner: string): string {
  if (owner.includes('Business') || owner.includes('KAM')) return 'TEAM_BUSINESS_KAM';
  if (owner.includes('Tech')) return 'TEAM_TECH_PRODUCT';
  if (owner.includes('Accounts')) return 'TEAM_ACCOUNTS';
  if (owner.includes('Activation')) return 'TEAM_ACTIVATION';
  if (owner.includes('Supply')) return 'TEAM_SUPPLY_SAFETY';
  if (owner.includes('Issue Resolution') || /^IR(?:\b|\s)/i.test(owner)) return 'TEAM_ISSUE_RESOLUTION';
  if (owner.includes('Central Sort') || /\bTNL\b/i.test(owner)) return 'TEAM_CENTRAL_TNL';
  return 'MASTER_FALLBACK_HUB';
}

export async function persistTicketUpdate(
  ticketId: string,
  updates: Record<string, any>,
  event?: { type: string; actor: string; note: string }
) {
  const mapped = { ...updates };
  if ('responsible_team' in mapped) { mapped.owner_queue = mapped.responsible_team; delete mapped.responsible_team; }
  if ('followup_reminder_at' in mapped) { mapped.reminder_at = mapped.followup_reminder_at; delete mapped.followup_reminder_at; }
  if ('track' in mapped) mapped.track = dbTrack(mapped.track);
  if ('priority' in mapped && !('priority_scale' in mapped)) {
    const value = String(mapped.priority);
    if (['P1', 'P2', 'P3', 'P4'].includes(value)) {
      mapped.priority_scale = value;
      mapped.priority = dbPriority(value);
    }
  }
  if ('priority_scale' in mapped) mapped.priority = dbPriority(mapped.priority_scale);
  const { error, count } = await supabase.from('crm_tickets').update({ ...mapped, updated_at: new Date().toISOString() }, { count: 'exact' }).eq('ticket_id', ticketId);
  assertSaved('Update ticket', error, count);
  if (event) {
    const eventKey = `${ticketId}:event:${encodeURIComponent(`${event.type}|${event.actor}|${event.note}`)}`;
    const { error: eventError } = await supabase.from('crm_ticket_events').upsert(
      { ticket_id: ticketId, event_key: eventKey, event_type: event.type, actor: event.actor, note: event.note },
      { onConflict: 'event_key', ignoreDuplicates: true }
    );
    assertSaved('Save ticket event', eventError);
  }
}

export async function persistKamMerchant(m: {
  bizId: string;
  bizName: string;
  phone: string;
  kamName: string;
  team: string;
  completedTrips: number;
  merchantStatus?: string;
}) {
  const norm = m.phone.replace(/\D/g, '').replace(/^8801/, '01');
  const { error } = await supabase.from('merchant_kam_directory').upsert(
    {
      business_id: m.bizId,
      business_name: m.bizName,
      reg_number_raw: m.phone,
      reg_number_norm: norm,
      kam_name: m.kamName,
      responsible_team: m.team,
      completed_trips: m.completedTrips,
      ...(m.merchantStatus ? { merchant_status: m.merchantStatus } : {}),
    },
    { onConflict: 'reg_number_norm' }
  );
  assertSaved('Save merchant directory entry', error);
}

export async function persistBusinessFallbackBulk(rows: { bizId: string; bizName: string; phone: string; completedTrips: number }[]) {
  for (let i = 0; i < rows.length; i += 200) {
    const chunk = rows.slice(i, i + 200).map(r => ({
      business_id: r.bizId,
      business_name: r.bizName,
      reg_number_norm: r.phone.replace(/\D/g, '').replace(/^8801/, '01'),
      completed_trips: r.completedTrips,
    }));
    const { error } = await supabase.from('merchant_business_fallback').insert(chunk);
    assertSaved('Import fallback businesses', error);
  }
}

export async function persistOverflowSimulation(ovf: {
  id: string;
  globalId: string;
  zone: string;
  sheetRow: number;
  status: string;
}) {
  const { error } = await supabase.from('global_overflow_watch').upsert(
    {
      overflow_id: ovf.id,
      global_issue_id: ovf.globalId,
      zone: ovf.zone,
      failure_type: 'OSD_GRID_LIMIT_EXCEEDED',
      issue_summary: `Simulated OSD row ${ovf.sheetRow} overflow — ${ovf.globalId} safely persisted in Supabase`,
      recovery_status: ovf.status,
    },
    { onConflict: 'overflow_id' }
  );
  assertSaved('Save overflow monitor record', error);
}

export async function persistChurnWeights(weights: Record<string, { label: string; pts: number }>, actorName: string) {
  const codeToKey: Record<string, string> = {
    T: 'THREAT_CHURN',
    R: 'RECURRING_30D',
    N: 'REPEAT_NEG_SENTIMENT',
    U: 'SLA_BREACHED_OPEN',
    F: 'FAILED_CALLBACK_STREAK',
    D: 'DECLINING_TRIPS',
  };
  for (const [code, obj] of Object.entries(weights)) {
    const key = codeToKey[code];
    if (!key) continue;
    const { error } = await supabase
      .from('churn_score_config')
      .update({ points: obj.pts, updated_by_name: actorName, updated_at: new Date().toISOString() })
      .eq('signal_key', key);
    assertSaved('Update churn score configuration', error);
  }
  const { error: auditError } = await supabase.from('audit_logs').insert({
    actor_name: actorName,
    actor_role: 'Admin',
    action: 'CONFIG_UPDATE',
    scope:
      'Updated Churn Risk Score Weights: ' +
      Object.entries(weights)
        .map(([k, v]) => `${k}=+${v.pts}`)
        .join(', '),
  });
  assertSaved('Write configuration audit event', auditError);
}

export async function logCsvExportAudit(scopeLabel: string, rowCount: number, filename: string) {
  const response = await callWorkerApi('/api/exports/audit', {
    method: 'POST',
    body: JSON.stringify({
      scope: `${scopeLabel} (${rowCount} rows · UTF-8 BOM)`,
      row_count: rowCount,
      filename,
    }),
  });
  if (!response.ok) throw new Error(`Export audit failed: HTTP ${response.status}`);
}

export async function updateUserMenuAccess(userId: string, allowedTabs: string[] | null): Promise<{ ok: boolean; error?: string }> {
  const resp = await callWorkerApi('/api/admin/user-menu-access', {
    method: 'PUT',
    body: JSON.stringify({ user_id: userId, allowed_tabs: allowedTabs }),
  });
  const json = (await resp.json().catch(() => ({}))) as { error?: string };
  return resp.ok ? { ok: true } : { ok: false, error: json.error || `HTTP ${resp.status}` };
}

export async function fetchUiThemePrefs(): Promise<{ enabled: any }> {
  const defaults = { light: { v1: true, v2: true, v3: true, v4: true }, dark: { v1: true, v2: true, v3: true } };
  try {
    const resp = await callWorkerApi('/api/ui-theme-prefs');
    if (!resp.ok) return { enabled: defaults };
    const json = (await resp.json().catch(() => ({}))) as { enabled?: any };
    return { enabled: json.enabled && typeof json.enabled === 'object' ? json.enabled : defaults };
  } catch (e) { return { enabled: defaults }; }
}

export async function saveUiThemePrefs(enabled: any): Promise<{ ok: boolean; enabled?: any; error?: string }> {
  const resp = await callWorkerApi('/api/admin/ui-theme-prefs', { method: 'PUT', body: JSON.stringify({ enabled }) });
  const json = (await resp.json().catch(() => ({}))) as { enabled?: any; error?: string };
  return resp.ok ? { ok: true, enabled: json.enabled || enabled } : { ok: false, error: json.error || `HTTP ${resp.status}` };
}

export async function adminManageUser(payload: Record<string, any>): Promise<{ ok: boolean; user_id?: string; error?: string }> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return { ok: false, error: 'Not signed in' };

  const resp = await fetch(ADMIN_MANAGE_USER_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  const json = (await resp.json().catch(() => ({}))) as { error?: string; user_id?: string };
  if (!resp.ok) {
    return { ok: false, error: json.error || `HTTP ${resp.status}` };
  }
  return { ok: true, user_id: json.user_id };
}

export async function saveIssueTaxonomyEntry(entry: Record<string, any>) {
  const payload = {
    category_name: String(entry.category_name || '').trim(),
    subcategory_name: String(entry.subcategory_name || '').trim(),
    lifecycle_status: entry.lifecycle_status === 'active' ? 'active' : 'draft',
    route_class: entry.route_class || 'unconfigured',
    resolution_rule: String(entry.resolution_rule || '').trim(),
    when_to_select: String(entry.when_to_select || '').trim(),
    priority: entry.priority || '',
    sla_isd: String(entry.sla_isd || ''), sla_osd: String(entry.sla_osd || ''), sla_ctg: String(entry.sla_ctg || ''),
    tracker_supported: Boolean(entry.tracker_supported),
    source_reference: 'CRM Admin', created_by: entry.created_by || null, updated_at: new Date().toISOString(),
  };
  if (!payload.category_name || !payload.subcategory_name) throw new Error('Category and subcategory are required.');
  const { error } = await supabase.from('issue_taxonomy_catalog').upsert(payload, { onConflict: 'category_name,subcategory_name' });
  assertSaved('Save issue taxonomy entry', error);
  const { error: auditError } = await supabase.from('audit_logs').insert({ actor_name: String(entry.actor_name || 'CRM Admin'), actor_role: 'Admin', action: payload.lifecycle_status === 'active' ? 'TAXONOMY_ACTIVATE' : 'TAXONOMY_DRAFT', scope: `${payload.category_name} > ${payload.subcategory_name} · ${payload.route_class}` });
  if (auditError) console.warn('Taxonomy saved but audit event did not persist:', auditError.message);
}

export async function importIssueTaxonomyReference(): Promise<{ imported: number; categories: number }> {
  const response = await callWorkerApi('/api/admin/taxonomy/import-reference', { method: 'POST', body: JSON.stringify({}) });
  const json = await response.json().catch(() => ({})) as { error?: string; imported?: number; categories?: number };
  if (!response.ok) throw new Error(json.error || `HTTP ${response.status}`);
  return { imported: Number(json.imported || 0), categories: Number(json.categories || 0) };
}
