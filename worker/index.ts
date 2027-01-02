import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import type { Env, CallerProfile } from './types';
import { getGoogleAccessToken, appendSheetRow, readSheetRange } from './sheets';
import { verifyPoolerConnection } from './db';
import { getTrackerApprovedPair } from '../src/trackerAllowlist';

type AppVariables = {
  profile: CallerProfile;
  supabaseAdmin: SupabaseClient;
};

const app = new Hono<{ Bindings: Env; Variables: AppVariables }>();

app.use('/api/*', cors());

function createSupabaseAdmin(env: Env): SupabaseClient {
  const key = env.CRM_SUPABASE_SERVICE_ROLE_KEY || env.CRM_SUPABASE_ANON_KEY;
  return createClient(env.CRM_SUPABASE_URL, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function createSupabaseUserClient(env: Env, bearerToken: string): SupabaseClient {
  return createClient(env.CRM_SUPABASE_URL, env.CRM_SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${bearerToken}` } },
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function parseCatalogPair(contactReason: unknown): { category: string; subcategory: string } | null {
  const parts = String(contactReason || '').split(' › ');
  if (parts.length !== 2) return null;
  const [category, subcategory] = parts.map((part) => part.trim());
  return category && subcategory ? { category, subcategory } : null;
}

async function isTrackerApprovedPair(sb: SupabaseClient, contactReason: unknown): Promise<boolean> {
  const pair = parseCatalogPair(contactReason);
  if (!pair) return false;
  // Reference-aware path: when the tracker reference cache is fresh (<24h), the
  // tracker's own active requester pair list is authoritative. A stale cache
  // only approves pairs already in it; absent pairs fall through to the static
  // allowlist so a delayed refresh never blocks previously valid pairs.
  const ref = await loadTrackerReference(sb);
  if (ref) {
    const inRef = ref.categoryPairs.some(
      (p) => String(p?.category || '') === pair.category && String(p?.sub_category || '') === pair.subcategory
    );
    const refFresh = Date.now() - new Date(ref.fetchedAt).getTime() < 24 * 3600e3;
    if (inRef || refFresh) {
      if (!inRef) return false;
      const { data, error } = await sb
        .from('issue_taxonomy_catalog')
        .select('routing_value,lifecycle_status')
        .eq('category_name', pair.category)
        .eq('subcategory_name', pair.subcategory)
        .eq('lifecycle_status', 'active')
        .maybeSingle();
      if (error || !data) return false;
      const routing = String(data.routing_value || '').trim().toUpperCase();
      return routing === 'FMH' || routing === 'LMH';
    }
  }
  const approved = getTrackerApprovedPair(pair.category, pair.subcategory);
  if (!approved) return false;
  const { data, error } = await sb.from('issue_taxonomy_catalog')
    .select('routing_value,lifecycle_status')
    .eq('category_name', pair.category)
    .eq('subcategory_name', pair.subcategory)
    .eq('lifecycle_status', 'active')
    .maybeSingle();
  if (error || !data) return false;
  return String(data.routing_value || '').trim().toUpperCase() === approved.route;
}

async function getActiveCatalogPair(sb: SupabaseClient, pair: { category: string; subcategory: string }) {
  const { data, error } = await sb.from('issue_taxonomy_catalog')
    .select('category_name,subcategory_name,responsible_end,accountable_end,routing_value')
    .eq('category_name', pair.category)
    .eq('subcategory_name', pair.subcategory)
    .eq('lifecycle_status', 'active')
    .maybeSingle();
  if (error) console.error('Revamp catalog pair lookup failed', error.message);
  return data || null;
}

// Tracker reference cache (Phase 1): Hub Master hubs + active requester pairs
// from GET /api/crm/reference, refreshed hourly. Used to pre-validate
// concern_hub and category pairs at queue time so bad values fail fast with a
// clear 422 instead of a permanent 400 at flush. Cache older than 7 days (or
// missing) disables reference checks and falls back to the static allowlist.
type TrackerReference = {
  hubs: Array<{ hub_name?: string }>;
  categoryPairs: Array<{ category?: string; sub_category?: string }>;
  fetchedAt: string;
};

async function loadTrackerReference(sb: SupabaseClient): Promise<TrackerReference | null> {
  const { data, error } = await sb
    .from('tracker_reference_cache')
    .select('hubs,category_pairs,fetched_at')
    .eq('id', 1)
    .maybeSingle();
  if (error || !data) return null;
  const fetchedAt = String(data.fetched_at || '');
  if (!fetchedAt || Date.now() - new Date(fetchedAt).getTime() > 7 * 24 * 3600e3) return null;
  return {
    hubs: Array.isArray(data.hubs) ? data.hubs : [],
    categoryPairs: Array.isArray(data.category_pairs) ? data.category_pairs : [],
    fetchedAt,
  };
}

async function isTrackerHubKnown(sb: SupabaseClient, hub: unknown): Promise<boolean> {
  const ref = await loadTrackerReference(sb);
  if (!ref || !ref.hubs.length) return true; // no usable reference: don't block
  const want = String(hub || '').trim().toLowerCase();
  if (!want) return false;
  return ref.hubs.some((h) => String(h?.hub_name || '').trim().toLowerCase() === want);
}

async function refreshTrackerReference(
  env: Env,
  sb: SupabaseClient,
  force = false
): Promise<{ ok: boolean; cached?: boolean; hubs?: number; pairs?: number; error?: string }> {
  if (!env.TRACKER_CRM_READ_API_KEY) return { ok: false, error: 'TRACKER_CRM_READ_API_KEY not configured' };
  if (!force) {
    const { data } = await sb
      .from('tracker_reference_cache')
      .select('fetched_at')
      .eq('id', 1)
      .maybeSingle();
    if (data?.fetched_at && Date.now() - new Date(data.fetched_at).getTime() < 3600e3) {
      return { ok: true, cached: true };
    }
  }
  const baseUrl = env.TRACKER_BASE_URL || 'https://carrybee-escalation-tracker.vercel.app';
  const resp = await fetch(`${baseUrl.replace(/\/$/, '')}/api/crm/reference`, {
    headers: { Authorization: `Bearer ${env.TRACKER_CRM_READ_API_KEY}` },
  });
  if (!resp.ok) throw new Error(`Tracker reference HTTP ${resp.status}`);
  const ref = (await resp.json().catch(() => ({}))) as {
    hubs?: unknown;
    category_pairs?: unknown;
    generated_at?: string;
  };
  const hubs = Array.isArray(ref.hubs) ? ref.hubs : [];
  const pairs = Array.isArray(ref.category_pairs) ? ref.category_pairs : [];
  const { error } = await sb.from('tracker_reference_cache').upsert({
    id: 1,
    hubs,
    category_pairs: pairs,
    generated_at: ref.generated_at || null,
    fetched_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  });
  if (error) throw new Error(error.message);
  console.info('Tracker reference refreshed', { hubs: hubs.length, pairs: pairs.length });
  return { ok: true, hubs: hubs.length, pairs: pairs.length };
}

function getTargetSheetId(env: Env, sheetKey: string): string {
  const map: Record<string, string> = {
    MASTER_FALLBACK_HUB: env.SHEET_MASTER_FALLBACK_HUB_ID,
    TEAM_BUSINESS_KAM: env.SHEET_TEAM_BUSINESS_KAM_ID,
    TEAM_TECH_PRODUCT: env.SHEET_TEAM_TECH_PRODUCT_ID,
    TEAM_ACCOUNTS: env.SHEET_TEAM_ACCOUNTS_ID,
    TEAM_ACTIVATION: env.SHEET_TEAM_ACTIVATION_ID,
    TEAM_SUPPLY_SAFETY: env.SHEET_TEAM_SUPPLY_SAFETY_ID,
    TEAM_ISSUE_RESOLUTION: env.SHEET_TEAM_ISSUE_RES_ID,
    TEAM_CENTRAL_TNL: env.SHEET_TEAM_CENTRAL_TNL_ID,
    MERCHANT_KAM_MASTER: env.SHEET_MERCHANT_KAM_MASTER_ID,
  };
  const sheetId = map[sheetKey];
  if (!sheetId) throw new Error(`No spreadsheet is configured for stakeholder route ${sheetKey}.`);
  return sheetId;
}

function getIsoWeekDhaka(date = new Date()): string {
  const dhakaMs = date.getTime() + 6 * 3600 * 1000;
  const d = new Date(dhakaMs);
  const target = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dayNr = (target.getUTCDay() + 6) % 7;
  target.setUTCDate(target.getUTCDate() - dayNr + 3);
  const firstThursday = target.valueOf();
  target.setUTCMonth(0, 1);
  if (target.getUTCDay() !== 4) {
    target.setUTCMonth(0, 1 + ((4 - target.getUTCDay() + 7) % 7));
  }
  const weekNo = 1 + Math.ceil((firstThursday - target.valueOf()) / 604800000);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

// Health check (Public)
app.get('/api/health', (c) => {
  return c.json({
    service: 'Carrybee InboundIQ Worker API',
    tagline: 'Smart Answers for Every Delivery',
    version: '3.2.0',
    timezone: c.env.APP_TIMEZONE,
    channel: c.env.GLOBAL_TRACKER_CHANNEL,
    supabase_url: c.env.CRM_SUPABASE_URL,
    sheets_configured: Boolean(c.env.GOOGLE_SERVICE_ACCOUNT_JSON),
    tracker_create_configured: Boolean(c.env.TRACKER_BASE_URL && c.env.TRACKER_MX_API_KEY),
    tracker_read_configured: Boolean(c.env.TRACKER_BASE_URL && c.env.TRACKER_CRM_READ_API_KEY),
    status: 'healthy',
  });
});

// Apps Script Webhook Receiver (Appendix D — HMAC/Secret authenticated)
app.post('/api/webhooks/stakeholder-sheet', async (c) => {
  const secret = c.req.header('X-CarryBee-Secret');
  if (c.env.SHEETS_WEBHOOK_HMAC_SECRET && secret !== c.env.SHEETS_WEBHOOK_HMAC_SECRET) {
    return c.json({ error: 'Invalid webhook secret' }, 401);
  }
  const body = await c.req.json<{
    issue_id: string;
    source_team_sheet: string;
    row_number: number;
    edited_by?: string;
    values: string[];
  }>();

  if (!body.issue_id) {
    return c.json({ error: 'Missing issue_id' }, 400);
  }

  const sb = createSupabaseAdmin(c.env);
  const vals = body.values || [];
  const colT = (vals[19] || '').trim(); // Stakeholder Status
  const colU = (vals[20] || '').trim(); // Acknowledged By
  const colW = (vals[22] || '').trim(); // Progress Note
  const colX = (vals[23] || '').trim(); // Issue Category › Subcategory (Revamp)
  const colY = (vals[24] || '').trim(); // Accountable End (Auto) — sheet-derived; catalog lookup is authoritative
  const colZ = (vals[25] || '').trim(); // Resolution Summary
  const colAA = (vals[26] || '').trim(); // Resolved By

  const taxonomyPair = parseCatalogPair(colX);
  const catalogPair = taxonomyPair ? await getActiveCatalogPair(sb, taxonomyPair) : null;
  const hasRevampPair = Boolean(taxonomyPair && catalogPair);

  // Hard Closure Gate (Revamp taxonomy)
  if (colT === 'Resolved' && (!hasRevampPair || colZ.length < 20)) {
    await sb
      .from('crm_tickets')
      .update({
        sheet_sync_status: 'VALIDATION_REJECTED',
        progress_note: colW || null,
        updated_at: new Date().toISOString(),
      })
      .eq('ticket_id', body.issue_id);

    await sb.from('crm_ticket_events').insert({
      ticket_id: body.issue_id,
      event_type: 'VALIDATION_REJECTED',
      actor: body.edited_by || body.source_team_sheet,
      note: 'Resolved needs an issue category › subcategory and a resolution note of 20+ characters.',
    });

    return c.json({ ok: false, reason: 'HARD_CLOSURE_GATE_FAILED' }, 200);
  }

  // Auto-derive handover_status = 'Accepted' from Col T (PRD v3.2 Refinement #3)
  const handoverStatus = ['Acknowledged', 'In Progress', 'Resolved'].includes(colT)
    ? 'Accepted'
    : undefined;

  const crmStatus =
    colT === 'Resolved'
      ? 'Resolved - Awaiting Caller Confirm'
      : colT === 'In Progress'
      ? 'In Progress'
      : colT === 'Acknowledged'
      ? 'Acknowledged'
      : undefined;

  const updates: Record<string, unknown> = {
    stakeholder_status: colT || 'Pending',
    sheet_sync_status: 'SYNCED',
    target_sheet_row: body.row_number,
    updated_at: new Date().toISOString(),
  };
  if (handoverStatus) updates.handover_status = handoverStatus;
  if (crmStatus) updates.crm_status = crmStatus;
  if (colU) {
    updates.acknowledged_by = colU;
    updates.acknowledged_at = new Date().toISOString();
  }
  if (colW) updates.progress_note = colW;
  if (taxonomyPair && catalogPair) {
    updates.global_category = taxonomyPair.category;
    updates.global_sub_category = taxonomyPair.subcategory;
    updates.confirmed_rc_code = null;
    const accountableEnd = String(catalogPair.accountable_end || '').trim() || colY;
    if (accountableEnd) updates.derived_accountability = accountableEnd;
  }
  if (colZ) updates.resolution_summary = colZ;
  if (colT === 'Resolved') {
    updates.resolved_by = colAA || body.edited_by || body.source_team_sheet;
    updates.resolved_at = new Date().toISOString();
  }

  await sb.from('crm_tickets').update(updates).eq('ticket_id', body.issue_id);
  await sb.from('crm_ticket_events').insert({
    ticket_id: body.issue_id,
    event_type: 'STAKEHOLDER_SHEET_SYNC',
    actor: body.edited_by || body.source_team_sheet,
    note: `Status updated to ${colT}${taxonomyPair ? ` · ${taxonomyPair.category} › ${taxonomyPair.subcategory}` : ''}`,
  });

  return c.json({ ok: true, issue_id: body.issue_id, crm_status: crmStatus });
});

// JWT Auth Middleware for /api/* (except /api/health and /api/webhooks/*)
app.use('/api/*', async (c, next) => {
  if (c.req.path === '/api/health' || c.req.path === '/api/taxonomy/catalog' || c.req.path.startsWith('/api/webhooks/')) {
    return next();
  }
  const authHeader = c.req.header('Authorization') || '';
  const token = authHeader.replace(/^Bearer\s+/i, '');
  if (!token) {
    return c.json({ error: 'Missing Authorization Bearer token' }, 401);
  }

  const userSb = createSupabaseUserClient(c.env, token);
  const { data: userRes, error: authErr } = await userSb.auth.getUser(token);
  if (authErr || !userRes?.user) {
    return c.json({ error: 'Invalid or expired Supabase JWT' }, 401);
  }

  const sb = c.env.CRM_SUPABASE_SERVICE_ROLE_KEY ? createSupabaseAdmin(c.env) : userSb;
  const { data: profile, error: profErr } = await sb
    .from('profiles')
    .select('id, email, username, full_name, role, team_id, is_active')
    .eq('id', userRes.user.id)
    .single();

  if (profErr || !profile || !profile.is_active) {
    return c.json({ error: 'Account inactive or profile missing' }, 403);
  }

  c.set('profile', profile as CallerProfile);
  c.set('supabaseAdmin', sb);
  await next();
});

// Public read-only catalog endpoint: taxonomy is non-sensitive reference data.
// This also gives the Call Desk a stable path if direct browser PostgREST reads are RLS-blocked.
app.get('/api/taxonomy/catalog', async (c) => {
  // This endpoint exposes only active reference taxonomy rows, which are
  // explicitly readable by anon. Prefer the Worker service key when present
  // so stale/expired browser JWTs and user-specific RLS cannot silently hide
  // the catalog; otherwise the anon key is allowed by the public-read policy.
  const catalogClient = createSupabaseAdmin(c.env);
  const { data, error } = await catalogClient
    .from('issue_taxonomy_catalog')
    .select('id, category_name, subcategory_name, lifecycle_status, route_class, resolution_rule, priority, sla_isd, sla_osd, sla_ctg, tracker_supported, responsible_end, accountable_end, routing_value, team_rest, when_to_select, call_type, priority_scale_inbound_cc, priority_category_inbound_cc')
    .eq('lifecycle_status', 'active')
    .order('category_name')
    .order('subcategory_name');
  if (error) {
    console.error('Public taxonomy catalog read failed', error.message);
    return c.json({ error: 'Taxonomy catalog is temporarily unavailable.' }, 503);
  }
  const rows = data || [];
  const configuredProject = c.env.CRM_SUPABASE_URL.match(/^https:\/\/([^.]+)\.supabase\.co/i)?.[1] || 'unknown';
  return c.json({ rows, count: rows.length, project: configuredProject });
});

app.get('/api/admin/sheets-status', async (c) => {
  if (c.get('profile').role !== 'Admin') return c.json({ error: 'Admin role required' }, 403);
  const sb = c.get('supabaseAdmin');
  const { data, error } = await sb.from('sync_cursors').select('sync_key,last_run_status,last_cursor_ts,updated_at');
  if (error) return c.json({ error: error.message }, 500);
  const cursors: Record<string, any> = {};
  (data || []).forEach((r: any) => { cursors[String(r.sync_key)] = r; });
  return c.json({ ok: true, cursors, serverNow: new Date().toISOString() });
});

// Phase-0 Supavisor connectivity spike. Registered after JWT middleware so the
// route requires an authenticated Admin; responses never expose driver details.
app.get('/api/admin/diagnostics/db', async (c) => {
  if (c.get('profile').role !== 'Admin') return c.json({ error: 'Admin role required' }, 403);
  try {
    await verifyPoolerConnection(c.env);
    return c.json({ ok: true, check: 'supavisor_select_1' });
  } catch (error) {
    const dbError = error as { name?: string; code?: string; errno?: string | number };
    const diagnosticCode = /^[A-Za-z0-9_]{1,40}$/.test(String(dbError?.code || ''))
      ? String(dbError.code)
      : /^[A-Za-z0-9_]{1,40}$/.test(String(dbError?.name || ''))
      ? String(dbError.name)
      : 'UNKNOWN';
    const rawMessage = error instanceof Error ? error.message : '';
    const diagnosticMessage = rawMessage
      .replace(/postgres(?:ql)?:\/\/[^\s'\"<>]+/gi, '[connection URI redacted]')
      .replace(/\b(password|passwd|pwd)\b[^,;]*/gi, '$1 [redacted]')
      .slice(0, 180);
    console.error(JSON.stringify({
      event: 'supavisor_connectivity_check_failed',
      request_id: c.req.header('cf-ray') || crypto.randomUUID(),
      error_type: dbError?.name || 'UnknownError',
      error_code: diagnosticCode,
      errno: typeof dbError?.errno === 'number' || typeof dbError?.errno === 'string' ? dbError.errno : undefined,
    }));
    return c.json({ ok: false, error: 'Supavisor connection failed.', diagnostic_code: diagnosticCode, diagnostic_message: diagnosticMessage }, 503);
  }
});

// Sync failure visibility (Phase 1): failed outbox rows with reasons + one-click
// requeue, tracker read cursor status, and reference-cache freshness. Admin only.
app.get('/api/admin/sync-failures', async (c) => {
  if (c.get('profile').role !== 'Admin') return c.json({ error: 'Admin role required' }, 403);
  const sb = c.get('supabaseAdmin');
  const { data: failed, error } = await sb
    .from('sync_outbox')
    .select('id,ticket_id,target,status,attempts,last_error,next_retry_at,created_at')
    .eq('status', 'failed')
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) return c.json({ error: error.message }, 500);
  const ids = [...new Set((failed || []).map((f) => f.ticket_id as string))];
  const ticketMap = new Map<string, Record<string, unknown>>();
  if (ids.length) {
    const { data: tk } = await sb
      .from('crm_tickets')
      .select('ticket_id,owner_queue,crm_status,global_sync_status,global_issue_id,sheet_sync_status,target_sheet_key')
      .in('ticket_id', ids);
    for (const t of tk || []) ticketMap.set(t.ticket_id as string, t);
  }
  const { data: cursor } = await sb
    .from('sync_cursors')
    .select('sync_key,last_cursor_ts,last_run_status,updated_at')
    .eq('sync_key', 'GLOBAL_MX_READ')
    .maybeSingle();
  const { data: refRow } = await sb
    .from('tracker_reference_cache')
    .select('fetched_at,generated_at,hubs,category_pairs')
    .eq('id', 1)
    .maybeSingle();
  return c.json({
    failures: (failed || []).map((f) => ({ ...f, ticket: ticketMap.get(f.ticket_id as string) || null })),
    cursor: cursor || null,
    reference: refRow
      ? {
          fetched_at: refRow.fetched_at,
          generated_at: refRow.generated_at,
          hubs_count: Array.isArray(refRow.hubs) ? refRow.hubs.length : 0,
          pairs_count: Array.isArray(refRow.category_pairs) ? refRow.category_pairs.length : 0,
        }
      : null,
  });
});

app.post('/api/admin/sync-failures/:id/requeue', async (c) => {
  const actor = c.get('profile');
  if (actor.role !== 'Admin') return c.json({ error: 'Admin role required' }, 403);
  const sb = c.get('supabaseAdmin');
  const { data, error } = await sb
    .from('sync_outbox')
    .update({ status: 'queued', attempts: 0, last_error: '', next_retry_at: new Date().toISOString() })
    .eq('id', c.req.param('id'))
    .eq('status', 'failed')
    .select('id,ticket_id,target')
    .maybeSingle();
  if (error) return c.json({ error: error.message }, 500);
  if (!data) return c.json({ error: 'Failed outbox row not found (already requeued or delivered?)' }, 404);
  await sb.from('audit_logs').insert({
    actor_id: actor.id,
    actor_name: actor.username,
    actor_role: actor.role,
    action: 'SYNC_OUTBOX_REQUEUED',
    scope: `${data.ticket_id}:${data.target}`,
    row_count: 1,
  });
  return c.json({ ok: true, ...data });
});

app.post('/api/admin/tracker-reference/refresh', async (c) => {
  if (c.get('profile').role !== 'Admin') return c.json({ error: 'Admin role required' }, 403);
  const sb = c.get('supabaseAdmin');
  try {
    return c.json(await refreshTrackerReference(c.env, sb, true));
  } catch (e) {
    return c.json({ error: e instanceof Error ? e.message : String(e) }, 502);
  }
});

// Tracker detail proxy (Phase 2): single-escalation read incl. history and
// follow-ups from GET /api/crm/escalations/{id} on the Global Tracker. Any
// authenticated CRM profile may view; the read key stays server-side.
app.get('/api/tracker/escalations/:issueId', async (c) => {
  const issueId = String(c.req.param('issueId') || '').trim();
  if (!/^[A-Za-z0-9-]{1,40}$/.test(issueId)) return c.json({ error: 'Invalid issue_id' }, 400);
  if (!c.env.TRACKER_CRM_READ_API_KEY) {
    return c.json({ error: 'Tracker read is not configured in the Worker.' }, 503);
  }
  const baseUrl = c.env.TRACKER_BASE_URL || 'https://carrybee-escalation-tracker.vercel.app';
  let resp: Response;
  try {
    resp = await fetch(`${baseUrl.replace(/\/$/, '')}/api/crm/escalations/${encodeURIComponent(issueId)}`, {
      headers: { Authorization: `Bearer ${c.env.TRACKER_CRM_READ_API_KEY}` },
    });
  } catch (e) {
    return c.json({ error: `Tracker unreachable: ${e instanceof Error ? e.message : String(e)}` }, 502);
  }
  const body: unknown = await resp.json().catch(() => ({}));
  return new Response(JSON.stringify(body), {
    status: resp.status,
    headers: { 'Content-Type': 'application/json' },
  });
});

// Per-user menu allowlist. This controls visible navigation only; data authorization remains role/RLS enforced.
const ROLE_MENU_TABS: Record<string, string[]> = {
  Agent: ['desk', 'followups', 'calllogs', 'stream'],
  'Call PIC': ['desk', 'sup_floor', 'followups', 'calllogs', 'stream'],
  Supervisor: ['desk', 'sup_floor', 'followups', 'calllogs', 'stream'],
  Management: ['mgmt_bi', 'mgmt_health', 'mgmt_team'],
  Admin: ['admin_kam', 'admin_sheets', 'admin_rules', 'admin_taxonomy', 'admin_sync'],
};

app.put('/api/admin/user-menu-access', async (c) => {
  const actor = c.get('profile');
  if (actor.role !== 'Admin') return c.json({ error: 'Admin role required' }, 403);
  if (!c.env.CRM_SUPABASE_SERVICE_ROLE_KEY) return c.json({ error: 'Service role is required for admin menu updates' }, 503);
  const body = await c.req.json<{ user_id?: string; allowed_tabs?: string[] | null }>().catch((): { user_id?: string; allowed_tabs?: string[] | null } => ({}));
  if (!body.user_id) return c.json({ error: 'Missing user_id' }, 400);
  const sb = c.get('supabaseAdmin');
  const { data: target, error: targetErr } = await sb.from('profiles').select('id, username, role').eq('id', body.user_id).single();
  if (targetErr || !target) return c.json({ error: 'Target profile not found' }, 404);
  const roleTabs = ROLE_MENU_TABS[target.role];
  if (!roleTabs) return c.json({ error: 'Target profile has an unsupported role' }, 400);

  if (body.allowed_tabs === undefined) return c.json({ error: 'Missing allowed_tabs' }, 400);
  let allowedTabs: string[] | null = null;
  if (body.allowed_tabs !== null) {
    if (!Array.isArray(body.allowed_tabs) || body.allowed_tabs.length === 0) {
      return c.json({ error: 'Select at least one menu tab, or send null to restore role defaults' }, 400);
    }
    allowedTabs = [...new Set<string>(body.allowed_tabs)];
    if (allowedTabs.some((tab) => !roleTabs.includes(tab))) return c.json({ error: 'One or more tabs are not allowed for this role' }, 400);
    if (target.role === 'Admin' && !allowedTabs.includes('admin_rules')) {
      return c.json({ error: 'Admin accounts must retain the Admin access settings menu' }, 400);
    }
  }

  const { error: updateErr } = await sb.from('profiles').update({ allowed_tabs: allowedTabs }).eq('id', target.id);
  if (updateErr) return c.json({ error: updateErr.message }, 500);
  await sb.from('audit_logs').insert({
    actor_id: actor.id,
    actor_name: actor.username,
    actor_role: actor.role,
    action: 'USER_MENU_ACCESS_UPDATED',
    scope: `${target.username}: ${allowedTabs ? allowedTabs.join(', ') : 'role defaults'}`,
    row_count: allowedTabs?.length ?? roleTabs.length,
  });
  return c.json({ ok: true, user_id: target.id, allowed_tabs: allowedTabs });
});

// Theme & Mood palette enablement (Admin-managed, read by every signed-in user).
app.get('/api/ui-theme-prefs', async (c) => {
  const defaults = { light: { v1: true, v2: true, v3: true, v4: true }, dark: { v1: true, v2: true, v3: true } };
  const sb = c.get('supabaseAdmin');
  if (!sb) return c.json({ ok: true, enabled: defaults });
  const { data } = await sb.from('app_ui_settings').select('value').eq('key', 'ui_theme_palettes').maybeSingle();
  const v: any = (data as any)?.value || {};
  const enabled = {
    light: { v1: true, v2: v?.light?.v2 !== false, v3: v?.light?.v3 !== false, v4: v?.light?.v4 !== false },
    dark: { v1: true, v2: v?.dark?.v2 !== false, v3: v?.dark?.v3 !== false },
  };
  return c.json({ ok: true, enabled });
});

app.put('/api/admin/ui-theme-prefs', async (c) => {
  const actor = c.get('profile');
  if (actor.role !== 'Admin') return c.json({ error: 'Admin role required' }, 403);
  if (!c.env.CRM_SUPABASE_SERVICE_ROLE_KEY) return c.json({ error: 'Service role is required for theme settings' }, 503);
  const body = await c.req.json<{ enabled?: any }>().catch((): { enabled?: any } => ({}));
  const src: any = body?.enabled || {};
  const enabled = {
    light: { v1: true, v2: src?.light?.v2 !== false, v3: src?.light?.v3 !== false, v4: src?.light?.v4 !== false },
    dark: { v1: true, v2: src?.dark?.v2 !== false, v3: src?.dark?.v3 !== false },
  };
  const sb = c.get('supabaseAdmin');
  const { error } = await sb.from('app_ui_settings').upsert({
    key: 'ui_theme_palettes',
    value: enabled,
    updated_by: actor.id || null,
    updated_at: new Date().toISOString(),
  }, { onConflict: 'key' });
  if (error) return c.json({ error: error.message }, 500);
  await sb.from('audit_logs').insert({
    actor_id: actor.id,
    actor_name: actor.username,
    actor_role: actor.role,
    action: 'UI_THEME_PALETTES_UPDATED',
    scope: `Light CarryBee ${enabled.light.v4 ? 'on' : 'off'} · Light Coral Slate ${enabled.light.v2 ? 'on' : 'off'} · Light Ocean Blue ${enabled.light.v3 ? 'on' : 'off'} · Dark Deep Forest ${enabled.dark.v2 ? 'on' : 'off'} · Dark Vintage Print ${enabled.dark.v3 ? 'on' : 'off'}`,
    row_count: 5,
  });
  return c.json({ ok: true, enabled });
});

// Admin-only import of the linked proposed tracker taxonomy into CRM as reference rows.
app.post('/api/admin/taxonomy/import-reference', async (c) => {
  const actor = c.get('profile');
  if (actor.role !== 'Admin') return c.json({ error: 'Admin role required' }, 403);
  if (!c.env.GOOGLE_SERVICE_ACCOUNT_JSON) return c.json({ error: 'Google Sheets service account is not configured' }, 503);
  const sb = c.get('supabaseAdmin');
  try {
    const token = await getGoogleAccessToken(c.env.GOOGLE_SERVICE_ACCOUNT_JSON);
    // CRM Import is the designated taxonomy source. Include the Call Type and
    // Inbound CC-only priority columns (M:O) along with routing guidance.
    const rows = await readSheetRange(token, '1OAW9VT6cS2ldJvlkSVE7LAor1rwftx4O1ZZyYRZRv_U', "'CRM Import'!A2:O266");
    // Keep confirmed/manual routing decisions in CRM when refreshing reference
    // metadata from the sheet; this import must not silently undo route reviews.
    const { data: existingRoutes, error: existingRouteError } = await sb
      .from('issue_taxonomy_catalog')
      .select('category_name,subcategory_name,route_class,routing_value,tracker_supported');
    if (existingRouteError) throw existingRouteError;
    const routeByPair = new Map((existingRoutes || []).map((row) => [`${row.category_name}\u0000${row.subcategory_name}`, row]));
    let category = '';
    const records = rows.map((r) => {
      const cell = (i: number) => String(r[i] ?? '').trim();
      if (cell(0)) category = cell(0);
      const subcategory = cell(1);
      if (!category || !subcategory) return null;
      const rawRoute = cell(4);
      const existing = routeByPair.get(`${category}\u0000${subcategory}`);
      const routeKey = rawRoute.toLowerCase().replace(/[^a-z]+/g, ' ').trim();
      let route_class = 'unconfigured';
      if (['lmh','fmh','ir','tech','accounts','tnl','central sort'].includes(routeKey)) route_class = 'tracker';
      else if (routeKey.includes('business')) route_class = 'business_sheet';
      else if (routeKey.includes('supply')) route_class = 'supply_sheet';
      else if (routeKey.includes('activation')) route_class = 'activation_sheet';
      else if (routeKey === 'inbound internal') route_class = 'internal';
      else if (routeKey === 'log only' || !rawRoute || rawRoute === '-') route_class = 'log_only';
      if (existing?.route_class && existing.route_class !== 'unconfigured') route_class = existing.route_class;
      const routingValue = existing?.route_class && existing.route_class !== 'unconfigured'
        ? (existing.routing_value || rawRoute)
        : rawRoute;
      return {
        category_name: category, subcategory_name: subcategory, lifecycle_status: 'active', route_class,
        resolution_rule: cell(9), priority: cell(5), sla_isd: cell(6), sla_osd: cell(7), sla_ctg: cell(8),
        tracker_supported: Boolean(getTrackerApprovedPair(category, subcategory)) && String(routingValue || '').trim().toUpperCase() === getTrackerApprovedPair(category, subcategory)?.route, source_reference: 'CarryBee Category Master · Tracker-approved hub routing',
        responsible_end: cell(2), accountable_end: cell(3), routing_value: routingValue, team_rest: cell(10),
        when_to_select: cell(11), call_type: cell(12),
        priority_scale_inbound_cc: cell(13), priority_category_inbound_cc: cell(14),
        updated_at: new Date().toISOString(),
      };
    }).filter((r): r is NonNullable<typeof r> => Boolean(r));
    if (records.length !== 232) {
      return c.json({ error: `Expected 232 category/subcategory rows from the reference sheet; found ${records.length}. No rows imported.` }, 422);
    }
    const { error } = await sb.from('issue_taxonomy_catalog').upsert(records, { onConflict: 'category_name,subcategory_name' });
    if (error) throw error;
    await sb.from('audit_logs').insert({ actor_id: actor.id, actor_name: actor.username, actor_role: actor.role, action: 'TAXONOMY_REFERENCE_IMPORT', scope: `Imported ${records.length} category/subcategory reference rows from tracker spreadsheet` });
    return c.json({ ok: true, imported: records.length, categories: new Set(records.map((r) => r.category_name)).size, source: 'tracker_reference', routable: false });
  } catch (error) {
    console.error('Taxonomy reference import failed', error);
    return c.json({ error: 'Taxonomy reference import failed; no changes were confirmed.' }, 502);
  }
});

// Audited Bulk CSV Export Guardrail (PRD §8.5 — Explicitly blocks Agent role with 403)
app.post('/api/exports/audit', async (c) => {
  const profile = c.get('profile');
  if (profile.role === 'Agent') {
    return c.json(
      { error: 'Forbidden (PRD §8.5): Bulk CSV/Sheet exports are disabled for Agent role to protect merchant PII.' },
      403
    );
  }
  const body = await c.req.json<{ scope: string; row_count: number; filename?: string }>();
  const sb = c.get('supabaseAdmin');

  await sb.from('audit_logs').insert({
    actor_id: profile.id,
    actor_name: profile.username,
    actor_role: profile.role,
    action: 'EXPORT_CSV',
    scope: body.scope,
    row_count: body.row_count,
    metadata: { filename: body.filename },
  });

  return c.json({ ok: true, audited: true });
});

// Queue new external deliveries through the trusted service-role client. The browser
// must not write sync_outbox directly: Agent RLS intentionally does not allow updates.
app.post('/api/outbox/queue', async (c) => {
  const profile = c.get('profile');
  if (profile.role === 'Management') {
    return c.json({ error: 'Forbidden: Management role is read-only' }, 403);
  }
  if (!c.env.CRM_SUPABASE_SERVICE_ROLE_KEY) {
    return c.json({ error: 'Server-side sync queue is unavailable; service role is not configured.' }, 503);
  }
  const body = await c.req.json<{ ticket_id?: string }>().catch(() => ({ ticket_id: undefined }));
  const ticketId = String(body.ticket_id || '').trim();
  if (!ticketId || ticketId.length > 100) return c.json({ error: 'Invalid ticket_id' }, 400);

  const sb = c.get('supabaseAdmin');
  const { data: ticket, error: ticketError } = await sb
    .from('crm_tickets')
    .select('ticket_id,created_at,created_by,created_by_name,team_id,caller_phone_norm,caller_name,user_type,assigned_kam,merchant_or_da_id,consignment_id,delivery_hub,delivery_zone,last_parcel_status,call_type,tracker_call_type,matrix_id,gap_code,contact_reason,contact_reason_theme,theme,action_taken,issue_details,priority_scale,priority_flags,sla_due_at,crm_status,chase_count,reopened,stakeholder_status,acknowledged_by,acknowledged_at,progress_note,resolution_summary,resolved_by,resolved_at,global_issue_type,global_category,global_sub_category,tracker_push_enabled,global_sync_status,track,owner_queue,target_sheet_key,sheet_sync_status')
    .eq('ticket_id', ticketId)
    .maybeSingle();
  if (ticketError) {
    console.error('Outbox queue ticket load failed', { ticket_id: ticketId, code: ticketError.code, message: ticketError.message });
    return c.json({ error: 'Could not load ticket for sync queueing', code: ticketError.code, detail: ticketError.message }, 500);
  }
  if (!ticket) return c.json({ error: 'Ticket not found' }, 404);
  if (ticket.created_by !== profile.id && profile.role !== 'Admin') {
    return c.json({ error: 'You may only queue sync for tickets you created' }, 403);
  }

  const entries: Array<Record<string, unknown>> = [];
  if (ticket.tracker_push_enabled !== false && ['GLOBAL_MX', 'DUAL_PUSH'].includes(ticket.track) && ticket.global_sync_status === 'PENDING') {
    const routeValue = String(ticket.owner_queue || '').split('·').pop()?.trim().toUpperCase();
    if (!['FMH', 'LMH'].includes(routeValue || '') || !(await isTrackerApprovedPair(sb, ticket.contact_reason))) {
      return c.json({ error: 'This exact category/subcategory is not approved for Tracker hub routing. Use the configured Inbound route instead.' }, 422);
    }
    const approvedPair = parseCatalogPair(ticket.contact_reason);
    if (!approvedPair || approvedPair.category !== ticket.global_category || approvedPair.subcategory !== ticket.global_sub_category) {
      return c.json({ error: 'Tracker payload category pair does not match the approved CRM catalog pair.' }, 422);
    }
    const details = String(ticket.issue_details || '').trim();
    if (details.length < 20 || details.length > 2000) {
      return c.json({ error: 'Tracker issue details must be between 20 and 2,000 characters.' }, 422);
    }
    const consignmentId = String(ticket.consignment_id || '').trim();
    const merchantName = String(ticket.caller_name || '').trim();
    if (!consignmentId && !merchantName) {
      return c.json({ error: 'Tracker requires a consignment ID or merchant name.' }, 422);
    }
    if (consignmentId && !/^[A-Za-z0-9-]{6,30}$/.test(consignmentId)) {
      return c.json({ error: 'Consignment ID must be 6–30 letters, digits or dashes (no spaces or underscores) for Tracker sync.' }, 422);
    }
    if (!(await isTrackerHubKnown(sb, ticket.delivery_hub))) {
      return c.json({ error: `Hub "${ticket.delivery_hub}" is not in the Tracker Hub Master list. Pick the exact Hub Master name (watch the " Hub" suffix, e.g. "Uttara" vs "Uttara Hub").` }, 422);
    }
    if (!profile.email) return c.json({ error: 'The raising agent profile has no email address.' }, 422);

    entries.push({
      idempotency_key: `${ticket.ticket_id}:GLOBAL_API`,
      ticket_id: ticket.ticket_id,
      target: 'GLOBAL_API',
      payload: {
        external_id: ticket.ticket_id,
        reporter_email: profile.email,
        ...(consignmentId ? { consignment_id: consignmentId } : { merchant_name: merchantName }),
        concern_hub: ticket.delivery_hub,
        issue_category: ticket.global_category,
        issue_sub_category: ticket.global_sub_category,
        issue_details: details,
      },
      status: 'queued',
    });
  }
  if (['STAKEHOLDER_SHEET', 'DUAL_PUSH'].includes(ticket.track) && ticket.sheet_sync_status === 'PENDING') {
    entries.push({
      idempotency_key: `${ticket.ticket_id}:STAKEHOLDER_SHEET`,
      ticket_id: ticket.ticket_id,
      target: 'STAKEHOLDER_SHEET',
      payload: {
        sheet_key: ticket.target_sheet_key || 'MASTER_FALLBACK_HUB',
        row_values: [
          ticket.ticket_id,
          ticket.created_at || new Date().toISOString(),
          ticket.owner_queue || 'Inbound Internal',
          `M#${String(ticket.matrix_id || 1).padStart(2, '0')}${ticket.gap_code ? ` / ${ticket.gap_code}` : ''}`,
          ticket.assigned_kam || '',
          `${ticket.priority_scale || 'P2'}${ticket.priority_flags ? ` · ${ticket.priority_flags}` : ''}`,
          ticket.sla_due_at || '',
          ticket.user_type || '',
          ticket.call_type || '',
          ticket.merchant_or_da_id || '',
          ticket.caller_name || '',
          ticket.caller_phone_norm || '',
          ticket.consignment_id || '',
          ticket.delivery_hub || '',
          ticket.delivery_zone || '',
          ticket.last_parcel_status || '',
          ticket.contact_reason_theme || `${ticket.contact_reason || ''}${ticket.theme ? ` › ${ticket.theme}` : ''}`,
          ticket.issue_details || '',
          `${ticket.crm_status || 'Open'}${Number(ticket.chase_count || 0) > 0 ? ` · Chased ×${ticket.chase_count}` : ''}${ticket.reopened ? ' · REOPENED' : ''}`,
          ticket.stakeholder_status || 'Pending',
          ticket.acknowledged_by || '',
          ticket.acknowledged_at || '',
          ticket.progress_note || '',
          ticket.global_category && ticket.global_sub_category
            ? `${ticket.global_category} › ${ticket.global_sub_category}`
            : (String(ticket.contact_reason || '').includes(' › ') ? ticket.contact_reason : ''),
          '', // Column Y is the sheet-auto Accountable End (Revamp); leave blank for the formula.
          ticket.resolution_summary || '',
          ticket.resolved_by || '',
          ticket.resolved_at || '',
          '', // Column AC is written after append is confirmed.
        ],
      },
      status: 'queued',
    });
  }
  if (entries.length === 0) return c.json({ queued: 0, processed: 0, delivered: 0 });

  const { error: queueError } = await sb.from('sync_outbox').upsert(entries, {
    onConflict: 'idempotency_key', ignoreDuplicates: true,
  });
  if (queueError) {
    console.error('Trusted outbox queue insert failed', { ticket_id: ticket.ticket_id, code: queueError.code });
    return c.json({ error: 'Could not queue external sync', code: queueError.code, detail: queueError.message }, 500);
  }
  const result = await flushOutboxQueue(c.env, sb, ticket.ticket_id);
  return c.json({ queued: entries.length, ...result });
});

// Async Outbox Processor (Track A Global 'MX' + Track B Hub-and-Spoke Dual-Write)
app.post('/api/outbox/process', async (c) => {
  const profile = c.get('profile');
  if (profile.role === 'Management') {
    return c.json({ error: 'Forbidden: Management role is read-only' }, 403);
  }
  const body = await c.req.json<{ ticket_id?: string }>().catch(() => ({ ticket_id: undefined }));
  const sb = c.get('supabaseAdmin');
  const result = await flushOutboxQueue(c.env, sb, body.ticket_id);
  return c.json(result);
});

// On-Demand KAM Master Sheet Sync (Admin Console)
app.post('/api/sync/kam-master', async (c) => {
  const profile = c.get('profile');
  if (profile.role !== 'Admin') {
    return c.json({ error: 'Forbidden: Admin role required' }, 403);
  }
  const sb = c.get('supabaseAdmin');
  const synced = await syncMerchantKamSheet(c.env, sb);
  return c.json(synced);
});

async function flushOutboxQueue(env: Env, sb: SupabaseClient, filterTicketId?: string) {
  let query = sb
    .from('sync_outbox')
    .select('*')
    .in('status', ['queued', 'failed'])
    .lt('attempts', 5)
    .order('created_at', { ascending: true })
    .limit(25);

  if (filterTicketId) {
    query = query.eq('ticket_id', filterTicketId);
  }

  const { data: items } = await query;
  if (!items || items.length === 0) {
    return { processed: 0, delivered: 0 };
  }

  let delivered = 0;
  for (const item of items) {
    try {
      if (item.target === 'GLOBAL_API') {
        let payload = item.payload as Record<string, unknown>;
        // Upgrade old outbox rows only when their saved CRM category pair is on
        // the approved list and the current catalog still routes to that hub.
        if (!payload.external_id || !payload.reporter_email || !payload.issue_category || !payload.issue_sub_category) {
          const { data: ticket, error: ticketError } = await sb
            .from('crm_tickets')
            .select('ticket_id,created_by,owner_queue,tracker_push_enabled,global_category,global_sub_category,delivery_hub,consignment_id,caller_name,issue_details,global_sync_status,contact_reason')
            .eq('ticket_id', item.ticket_id)
            .maybeSingle();
          if (ticketError || !ticket) throw Object.assign(new Error('Saved CRM ticket is unavailable for Tracker payload repair.'), { permanent: true });
          const routeValue = String(ticket.owner_queue || '').split('·').pop()?.trim().toUpperCase();
          const approvedPair = parseCatalogPair(ticket.contact_reason);
          const catalogApproved = await isTrackerApprovedPair(sb, ticket.contact_reason);
          const hubKnown = await isTrackerHubKnown(sb, ticket.delivery_hub);
          if (!['FMH', 'LMH'].includes(routeValue || '') || !catalogApproved || !hubKnown || !approvedPair ||
              approvedPair.category !== ticket.global_category || approvedPair.subcategory !== ticket.global_sub_category ||
              ticket.tracker_push_enabled === false || ticket.global_sync_status !== 'PENDING') {
            throw Object.assign(new Error('This exact category/subcategory is not approved for Tracker hub delivery.'), { permanent: true });
          }
          const { data: reporter } = await sb.from('profiles').select('email').eq('id', ticket.created_by).maybeSingle();
          const details = String(ticket.issue_details || '').trim();
          if (!reporter?.email || details.length < 20 || details.length > 2000 || (!ticket.consignment_id && !ticket.caller_name)) {
            throw Object.assign(new Error('Saved CRM ticket does not meet the Tracker API required fields.'), { permanent: true });
          }
          payload = {
            external_id: ticket.ticket_id,
            reporter_email: reporter.email,
            ...(ticket.consignment_id ? { consignment_id: ticket.consignment_id } : { merchant_name: ticket.caller_name }),
            concern_hub: ticket.delivery_hub,
            issue_category: ticket.global_category,
            issue_sub_category: ticket.global_sub_category,
            issue_details: details,
          };
          const { error: payloadRepairError } = await sb.from('sync_outbox').update({ payload }).eq('id', item.id);
          if (payloadRepairError) throw new Error('Could not save canonical Tracker payload before delivery.');
        }
        const baseUrl = env.TRACKER_BASE_URL || 'https://carrybee-escalation-tracker.vercel.app';
        if (!env.TRACKER_MX_API_KEY) {
          throw Object.assign(new Error('Tracker MX create API key is not configured in the Worker.'), { permanent: true });
        }
        const baseClean = baseUrl.replace(/\/$/, '');
        let resJson: Record<string, unknown> | null = null;
        // Phase 3 reconcile: on retry (attempts>0) a previous attempt may have
        // saved the issue but its response was lost. Ask the tracker by
        // external_id first: 200 replays the saved summary (no duplicate),
        // 202 means still processing (retry shortly), 404 means nothing was
        // saved so fall through to the idempotent POST.
        if ((item.attempts || 0) > 0) {
          try {
            const lookup = await fetch(
              `${baseClean}/api/mx/issues?external_id=${encodeURIComponent(String(payload.external_id || item.ticket_id))}`,
              { headers: { Authorization: `Bearer ${env.TRACKER_MX_API_KEY}` } }
            );
            const lookupJson = (await lookup.json().catch(() => ({}))) as Record<string, unknown>;
            if (lookup.ok && typeof lookupJson.issue_id === 'string' && lookupJson.issue_id.trim()) {
              resJson = lookupJson;
            } else if (lookup.status === 202) {
              throw new Error('Tracker is still processing this external_id; will retry shortly.');
            } else if (lookup.status !== 404) {
              console.warn('Tracker reconcile lookup inconclusive, falling back to idempotent POST', {
                ticket_id: item.ticket_id,
                status: lookup.status,
              });
            }
          } catch (e) {
            if (e instanceof Error && e.message.startsWith('Tracker is still processing')) throw e;
            console.warn('Tracker reconcile lookup failed, falling back to idempotent POST', {
              ticket_id: item.ticket_id,
              error: String(e),
            });
          }
        }
        if (!resJson) {
          const resp = await fetch(`${baseClean}/api/mx/issues`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${env.TRACKER_MX_API_KEY}`,
            },
            // external_id is the contract's idempotency key. Preserve this exact
            // payload across retries; never create a second ID for an uncertain result.
            body: JSON.stringify(payload),
          });
          const postJson = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
          if (!resp.ok) {
            const validationErrors = Array.isArray(postJson.errors)
              ? postJson.errors.map((item: any) => `${item.field || 'field'}: ${item.message || 'invalid'}`).join('; ')
              : '';
            const apiMessage = validationErrors || (typeof postJson.error === 'string' ? postJson.error : `HTTP ${resp.status}`);
            const permanent = [400, 401, 403, 413].includes(resp.status) ||
              (resp.status === 409 && postJson.code === 'external_id_conflict');
            throw Object.assign(new Error(`Tracker create failed: ${apiMessage}`), { permanent });
          }
          resJson = postJson;
        }
        if (typeof resJson.issue_id !== 'string' || !resJson.issue_id.trim()) {
          throw new Error('Tracker returned no issue_id; delivery is unconfirmed.');
        }

        const syncedAt = new Date().toISOString();
        const update = await sb
          .from('crm_tickets')
          .update({
            global_issue_id: resJson.issue_id,
            global_sync_status: 'PUSHED',
            global_ops_status: String(resJson.ops_status || 'Pending'),
            global_last_synced_at: syncedAt,
            global_tracker_snapshot: resJson,
            handover_status: 'Handed Over',
            handed_over_at: syncedAt,
          })
          .eq('ticket_id', item.ticket_id);
        if (update.error) throw new Error(`Tracker issue saved, but CRM link update failed: ${update.error.message}`);
      } else if (item.target === 'STAKEHOLDER_SHEET' || item.target === 'FALLBACK_HUB') {
        const p = item.payload as { sheet_key?: string; row_values?: string[] };
        if (!env.GOOGLE_SERVICE_ACCOUNT_JSON || !Array.isArray(p.row_values)) {
          throw new Error('Google Sheets service account or CRM row payload is not configured.');
        }
        const token = await getGoogleAccessToken(env.GOOGLE_SERVICE_ACCOUNT_JSON);
        const pushedAt = new Date();
        const pushedLabel = `Pushed ${pushedAt.toLocaleString('en-GB', { timeZone: 'Asia/Dhaka', hour12: false })} BDT ✓`;
        const fallbackHub = p.sheet_key === 'MASTER_FALLBACK_HUB';
        const targetSheetId = fallbackHub ? env.SHEET_MASTER_FALLBACK_HUB_ID : getTargetSheetId(env, p.sheet_key || '');
        const rowValues = [...p.row_values];
        rowValues[28] = pushedLabel; // CRM Sync Receipt (AC)
        if (fallbackHub) {
          rowValues.push(String(rowValues[2] || 'Inbound CRM'), pushedAt.toISOString());
        }
        const range = fallbackHub ? 'All_Issues_Fallback!A:AE' : 'Issues!A:AC';
        const appendResult = await appendSheetRow(token, targetSheetId, range, rowValues);
        const rowMatch = appendResult.updatedRange?.match(/!A(\d+)/);
        const targetRow = rowMatch ? Number(rowMatch[1]) : null;
        const syncAt = new Date().toISOString();
        const ticketUpdate: Record<string, unknown> = {
          sheet_sync_status: 'SYNCED',
          handover_status: 'Handed Over',
          handed_over_at: syncAt,
          ...(targetRow ? (fallbackHub ? { fallback_hub_row: targetRow } : { target_sheet_row: targetRow }) : {}),
        };
        const { error: sheetTicketUpdateError } = await sb
          .from('crm_tickets')
          .update(ticketUpdate)
          .eq('ticket_id', item.ticket_id);
        if (sheetTicketUpdateError) throw new Error(`Sheet row delivered but CRM sync receipt update failed: ${sheetTicketUpdateError.message}`);
      }

      await sb
        .from('sync_outbox')
        .update({ status: 'delivered', attempts: item.attempts + 1 })
        .eq('id', item.id);
      delivered++;
    } catch (err) {
      const permanent = Boolean((err as Error & { permanent?: boolean }).permanent);
      const nextAttempts = permanent ? 5 : item.attempts + 1;
      const nextRetry = permanent
        ? new Date().toISOString()
        : new Date(Date.now() + Math.pow(2, item.attempts + 1) * 60000).toISOString();
      await sb
        .from('sync_outbox')
        .update({
          status: 'failed',
          attempts: nextAttempts,
          last_error: (err as Error).message,
          next_retry_at: nextRetry,
        })
        .eq('id', item.id);
    }
  }

  return { processed: items.length, delivered };
}

async function syncMerchantKamSheet(env: Env, sb: SupabaseClient) {
  if (!env.GOOGLE_SERVICE_ACCOUNT_JSON) {
    return { ok: false, error: 'Google Sheets service account is not configured on the Worker (GOOGLE_SERVICE_ACCOUNT_JSON secret missing).' };
  }
  const sourceId = env.SHEET_KAM_MERCHANTS_SOURCE_ID || env.SHEET_MERCHANT_KAM_MASTER_ID;
  if (!sourceId) {
    return { ok: false, error: 'KAM sheet source spreadsheet is not configured (SHEET_KAM_MERCHANTS_SOURCE_ID).' };
  }
  let rows: string[][];
  try {
    const token = await getGoogleAccessToken(env.GOOGLE_SERVICE_ACCOUNT_JSON);
    rows = await readSheetRange(token, sourceId, 'KAM_Merchants!A2:F20000');
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Google Sheets read failed';
    return { ok: false, error: `Could not read the KAM_Merchants sheet (${msg}). Check the sheet is shared with the Worker service account as Viewer.` };
  }
  const mapMerchantStatus = (raw: unknown): string => {
    const t = String(raw || '').trim().toLowerCase();
    if (t.includes('funnel') || t.includes('exist')) return 'Existing Merchant';
    if (t.includes('regular') || t.includes('new')) return 'New Merchant';
    return '';
  };
  const dedup = new Map<string, Record<string, unknown>>();
  let skippedInvalid = 0;
  let validRows = 0;
  rows.forEach((r, idx) => {
    const bizIdIn = String(r[0] || '').trim();
    const bizName = String(r[1] || '').trim();
    const rawPhone = String(r[2] || '').trim();
    const kamName = String(r[3] || '').trim();
    const team = String(r[4] || '').trim() || 'Business Team (KAM)';
    const merchantStatus = mapMerchantStatus(r[5]);
    let norm = rawPhone.replace(/\D/g, '');
    if (norm.startsWith('8801') && norm.length === 13) norm = norm.slice(2);
    if (norm.length === 10 && norm.startsWith('1')) norm = '0' + norm;
    if (!bizName || norm.length < 10 || norm.length > 15) { skippedInvalid++; return; }
    validRows++;
    const bizId = bizIdIn || `CB-M-${norm.slice(-6)}`;
    // Bottom-most row wins per PRD §4.3
    dedup.set(norm, {
      business_id: bizId,
      business_name: bizName,
      reg_number_raw: rawPhone,
      reg_number_norm: norm,
      kam_name: kamName || 'Complaint Management',
      responsible_team: team,
      merchant_status: merchantStatus || null,
      sheet_row_number: idx + 2,
      synced_at: new Date().toISOString(),
    });
  });

  const payload = Array.from(dedup.values());
  let inserted = payload.length;
  let updated = 0;
  if (payload.length > 0) {
    const tripsByPhone = new Map<string, number>();
    for (let from = 0; ; from += 1000) {
      const { data: existingPage, error: existingError } = await sb
        .from('merchant_kam_directory')
        .select('reg_number_norm,completed_trips')
        .range(from, from + 999);
      if (existingError) {
        return { ok: false, error: `Could not read existing CRM merchants: ${existingError.message}` };
      }
      (existingPage || []).forEach((e: any) => tripsByPhone.set(String(e.reg_number_norm), Number(e.completed_trips ?? 0)));
      if (!existingPage || existingPage.length < 1000) break;
    }
    inserted = payload.filter(pRow => !tripsByPhone.has(String(pRow.reg_number_norm))).length;
    updated = payload.length - inserted;
    payload.forEach(p => {
      const phone = String(p.reg_number_norm);
      p.completed_trips = tripsByPhone.has(phone)
        ? tripsByPhone.get(phone)
        : (p.merchant_status === 'New Merchant' ? 0 : 10);
    });
    for (let i = 0; i < payload.length; i += 500) {
      const { error } = await sb
        .from('merchant_kam_directory')
        .upsert(payload.slice(i, i + 500), { onConflict: 'reg_number_norm' });
      if (error) {
        return { ok: false, error: `Database upsert failed at row ${i + 1}: ${error.message}` };
      }
    }
  }
  const statusCounts = { existing: 0, newMerchant: 0, unspecified: 0 };
  payload.forEach(p => {
    if (p.merchant_status === 'Existing Merchant') statusCounts.existing++;
    else if (p.merchant_status === 'New Merchant') statusCounts.newMerchant++;
    else statusCounts.unspecified++;
  });
  await sb.from('sync_cursors').upsert({
    sync_key: 'KAM_MASTER',
    last_cursor_ts: new Date().toISOString(),
    last_run_status: `Synced ${payload.length} merchants (${inserted} new, ${updated} updated) from KAM_Merchants sheet`,
    updated_at: new Date().toISOString(),
  });
  return {
    ok: true,
    count: payload.length,
    rowsRead: rows.length,
    validRows,
    inserted,
    updated,
    skippedInvalid,
    duplicatesCollapsed: Math.max(0, validRows - payload.length),
    statusCounts,
    syncedAt: new Date().toISOString(),
  };
}

// Direct Global Issue Tracker Read-Through (60s cron — Workaround W-2 & W-3)
async function pollGlobalTrackerReadThrough(env: Env, sb: SupabaseClient) {
  const baseUrl = env.TRACKER_BASE_URL || 'https://carrybee-escalation-tracker.vercel.app';
  if (!env.TRACKER_CRM_READ_API_KEY) return;

  const { data: cursor } = await sb
    .from('sync_cursors')
    .select('last_cursor_ts,updated_at')
    .eq('sync_key', 'GLOBAL_MX_READ')
    .maybeSingle();
  if (cursor?.updated_at && Date.now() - new Date(cursor.updated_at).getTime() < 2 * 60_000) return;

  let since = cursor?.last_cursor_ts ? new Date(cursor.last_cursor_ts).getTime() : Date.now() - 24 * 60 * 60_000;
  // Small overlap prevents missing records when an update and cursor share a timestamp.
  since = Math.max(0, since - 2 * 60_000);
  const updatedSince = new Date(since).toISOString();
  let pageCursor: string | null = null;
  let processed = 0;
  let updateFailures = 0;
  let pageLimitReached = false;
  let latestUpdatedAt = cursor?.last_cursor_ts || updatedSince;

  for (let page = 0; page < 5; page++) {
    const url = new URL(`${baseUrl.replace(/\/$/, '')}/api/crm/escalations`);
    url.searchParams.set('updated_since', updatedSince);
    url.searchParams.set('limit', '500');
    // MX channel only: the tracker returns KAM + MX issues by default, and KAM
    // rows (incl. their re-escalations) are outside CRM sync scope.
    url.searchParams.set('channel', 'MX');
    if (pageCursor) url.searchParams.set('cursor', pageCursor);

    const response = await fetch(url.toString(), {
      headers: { Authorization: `Bearer ${env.TRACKER_CRM_READ_API_KEY}` },
    });
    if (!response.ok) {
      console.error('Tracker CRM read API failed', { status: response.status });
      await sb.from('sync_cursors').upsert({
        sync_key: 'GLOBAL_MX_READ', last_cursor_ts: cursor?.last_cursor_ts || null,
        last_run_status: `Read API HTTP ${response.status}`, updated_at: new Date().toISOString(),
      });
      return;
    }
    const payload = await response.json() as Record<string, unknown>;
    const rows = (Array.isArray(payload.data) ? payload.data : Array.isArray(payload.rows) ? payload.rows : []) as Array<Record<string, unknown>>;

    for (const esc of rows) {
      const externalId = typeof esc.external_id === 'string' ? esc.external_id : '';
      const referenceIssueId = typeof esc.reference_issue_id === 'string' ? esc.reference_issue_id : '';
      const updatedAt = typeof esc.updated_at === 'string' ? esc.updated_at : null;
      if (updatedAt && updatedAt > latestUpdatedAt) latestUpdatedAt = updatedAt;

      let crmTicketId = externalId;
      let isReescalation = false;
      if (!crmTicketId && referenceIssueId) {
        const { data: linked } = await sb.from('crm_tickets')
          .select('ticket_id,global_issue_id')
          .eq('global_issue_id', referenceIssueId)
          .maybeSingle();
        if (linked?.ticket_id) {
          crmTicketId = linked.ticket_id;
          isReescalation = true;
        }
      }
      if (!crmTicketId) {
        if (referenceIssueId) {
          // Tracker-native re-escalation whose original issue is not CRM-linked:
          // outside sync scope. Warn only — counting it as a failure froze the
          // read cursor on the same window indefinitely.
          console.warn('Tracker re-escalation has no linked CRM ticket yet', { reference_issue_id: referenceIssueId });
        }
        continue; // unrelated Tracker rows without CRM linkage are outside the sync scope.
      }

      const opsStatus = String(esc.ops_status || '').toLowerCase();
      const solved = String(esc.ops_issue_status || '').toLowerCase() === 'resolved' ||
        opsStatus === 'completed' || opsStatus === 'solved' || opsStatus === 'resolved';
      const update: Record<string, unknown> = {
        ...(isReescalation ? {} : { global_issue_id: esc.issue_id || null }),
        global_sync_status: 'PUSHED',
        global_ops_status: esc.ops_status || null,
        global_validation: esc.validation || null,
        global_ops_category: esc.ops_category || null,
        global_layer1_response: esc.layer1_response || null,
        global_layer2_response: esc.layer2_response || null,
        global_layer3_response: esc.layer3_response || null,
        global_final_response: esc.final_response || null,
        global_cm_assigned: esc.cm_owner_email || null,
        global_duplicate_of: esc.duplicate_of || null,
        global_row_version: esc.row_version || null,
        global_tracker_snapshot: isReescalation ? { ...esc, linked_reescalation: true, primary_issue_id: referenceIssueId } : esc,
        global_last_synced_at: new Date().toISOString(),
        ...(solved ? { crm_status: 'Resolved - Awaiting Caller Confirm' } : {}),
      };
      const { data: updated, error } = await sb.from('crm_tickets').update(update)
        .eq('ticket_id', crmTicketId).select('ticket_id').maybeSingle();
      if (!error && updated?.ticket_id) processed++;
      else {
        updateFailures++;
        console.error('Tracker result could not be mirrored to CRM', { ticket_id: crmTicketId, code: error?.code || 'NO_MATCH' });
      }
    }

    const hasMore = payload.has_more === true;
    const nextCursor = typeof payload.next_cursor === 'string' ? payload.next_cursor : null;
    if (!hasMore || !nextCursor) break;
    if (page === 4) pageLimitReached = true;
    pageCursor = nextCursor;
  }

  // Do not advance past unprocessed rows or a truncated page set; retry the same change window next poll.
  await sb.from('sync_cursors').upsert({
    sync_key: 'GLOBAL_MX_READ',
    last_cursor_ts: updateFailures > 0 || pageLimitReached ? (cursor?.last_cursor_ts || null) : latestUpdatedAt,
    last_run_status: `Synced ${processed} Tracker updates${updateFailures ? `; ${updateFailures} failed` : ''}${pageLimitReached ? '; page limit reached, retrying window' : ''}`,
    updated_at: new Date().toISOString(),
  });
}

// Stakeholder Sheet Poll Sync (pull-based).
// Apps Script cannot fetch *.workers.dev (UrlFetchApp DNS error), so instead of
// the Appendix D push webhook the Worker polls each team sheet's Issues tab
// every minute and applies Col T/U/W/X/Z/AA changes to crm_tickets, mirroring
// the webhook handler above. A per-ticket signature in
// stakeholder_sheet_poll_state ensures unchanged rows are skipped.
const STAKEHOLDER_POLL_SHEETS = [
  { key: 'TEAM_BUSINESS_KAM', label: 'Business Sheet' },
  { key: 'TEAM_TECH_PRODUCT', label: 'Tech & Product Sheet' },
  { key: 'TEAM_ACCOUNTS', label: 'Accounts Sheet' },
  { key: 'TEAM_ACTIVATION', label: 'Activation Sheet' },
  { key: 'TEAM_SUPPLY_SAFETY', label: 'Supply & Safety Sheet' },
  { key: 'TEAM_ISSUE_RESOLUTION', label: 'Issue Resolution Sheet' },
  { key: 'TEAM_CENTRAL_TNL', label: 'Central Sheet' },
];

function parseSheetBdtDateTime(value: string): string | null {
  const v = (value || '').trim();
  if (!v) return null;
  const m = v.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (m) {
    const [, y, mo, d, h, mi, s] = m;
    return new Date(
      Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h) - 6, Number(mi), Number(s || 0))
    ).toISOString();
  }
  const t = Date.parse(v);
  return Number.isNaN(t) ? null : new Date(t).toISOString();
}

async function pollStakeholderSheets(env: Env, sb: SupabaseClient) {
  if (!env.GOOGLE_SERVICE_ACCOUNT_JSON) return;
  let token: string;
  try {
    token = await getGoogleAccessToken(env.GOOGLE_SERVICE_ACCOUNT_JSON);
  } catch (e) {
    console.error('Sheet poll: Google token failed', e);
    return;
  }
  for (const sheet of STAKEHOLDER_POLL_SHEETS) {
    let pollRowsRead = 0;
    let pollTicketsMatched = 0;
    try {
      const spreadsheetId = getTargetSheetId(env, sheet.key);
      const rows = await readSheetRange(token, spreadsheetId, 'Issues!A2:AC2000');
      pollRowsRead = rows.length;
      const rowByTicket = new Map<string, { rowNumber: number; vals: string[] }>();
      rows.forEach((vals, idx) => {
        const id = String(vals[0] || '').trim();
        if (id.startsWith('INB-')) rowByTicket.set(id, { rowNumber: idx + 2, vals });
      });
      if (rowByTicket.size === 0) continue;
      const ids = [...rowByTicket.keys()];
      for (let i = 0; i < ids.length; i += 200) {
        const chunk = ids.slice(i, i + 200);
        const { data: tickets, error: ticketErr } = await sb
          .from('crm_tickets')
          .select('ticket_id,target_sheet_key,target_sheet_row,stakeholder_status,acknowledged_by,progress_note,resolution_summary,global_category,global_sub_category')
          .in('ticket_id', chunk)
          .eq('target_sheet_key', sheet.key);
        if (ticketErr) {
          console.error('Sheet poll ticket load failed', sheet.key, ticketErr.message);
          continue;
        }
        if (!tickets?.length) continue;
        pollTicketsMatched += tickets.length;
        const ticketIds = tickets.map((t) => t.ticket_id as string);
        const { data: states } = await sb
          .from('stakeholder_sheet_poll_state')
          .select('ticket_id,sig')
          .in('ticket_id', ticketIds);
        const sigByTicket = new Map<string, string>(
          (states || []).map((s) => [s.ticket_id as string, String(s.sig || '')])
        );
        for (const ticket of tickets) {
          const entry = rowByTicket.get(ticket.ticket_id as string);
          if (!entry) continue;
          const vals = entry.vals;
          const colT = String(vals[19] || '').trim();
          const colU = String(vals[20] || '').trim();
          const colV = String(vals[21] || '').trim();
          const colW = String(vals[22] || '').trim();
          const colX = String(vals[23] || '').trim();
          const colY = String(vals[24] || '').trim();
          const colZ = String(vals[25] || '').trim();
          const colAA = String(vals[26] || '').trim();
          const colAB = String(vals[27] || '').trim();
          const sig = [colT, colU, colW, colX, colZ, colAA].join('\u001f');
          if (sigByTicket.get(ticket.ticket_id as string) === sig) continue;
          const nowIso = new Date().toISOString();
          const taxonomyPair = parseCatalogPair(colX);
          const catalogPair = taxonomyPair ? await getActiveCatalogPair(sb, taxonomyPair) : null;
          const hasRevampPair = Boolean(taxonomyPair && catalogPair);
          if (colT === 'Resolved' && (!hasRevampPair || colZ.length < 20)) {
            await sb
              .from('crm_tickets')
              .update({
                sheet_sync_status: 'VALIDATION_REJECTED',
                progress_note: colW || null,
                target_sheet_row: entry.rowNumber,
                updated_at: nowIso,
              })
              .eq('ticket_id', ticket.ticket_id);
            await sb.from('crm_ticket_events').insert({
              ticket_id: ticket.ticket_id,
              event_type: 'VALIDATION_REJECTED',
              actor: `${sheet.label}`,
              note: 'Resolved needs an issue category › subcategory and a resolution note of 20+ characters.',
              payload: { sig, row_number: entry.rowNumber, source: 'sheet_poll' },
            });
          } else {
            const updates: Record<string, unknown> = {
              stakeholder_status: colT || 'Pending',
              sheet_sync_status: 'SYNCED',
              target_sheet_row: entry.rowNumber,
              updated_at: nowIso,
            };
            if (['Acknowledged', 'In Progress', 'Resolved'].includes(colT)) updates.handover_status = 'Accepted';
            if (colT === 'Resolved') updates.crm_status = 'Resolved - Awaiting Caller Confirm';
            else if (colT === 'In Progress') updates.crm_status = 'In Progress';
            else if (colT === 'Acknowledged') updates.crm_status = 'Acknowledged';
            if (colU) {
              updates.acknowledged_by = colU;
              updates.acknowledged_at = parseSheetBdtDateTime(colV) || nowIso;
            }
            if (colW) updates.progress_note = colW;
            if (taxonomyPair && catalogPair) {
              updates.global_category = taxonomyPair.category;
              updates.global_sub_category = taxonomyPair.subcategory;
              updates.confirmed_rc_code = null;
              const accountableEnd = String(catalogPair.accountable_end || '').trim() || colY;
              if (accountableEnd) updates.derived_accountability = accountableEnd;
            }
            if (colZ) updates.resolution_summary = colZ;
            if (colT === 'Resolved') {
              updates.resolved_by = colAA || sheet.label;
              updates.resolved_at = parseSheetBdtDateTime(colAB) || nowIso;
            }
            const changed =
              String(ticket.stakeholder_status || 'Pending') !== (colT || 'Pending') ||
              (!!colU && colU !== String(ticket.acknowledged_by || '')) ||
              (!!colW && colW !== String(ticket.progress_note || '')) ||
              (!!colZ && colZ !== String(ticket.resolution_summary || '')) ||
              (hasRevampPair &&
                taxonomyPair !== null &&
                (taxonomyPair.category !== ticket.global_category ||
                  taxonomyPair.subcategory !== ticket.global_sub_category));
            const { error: updErr } = await sb
              .from('crm_tickets')
              .update(updates)
              .eq('ticket_id', ticket.ticket_id);
            if (updErr) {
              console.error('Sheet poll update failed', ticket.ticket_id, updErr.message);
              continue;
            }
            if (changed) {
              await sb.from('crm_ticket_events').insert({
                ticket_id: ticket.ticket_id,
                event_type: 'STAKEHOLDER_SHEET_SYNC',
                actor: `${sheet.label}`,
                note: `Status updated to ${colT}${taxonomyPair ? ` · ${taxonomyPair.category} › ${taxonomyPair.subcategory}` : ''}`,
                payload: { sig, row_number: entry.rowNumber, source: 'sheet_poll' },
              });
            }
          }
          await sb.from('stakeholder_sheet_poll_state').upsert({
            ticket_id: ticket.ticket_id,
            sig,
            row_number: entry.rowNumber,
            updated_at: nowIso,
          });
        }
      }
    } catch (e) {
      console.error('Sheet poll failed for', sheet.key, e);
    } finally {
      try {
        await sb.from('sync_cursors').upsert({
          sync_key: `STAKEHOLDER_${sheet.key}`,
          last_cursor_ts: new Date().toISOString(),
          last_run_status: `Polled ${pollRowsRead} rows · ${pollTicketsMatched} tickets matched`,
          updated_at: new Date().toISOString(),
        });
      } catch (e) {
        console.error('Sheet poll cursor write failed', sheet.key, e);
      }
    }
  }
}

// Static SPA fallback for Cloudflare Workers Assets
app.all('*', async (c) => {
  if (c.env.ASSETS) {
    return c.env.ASSETS.fetch(c.req.raw);
  }
  return c.text('Carrybee InboundIQ Worker Active', 200);
});

export default {
  fetch: app.fetch,
  async scheduled(event: ScheduledEvent, env: Env, ctx: ExecutionContext) {
    const sb = createSupabaseAdmin(env);
    ctx.waitUntil(
      (async () => {
        await flushOutboxQueue(env, sb);
        if (event.cron === '* * * * *') {
          await pollGlobalTrackerReadThrough(env, sb);
          await refreshTrackerReference(env, sb).catch((e) =>
            console.error('Tracker reference refresh failed', e)
          );
          await pollStakeholderSheets(env, sb);
        } else if (event.cron === '*/2 * * * *') {
          // SLA Breach Watchdog
          await sb
            .from('crm_tickets')
            .update({ sla_breached: true })
            .neq('crm_status', 'Closed')
            .lt('sla_due_at', new Date().toISOString());
        } else if (event.cron === '*/15 * * * *') {
          await syncMerchantKamSheet(env, sb);
        }
      })()
    );
  },
};
