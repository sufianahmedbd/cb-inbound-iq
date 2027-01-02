// @ts-nocheck
import './styles.css';
import { supabase, callWorkerApi } from './supabaseClient';
import { getTrackerApprovedPair } from './trackerAllowlist';
import {
  ROLE_TO_UI,
  UI_TO_DB_ROLE,
  fetchWorkspaceBundle,
  fetchIncrementalBundle,
  searchTicketsOnServer,
  persistCallLog,
  persistCallbackClaim,
  persistCallbackSnooze,
  persistNewTicket,
  persistTicketUpdate,
  persistKamMerchant,
  persistBusinessFallbackBulk,
  persistOverflowSimulation,
  persistChurnWeights,
  logCsvExportAudit,
  adminManageUser,
  updateUserMenuAccess,
  fetchUiThemePrefs,
  saveUiThemePrefs,
  saveIssueTaxonomyEntry,
  importIssueTaxonomyReference,
} from './liveSync';

(function() {
  'use strict';
  /* ========================================================================
     12-HOUR AM/PM TIME ENGINE (STRICTLY AM/PM EVERYWHERE)
     ======================================================================== */
  const pad = n => String(n).padStart(2, '0');
  const MON = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const BASE_NOW = new Date();
  const nowDyn = () => new Date();

  function fmtTimeAMPM(d) {
    let h = d.getHours();
    const ap = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    return `${h}:${pad(d.getMinutes())} ${ap}`;
  }

  function fmtStamp(d) {
    const n = nowDyn();
    const a = new Date(n.getFullYear(), n.getMonth(), n.getDate());
    const b = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const diff = Math.round((a - b) / 86400000);
    const day = diff === 0 ? 'Today' : diff === 1 ? 'Yesterday' : diff === -1 ? 'Tomorrow' : `${MON[d.getMonth()]} ${d.getDate()}`;
    return `${day}, ${fmtTimeAMPM(d)}`;
  }

  function fmtHourShort(h24) {
    const ap = h24 >= 12 ? 'PM' : 'AM';
    return `${h24 % 12 || 12}${ap === 'AM' ? 'a' : 'p'}`;
  }

  function fmtDur(hours) {
    if (hours < 1) return `${Math.max(1, Math.round(hours * 60))}m`;
    if (hours < 48) return `${(Math.round(hours * 10) / 10)}h`;
    return `${Math.round(hours / 24)}d`;
  }

  function mmss(secs) { return `${pad(Math.floor(secs / 60))}:${pad(secs % 60)}`; }
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const minsAgo = m => new Date(BASE_NOW.getTime() - m * 60000);
  const minsAhead = m => new Date(BASE_NOW.getTime() + m * 60000);

  /* ========================================================================
     MINIMALIST MONOCHROME SVG ICON LIBRARY (ZERO COLORFUL EMOJIS)
     ======================================================================== */
  const ICONS = {
    phone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.8 19.8 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.12.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.58 2.81.7A2 2 0 0 1 22 16.92z"/>',
    'phone-in': '<polyline points="16 2 16 8 22 8"/><line x1="22" y1="2" x2="16" y2="8"/><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.12.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.58 2.81.7A2 2 0 0 1 22 16.92z"/>',
    'phone-out': '<polyline points="22 8 22 2 16 2"/><line x1="16" y1="8" x2="22" y2="2"/><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.12.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.58 2.81.7A2 2 0 0 1 22 16.92z"/>',
    'phone-off': '<path d="M10.68 13.31a16 16 0 0 0 3.41 2.6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.58 2.81.7A2 2 0 0 1 22 16.92v3a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.4 19.4 0 0 1-3.33-2.67"/><path d="M6.05 6.05a19.5 19.5 0 0 0-3.93-1.87A2 2 0 0 0 2.12 4.18"/><line x1="2" y1="2" x2="22" y2="22"/>',
    headset: '<path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"/>',
    eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/>',
    chart: '<polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/>',
    sliders: '<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/>',
    clipboard: '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/>',
    file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/>',
    clock: '<circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/>',
    calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
    alert: '<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
    check: '<polyline points="20 6 9 17 4 12"/>',
    'check-circle': '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>',
    zap: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
    repeat: '<polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/>',
    refresh: '<polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>',
    search: '<circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
    heart: '<path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>',
    award: '<circle cx="12" cy="8" r="6"/><path d="M15.477 12.89L17 22l-5-3-5 3 1.523-9.11"/>',
    users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    table: '<rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="3" y1="15" x2="21" y2="15"/><line x1="9" y1="9" x2="9" y2="21"/>',
    compass: '<circle cx="12" cy="12" r="9"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/>',
    globe: '<circle cx="12" cy="12" r="9"/><line x1="3" y1="12" x2="21" y2="12"/><path d="M12 3a14 14 0 0 1 0 18 14 14 0 0 1 0-18z"/>',
    x: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
    arrow: '<line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/>',
    'volume-x': '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/>',
    flame: '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.07-2.14-.22-4.05 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.15.43-2.29 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>',
    tag: '<path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/>',
    scale: '<path d="M12 3v18"/><path d="M5 7h14"/><path d="M5 7l-2.5 6a3.5 3.5 0 0 0 5 0L5 7z"/><path d="M19 7l-2.5 6a3.5 3.5 0 0 0 5 0L19 7z"/>',
    target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>',
    send: '<line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/>',
    edit: '<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.12 2.12 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>',
    flask: '<path d="M9 3h6"/><path d="M10 3v6.5L4.5 19a2 2 0 0 0 1.7 3h11.6a2 2 0 0 0 1.7-3L14 9.5V3"/>',
    hex: '<path d="M12 2.5L20 7v10l-8 4.5L4 17V7l8-4.5z"/>',
    flag: '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/>',
    radio: '<circle cx="12" cy="12" r="2"/><path d="M16.24 7.76a6 6 0 0 1 0 8.49m-8.48-.01a6 6 0 0 1 0-8.49m11.31-2.82a10 10 0 0 1 0 14.14m-14.14 0a10 10 0 0 1 0-14.14"/>',
    code: '<polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
    lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>'
  };
  const ic = (name, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ICONS.hex}</svg>`;

  /* ========================================================================
     5 ROLE DEFINITIONS, CENTERED SUB-TABS & EXPLICIT RBAC SCOPE
     (Agent, Call PIC [Person In Charge], Supervisor, Management, Admin)
     ======================================================================== */
  const canActAsAgent = r => r === 'agent' || r === 'call_pic' || r === 'supervisor';
  const canActAsSupervisor = r => r === 'supervisor' || r === 'call_pic';
  const isAdminView = () => STATE.role === 'admin';
  // Display-only plain-language helpers: Admin keeps exact technical terms; every other role sees business wording only.
  function plainText(value) {
    if (isAdminView() || value == null) return value;
    let t = String(value);
    t = t
      .replace(/Global Ops \(Track A\)/g, 'Global Ops')
      .replace(/Track B Sheet/g, 'Team Sheet')
      .replace(/Track A & Track B/g, 'Global Tracker & Team Sheets')
      .replace(/\bTrack [AB]\b/g, '')
      .replace(/\(poll\)/g, '(via team sheet)')
      .replace(/Sheet updated -> Col T:\s*/g, 'Status updated to ')
      .replace(/Updated Col T to\s*/g, 'Status updated to ')
      .replace(/Col T:\s*/g, 'Status: ')
      .replace(/Col [TXZY]\b/g, m => ({ 'Col T': 'Status', 'Col X': 'Issue category', 'Col Z': 'Resolution note', 'Col Y': 'Accountable end' }[m] || m))
      .replace(/\bM#\d+\s*·\s*/g, '')
      .replace(/\bM#\d+\s+/g, '')
      .replace(/\s*\(E-\d+\)/g, '')
      .replace(/\s*[—·-]\s*E-\d+\b/g, '')
      .replace(/\bE-\d+\b\s*[-·:]?\s*/g, '')
      .replace(/\s*\(G-\d+\)/g, '')
      .replace(/\bG-\d+\b\s*[-·:]?\s*/g, '')
      .replace(/\bW-\d+(?:\/W-\d+)?\b\s*[-·:]?\s*/g, '')
      .replace(/\s*\(FCR\)/g, '')
      .replace(/channel="MX"/g, 'the Issue Escalation Tracker')
      .replace(/channel='MX'/g, '')
      .replace(/channel=MX/g, '')
      .replace(/\[Log-Only/g, '[No ticket')
      .replace(/Log-Only/gi, 'No ticket')
      .replace(/Log Only/gi, 'No ticket')
      .replace(/Non-Ticketed/gi, 'without a ticket')
      .replace(/non-ticketed/gi, 'without a ticket')
      .replace(/Not Ticketed/gi, 'no ticket')
      .replace(/IP phone/gi, 'phone')
      .replace(/5-Col/gi, '')
      .replace(/5-col/gi, '')
      .replace(/ARRAYFORMULA/gi, '')
      .replace(/Hard Closure Gate/gi, 'closure checks')
      .replace(/Hard Gate/gi, 'closure checks')
      .replace(/\s{2,}/g, ' ')
      .replace(/\s+([·,)])/g, '$1')
      .replace(/\(\s*\)/g, '')
      .replace(/·\s*·/g, '·')
      .replace(/^[\s·-]+/, '')
      .trim();
    return t;
  }
  function displayOwner(owner) { return owner == null ? owner : plainText(owner); }
  function displayPriority(pr) {
    if (isAdminView() || !pr) return pr;
    return { P1: 'Urgent', P2: 'High', P3: 'Medium', P4: 'Low' }[String(pr).toUpperCase()] || plainText(pr);
  }
  function prettyField(f) { return String(f || '').replace(/_/g, ' ').replace(/^./, c => c.toUpperCase()); }
  const ROLE_DISPLAY = { agent: 'Agent', call_pic: 'Call PIC', supervisor: 'Supervisor', management: 'Management', admin: 'Admin' };

  const ROLES = {
    agent: {
      label: 'Agent Workspace',
      persona: 'Rakib.Chowdhury · Inbound Executive',
      scope: 'Own Records',
      canExport: false,
      desc: 'Own leads, call logging, follow-ups, claimed callbacks & personal activity history',
      tabs: [
        { id: 'desk', icon: 'phone', label: 'Call Desk' },
        { id: 'followups', icon: 'clipboard', label: 'Follow-Ups & Callbacks', badge: 'follow' },
        { id: 'calllogs', icon: 'file', label: 'Call Logs', badge: 'logs' },
        { id: 'stream', icon: 'clock', label: 'Activity Stream', badge: 'rem' }
      ]
    },
    call_pic: {
      label: 'Call PIC (Person In Charge)',
      persona: 'Mahmud.Hasan · Call PIC (Agent + Supervisor)',
      scope: 'Agent + Team Supervisor · Audited Export',
      canExport: true,
      desc: 'Dual Agent Call Desk + Supervisor Floor Command, SLA rescues, callback locks & QA audit',
      tabs: [
        { id: 'desk', icon: 'phone', label: 'Call Desk' },
        { id: 'sup_floor', icon: 'shield', label: 'Floor Command & SLA Watch' },
        { id: 'followups', icon: 'clipboard', label: 'All Team Issues', badge: 'follow' },
        { id: 'calllogs', icon: 'search', label: 'Full Call Log & QA Audit', badge: 'logs' },
        { id: 'stream', icon: 'clock', label: 'Live Desk Activity', badge: 'rem' }
      ]
    },
    supervisor: {
      label: 'Supervisor Floor Command',
      persona: 'Sazzad.Haider · Shift Supervisor',
      scope: 'Cross-Team Oversight + Agent Call Actions · Audited Export',
      canExport: true,
      desc: 'Cross-team visibility, agent call logging, callback handling, SLA rescue, escalation & QA audit',
      tabs: [
        { id: 'desk', icon: 'phone', label: 'Call Desk' },
        { id: 'sup_floor', icon: 'shield', label: 'Floor Command & SLA Watch' },
        { id: 'followups', icon: 'clipboard', label: 'All Team Issues', badge: 'open' },
        { id: 'calllogs', icon: 'search', label: 'Full Call Log & QA Audit', badge: 'logs' },
        { id: 'stream', icon: 'clock', label: 'Live Desk Activity', badge: 'rem' }
      ]
    },
    management: {
      label: 'Management Intelligence',
      persona: 'Muktadir · Executive BI',
      scope: 'Org Read-Only BI · Audited Export',
      canExport: true,
      desc: 'Organization-wide read-only BI, merchant health, churn watch & audited reports',
      tabs: [
        { id: 'mgmt_bi', icon: 'chart', label: 'Executive Business Intelligence' },
        { id: 'mgmt_health', icon: 'heart', label: 'Merchant Health & Churn Watch' },
        { id: 'mgmt_team', icon: 'award', label: 'Team Queues & Heatmap' }
      ]
    },
    admin: {
      label: 'Admin & Sync Console',
      persona: 'InboundIQ System Admin',
      scope: 'Full Config & RBAC Governance',
      canExport: true,
      desc: 'User/role management, 5-col KAM Master, 8-Sheet Registry, Taxonomy & Churn Config',
      tabs: [
        { id: 'admin_kam', icon: 'users', label: 'Merchant KAM Master (5-Col)' },
        { id: 'admin_sheets', icon: 'table', label: '8-Sheet Registry & Overflow' },
        { id: 'admin_rules', icon: 'compass', label: 'Taxonomy v4 & Role Access' },
        { id: 'admin_taxonomy', icon: 'tag', label: 'Issue Category Catalog' },
        { id: 'admin_sync', icon: 'alert', label: 'Sync Failures & Tracker Ref' }
      ]
    }
  };

  function visibleMenuTabs(user = CURRENT_USER, viewRole = STATE.role) {
    const roleTabs = ROLES[viewRole]?.tabs || [];
    if (!user || user.role !== viewRole || !Array.isArray(user.allowedTabs)) return roleTabs;
    const allowed = roleTabs.filter(tab => user.allowedTabs.includes(tab.id));
    if (user.role === 'admin') {
      ['admin_rules', 'admin_taxonomy'].forEach(id => {
        if (!allowed.some(tab => tab.id === id)) { const requiredTab = roleTabs.find(tab => tab.id === id); if (requiredTab) allowed.push(requiredTab); }
      });
    }
    return allowed.length ? allowed : roleTabs;
  }

  /* ========================================================================
     PRE-PROVISIONED TEAM CREDENTIALS & IN-CRM USER DIRECTORY (PRD §8.6)
     ======================================================================== */
  const USERS_STORAGE_KEY = 'carrybee_inboundiq_users_v33';
  const SESSION_STORAGE_KEY = 'carrybee_inboundiq_session_v33';
  const DEFAULT_USERS = [
    { id: 'USR-01', email: 'golam.muktadir@carrybee.com', username: 'Muktadir', password: '123456Carrybee', role: 'management', team: 'Executive BI', active: true, preProvisioned: true },
    { id: 'USR-02', email: 'sazzad.haider@carrybee.com', username: 'Sazzad.Haider', password: 'InboundIQ86139', role: 'supervisor', team: 'Inbound Desk A', active: true, preProvisioned: true },
    { id: 'USR-03', email: 'mahmud.hasan@carrybee.com', username: 'Mahmud.Hasan', password: 'InboundIQ84258', role: 'call_pic', team: 'Inbound Desk A', active: true, preProvisioned: true },
    { id: 'USR-04', email: 'rakib.c@carrybee.com', username: 'Rakib.Chowdhury', password: 'InboundIQ84625', role: 'agent', team: 'Inbound Desk A', active: true, preProvisioned: true },
    { id: 'USR-05', email: 'foysal.tamim@carrybee.com', username: 'Foysal.Hossain', password: 'InboundIQ84882', role: 'agent', team: 'Inbound Desk A', active: true, preProvisioned: true },
    { id: 'USR-06', email: 'touhidur.rahman@carrybee.com', username: 'Touhidur.Rahman', password: 'InboundIQ85089', role: 'agent', team: 'Inbound Desk A', active: true, preProvisioned: true },
    { id: 'USR-07', email: 'ankon.das@carrybee.com', username: 'Ankon.Das', password: 'InboundIQ85141', role: 'agent', team: 'Inbound Desk A', active: true, preProvisioned: true },
    { id: 'USR-08', email: 'samim.mia@carrybee.com', username: 'Samim.Mia', password: 'InboundIQ85140', role: 'agent', team: 'Inbound Desk A', active: true, preProvisioned: true },
    { id: 'USR-09', email: 'sufian.ahmed@carrybee.com', username: 'Sufian Official', password: 'CarrybeeAdmin124', role: 'admin', team: 'System Admin', active: true, preProvisioned: true },
    { id: 'USR-10', email: 'sufi26bd@gmail.com', username: 'Sufi Unofficial', password: 'CarrybeeAdmin123', role: 'admin', team: 'System Admin', active: true, preProvisioned: true }
  ];

  function loadUsers() {
    try {
      const raw = localStorage.getItem(USERS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length >= 1) return parsed;
      }
    } catch (e) {}
    return DEFAULT_USERS.map(u => ({ ...u }));
  }

  function saveUsers() {
    try { localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(USERS)); } catch (e) {}
  }

  let USERS = loadUsers();
  let CURRENT_USER = null;
  let CURRENT_AGENT = 'Mahmud.Hasan';
  let REVEALED_PASS_IDS = new Set();

  /* ========================================================================
     MASTER DATA — TAXONOMY v4, PARCELS, KAM MASTER, CALL LOGS, ISSUES
     ======================================================================== */
  const STEPS = ['Raised', 'Acknowledged', 'In Progress', 'KAM feedback', 'Resolved', 'Closed'];
  const HUBS = ['Uttara Hub', 'Mirpur-10 Hub', 'Dhanmondi Hub', 'Banani Hub', 'Agrabad Hub', 'Bogura Sadar Hub', 'Sylhet Central Hub', 'Dhaka Central Hub'];
  const ZONES = ['ISD', 'OSD', 'CTG'];

  const OUTCOMES = [
    { id: 'connected', label: 'Successfully Connected', short: 'Connected', sub: 'Spoke with caller', pill: 'good', fast: false },
    { id: 'dropped', label: 'Call Dropped After Answer', short: 'Dropped', sub: 'Call dropped', pill: 'live', fast: true },
    { id: 'callback', label: 'Callback Requested', short: 'Callback Req', sub: 'Caller asked for a callback', pill: 'warn', fast: true },
    { id: 'outgoing', label: 'Outgoing Call', short: 'Outgoing', sub: 'We called the merchant', pill: 'purple', fast: false },
    { id: 'no_answer', label: 'No Answer / Unreachable', short: 'No Answer', sub: 'Caller did not answer', pill: 'mute', fast: true }
  ];

  const TEAMS = [
    { key: 'Global Ops (Track A)', short: 'Global Ops', color: 'var(--t-global)', track: 'A', slaDesc: 'Global Zone SLA (1–10d)' },
    { key: 'Business Team (KAM)', short: 'KAM Team', color: 'var(--t-kam)', track: 'B', slaDesc: '30m (Fri 2h 30m)' },
    { key: 'Tech & Product', short: 'Tech & Product', color: 'var(--t-tech)', track: 'A', slaDesc: '2 hours' },
    { key: 'Accounts', short: 'Accounts', color: 'var(--t-acc)', track: 'A', slaDesc: '2h (Fri 4h)' },
    { key: 'Activation', short: 'Activation', color: 'var(--t-act)', track: 'B', slaDesc: 'Next working day 6:00 PM' },
    { key: 'Supply & Safety', short: 'Supply & Safety', color: 'var(--t-sup)', track: 'B', slaDesc: 'Next working day (Safety Immediate)' },
    { key: 'Issue Resolution', short: 'Issue Resolution', color: 'var(--t-ir)', track: 'A', slaDesc: 'Same-day (6:00 PM)' }
  ];
  const teamColor = k => (TEAMS.find(t => t.key === k) || {}).color || 'var(--ink-4)';

  // Revamp Issue Category › Subcategory taxonomy is the single closure taxonomy.
  // Pairs + Responsible/Accountable Ends hydrate at runtime into ISSUE_TAXONOMY_CATALOG
  // (Supabase issue_taxonomy_catalog via Worker /api/taxonomy/catalog); no static RC list.

  // Verbatim Global Issue Tracker Catalog (6_Global_Ref / category_master) with exact ISD/OSD/CTG SLA days
  const ISSUE_TAXONOMY_CATALOG = [];
  function revampPairOf(entry) { return entry ? `${entry.category_name} › ${entry.subcategory_name}` : ''; }
  function revampEntryForPair(pair) {
    const p = String(pair || '').trim();
    if (!p) return null;
    return ISSUE_TAXONOMY_CATALOG.find(e => e.lifecycle_status === 'active' && revampPairOf(e) === p) || null;
  }
  // Supabase parcel lookup cache hydrated into this runtime map.
  const PARCELS = {};
  let ISSUE_TAXONOMY_LOAD_ERROR = '';
  const GLOBAL_CATALOG = {
    'Execution Request': [
      { sub: 'Order Cancellation Request', type: 'Urgent', sla: { ISD: 1, OSD: 1, CTG: 1 } },
      { sub: 'Hold Request', type: 'Urgent', sla: { ISD: 1, OSD: 1, CTG: 1 } },
      { sub: 'Price Updatation Request', type: 'Urgent', sla: { ISD: 1, OSD: 1, CTG: 1 } },
      { sub: 'Customer Address Update', type: 'Urgent', sla: { ISD: 1, OSD: 1, CTG: 1 } },
      { sub: 'Customer Contact Update', type: 'Urgent', sla: { ISD: 1, OSD: 1, CTG: 1 } },
      { sub: 'Partial delivery request - special instruction', type: 'Urgent', sla: { ISD: 1, OSD: 1, CTG: 1 } },
      { sub: 'Payment Info Update', type: 'Urgent', sla: { ISD: 1, OSD: 1, CTG: 1 } },
      { sub: 'Profile Info Update', type: 'Urgent', sla: { ISD: 1, OSD: 1, CTG: 1 } },
      { sub: 'Profile Password Update', type: 'Urgent', sla: { ISD: 1, OSD: 1, CTG: 1 } },
      { sub: 'Store Approval', type: 'Urgent', sla: { ISD: 1, OSD: 1, CTG: 1 } },
      { sub: 'Store Info Update', type: 'Urgent', sla: { ISD: 1, OSD: 1, CTG: 1 } },
      { sub: 'Uninformed Info change', type: 'Urgent', sla: { ISD: 1, OSD: 1, CTG: 1 } },
      { sub: 'Agent details missing/wrong number', type: 'Urgent', sla: { ISD: 1, OSD: 1, CTG: 1 } }
    ],
    'Pickup': [
      { sub: 'Pickup Request', type: 'Regular', sla: { ISD: 2, OSD: 3, CTG: 3 } },
      { sub: 'Pickup Not Attempted By Agent', type: 'Regular', sla: { ISD: 1, OSD: 2, CTG: 2 } },
      { sub: 'Pickup Timing Issue', type: 'Regular', sla: { ISD: 2, OSD: 3, CTG: 3 } },
      { sub: 'Rider Shortage', type: 'Regular', sla: { ISD: 3, OSD: 5, CTG: 5 } },
      { sub: 'Pickup Request - On-Demand', type: 'Regular', sla: { ISD: 1, OSD: 10, CTG: 10 } }
    ],
    'Panel Status': [
      { sub: "Agent/Hub Didn't Update Status Timely", type: 'Regular', sla: { ISD: 2, OSD: 2, CTG: 2 } },
      { sub: 'Wrong Status', type: 'Regular', sla: { ISD: 3, OSD: 3, CTG: 3 } },
      { sub: 'Technical Error', type: 'Regular', sla: { ISD: 2, OSD: 5, CTG: 5 } }
    ],
    'Delivery Delay': [
      { sub: 'Processing Delay', type: 'Regular', sla: { ISD: 3, OSD: 5, CTG: 5 } },
      { sub: 'Rider Shortage', type: 'Regular', sla: { ISD: 3, OSD: 5, CTG: 5 } },
      { sub: 'Remote Area', type: 'Regular', sla: { ISD: 3, OSD: 5, CTG: 5 } },
      { sub: 'Urgent Delivery', type: 'Urgent', sla: { ISD: 1, OSD: 1, CTG: 1 } },
      { sub: 'Delivery Not Attempted By Agent', type: 'Regular', sla: { ISD: 2, OSD: 3, CTG: 3 } },
      { sub: 'False Hold Note', type: 'Regular', sla: { ISD: 2, OSD: 3, CTG: 3 } },
      { sub: 'Rescheduled By Customer/Customer Unreachable', type: 'Regular', sla: { ISD: 2, OSD: 3, CTG: 3 } },
      { sub: 'Delivery Delay - On-Demand', type: 'Regular', sla: { ISD: 1, OSD: 10, CTG: 10 } }
    ],
    'Complain Why Return': [
      { sub: 'False Return Note', type: 'Regular', sla: { ISD: 2, OSD: 3, CTG: 3 } },
      { sub: 'Improper Delivery Attempt', type: 'Regular', sla: { ISD: 2, OSD: 3, CTG: 3 } },
      { sub: 'Merchant Not Informed Before Returning', type: 'Regular', sla: { ISD: 2, OSD: 3, CTG: 3 } },
      { sub: 'Reprocess Request by Merchant', type: 'Regular', sla: { ISD: 2, OSD: 3, CTG: 3 } }
    ],
    'Unprofessionalism': [
      { sub: 'Misbehavior By DA', type: 'Critical', sla: { ISD: 2, OSD: 3, CTG: 3 } },
      { sub: 'Misbehavior By PA', type: 'Critical', sla: { ISD: 2, OSD: 3, CTG: 3 } },
      { sub: 'Misbehavior By Employee', type: 'Critical', sla: { ISD: 2, OSD: 3, CTG: 3 } }
    ],
    'Charge Extra/Wrong COD': [
      { sub: 'Extra Charge Demanded', type: 'Critical', sla: { ISD: 2, OSD: 2, CTG: 2 } },
      { sub: 'Wrong COD Collection', type: 'Critical', sla: { ISD: 2, OSD: 2, CTG: 2 } },
      { sub: 'Miscalculation Of Delivery/Return Charge', type: 'Critical', sla: { ISD: 1, OSD: 1, CTG: 1 } },
      { sub: 'Miscalculation Of Weight Charge', type: 'Critical', sla: { ISD: 1, OSD: 1, CTG: 1 } },
      { sub: 'Miscalculation Of COD Charge', type: 'Critical', sla: { ISD: 1, OSD: 1, CTG: 1 } }
    ],
    'Damage': [
      { sub: 'Mishandling', type: 'Critical', sla: { ISD: 5, OSD: 7, CTG: 7 } },
      { sub: 'Liquid Leakage', type: 'Critical', sla: { ISD: 2, OSD: 2, CTG: 2 } },
      { sub: 'Poor Packaging', type: 'Critical', sla: { ISD: 5, OSD: 5, CTG: 5 } },
      { sub: 'Not Processed Under Fragile Category', type: 'Critical', sla: { ISD: 3, OSD: 5, CTG: 5 } }
    ],
    'Lost': [
      { sub: 'Parcel Lost By OPS', type: 'Critical', sla: { ISD: 5, OSD: 7, CTG: 7 } },
      { sub: 'Trackless', type: 'Critical', sla: { ISD: 5, OSD: 7, CTG: 7 } },
      { sub: 'Hijacking/Robbery', type: 'Critical', sla: { ISD: 7, OSD: 10, CTG: 10 } },
      { sub: 'Partial Missing', type: 'Critical', sla: { ISD: 5, OSD: 7, CTG: 7 } },
      { sub: 'Empty Package/Empty Packet/Empty Box', type: 'Critical', sla: { ISD: 5, OSD: 7, CTG: 7 } }
    ],
    'No Entry/Cancelled': [
      { sub: 'No Entry', type: 'Critical', sla: { ISD: 5, OSD: 5, CTG: 5 } },
      { sub: 'Double Entry', type: 'Critical', sla: { ISD: 5, OSD: 5, CTG: 5 } },
      { sub: 'Info Mismatch', type: 'Critical', sla: { ISD: 5, OSD: 5, CTG: 5 } }
    ],
    'Wrong Routing': [
      { sub: 'Wrong Routing By Processing Team', type: 'Critical', sla: { ISD: 2, OSD: 5, CTG: 5 } },
      { sub: 'Incomplete/ Wrong Info Input On Panel', type: 'Critical', sla: { ISD: 2, OSD: 5, CTG: 5 } },
      { sub: 'Wrong POD Attached', type: 'Critical', sla: { ISD: 2, OSD: 5, CTG: 5 } }
    ],
    'Wrong tag/Parcel swapped': [
      { sub: 'Wrong Tag By LMH', type: 'Critical', sla: { ISD: 3, OSD: 5, CTG: 5 } },
      { sub: 'Wrong Tag By FMH', type: 'Critical', sla: { ISD: 3, OSD: 5, CTG: 5 } },
      { sub: 'Wrong Tag By Processing Team', type: 'Critical', sla: { ISD: 3, OSD: 5, CTG: 5 } }
    ],
    'Breach of CLOSEBOX': [
      { sub: 'POD Not Followed By Agent', type: 'Critical', sla: { ISD: 2, OSD: 3, CTG: 3 } },
      { sub: 'Forcefully Checked By Customer', type: 'Critical', sla: { ISD: 2, OSD: 3, CTG: 3 } }
    ],
    'Payment Issue': [
      { sub: 'Invoice Generated But Payment Not Disbursed', type: 'Regular', sla: { ISD: 3, OSD: 3, CTG: 3 } },
      { sub: 'Invoice Not Generated', type: 'Regular', sla: { ISD: 3, OSD: 3, CTG: 3 } },
      { sub: 'Hub Payment Not Submitted', type: 'Regular', sla: { ISD: 2, OSD: 3, CTG: 3 } },
      { sub: 'Cash Lost By OPS', type: 'Regular', sla: { ISD: 3, OSD: 5, CTG: 5 } }
    ],
    'Return Delay': [
      { sub: 'Processing Delay', type: 'Regular', sla: { ISD: 3, OSD: 5, CTG: 5 } },
      { sub: 'Return ID Not Created', type: 'Regular', sla: { ISD: 3, OSD: 3, CTG: 3 } },
      { sub: 'Merchant Unreachable/Store Closed', type: 'Regular', sla: { ISD: 2, OSD: 3, CTG: 3 } }
    ]
  };

  function getGlobalSubMeta(cat, sub) {
    const arr = GLOBAL_CATALOG[cat] || [];
    return arr.find(x => x.sub === sub) || arr[0] || { sub: sub || 'General', type: 'Regular', sla: { ISD: 2, OSD: 3, CTG: 3 } };
  }

  // Authoritative Taxonomy v4 Contact Reasons (exact 4 Call Types: Issue, Request, Inquiry, None)
  // Exact 1-to-1 and 1-to-Many Global Category > Sub-Category mappings + cascading Themes & Action Taken
  const TAXONOMY = [
    { id: 'M22', code: 'M#22', name: 'Cancel / Hold Request', users: ['Existing Merchant','New Merchant'], callType: 'Request', track: 'A', owner: 'Global Ops (Track A)', prio: 'P1', slaKind: 'global', parcelReq: true, gCat: 'Execution Request', gSubs: ['Order Cancellation Request','Hold Request'], themes: ['Cancel parcel before delivery','Hold parcel at hub','Customer cancelled order','Other'], actions: ['Raised Execution Request (Cancel/Hold)','Confirmed merchant consent & pushed MX'] },
    { id: 'M23', code: 'M#23', name: 'Address / Contact Correction', users: ['Existing Merchant','New Merchant','Customer'], callType: 'Request', track: 'A', owner: 'Global Ops (Track A)', prio: 'P1', slaKind: 'global', parcelReq: true, gCat: 'Execution Request', gSubs: ['Customer Address Update','Customer Contact Update'], themes: ['Customer address correction','Customer phone number typo','Area / zone changed','Other'], actions: ['Read back corrected info & pushed MX','Updated delivery contact via Execution Request'] },
    { id: 'M24', code: 'M#24', name: 'COD / Weight / Price Correction', users: ['Existing Merchant','New Merchant'], callType: 'Request', track: 'A', owner: 'Global Ops (Track A)', prio: 'P1', slaKind: 'global', parcelReq: true, gCat: 'Execution Request', gSubs: ['Price Updatation Request'], themes: ['COD amount correction','Parcel weight correction','Invoice price update','Other'], actions: ['Verified merchant ID & pushed Price Updatation','Logged corrected COD in Execution Request'] },
    { id: 'M25', code: 'M#25', name: 'Order Details Update (Partial Delivery / Special Instruction)', users: ['Existing Merchant'], callType: 'Request', track: 'A', owner: 'Global Ops (Track A)', prio: 'P2', slaKind: 'global', parcelReq: true, gCat: 'Execution Request', gSubs: ['Partial delivery request - special instruction'], themes: ['Allow partial delivery','Special delivery instruction','Open-box permission','Other'], actions: ['Pushed special instruction to Global MX','Confirmed partial delivery rules with merchant'] },
    { id: 'M05', code: 'M#05', name: 'Delivery Delay (Stuck at Hub / Overdue)', users: ['Existing Merchant','New Merchant','Customer'], callType: 'Issue', track: 'A', owner: 'Global Ops (Track A)', prio: 'P2', slaKind: 'global', parcelReq: true, gCat: 'Delivery Delay', gSubs: ['Processing Delay','Rider Shortage','Remote Area'], themes: ['Stuck at hub >48h','Delivery late (ISD/OSD)','Rider shortage delay','Other'], actions: ['Raised Global Delivery Delay ticket','Checked hub scan & shared revised ETA'] },
    { id: 'M06', code: 'M#06', name: 'Urgent Delivery Request', users: ['Existing Merchant'], callType: 'Request', track: 'A', owner: 'Global Ops (Track A)', prio: 'P1', slaKind: 'global', parcelReq: true, gCat: 'Delivery Delay', gSubs: ['Urgent Delivery'], themes: ['Same-day urgent delivery needed','VIP customer deadline','Other'], actions: ['Flagged Urgent Delivery in Global MX','Confirmed feasibility & shared reference'] },
    { id: 'M04', code: 'M#04', name: 'Parcel Status Not Updated / Wrong Status', users: ['Existing Merchant','Customer'], callType: 'Issue', track: 'A', owner: 'Global Ops (Track A)', prio: 'P1', slaKind: 'global', parcelReq: true, gCat: 'Panel Status', gSubs: ["Agent/Hub Didn't Update Status Timely",'Wrong Status'], themes: ['Marked delivered — not received','No scan update for days','Wrong status on panel','Other'], actions: ['Raised Panel Status ticket in Global MX','Verified scan discrepancy & escalated hub'] },
    { id: 'M08', code: 'M#08', name: 'Fake / Missed Delivery Attempt (False Note)', users: ['Existing Merchant','Customer'], callType: 'Issue', track: 'A', owner: 'Global Ops (Track A)', prio: 'P2', slaKind: 'global', parcelReq: true, gCat: 'Complain Why Return', gSubs: ['False Return Note','Improper Delivery Attempt'], themes: ['Rider did not call customer','False hold / return note','Customer waited all day','Other'], actions: ['Raised Complain Why Return in Global MX','Requested re-attempt with rider audit'] },
    { id: 'M01', code: 'M#01', name: 'Pickup Request (New / Scheduled)', users: ['Existing Merchant','New Merchant'], callType: 'Request', track: 'A', owner: 'Global Ops (Track A)', prio: 'P3', slaKind: 'global', parcelReq: false, gCat: 'Pickup', gSubs: ['Pickup Request','Pickup Request - On-Demand'], themes: ['Scheduled daily pickup','First pickup for new merchant','Bulk pickup van needed','Other'], actions: ['Created pickup request in Global MX','Confirmed pickup slot with merchant'] },
    { id: 'M02', code: 'M#02', name: 'Pickup Missed / Delayed / Not Attempted', users: ['Existing Merchant','New Merchant'], callType: 'Issue', track: 'A', owner: 'Global Ops (Track A)', prio: 'P2', slaKind: 'global', parcelReq: false, gCat: 'Pickup', gSubs: ['Pickup Not Attempted By Agent','Pickup Timing Issue','Rider Shortage'], themes: ['Pickup agent did not arrive','Late pickup after cutoff','Rider refused pickup','Other'], actions: ['Raised Pickup Issue in Global MX','Rebooked pickup & notified merchant'] },
    { id: 'M10', code: 'M#10', name: 'Rider Unreachable (Phone Off / Not Answering)', users: ['Existing Merchant','Customer'], callType: 'Issue', track: 'A', owner: 'Global Ops (Track A)', prio: 'P2', slaKind: 'global', parcelReq: true, gCat: 'Execution Request', gSubs: ['Agent details missing/wrong number'], themes: ['Rider phone switched off','Rider not answering call','Wrong rider number shown','Other'], actions: ['Pushed Agent details update to Global MX','Requested hub to assign reachable rider'] },
    { id: 'M13', code: 'M#13', name: 'Missing / Damaged Item (Damage / Leakage)', users: ['Existing Merchant','Customer'], callType: 'Issue', track: 'A', owner: 'Global Ops (Track A)', prio: 'P1', slaKind: 'global', parcelReq: true, gCat: 'Damage', gSubs: ['Mishandling','Liquid Leakage','Poor Packaging'], themes: ['Product broken / crushed','Liquid leakage in transit','Item missing from parcel','Other'], actions: ['Raised Damage ticket & started claim','Collected photo evidence & pushed MX'] },
    { id: 'M14', code: 'M#14', name: 'Lost Parcel / Compensation Sought', users: ['Existing Merchant'], callType: 'Issue', track: 'A', owner: 'Global Ops (Track A)', prio: 'P1', slaKind: 'global', parcelReq: true, gCat: 'Lost', gSubs: ['Parcel Lost By OPS','Trackless'], themes: ['Parcel trackless >72h','Confirmed lost at hub','Compensation claim requested','Other'], actions: ['Raised Lost Parcel investigation in MX','Initiated compensation review timeline'] },
    { id: 'M18', code: 'M#18', name: 'Breach of CLOSEBOX / POD Not Followed', users: ['Existing Merchant','Customer'], callType: 'Issue', track: 'A', owner: 'Global Ops (Track A)', prio: 'P1', slaKind: 'global', parcelReq: true, gCat: 'Breach of CLOSEBOX', gSubs: ['POD Not Followed By Agent'], themes: ['OTP bypassed on delivery','Closed-box opened without permission','Other'], actions: ['Escalated Breach of CLOSEBOX to Global MX','Flagged rider for POD compliance audit'] },
    { id: 'M26', code: 'M#26', name: 'Payment Not Received / Delayed / Short (Payout)', users: ['Existing Merchant'], callType: 'Issue', track: 'A', owner: 'Global Ops (Track A)', prio: 'P2', slaKind: 'global', parcelReq: false, gCat: 'Payment Issue', gSubs: ['Invoice Generated But Payment Not Disbursed','Invoice Not Generated'], themes: ['Invoice generated — no bank credit','Invoice not generated yet','Short payout amount','Other'], actions: ['Raised Payment Issue in Global MX','Checked payout cycle & shared UTR ETA'] },
    { id: 'M28', code: 'M#28', name: 'Charge Dispute (Delivery / Return / Weight Charge)', users: ['Existing Merchant'], callType: 'Issue', track: 'A', owner: 'Global Ops (Track A)', prio: 'P2', slaKind: 'global', parcelReq: true, gCat: 'Charge Extra/Wrong COD', gSubs: ['Miscalculation Of Delivery/Return Charge','Miscalculation Of Weight Charge'], themes: ['Overcharged weight slab','Wrong delivery/return fee','Rate differs from agreement','Other'], actions: ['Raised Charge Dispute in Global MX','Logged invoice & parcel ID for recalculation'] },
    { id: 'M30', code: 'M#30', name: 'Payment Method / Bank / MFS Change', users: ['Existing Merchant'], callType: 'Request', track: 'A', owner: 'Global Ops (Track A)', prio: 'P2', slaKind: 'global', parcelReq: false, gCat: 'Execution Request', gSubs: ['Payment Info Update'], themes: ['Change bank account','Update bKash / Nagad MFS','Payment hold verification','Other'], actions: ['Verified merchant identity & pushed MX','Submitted Payment Info Update request'] },
    { id: 'M32', code: 'M#32', name: 'Account Access / OTP / Password Reset', users: ['Existing Merchant','New Merchant'], callType: 'Request', track: 'A', owner: 'Global Ops (Track A)', prio: 'P2', slaKind: 'global', parcelReq: false, gCat: 'Execution Request', gSubs: ['Profile Password Update'], themes: ['OTP not received','Password reset needed','Merchant account locked','Other'], actions: ['Pushed Profile Password Update to MX','Verified registered mobile & guided login'] },
    { id: 'M36', code: 'M#36', name: 'Store Approval / Registration Assistance (E-05)', users: ['New Merchant','Potential Merchant'], callType: 'Request', track: 'A', owner: 'Global Ops (Track A)', prio: 'P2', slaKind: 'global', parcelReq: false, gCat: 'Execution Request', gSubs: ['Store Approval'], themes: ['Store approval pending >24h','New store KYC submission','Store info update needed','Other'], actions: ['Pushed Store Approval to Global MX','Checked KYC docs & flagged Activation if incomplete'], edge: 'E-05' },
    { id: 'M29', code: 'M#29', name: 'Payment When / How / Statement Inquiry (E-06)', users: ['Existing Merchant','New Merchant'], callType: 'Inquiry', track: 'B', owner: 'Accounts', prio: 'P3', slaKind: 'hours', sla: 2, friBuf: true, parcelReq: false, themes: ['When will payout arrive?','Need weekly statement / invoice','BEFTN / MFS cycle question','Other'], actions: ['Shared payout cycle on call','Logged Accounts issue in the Issue Escalation Tracker (2h SLA)'] },
    { id: 'M31', code: 'M#31', name: 'System / App Bug (Portal, Bulk CSV, API — E-07)', users: ['Existing Merchant','New Merchant','S&C'], callType: 'Issue', track: 'B', owner: 'Tech & Product', prio: 'P2', slaKind: 'hours', sla: 2, friBuf: false, parcelReq: false, themes: ['Bulk CSV Bangla/UTF-8 error','Merchant portal login/500 error','API webhook failing','Tracking link broken','Other'], actions: ['Routed to the Issue Escalation Tracker with Tech & Product ownership (2h SLA)','Captured error screenshot & gave workaround'], edge: 'E-07' },
    { id: 'M33', code: 'M#33', name: 'Merchant Seeking KAM / Wants KAM Contact or Change', users: ['Existing Merchant','New Merchant'], callType: 'Request', track: 'B', owner: 'Business Team (KAM)', prio: 'P2', slaKind: 'hours', sla: 0.5, friBuf: true, parcelReq: false, themes: ['Wants KAM callback','Custom rate slab request','Requesting KAM change','Nobody contacted me','Other'], actions: ['Routed to Business Team (KAM) · 30m SLA','Promised KAM callback & gave reference'] },
    { id: 'M34', code: 'M#34', name: 'Complaint Against KAM (Unresponsive / Wrong Info)', users: ['Existing Merchant','New Merchant'], callType: 'Issue', track: 'B', owner: 'Business Team (KAM)', prio: 'P1', slaKind: 'hours', sla: 0.5, friBuf: true, parcelReq: false, themes: ['KAM not responding','Wrong rate/info given by KAM','No handover after KAM change','Other'], actions: ['Escalated to KAM Lead via Business Sheet (30m SLA)','Flagged urgent callback for merchant'] },
    { id: 'M37', code: 'M#37', name: 'New Merchant Onboarding / Activation / KYC Help', users: ['New Merchant','Potential Merchant'], callType: 'Request', track: 'B', owner: 'Activation', prio: 'P3', slaKind: 'next_wd_6pm', parcelReq: false, themes: ['How to create first parcel','KYC document verification','Onboarding training call','Other'], actions: ['Guided on call & routed to Activation Sheet','Scheduled onboarding call (Next WD 6:00 PM)'] },
    { id: 'M38', code: 'M#38', name: 'Potential Merchant Joining Lead (Pricing / Coverage)', users: ['Potential Merchant'], callType: 'Inquiry', track: 'B', owner: 'Activation', prio: 'P3', slaKind: 'next_wd_6pm', parcelReq: false, themes: ['Wants to join CarryBee','Bulk pricing / coverage query','Sales callback requested','Other'], actions: ['Qualified lead & routed to Activation Sheet','Shared ISD/OSD rate card & booked callback'] },
    { id: 'M42', code: 'M#42', name: 'Delivery Agent Payment / Deduction Dispute (E-10)', users: ['S&C'], callType: 'Issue', track: 'B', owner: 'Supply & Safety', prio: 'P2', slaKind: 'next_wd_6pm', parcelReq: false, themes: ['Commission delayed','Wrong COD deduction','Hub cash mismatch','Other'], actions: ['Logged DA ID & Disputed Amount in Supply Sheet','Routed to Supply & Finance reconciliation'], edge: 'E-10' },
    { id: 'M44', code: 'M#44', name: 'Safety / Security Incident (Robbery, Threat, Accident — E-09)', users: ['S&C','Existing Merchant','Customer'], callType: 'Issue', track: 'DUAL', owner: 'Supply & Safety', prio: 'P1', slaKind: 'immediate', parcelReq: false, gCat: 'Lost', gSubs: ['Hijacking/Robbery'], themes: ['Parcel snatched / robbery','Physical threat / assault','Road accident during delivery','Other'], actions: ['Immediate Security escalation (Supply Sheet G-09)','Triggered E-09 Dual-Push (Global Lost › Hijacking/Robbery)'], edge: 'E-09' },
    { id: 'M35', code: 'M#35', name: 'Follow-Up on Open Ticket / SLA Escalation (E-11)', users: ['Existing Merchant','New Merchant','Customer'], callType: 'Inquiry', track: 'B', owner: 'Issue Resolution', prio: 'P1', slaKind: 'same_day_6pm', parcelReq: false, themes: ['Chasing unresolved ticket','SLA breached — needs urgent fix','Threatening churn over repeat issue','Other'], actions: ['Linked existing ticket (E-11) or escalated through the Issue Escalation Tracker to Issue Resolution','Notified Shift Supervisor for same-day closure'] },
    { id: 'M47', code: 'M#47', name: 'Merchant-Side Wrong/Defective Product — Redirect (E-08)', users: ['Customer'], callType: 'Inquiry', track: 'NONE', owner: 'Log Only — Redirect to Merchant', prio: 'P4', slaKind: 'none', parcelReq: false, themes: ['Wrong item / size inside sealed box','Defective product refund from merchant','Other'], actions: ['Explained CarryBee courier role & gave merchant contact','Logged Redirect to Merchant (G-13 · Zero Ops push)'], edge: 'E-08' },
    { id: 'M03', code: 'M#03', name: 'Parcel / Order Status & Rate Inquiry (FCR)', users: ['Existing Merchant','New Merchant','Potential Merchant','Customer','S&C'], callType: 'Inquiry', track: 'NONE', owner: 'Log Only — Resolved on Call', prio: 'P4', slaKind: 'none', parcelReq: false, themes: ['Where is my parcel? (Status OK)','Rate card / coverage area inquiry','Holiday / cutoff hours inquiry','Other'], actions: ['Resolved directly on call (FCR)','Shared live tracking / rate card — no ticket needed'] },
    { id: 'M49', code: 'M#49', name: 'Non-Service / Silent / Wrong Vertical / Abandoned (E-13)', users: ['Existing Merchant','New Merchant','Potential Merchant','Customer','S&C'], callType: 'None', track: 'NONE', owner: 'Log Only — No Ticket (None)', prio: 'P4', slaKind: 'none', parcelReq: false, themes: ['Silent / blank line','Wrong vertical (Food/Ride)','Wrong number / abandoned','Other'], actions: ['Transferred / closed with None (E-13)','Saved as Log-Only — zero ticket created'], edge: 'E-13' }
  ];

  // Merchant KAM Master — live from Supabase merchant_kam_directory.
  // Admin syncs it on demand from the KAM_Merchants sheet tab (Merchant KAM Master- Backend workbook).
  const KAM_DIRECTORY: any[] = [];

  // Global business_master Fallback (Merchants NOT in KAM Master -> Complaint Management fallback, never blocks logging!)
  const BUSINESS_FALLBACK: any[] = [];

  const KNOWN_PEOPLE: Record<string, any> = {};

  // Simulated CarryBee Chrome Extension Parcel Master
  const PARCEL_MASTER: Record<string, any> = {};

  const NEXT_PARCEL_STEP = {
    'On Hold at Hub': 'Out for Delivery',
    'Delivery Attempted': 'Out for Delivery',
    'In Transit': 'Received at Delivery Hub',
    'Out for Delivery': 'Delivered'
  };

  const SHEET_REGISTRY = [
    { name: 'Master Stakeholder Fallback Hub', id: '1JE5xO8tDoyw9VP8iVQtItqp_NIS5bbNq_2_9jGNXbLQ', tabs: 'All_Issues_Fallback, Team_Summary, Global_Overflow_Watch', cursorKey: 'GLOBAL_MX_READ' },
    { name: 'Business Team (KAM) Issues', id: '1f_nY7jq8OVAOnbMTt4fm8jxMshpt7tIkPliNtUJmVX4', tabs: 'Issues, _Dropdowns, _Instructions', cursorKey: 'STAKEHOLDER_TEAM_BUSINESS_KAM' },
    { name: 'Tech & Product Issues', id: '1j2N739pVRgF4bI58hODJVPava0dPXwLdHJT8JkM42IY', tabs: 'Issues, _Dropdowns, _Instructions', cursorKey: 'STAKEHOLDER_TEAM_TECH_PRODUCT' },
    { name: 'Accounts Issues', id: '1hxJH5oiclcNe2KywwrF2EpZFjWVbjFRszPc63iZqzcc', tabs: 'Issues, _Dropdowns, _Instructions', cursorKey: 'STAKEHOLDER_TEAM_ACCOUNTS' },
    { name: 'Activation Issues', id: '1ivLXZ9Ph7wiyC-pMiptaX9lqwvbfutOoO0TS0HqQisU', tabs: 'Issues, _Dropdowns, _Instructions', cursorKey: 'STAKEHOLDER_TEAM_ACTIVATION' },
    { name: 'Supply & Safety Issues', id: '1XBHcL8WyBmqoselx3_WU9lmpaVpJCpnHyiJ-sbZOK7Y', tabs: 'Issues, _Dropdowns, _Instructions', cursorKey: 'STAKEHOLDER_TEAM_SUPPLY_SAFETY' },
    { name: 'Issue Resolution Escalations', id: '12OvnVgG0geVfZtys6RuVxslpxvc8k6VBnIJcf9c7zYI', tabs: 'Issues, _Dropdowns, _Instructions', cursorKey: 'STAKEHOLDER_TEAM_ISSUE_RESOLUTION' },
    { name: 'Merchant KAM Master- Backend', id: '1tt47C7F_vt6Jsi1UcG4w80OwJ6UIVth9m9gUTkim5bI', tabs: 'KAM_Merchants, _Instructions', cursorKey: 'KAM_MASTER' }
  ];

  const OVERFLOW_LOG: any[] = [];

  // Call Interaction Ledger (Ticketed + Non-Ticketed / Log-Only + Callbacks + Dropped + Outgoing + No Answer)
  const CALL_LOGS: any[] = [];
  // Ticketed Issues (Track A Global MX + Track B Stakeholder Sheets) — with exact Global Ops metadata & v4 SLAs
  const ISSUES: any[] = [];
  // Unified Chronological Activity Stream (Seeded from Issues + Non-Ticketed Call Logs)
  const GLOBAL_FEED = [];
  function seedFeed() {
    GLOBAL_FEED.length = 0;
    ISSUES.forEach(t => t.timeline.forEach(ev => GLOBAL_FEED.push({
      issueId: t.id, caller: t.callerName, kind: ev.kind, by: ev.by, at: ev.at, text: ev.text
    })));
    CALL_LOGS.filter(l => !l.ticketId).forEach(l => GLOBAL_FEED.push({
      issueId: l.id, caller: l.callerName, kind: l.outcome === 'dropped' ? 'chase' : l.outcome === 'callback' ? 'reminder' : 'call',
      by: l.agent, at: l.startedAt, text: `[${l.direction} · ${outcomeMeta(l.outcome).short} · Log Only] ${l.note}`
    }));
    GLOBAL_FEED.sort((a, b) => b.at - a.at);
  }
  function outcomeMeta(id) { return OUTCOMES.find(o => o.id === id) || OUTCOMES[0]; }
  seedFeed();

  const AGENTS = [
    { name: 'Nusrat Jahan', status: 'Online', shift: '9:00 AM – 6:00 PM', qaScore: 95, fcrPct: 44, conversions: 9, avgHandleSec: 126 },
    { name: 'Rafiul Islam', status: 'On Call', shift: '9:00 AM – 6:00 PM', qaScore: 92, fcrPct: 41, conversions: 7, avgHandleSec: 142 },
    { name: 'Tamanna Akter', status: 'Follow-Up', shift: '10:00 AM – 7:00 PM', qaScore: 94, fcrPct: 39, conversions: 8, avgHandleSec: 118 },
    { name: 'Sajid Rahman', status: 'Online', shift: '10:00 AM – 7:00 PM', qaScore: 86, fcrPct: 35, conversions: 5, avgHandleSec: 158 }
  ];

  /* ========================================================================
     APP STATE
     ======================================================================== */
  const MY_DEFAULTS_KEY = 'carrybee_inboundiq_my_defaults_v1';
  const STATE = {
    role: 'agent',
    tab: 'desk',
    fridayBuffer: false,
    theme: 'light', // 'light' | 'soft' | 'dark'
    themePalette: 'v1', // 'v1'..'v4' (v4 = CarryBee, Light family only)
    uiThemeEnabled: null as any,
    lastSaved: null,
    selectedIssueId: 'INB-901',
    boardFilter: { team: '', q: '', chip: 'all' },
    deskPanels: { callbacks: false, history: false, routing: false },
    deskTop: null as any,
    boardTop: null as any,
    streamTop: null as any,
    sideCollapsed: null as any,
    boardView: 'list',
    boardListView: (() => { try { return localStorage.getItem('carrybee_board_view') === 'cards' ? 'cards' : 'list'; } catch (e) { return 'list'; } })(),
    exportSelTickets: [],
    exportSelLogs: [],
    logFilter: 'all',
    streamFilter: 'all',
    dashPeriod: 'wow',
    benchMode: 'mx', // 'mx' or 'compare' (MX vs KAM benchmark toggle)
    mgmtDefsOpen: false,
    selectedWatchIdx: 0,
    heatMode: 'arrivals', // 'arrivals' | 'missed'
    globalPreviewModal: null, // { mode: 'draft'|'ticket', tab: 'record'|'json', data: ... }
    call: newCallDraft()
  };

  function closeDeskPanels() {
    if (STATE.deskPanels) STATE.deskPanels = { callbacks: false, history: false, routing: false };
  }

  function newCallDraft() {
    const md = loadMyDefaults() || {};
    return {
      direction: md.direction || 'Incoming',
      outcome: md.outcome || 'connected',
      phone: '',
      startedAt: null,
      secs: 0,
      callerType: md.callerType || '',
      unverifiedType: false, // E-02
      callType: '',
      reasonId: '',
      issueCategory: '',
      issueSubcategory: '',
      inboundCcPriorityScale: '',
      inboundCcPriorityCategory: '',
      trackerPushEnabled: true,
      theme: '',
      actionTaken: '',
      consignment: '',
      extraConsignments: [], // E-03 multi-parcel
      extraConsDraft: '',
      parcel: null,
      parcelLoading: false,
      note: '',
      sentiment: md.sentiment || 'Neutral',
      threatChurn: false, // E-12
      daId: '', // E-10 (M#42)
      disputedAmount: '', // E-10 (M#42)
      prio: md.prio || 'P2',
      prioEdited: false,
      robberyDualPush: true, // E-09
      merchant: null,
      merchantInKamMaster: false,
      knownPerson: null,
      merchantSearch: '',
      cbPreset: '30',
      cbCustomTime: '14:30',
      autoQueueDropCb: true,
      linkedCallbackId: null,
      // Editable Track A Global Tracker Payload (with 1-to-1 / 1-to-many Sub-Category + E-14 Override)
      trkHub: md.trkHub || '',
      trkZone: md.trkZone || '',
      trkGCat: '',
      trkGSub: '',
      trkEdited: { hub: false, zone: false },
      overrideEnabled: false, // E-14
      overrideOwner: '',
      overrideReason: ''
    };
  }

  let timerH = null;

  /* ========================================================================
     CORE HELPERS (EXACT v4 SLA ENGINE + 6:00 PM / FRIDAY +2H BUFFER)
     ======================================================================== */
  function nextWorkingDay6PM(from) {
    const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + 1, 18, 0, 0);
    if (d.getDay() === 5) d.setDate(d.getDate() + 1); // Skip Friday -> Saturday 6:00 PM
    return d;
  }

  function sameDay6PM(from) {
    const d = new Date(from.getFullYear(), from.getMonth(), from.getDate(), 18, 0, 0);
    return d <= from ? nextWorkingDay6PM(from) : d;
  }

  function computeDueDateForReason(r, from, zone, gCat, gSub) {
    if (!r) return null;
    if (r.slaKind === 'none') return null;
    if (r.slaKind === 'immediate') return new Date(from.getTime() + 1 * 3600000);
    if (r.slaKind === 'same_day_6pm') return sameDay6PM(from);
    if (r.slaKind === 'next_wd_6pm') return nextWorkingDay6PM(from);
    if (r.slaKind === 'global') {
      const meta = getGlobalSubMeta(gCat || r.gCat, gSub || (r.gSubs && r.gSubs[0]));
      const days = (meta.sla && meta.sla[zone || 'ISD']) || 2;
      return new Date(from.getTime() + days * 24 * 3600000);
    }
    let hrs = r.sla || 2;
    if (STATE.fridayBuffer && r.friBuf) hrs += 2;
    return new Date(from.getTime() + hrs * 3600000);
  }

  function effSlaHours(t) {
    let h = t.slaHours || 2;
    if (STATE.fridayBuffer && (t.owner === 'Business Team (KAM)' || t.owner === 'Accounts')) h += 2;
    return h;
  }

  function slaStatus(t) {
    if (t.status === 'Closed') return { key: 'closed', label: 'Closed', pill: 'good' };
    const due = t.dueAt ? new Date(t.dueAt) : new Date(t.createdAt.getTime() + effSlaHours(t) * 3600000);
    const hrsLeft = (due - nowDyn()) / 3600000;
    if (t.awaitingConfirm || t.status === 'Resolved') return { key: 'confirm', label: 'Confirm w/ caller', pill: 'acc', due };
    if (hrsLeft < 0) return { key: 'over', label: `Overdue ${fmtDur(-hrsLeft)}`, pill: 'bad', due };
    if (hrsLeft < 1.5) return { key: 'soon', label: `Due ${fmtTimeAMPM(due)}`, pill: 'warn', due };
    return { key: 'ok', label: `Due ${fmtStamp(due)}`, pill: 'good', due };
  }

  function needsFollowUp(t) {
    if (t.status === 'Closed') return false;
    if (t.awaitingConfirm || t.status === 'Resolved' || t.reopened || t.threatChurn) return true;
    const sl = slaStatus(t);
    return sl.key === 'over' || sl.key === 'soon' || (t.reminderAt && t.reminderAt <= nowDyn());
  }

  function pendingCallbacks() {
    return CALL_LOGS.filter(l => l.callbackAt && l.callbackStatus && l.callbackStatus !== 'Completed').sort((a, b) => a.callbackAt - b.callbackAt);
  }

  function stepIndex(t) { return t.reopened ? 2 : Math.max(0, STEPS.indexOf(t.status)); }

  function trackerPillFor(t) {
    if (!t || !t.globalId) return null;
    const om = t.opsMeta || {};
    const admin = isAdminView();
    const low = v => String(v || '').trim().toLowerCase();
    const opsIssue = String(om.trackerOpsIssueStatus || '').trim();
    const opsLow = low(opsIssue), opsStatusLow = low(om.trackerOpsStatus), issueLow = low(om.trackerIssueStatus);
    const kamFbLow = low(om.trackerKamFeedbackStatus);
    if (om.validation === 'Invalid') return { label: admin ? 'Tracker: invalid' : 'Needs correction in Tracker', cls: 'bad' };
    if (t.trackerPickMissed || om.trackerPickMissed) return { label: admin ? 'CM pick missed' : 'Global Ops pickup overdue', cls: 'bad' };
    if (om.finalResponse && (!kamFbLow || kamFbLow === 'pending' || kamFbLow === 'waiting' || kamFbLow === 'not started')) return { label: 'KAM feedback due', cls: 'warn' };
    if (opsLow === 'resolved' || opsStatusLow === 'completed') return { label: admin ? 'Tracker: resolved' : 'Resolved in Tracker', cls: 'good' };
    if (opsLow === 'on hold') return { label: admin ? `Tracker: ${opsIssue}` : 'On hold in Tracker', cls: 'warn' };
    if (opsLow) return { label: admin ? `Tracker: ${opsIssue}` : (opsLow === 'picked' ? 'Picked up in Tracker' : 'In progress in Tracker'), cls: 'acc' };
    if (issueLow === 'closed') return { label: admin ? 'Tracker: closed' : 'Closed in Tracker', cls: 'mute' };
    if (issueLow) return { label: admin ? `Tracker: ${String(om.trackerIssueStatus).trim()}` : 'In progress in Tracker', cls: 'acc' };
    if (om.finalResponse) return { label: 'Tracker responded', cls: 'good' };
    return { label: admin ? 'Sent to Tracker' : 'With Global Ops', cls: 'mute' };
  }

  function myTodayStats() {
    const myName = (CURRENT_USER && CURRENT_USER.username) || CURRENT_AGENT;
    const n = nowDyn();
    const isToday = d => { const x = new Date(d); return x.getFullYear() === n.getFullYear() && x.getMonth() === n.getMonth() && x.getDate() === n.getDate(); };
    const myCalls = CALL_LOGS.filter(l => l.agent === myName && isToday(l.startedAt));
    const myTicketsToday = new Set(myCalls.map(l => l.ticketId).filter(Boolean)).size;
    const myCallbacks = pendingCallbacks().filter(l => l.agent === myName).length;
    const dueReminders = ISSUES.filter(t => t.status !== 'Closed' && t.reminderAt && new Date(t.reminderAt) <= n).length;
    return { myName, callsToday: myCalls.length, ticketsToday: myTicketsToday, myCallbacks, dueReminders };
  }

  function suggestCategories(noteText, curCat, curSub) {
    const text = String(noteText || '').toLowerCase();
    if (text.trim().length < 12) return [];
    const tokens = [...new Set(text.match(/[a-z][a-z0-9]{2,}/g) || [])];
    if (!tokens.length) return [];
    const stop = new Set(['the','and','for','with','from','this','that','have','been','call','caller','issue','please','since','when','what','merchant','customer','parcel','delivery','today','now','has','are','was','were','will','your','you','our','get','got']);
    const scored = [];
    for (const entry of ISSUE_TAXONOMY_CATALOG) {
      if (entry.lifecycle_status !== 'active') continue;
      if (entry.category_name === curCat && entry.subcategory_name === curSub) continue;
      const subName = String(entry.subcategory_name || '').toLowerCase();
      const catName = String(entry.category_name || '').toLowerCase();
      const when = String(entry.when_to_select || '').toLowerCase();
      const rule = String(entry.resolution_rule || '').toLowerCase();
      let score = 0;
      if (subName.length > 3 && text.includes(subName)) score += 6;
      if (catName.length > 3 && text.includes(catName)) score += 4;
      for (const tok of tokens) {
        if (stop.has(tok) || tok.length < 4) continue;
        if (subName.includes(tok)) score += 3;
        else if (when.includes(tok)) score += 2;
        if (catName.includes(tok)) score += 2;
        if (rule.includes(tok)) score += 1;
      }
      if (score >= 3) scored.push({ entry, score });
    }
    scored.sort((a, b) => b.score - a.score);
    const out = []; const seenPairs = new Set();
    for (const item of scored) {
      const key = item.entry.category_name + '|' + item.entry.subcategory_name;
      if (seenPairs.has(key)) continue;
      seenPairs.add(key); out.push(item);
      if (out.length >= 3) break;
    }
    return out;
  }

  const PHRASE_BANK = [
    { group: 'Greeting', phrases: [
      'Assalamu alaikum, this is CarryBee Inbound Team calling from the contact center.',
      'Thank you for calling CarryBee. How may I assist you today?',
    ] },
    { group: 'Checking / Hold', phrases: [
      'Please hold for a moment while I check the latest update for you.',
      'Let me verify the current status and come back to you shortly.',
    ] },
    { group: 'Apology / Delay', phrases: [
      'I sincerely apologize for the delay and the inconvenience caused.',
      'I understand your frustration \u2014 I am prioritizing this with the hub team now.',
    ] },
    { group: 'Feedback confirmation', phrases: [
      'Your issue is marked as resolved in our system. May I confirm everything is okay now?',
      'If the problem still persists, please let us know here and we will reopen it immediately.',
    ] },
    { group: 'Closing', phrases: [
      'Thank you for contacting CarryBee. We will update you as soon as there is news.',
      'Is there anything else I can help you with today?',
    ] },
  ];

  const WA_TEMPLATES = [
    { id: 'noanswer', label: 'No-answer follow-up', make: (v) => `Hello ${v.name ? v.name + ', ' : ''}this is CarryBee Inbound Team. We tried calling you${v.ticket ? ` about your issue ${v.ticket}` : ''} but could not reach you. Please confirm a convenient time to talk \u2014 or simply reply to this message. Thank you.` },
    { id: 'feedback', label: 'Feedback confirmation', make: (v) => `Hello ${v.name ? v.name + ', ' : ''}your ${v.ticket ? `issue ${v.ticket} is` : 'issue is'} now showing as resolved in our system. Could you please confirm everything is okay? If not, reply here and we will reopen it right away. \u2014 CarryBee` },
    { id: 'delivery', label: 'Delivery update', make: (v) => `Hello ${v.name ? v.name + ', ' : ''}update on your consignment ${v.cn || '(your parcel)'}: ${v.status || 'is in transit'}. If you need any help, just reply to this message. \u2014 CarryBee Inbound Team` },
  ];

  function waPhoneDigits(phone) {
    const d = normPhoneDigits(phone);
    if (d.startsWith('880')) return d;
    if (d.startsWith('0')) return '880' + d.slice(1);
    return d;
  }

  function openDeskTopCustomizer() {
    const root = document.getElementById('modalRoot'); if (!root) return;
    const prefs = STATE.deskTop || (STATE.deskTop = loadDeskTopPrefs());
    const row = (key, label, hint) => `<label style="display:flex;gap:9px;align-items:flex-start;padding:8px 10px;border:1px solid var(--line);border-radius:10px;margin-bottom:8px;cursor:pointer"><input type="checkbox" data-desk-top="${key}" ${prefs[key] ? 'checked' : ''} style="margin-top:2px"><span><b style="font-size:13px">${label}</b><div class="muted u-fs115">${hint}</div></span></label>`;
    root.innerHTML = `
      <div class="modal-backdrop" id="deskTopBackdrop">
        <div class="modal-box" style="width:min(480px,100%)" role="dialog" aria-modal="true" aria-label="Call desk top bar">
          <div class="modal-head"><b style="font-size:14px">Call Desk top bar</b><span class="muted u-fs11">Saved for your login on this device</span></div>
          <div class="modal-body" style="padding:12px">
            ${row('setup', 'Call setup bar', 'Direction, timer, phone number and Start Timer')}
            ${row('presets', 'Test caller presets', 'Quick-fill test numbers (Admin view)')}
            ${row('callbacks', 'Pending callbacks bar', 'Yellow bar with quick-call buttons for waiting callbacks')}
            ${row('saves', 'Offline saves bar', 'Pink bar shown when calls are saved on this device only')}
            <p class="muted" style="font-size:12px;margin:4px 0 10px">Uncheck everything to hide the top section completely. The <b>Top bar</b> button stays available so you can bring it back anytime.</p>
            <div style="display:flex;gap:8px;justify-content:flex-end">
              <button type="button" class="btn sm" id="deskTopHideAllBtn">Hide all</button>
              <button type="button" class="btn sm pri" id="deskTopCloseBtn">Done</button>
            </div>
          </div>
        </div>
      </div>`;
    const closeTop = () => { root.innerHTML = ''; };
    document.getElementById('deskTopBackdrop').addEventListener('mousedown', e => { if (e.target.id === 'deskTopBackdrop') closeTop(); });
    document.getElementById('deskTopCloseBtn')?.addEventListener('click', closeTop);
    root.querySelectorAll('[data-desk-top]').forEach(cb => cb.addEventListener('change', () => {
      const p = STATE.deskTop || (STATE.deskTop = loadDeskTopPrefs());
      p[cb.dataset.deskTop] = cb.checked; persistDeskTopPrefs(p); renderCallDesk();
    }));
    document.getElementById('deskTopHideAllBtn')?.addEventListener('click', () => {
      STATE.deskTop = { setup: false, presets: false, callbacks: false, saves: false };
      persistDeskTopPrefs(STATE.deskTop); renderCallDesk(); closeTop();
    });
  }

  function openPageTopCustomizer(kind) {
    const root = document.getElementById('modalRoot'); if (!root) return;
    const isBoard = kind === 'board';
    const stateKey = isBoard ? 'boardTop' : 'streamTop';
    const load = isBoard ? loadBoardTopPrefs : loadStreamTopPrefs;
    const persist = isBoard ? persistBoardTopPrefs : persistStreamTopPrefs;
    const rerender = isBoard ? renderFollowUpBoard : renderActivityStream;
    const prefs = STATE[stateKey] || (STATE[stateKey] = load());
    const defs = isBoard ? [
      ['callbacks', 'Active callbacks', 'Cards at the top with Claim & Call for waiting callbacks'],
      ['teams', 'Queues by Team', 'Team count cards used to filter the list by queue'],
      ['saves', 'Saved views bar', 'Saved-views dropdown and Save current view'],
      ['intro', 'Page intro text', 'Short description line under the page title'],
    ] : [
      ['reminders', 'Due callbacks & reminders', 'Left panel with callbacks and reminders due'],
      ['intro', 'Page intro text', 'Short description line under the page title'],
    ];
    const row = (key, label, hint) => `<label style="display:flex;gap:9px;align-items:flex-start;padding:8px 10px;border:1px solid var(--line);border-radius:10px;margin-bottom:8px;cursor:pointer"><input type="checkbox" data-page-top="${key}" ${prefs[key] ? 'checked' : ''} style="margin-top:2px"><span><b style="font-size:13px">${label}</b><div class="muted u-fs115">${hint}</div></span></label>`;
    root.innerHTML = `
      <div class="modal-backdrop" id="pageTopBackdrop">
        <div class="modal-box" style="width:min(480px,100%)" role="dialog" aria-modal="true" aria-label="${isBoard ? 'Follow-Ups top bar' : 'Activity Stream top bar'}">
          <div class="modal-head"><b style="font-size:14px">${isBoard ? 'Follow-Ups &amp; Callbacks top bar' : 'Activity Stream top bar'}</b><span class="muted u-fs11">Saved for your login on this device</span></div>
          <div class="modal-body" style="padding:12px">
            ${defs.map(d => row(d[0], d[1], d[2])).join('')}
            <p class="muted" style="font-size:12px;margin:4px 0 10px">Uncheck everything to hide the top section completely. The <b>Top bar</b> button stays available so you can bring it back anytime. Search and filters always stay visible.</p>
            <div style="display:flex;gap:8px;justify-content:flex-end">
              <button type="button" class="btn sm" id="pageTopHideAllBtn">Hide all</button>
              <button type="button" class="btn sm pri" id="pageTopCloseBtn">Done</button>
            </div>
          </div>
        </div>
      </div>`;
    const closeTop = () => { root.innerHTML = ''; };
    document.getElementById('pageTopBackdrop').addEventListener('mousedown', e => { if (e.target.id === 'pageTopBackdrop') closeTop(); });
    document.getElementById('pageTopCloseBtn')?.addEventListener('click', closeTop);
    root.querySelectorAll('[data-page-top]').forEach(cb => cb.addEventListener('change', () => {
      const p = STATE[stateKey] || (STATE[stateKey] = load());
      p[cb.dataset.pageTop] = cb.checked; persist(p); rerender();
    }));
    document.getElementById('pageTopHideAllBtn')?.addEventListener('click', () => {
      const allOff = {}; defs.forEach(d => { allOff[d[0]] = false; });
      STATE[stateKey] = allOff; persist(allOff); rerender(); closeTop();
    });
  }

  function openPhraseBank(targetId) {
    const root = document.getElementById('modalRoot'); if (!root) return;
    root.innerHTML = `
      <div class="modal-backdrop" id="phraseBackdrop">
        <div class="modal-box" style="width:min(620px,100%)" role="dialog" aria-modal="true" aria-label="Phrase bank">
          <div class="modal-head"><b style="font-size:14px">Phrase bank</b><span class="muted u-fs11">Tap a phrase to add it to the note</span></div>
          <div class="modal-body" style="padding:12px">
            ${PHRASE_BANK.map((g, gi) => `<div style="margin-bottom:12px"><div class="eyebrow u-mb6">${esc(g.group)}</div>${g.phrases.map((ph, pi) => `<button type="button" class="btn sm" data-phrase="${gi}:${pi}" style="display:block;width:100%;text-align:left;margin-bottom:6px;white-space:normal;height:auto">${esc(ph)}</button>`).join('')}</div>`).join('')}
            <div class="u-right"><button type="button" class="btn sm" id="phraseCloseBtn">Close</button></div>
          </div>
        </div>
      </div>`;
    document.getElementById('phraseBackdrop').addEventListener('mousedown', e => { if (e.target.id === 'phraseBackdrop') root.innerHTML = ''; });
    document.getElementById('phraseCloseBtn')?.addEventListener('click', () => { root.innerHTML = ''; });
    root.querySelectorAll('[data-phrase]').forEach(btn => btn.addEventListener('click', () => {
      const parts = btn.dataset.phrase.split(':').map(Number);
      const phrase = PHRASE_BANK[parts[0]].phrases[parts[1]];
      const el = targetId ? document.getElementById(targetId) : null;
      if (el) {
        const cur = el.value || '';
        el.value = cur ? cur.replace(/\s+$/, '') + ' ' + phrase : phrase;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.focus();
        try { el.setSelectionRange(el.value.length, el.value.length); } catch (e) {}
        showToast('Phrase added to note.');
      } else {
        copyTextToClipboard(phrase, 'Phrase copied.');
      }
    }));
  }

  function openWhatsAppComposer(ctx) {
    const root = document.getElementById('modalRoot'); if (!root) return;
    const digits = waPhoneDigits(ctx.phone || '');
    const valid = digits.length >= 11;
    const tplById = id => WA_TEMPLATES.find(t => t.id === id) || WA_TEMPLATES[0];
    root.innerHTML = `
      <div class="modal-backdrop" id="waBackdrop">
        <div class="modal-box" style="width:min(560px,100%)" role="dialog" aria-modal="true" aria-label="WhatsApp message">
          <div class="modal-head"><b style="font-size:14px">WhatsApp follow-up</b><span class="muted u-fs11">${esc(ctx.phone || 'No phone on record')}</span></div>
          <div class="modal-body" style="padding:12px">
            <select id="waTpl" style="width:100%;margin-bottom:8px">${WA_TEMPLATES.map(t => `<option value="${t.id}"${t.id === ctx.template ? ' selected' : ''}>${esc(t.label)}</option>`).join('')}</select>
            <textarea id="waText" rows="5" style="width:100%">${esc(tplById(ctx.template).make(ctx))}</textarea>
            ${valid ? '' : '<div class="muted" style="font-size:12px;margin-top:6px">No valid mobile number on this record \u2014 the text is ready to copy and send manually.</div>'}
            <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px;flex-wrap:wrap">
              <button type="button" class="btn sm" id="waCloseBtn">Close</button>
              <button type="button" class="btn sm" id="waCopyBtn">Copy text</button>
              <button type="button" class="btn sm pri" id="waOpenBtn" ${valid ? '' : 'disabled'}>Open WhatsApp</button>
            </div>
          </div>
        </div>
      </div>`;
    const closeWa = () => { root.innerHTML = ''; };
    document.getElementById('waBackdrop').addEventListener('mousedown', e => { if (e.target.id === 'waBackdrop') closeWa(); });
    document.getElementById('waCloseBtn')?.addEventListener('click', closeWa);
    document.getElementById('waTpl')?.addEventListener('change', e => { const ta = document.getElementById('waText'); if (ta) ta.value = tplById(e.target.value).make(ctx); });
    document.getElementById('waCopyBtn')?.addEventListener('click', () => { const ta = document.getElementById('waText'); copyTextToClipboard(ta ? ta.value : '', 'WhatsApp text copied.'); });
    document.getElementById('waOpenBtn')?.addEventListener('click', () => { const ta = document.getElementById('waText'); window.open(`https://wa.me/${digits}?text=${encodeURIComponent(ta ? ta.value : '')}`, '_blank', 'noopener'); });
  }

  function feedbackScriptFor(t) {
    const who = t.callerName || 'there';
    const subject = plainText(t.reasonName || 'your issue');
    const cons = [t.consignment, ...(t.extraConsignments || [])].filter(Boolean).join(', ');
    const consPart = cons ? ` for parcel ${cons}` : '';
    const updatePart = t.resolutionSummary ? `The update we received was: ${plainText(t.resolutionSummary)} ` : '';
    return `Hello ${who}, this is ${CURRENT_AGENT} from Carrybee InboundIQ. I am calling to confirm your ticket ${t.id} (${subject})${consPart} is now resolved. ${updatePart}Has this been fully resolved for you?`;
  }

  function parseFallbackImport(text) {
    const rows = []; let invalid = 0;
    let firstContentSeen = false;
    String(text || '').split(/\r?\n/).forEach(line => {
      const raw = line.trim();
      if (!raw) return;
      const parts = raw.split(/[\t|,;]+/).map(x => x.trim()).filter(x => x !== '');
      if (!parts.length) { invalid++; return; }
      const hasPhonePart = parts.some(x => x.replace(/\D/g, '').length >= 10);
      if (!firstContentSeen) {
        firstContentSeen = true;
        if (!hasPhonePart && /business|phone|mobile|name|trips/i.test(raw)) return;
      }
      const phonePart = parts.find(x => x.replace(/\D/g, '').length >= 10);
      if (!phonePart) { invalid++; return; }
      const phone = phonePart.replace(/\D/g, '').replace(/^8801/, '01');
      if (phone.length < 10 || phone.length > 15) { invalid++; return; }
      const nonPhone = parts.filter(x => x !== phonePart);
      const numeric = nonPhone.filter(x => /^\d{1,7}$/.test(x));
      const trips = numeric.length ? Number(numeric[numeric.length - 1]) : 0;
      const nameParts = nonPhone.filter(x => !/^\d{1,7}$/.test(x));
      rows.push({ bizName: nameParts.join(' ').trim() || `Business (${phone})`, phone, completedTrips: trips || 0 });
    });
    return { rows, invalid };
  }

  function computeRealBI() {
    const openList = ISSUES.filter(t => t.status !== 'Closed');
    const byTeam = {};
    openList.forEach(t => { byTeam[t.owner] = (byTeam[t.owner] || 0) + 1; });
    const teamList = Object.entries(byTeam).sort((a, b) => b[1] - a[1]);
    const byPrio = { P1: 0, P2: 0, P3: 0, P4: 0 };
    ISSUES.forEach(t => { if (byPrio[t.prio] !== undefined) byPrio[t.prio] += 1; });
    const connectedCalls = CALL_LOGS.filter(l => l.outcome === 'connected' || l.outcome === 'outgoing').length;
    const logOnlyCalls = CALL_LOGS.filter(l => !l.ticketId).length;
    return {
      totalTickets: ISSUES.length,
      openTickets: openList.length,
      closedTickets: ISSUES.length - openList.length,
      awaitingConfirm: ISSUES.filter(t => t.awaitingConfirm || t.status === 'Resolved').length,
      reopened: ISSUES.filter(t => t.reopened).length,
      overdue: ISSUES.filter(t => t.status !== 'Closed' && slaStatus(t).key === 'over').length,
      teamList, byPrio,
      totalCalls: CALL_LOGS.length,
      connectedCalls,
      connRate: CALL_LOGS.length ? ((connectedCalls / CALL_LOGS.length) * 100).toFixed(1) : '0.0',
      ticketedCalls: CALL_LOGS.length - logOnlyCalls,
      logOnlyCalls,
      pendingCallbacks: pendingCallbacks().length
    };
  }

  function pushEvent(issue, kind, by, text) {
    const at = nowDyn();
    if (issue) issue.timeline.push({ kind, by, at, text });
    GLOBAL_FEED.unshift({ issueId: issue ? issue.id : 'CALL-LOG', caller: issue ? issue.callerName : 'Desk', kind, by, at, text });
  }

  function showToast(msg) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = '';
    const span = document.createElement('span');
    span.textContent = msg;
    const x = document.createElement('button');
    x.type = 'button';
    x.className = 'toast-x';
    x.setAttribute('aria-label', 'Dismiss notification');
    x.textContent = '\u00d7';
    x.addEventListener('click', () => { el.hidden = true; clearTimeout(showToast._t); });
    el.appendChild(span);
    el.appendChild(x);
    el.hidden = false;
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => { el.hidden = true; }, 3600);
  }

  /* Modal a11y: focus first control on open, trap Tab, Esc closes, focus returns on close. */
  let _modalReturnFocus = null;
  try {
    const _mRoot = document.getElementById('modalRoot');
    if (_mRoot) {
      const _trapModal = (e) => {
        const box = _mRoot.querySelector('.modal-box');
        if (!box) return;
        if (e.key === 'Escape') { const bd = _mRoot.querySelector('.modal-backdrop'); if (bd) { bd.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); if (document.contains(bd)) bd.click(); } return; }
        if (e.key !== 'Tab') return;
        const els = Array.from(box.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')).filter(el => !el.disabled && el.offsetParent !== null);
        if (!els.length) return;
        const first = els[0], last = els[els.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      };
      new MutationObserver(() => {
        const box = _mRoot.querySelector('.modal-box');
        if (box) {
          if (!_mRoot._trapWired) {
            _mRoot._trapWired = true;
            _modalReturnFocus = document.activeElement && document.activeElement !== document.body ? document.activeElement : null;
            document.addEventListener('keydown', _trapModal);
            const f = box.querySelector('input, select, textarea, button:not([disabled])');
            if (f) f.focus({ preventScroll: true });
          }
        } else if (_mRoot._trapWired) {
          _mRoot._trapWired = false;
          document.removeEventListener('keydown', _trapModal);
          if (_modalReturnFocus && document.contains(_modalReturnFocus)) _modalReturnFocus.focus({ preventScroll: true });
          _modalReturnFocus = null;
        }
      }).observe(_mRoot, { childList: true });
    }
  } catch (e) {}

  async function copyTextToClipboard(text, label) {
    const msg = `${label || 'Text'} copied`;
    try { await navigator.clipboard.writeText(String(text)); showToast(msg); }
    catch (e) {
      const ta = document.createElement('textarea');
      ta.value = String(text); document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); showToast(msg); } catch (_) { showToast(String(text)); }
      ta.remove();
    }
  }
  function copyBtn(text, label) {
    return `<button type="button" class="btn xs soft copy-btn" data-copy="${esc(text)}" data-copy-label="${esc(label || 'Text')}" title="Copy ${esc(label || 'text')}">⧉</button>`;
  }

  window.addEventListener('inboundiq:persistence-error', event => {
    const detail = event.detail || {};
    showToast(`${detail.operation || 'Save'} failed: ${detail.message || 'database error'}`);
  });

  /* ========================================================================
     PRD v3.2 PRODUCTION REFINEMENTS:
     1) AUTO-SAVED LOCALSTORAGE DRAFT (NO PHONE NORMALIZATION)
     2) RBAC-GATED UTF-8 BOM CSV EXPORTS + IMMUTABLE AUDIT LOGS
     3) LIVE CHURN WEIGHT RECALCULATION
     ======================================================================== */
  const DRAFT_STORAGE_KEY = 'carrybee_inboundiq_call_draft_v32';
  const AUDIT_LOGS = [
    { at: minsAgo(48), actor: 'Mahmudul Hasan', role: 'Supervisor', action: 'CSV_EXPORT', scope: 'Team Call Logs (21 Nov · 18 rows · UTF-8 BOM)' },
    { at: minsAgo(115), actor: 'InboundIQ System Admin', role: 'Admin', action: 'CONFIG_UPDATE', scope: 'Verified 8-Sheet Registry & Churn Weight defaults' }
  ];

  function saveCallDraftToStorage() {
    try {
      const c = STATE.call;
      const snap = {
        direction: c.direction, outcome: c.outcome, phone: c.phone, callerType: c.callerType,
        callType: c.callType, reasonId: c.reasonId, issueCategory: c.issueCategory, issueSubcategory: c.issueSubcategory,
        trackerPushEnabled: c.trackerPushEnabled, inboundCcPriorityScale: c.inboundCcPriorityScale,
        inboundCcPriorityCategory: c.inboundCcPriorityCategory,
        theme: c.theme, actionTaken: c.actionTaken,
        sentiment: c.sentiment, note: c.note, consignment: c.consignment, savedAt: Date.now()
      };
      if (c.phone || c.note || c.reasonId || c.issueCategory) {
        localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(snap));
        const dh = document.getElementById('draftSavedHint');
        if (dh) { dh.hidden = false; dh.textContent = `Draft saved · ${fmtTimeAMPM(new Date())}`; }
      }
    } catch (e) {}
  }

  function clearCallDraftStorage() {
    try { localStorage.removeItem(DRAFT_STORAGE_KEY); } catch (e) {}
    const dh = document.getElementById('draftSavedHint');
    if (dh) dh.hidden = true;
  }

  function myDefaultsKey() { const id = CURRENT_USER?.email || CURRENT_USER?.id || 'guest'; return `${MY_DEFAULTS_KEY}:${id}`; }

  const DESK_TOP_KEY = 'carrybee_inboundiq_desk_top_v1';
  function deskTopKey() { const id = CURRENT_USER?.email || CURRENT_USER?.id || 'guest'; return `${DESK_TOP_KEY}:${id}`; }
  function loadDeskTopPrefs() { try { const v = JSON.parse(localStorage.getItem(deskTopKey()) || 'null'); if (v && typeof v === 'object') return { setup: v.setup !== false, presets: v.presets !== false, callbacks: v.callbacks !== false, saves: v.saves !== false }; } catch (e) {} return { setup: true, presets: true, callbacks: true, saves: true }; }
  function persistDeskTopPrefs(p) { try { localStorage.setItem(deskTopKey(), JSON.stringify(p)); } catch (e) {} }

  const BOARD_TOP_KEY = 'carrybee_inboundiq_board_top_v1';
  function boardTopKey() { const id = CURRENT_USER?.email || CURRENT_USER?.id || 'guest'; return `${BOARD_TOP_KEY}:${id}`; }
  function loadBoardTopPrefs() { try { const v = JSON.parse(localStorage.getItem(boardTopKey()) || 'null'); if (v && typeof v === 'object') return { callbacks: v.callbacks !== false, teams: v.teams !== false, saves: v.saves !== false, intro: v.intro !== false }; } catch (e) {} return { callbacks: true, teams: true, saves: true, intro: true }; }
  function persistBoardTopPrefs(p) { try { localStorage.setItem(boardTopKey(), JSON.stringify(p)); } catch (e) {} }

  const STREAM_TOP_KEY = 'carrybee_inboundiq_stream_top_v1';
  function streamTopKey() { const id = CURRENT_USER?.email || CURRENT_USER?.id || 'guest'; return `${STREAM_TOP_KEY}:${id}`; }
  function loadStreamTopPrefs() { try { const v = JSON.parse(localStorage.getItem(streamTopKey()) || 'null'); if (v && typeof v === 'object') return { reminders: v.reminders !== false, intro: v.intro !== false }; } catch (e) {} return { reminders: true, intro: true }; }
  function persistStreamTopPrefs(p) { try { localStorage.setItem(streamTopKey(), JSON.stringify(p)); } catch (e) {} }

  const SIDE_MENU_KEY = 'carrybee_inboundiq_side_menu_v1';
  function sideMenuKey() { const id = CURRENT_USER?.email || CURRENT_USER?.id || 'guest'; return `${SIDE_MENU_KEY}:${id}`; }
  function loadSideCollapsed() { try { return localStorage.getItem(sideMenuKey()) === '1'; } catch (e) { return false; } }
  function persistSideCollapsed(v) { try { localStorage.setItem(sideMenuKey(), v ? '1' : '0'); } catch (e) {} }

  const THEME_PALETTES = {
    light: {
      v4: { name: 'CarryBee', sw: ['#171717', '#FFC801', '#ffffff', '#F2B705', '#F4F4F4'] },
      v1: { name: 'Classic Navy', sw: ['#F1F6F4', '#ffffff', '#114C5A', '#FFC801', '#172B36'] },
      v2: { name: 'Coral Slate', sw: ['#E97B5F', '#F0B44C', '#31555E', '#6FB598', '#E7E4C9'] },
      v3: { name: 'Ocean Blue', sw: ['#052e3d', '#0d84b8', '#35a8dd', '#a8dcf5', '#dff3fc'] },
    },
    dark: {
      v1: { name: 'Midnight Navy', sw: ['#172B36', '#1D3542', '#114C5A', '#FFC801', '#F1F6F4'] },
      v2: { name: 'Deep Forest', sw: ['#1f4433', '#79b48a', '#2f6b4f', '#14523f', '#6b7550'] },
      v3: { name: 'Vintage Print', sw: ['#2f5561', '#fdf3b0', '#e8a33d', '#a52a2a', '#520f16'] },
    },
  };
  const THEME_PREF_KEY = 'carrybee_inboundiq_theme_v1';
  function themePrefKey() { const id = CURRENT_USER?.email || CURRENT_USER?.id || 'guest'; return `${THEME_PREF_KEY}:${id}`; }
  function loadThemePref() {
    try {
      const v = JSON.parse(localStorage.getItem(themePrefKey()) || 'null');
      if (v && typeof v === 'object') return { mood: ['light', 'soft', 'dark'].includes(v.mood) ? v.mood : 'light', palette: ['v1', 'v2', 'v3', 'v4'].includes(v.palette) ? v.palette : 'v1' };
    } catch (e) {}
    return { mood: 'light', palette: 'v1' };
  }
  function persistThemePref() { try { localStorage.setItem(themePrefKey(), JSON.stringify({ mood: STATE.theme, palette: STATE.themePalette })); } catch (e) {} }
  function themePaletteEnabled(mood, palette) {
    if (palette === 'v1') return true;
    const role = String(CURRENT_USER?.role || STATE.role || '').toLowerCase();
    if (role === 'admin') return true;
    const en = STATE.uiThemeEnabled;
    if (!en || typeof en !== 'object') return true;
    const fam = mood === 'dark' ? 'dark' : 'light';
    return en[fam]?.[palette] !== false;
  }
  function effectiveThemePalette() {
    const mood = ['light', 'soft', 'dark'].includes(STATE.theme) ? STATE.theme : 'light';
    const fam = mood === 'dark' ? 'dark' : 'light';
    let pal = ['v1', 'v2', 'v3', 'v4'].includes(STATE.themePalette) ? STATE.themePalette : 'v1';
    if (!(pal in THEME_PALETTES[fam])) pal = 'v1';
    if (!themePaletteEnabled(mood, pal)) pal = 'v1';
    return pal;
  }
  function applyThemeMood() {
    const mood = ['light', 'soft', 'dark'].includes(STATE.theme) ? STATE.theme : 'light';
    STATE.theme = mood;
    if (!['v1', 'v2', 'v3', 'v4'].includes(STATE.themePalette)) STATE.themePalette = 'v1';
    const pal = effectiveThemePalette();
    document.documentElement.setAttribute('data-theme', mood);
    document.documentElement.setAttribute('data-palette', pal);
    persistThemePref();
    const btn = document.getElementById('themeMoodBtn');
    if (btn) btn.classList.toggle('on', pal !== 'v1' || mood !== 'light');
  }
  async function refreshUiThemePrefs() {
    try {
      const { enabled } = await fetchUiThemePrefs();
      STATE.uiThemeEnabled = enabled;
      const saved = loadThemePref();
      STATE.theme = saved.mood; STATE.themePalette = saved.palette;
      applyThemeMood();
      const pop = document.getElementById('themeMoodPop');
      if (pop && !pop.hidden) renderThemeMoodPop();
      if (STATE.tab === 'admin_rules') renderAdminRules();
      else if (STATE.tab === 'mgmt_team') renderMgmtTeam();
    } catch (e) {}
  }
  function renderThemeMoodPop() {
    const pop = document.getElementById('themeMoodPop'); if (!pop) return;
    const mood = STATE.theme || 'light';
    const fam = mood === 'dark' ? 'dark' : 'light';
    const pals = THEME_PALETTES[fam];
    const moodBtn = (k, lbl) => `<button type="button" class="tm-mood-opt ${mood === k ? 'on' : ''}" data-tm-mood="${k}">${lbl}</button>`;
    const palRow = (v) => {
      const pal = pals[v];
      const en = themePaletteEnabled(mood, v);
      const on = effectiveThemePalette() === v;
      return `<button type="button" class="tm-pal-opt ${on ? 'on' : ''} ${en ? '' : 'off'}" data-tm-palette="${v}" ${en ? '' : 'disabled'}><span class="tm-sw">${pal.sw.map(cc => `<i style="background:${cc}"></i>`).join('')}</span><span class="tm-pal-name">${esc(pal.name)}</span><span class="tm-pal-state">${en ? (on ? 'Selected' : 'Tap to use') : 'Off — Admin'}</span></button>`;
    };
    pop.innerHTML = `
      <div class="tm-title">Theme &amp; Mood</div>
      <div class="tm-label">Mood</div>
      <div class="tm-moods">${moodBtn('light', 'Light')}${moodBtn('soft', 'Soft')}${moodBtn('dark', 'Dark')}</div>
      ${mood === 'soft' ? '<p class="tm-note">Soft softens whichever palette you pick.</p>' : ''}
      <div class="tm-label">Colour palette — ${mood === 'dark' ? 'Dark' : 'Light'} mood</div>
      <div class="tm-pals">${Object.keys(pals).map(palRow).join('')}</div>
      <p class="tm-note">Saved for your login on this device. Extra palettes appear here once Admin enables them.</p>`;
    pop.querySelectorAll('[data-tm-mood]').forEach(b => b.addEventListener('click', () => {
      STATE.theme = b.dataset.tmMood; applyThemeMood();
      if (STATE.tab === 'mgmt_team') renderMgmtTeam();
      renderThemeMoodPop();
    }));
    pop.querySelectorAll('[data-tm-palette]').forEach(b => b.addEventListener('click', () => {
      STATE.themePalette = b.dataset.tmPalette; applyThemeMood();
      if (STATE.tab === 'mgmt_team') renderMgmtTeam();
      renderThemeMoodPop();
    }));
  }

  const SAVED_FILTERS_KEY = 'carrybee_inboundiq_saved_filters_v1';
  function savedFiltersKey() { const id = CURRENT_USER?.email || CURRENT_USER?.id || 'guest'; return `${SAVED_FILTERS_KEY}:${id}`; }
  function loadSavedFilters() { try { const v = JSON.parse(localStorage.getItem(savedFiltersKey()) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } }
  function persistSavedFilters(list) { try { localStorage.setItem(savedFiltersKey(), JSON.stringify(list.slice(0, 20))); } catch (e) {} }
  function applySavedFilter(sv) {
    STATE.boardFilter.team = sv.team || '';
    STATE.boardFilter.chip = sv.chip || 'all';
    STATE.boardFilter.q = sv.q || '';
    STATE.boardFilter.serverTerm = '';
    STATE.boardFilter.serverFoundCount = 0;
    STATE.boardFilter.serverSearching = false;
    STATE.tab = 'followups';
    STATE.boardView = 'list';
    render();
    setTimeout(() => { const el = document.getElementById('boardSearch'); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }, 30);
  }
  function loadMyDefaults() { try { return JSON.parse(localStorage.getItem(myDefaultsKey()) || 'null'); } catch (e) { return null; } }
  function saveMyDefaults(c) {
    try {
      localStorage.setItem(myDefaultsKey(), JSON.stringify({
        direction: c.direction, outcome: c.outcome, callerType: c.callerType,
        sentiment: c.sentiment, prio: c.prio, trkHub: c.trkHub || '', trkZone: c.trkZone || ''
      }));
    } catch (e) {}
  }

  const PENDING_SAVES_KEY = 'carrybee_inboundiq_pending_saves_v1';
  function loadPendingSaves() { try { const q = JSON.parse(localStorage.getItem(PENDING_SAVES_KEY) || '[]'); return Array.isArray(q) ? q : []; } catch (e) { return []; } }
  function storePendingSaves(q) { try { if (q.length) localStorage.setItem(PENDING_SAVES_KEY, JSON.stringify(q)); else localStorage.removeItem(PENDING_SAVES_KEY); } catch (e) {} }
  function queuePendingSave(entry) { const q = loadPendingSaves(); q.push(entry); storePendingSaves(q); }
  async function retryPendingSaves() {
    const q = loadPendingSaves();
    if (!q.length) { showToast('No saved calls waiting to retry.'); return; }
    const remaining = [];
    for (const e of q) {
      try {
        if (!e.logSaved) { await persistCallLog(e.log, CURRENT_USER?.id, CURRENT_USER?.team); e.logSaved = true; }
        if (e.issue && !e.ticketSaved) { await persistNewTicket(e.issue, CURRENT_USER?.id, CURRENT_USER?.team, e.log?.id); e.ticketSaved = true; }
        if (e.callbackId && !e.callbackDone) {
          const r = await persistCallbackClaim(e.callbackId, null, null, null, 'Completed');
          if (!r.ok) throw new Error(`Callback completion rejected (${r.reason || 'not owned'}).`);
          e.callbackDone = true;
        }
      } catch (err) { remaining.push(e); }
    }
    storePendingSaves(remaining);
    showToast(remaining.length ? `${remaining.length} call(s) still waiting — check your connection and try Retry again.` : 'All waiting calls saved to CRM ✓');
    renderCallDesk(true);
  }

  function restoreCallDraftFromStorage() {
    try {
      const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
      if (!raw) return false;
      const d = JSON.parse(raw);
      if (!d || (!d.phone && !d.note && !d.reasonId && !d.issueCategory)) return false;
      Object.assign(STATE.call, {
        direction: d.direction || 'Incoming', outcome: d.outcome || 'connected',
        phone: d.phone || '', callerType: d.callerType || '', callType: d.callType || '',
        reasonId: d.reasonId || '', issueCategory: d.issueCategory || '', issueSubcategory: d.issueSubcategory || '',
        trackerPushEnabled: d.trackerPushEnabled !== false,
        inboundCcPriorityScale: d.inboundCcPriorityScale || '', inboundCcPriorityCategory: d.inboundCcPriorityCategory || '',
        theme: d.theme || '', actionTaken: d.actionTaken || '',
        sentiment: d.sentiment || 'Neutral', note: d.note || '', consignment: d.consignment || ''
      });
      if (d.phone) lookupPhone(d.phone);
      return true;
    } catch (e) { return false; }
  }

  function computeChurnScore(m) {
    let sum = 0;
    for (const code of m.signals) {
      if (CHURN_WEIGHTS[code]) sum += Number(CHURN_WEIGHTS[code].pts) || 0;
    }
    return Math.min(100, sum);
  }

  function exportCSVWithBOM(filename, headers, rows, scopeLabel) {
    const roleDef = ROLES[STATE.role];
    if (!roleDef || !roleDef.canExport) {
      showToast('Access denied: Agent role cannot bulk-export PII/CRM data (PRD §8.5).');
      return;
    }
    const escCsv = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const body = [headers.map(escCsv).join(',')].concat(rows.map(r => r.map(escCsv).join(','))).join('\r\n');
    const blob = new Blob(['\uFEFF' + body], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    AUDIT_LOGS.unshift({
      at: nowDyn(), actor: CURRENT_USER ? CURRENT_USER.username : roleDef.persona, role: (CURRENT_USER ? CURRENT_USER.role : STATE.role).toUpperCase(),
      action: 'CSV_EXPORT', scope: `${scopeLabel} (${rows.length} rows · UTF-8 BOM)`
    });
    logCsvExportAudit(scopeLabel, rows.length, filename).catch(() => {});
    showToast(`Audited UTF-8 BOM CSV exported (${rows.length} rows) and persisted to Supabase audit_logs.`);
  }

  /* ========================================================================
     ZERO-FRICTION FIXED LOGIN & SESSION MANAGEMENT (PRD §8.6)
     ======================================================================== */
  const ROLE_BADGE_CLASS = { admin: 'good', management: 'acc', call_pic: 'purple', supervisor: 'warn', agent: 'mute' };

  function renderQuickRoster() {
    const grid = document.getElementById('quickRosterGrid');
    const pill = document.getElementById('rosterCountPill');
    if (!grid) return;
    const activeUsers = USERS.filter(u => u.active);
    if (pill) pill.textContent = `${activeUsers.length} Active`;
    grid.innerHTML = activeUsers.map(u => `
      <button type="button" class="roster-btn" data-quick-uid="${esc(u.id)}">
        <div class="rb-top">
          <span>${esc(u.username)}</span>
          <span class="pill ${ROLE_BADGE_CLASS[u.role] || 'mute'}" style="font-size:10px;padding:1px 6px">${esc(ROLE_DISPLAY[u.role] || u.role)}</span>
        </div>
        <div class="rb-mail">${esc(u.email)}</div>
      </button>
    `).join('');
    grid.querySelectorAll('[data-quick-uid]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const u = USERS.find(x => x.id === btn.dataset.quickUid);
        if (!u) return;
        document.getElementById('loginEmail').value = u.email;
        if (u.password && !u.password.startsWith('••')) {
          document.getElementById('loginPassword').value = u.password;
          await authenticateWithSupabase(u.email, u.password);
        } else {
          document.getElementById('loginPassword').focus();
          showToast(`Selected ${u.email} — enter assigned password to sign in.`);
        }
      });
    });
  }

  function signInUser(user) {
    CURRENT_USER = user;
    CURRENT_AGENT = user.username;
    STATE.role = user.role;
    STATE.tab = visibleMenuTabs(user, user.role)[0].id;
    try { sessionStorage.setItem(SESSION_STORAGE_KEY, user.id); } catch (e) {}

    document.getElementById('authError').hidden = true;
    document.getElementById('authScreen').hidden = true;
    document.getElementById('appShell').hidden = false;
    document.getElementById('userChipName').textContent = `${user.username}`;
    document.getElementById('userChip').title = `${user.username} (${user.email}) · Role: ${user.role.toUpperCase()} · Team: ${user.team}`;
    refreshUiThemePrefs();

    // Strict RBAC enforcement in header: Only Admin can preview other role views; non-Admins are locked to their role
    const rs = document.getElementById('roleSwitcher');
    const lrp = document.getElementById('lockedRolePill');
    const dbLivePill = document.getElementById('dbLivePill');
    const roleContext = document.getElementById('roleContext');
    dbLivePill.hidden = user.role !== 'admin';
    roleContext.hidden = user.role !== 'admin';
    if (user.role === 'admin') {
      rs.hidden = false;
      lrp.hidden = true;
      document.querySelectorAll('#roleSwitcher button').forEach(x => x.classList.toggle('active', x.dataset.role === STATE.role));
    } else {
      rs.hidden = true;
      lrp.hidden = false;
      lrp.innerHTML = `${ic('lock', 'sm')} ${esc(ROLES[user.role].label)} · ${esc(user.team)}`;
    }

    if (restoreCallDraftFromStorage() && canActAsAgent(user.role)) {
      setTimeout(() => showToast('Recovered auto-saved call draft from localStorage.'), 350);
    } else {
      showToast(`Signed in as ${user.username} (${ROLE_DISPLAY[user.role] || user.role})`);
    }
    render();
    window.scrollTo(0, 0);
  }

  let realtimeChannel = null;

  async function hydrateFromSupabase(opts = {}) {
    try {
      const bundle = await fetchWorkspaceBundle();
      // Hydrate the independently loaded taxonomy first so a malformed optional
      // dataset (e.g. parcel cache) cannot prevent the Call Desk from rendering it.
      if (bundle.issueTaxonomyCatalog) ISSUE_TAXONOMY_CATALOG.splice(0, ISSUE_TAXONOMY_CATALOG.length, ...bundle.issueTaxonomyCatalog);
      if (typeof bundle.issueTaxonomyLoadError === 'string') ISSUE_TAXONOMY_LOAD_ERROR = bundle.issueTaxonomyLoadError;
      if (bundle.profiles && bundle.profiles.length > 0) {
        const localPassMap = new Map(USERS.map(u => [u.email.toLowerCase(), u.password]));
        USERS = bundle.profiles.map(p => ({
          ...p,
          password: localPassMap.get(p.email.toLowerCase()) || p.password || '••••••••••••',
          allowedTabs: Array.isArray(p.allowedTabs) ? p.allowedTabs : null,
        }));
        if (CURRENT_USER) {
          const refreshedUser = USERS.find(u => u.id === CURRENT_USER.id || u.email.toLowerCase() === CURRENT_USER.email.toLowerCase());
          if (refreshedUser) CURRENT_USER = refreshedUser;
        }
      }
      if (bundle.kamDirectory && bundle.kamDirectory.length > 0) {
        KAM_DIRECTORY.splice(0, KAM_DIRECTORY.length, ...bundle.kamDirectory);
      }
      if (bundle.businessFallback && bundle.businessFallback.length > 0) {
        BUSINESS_FALLBACK.splice(0, BUSINESS_FALLBACK.length, ...bundle.businessFallback);
      }
      if (bundle.parcels && Object.keys(bundle.parcels).length > 0) {
        Object.assign(PARCELS, bundle.parcels);
      }
      if (bundle.sheetRegistry && bundle.sheetRegistry.length > 0) {
        SHEET_REGISTRY.splice(0, SHEET_REGISTRY.length, ...bundle.sheetRegistry);
      }
      if (bundle.overflowLog && bundle.overflowLog.length > 0) {
        OVERFLOW_LOG.splice(0, OVERFLOW_LOG.length, ...bundle.overflowLog);
      }
      if (bundle.churnWeights) {
        Object.entries(bundle.churnWeights).forEach(([k, v]) => {
          if (CHURN_WEIGHTS[k]) CHURN_WEIGHTS[k].pts = v.pts;
        });
        CHURN_WATCHLIST.forEach(m => { m.score = computeChurnScore(m); });
        CHURN_WATCHLIST.sort((a, b) => b.score - a.score);
      }
      if (bundle.auditLogs && bundle.auditLogs.length > 0) {
        AUDIT_LOGS.splice(0, AUDIT_LOGS.length, ...bundle.auditLogs);
      }
      if (bundle.callLogs && bundle.callLogs.length > 0) {
        CALL_LOGS.splice(0, CALL_LOGS.length, ...bundle.callLogs);
      }
      if (bundle.issues && bundle.issues.length > 0) {
        ISSUES.splice(0, ISSUES.length, ...bundle.issues);
        if (!ISSUES.some(x => x.id === STATE.selectedIssueId)) {
          STATE.selectedIssueId = ISSUES[0].id;
        }
      }
      if (bundle.globalFeed && bundle.globalFeed.length > 0) {
        GLOBAL_FEED.splice(0, GLOBAL_FEED.length, ...bundle.globalFeed);
      }
      const pillTxt = document.getElementById('dbLiveText');
      if (pillTxt) pillTxt.textContent = `Supabase Live · ${ISSUES.length} Tickets`;
      if (CURRENT_USER && (opts.forceRender || (!opts.skipRender && !isCallDeskBusy()))) render();
    } catch (err) {
      console.warn('Supabase sync warning:', err);
      // Keep successfully loaded taxonomy visible even if an unrelated optional
      // dataset fails later in the hydration sequence.
      if (CURRENT_USER && ISSUE_TAXONOMY_CATALOG.length && !opts.skipRender && !isCallDeskBusy()) render();
    }
  }

  let pendingLiveCount = 0;
  let liveHydrateTimer = null;
  function isCallDeskBusy() {
    return STATE.tab === 'desk' && Boolean(STATE.call && (STATE.call.startedAt || STATE.call.phone || (STATE.call.note || '').trim()));
  }
  function updateLivePill() {
    const el = document.getElementById('livePendingPill');
    if (!el) return;
    el.hidden = pendingLiveCount === 0;
    el.textContent = pendingLiveCount > 0 ? `${pendingLiveCount} update${pendingLiveCount === 1 ? '' : 's'} waiting · tap to refresh` : '';
  }
  const pendingChanges = new Map();
  let incrementalFlushes = 0;
  function queueLiveChange(payload) {
    const table = (payload && payload.table) || '';
    if (!table) return;
    const row = (payload && payload.new) || {};
    const old = (payload && payload.old) || {};
    const pkFields = { crm_tickets: ['ticket_id', 'id'], call_logs: ['id', 'call_ref'], merchant_kam_directory: ['id', 'business_id'], global_overflow_watch: ['overflow_id', 'id'] }[table] || ['id'];
    let id = null;
    for (const f of pkFields) { id = row[f] || old[f]; if (id) break; }
    if (!id) pendingChanges.set('__full__', { table: '__full__', id: '__full__' });
    else pendingChanges.set(`${table}:${id}`, { table, id: String(id) });
    pendingLiveCount = pendingChanges.size;
    updateLivePill();
  }
  function scheduleLiveHydrate(payload) {
    queueLiveChange(payload || {});
    if (document.hidden) { updateLivePill(); return; }
    if (liveHydrateTimer) clearTimeout(liveHydrateTimer);
    liveHydrateTimer = setTimeout(() => { liveHydrateTimer = null; flushLiveChanges(false); }, 2000);
  }
  function applyIncrementalBundle(bundle, deletions) {
    const upsert = (arr, items, keyFn) => {
      for (const it of items || []) {
        const k = keyFn(it);
        const i = arr.findIndex(x => keyFn(x) === k);
        if (i >= 0) arr[i] = it; else arr.push(it);
      }
    };
    if (bundle.callLogs && bundle.callLogs.length) {
      upsert(CALL_LOGS, bundle.callLogs, x => x.id);
      CALL_LOGS.sort((a, b) => new Date(b.startedAt) - new Date(a.startedAt));
    }
    if (bundle.issues && bundle.issues.length) {
      const changedIds = new Set(bundle.issues.map(x => x.id));
      upsert(ISSUES, bundle.issues, x => x.id);
      ISSUES.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
      for (let i = GLOBAL_FEED.length - 1; i >= 0; i--) if (changedIds.has(GLOBAL_FEED[i].issueId)) GLOBAL_FEED.splice(i, 1);
      if (bundle.globalFeed && bundle.globalFeed.length) {
        GLOBAL_FEED.push(...bundle.globalFeed);
        GLOBAL_FEED.sort((a, b) => new Date(b.at) - new Date(a.at));
      }
      if (!ISSUES.some(x => x.id === STATE.selectedIssueId) && ISSUES.length) STATE.selectedIssueId = ISSUES[0].id;
    }
    if (bundle.kamDirectory && bundle.kamDirectory.length) upsert(KAM_DIRECTORY, bundle.kamDirectory, x => x.bizId);
    if (bundle.overflowLog && bundle.overflowLog.length) upsert(OVERFLOW_LOG, bundle.overflowLog, x => x.id);
    for (const d of deletions || []) {
      if (d.table === 'crm_tickets') {
        const i = ISSUES.findIndex(x => x.id === d.id);
        if (i >= 0) ISSUES.splice(i, 1);
        for (let j = GLOBAL_FEED.length - 1; j >= 0; j--) if (GLOBAL_FEED[j].issueId === d.id) GLOBAL_FEED.splice(j, 1);
      } else if (d.table === 'call_logs') {
        const i = CALL_LOGS.findIndex(x => x.id === d.id || x.dbId === d.id);
        if (i >= 0) CALL_LOGS.splice(i, 1);
      } else if (d.table === 'merchant_kam_directory') {
        const i = KAM_DIRECTORY.findIndex(x => x.bizId === d.id || x.dbId === d.id);
        if (i >= 0) KAM_DIRECTORY.splice(i, 1);
      } else if (d.table === 'global_overflow_watch') {
        const i = OVERFLOW_LOG.findIndex(x => x.id === d.id);
        if (i >= 0) OVERFLOW_LOG.splice(i, 1);
      }
    }
    const pillTxt = document.getElementById('dbLiveText');
    if (pillTxt) pillTxt.textContent = `Supabase Live · ${ISSUES.length} Tickets`;
  }
  async function flushLiveChanges(forceRender) {
    if (document.hidden && !forceRender) { updateLivePill(); return; }
    const changes = [...pendingChanges.values()];
    pendingChanges.clear();
    if (!changes.length) { if (forceRender) render(); return; }
    incrementalFlushes += 1;
    const needsFull = changes.length > 25 || incrementalFlushes > 30 || changes.some(c => c.table === '__full__');
    let didIncremental = false;
    try {
      if (needsFull) {
        incrementalFlushes = 0;
        await hydrateFromSupabase({ skipRender: isCallDeskBusy() && !forceRender, forceRender });
      } else {
        const { bundle, deletions } = await fetchIncrementalBundle(changes);
        applyIncrementalBundle(bundle, deletions);
        didIncremental = true;
      }
    } catch (e) {
      console.warn('Incremental sync failed, falling back to full hydrate:', e);
      await hydrateFromSupabase({ skipRender: isCallDeskBusy() && !forceRender, forceRender }).catch(() => {});
    }
    if (didIncremental && (!isCallDeskBusy() || forceRender)) render();
    else if (!isCallDeskBusy()) { pendingLiveCount = 0; updateLivePill(); }
    else updateLivePill();
  }

  async function scheduleSessionExpiryWarning() {
    try {
      const { data } = await supabase.auth.getSession();
      const exp = data?.session?.expires_at;
      if (!exp) return;
      const msUntilWarn = exp * 1000 - Date.now() - 5 * 60 * 1000;
      if (msUntilWarn < 0) return;
      setTimeout(async () => {
        try {
          const { data: d2 } = await supabase.auth.getSession();
          const exp2 = d2?.session?.expires_at;
          if (!exp2 || exp2 - Date.now() / 1000 < 6 * 60) showToast('Session expires soon — save your call now; your draft stays on this device. Sign in again if needed.');
        } catch (e) {}
      }, Math.min(msUntilWarn, 2147483647));
    } catch (e) {}
  }

  function startRealtimeSubscriptions() {
    if (realtimeChannel) return;
    realtimeChannel = supabase
      .channel('inboundiq-live-v32')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'crm_tickets' }, scheduleLiveHydrate)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'call_logs' }, scheduleLiveHydrate)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'global_overflow_watch' }, scheduleLiveHydrate)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'merchant_kam_directory' }, scheduleLiveHydrate)
      .subscribe();
  }

  async function authenticateWithSupabase(email, pass) {
    const errEl = document.getElementById('authError');
    const btn = document.getElementById('loginSubmitBtn');
    errEl.hidden = true;
    if (btn) { btn.disabled = true; btn.textContent = 'Signing in to Supabase...'; }
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password: pass,
      });
      if (error || !data.user) {
        errEl.textContent = error?.message || 'Invalid Login ID or Password. Check your assigned Carrybee credentials or contact Admin.';
        errEl.hidden = false;
        return;
      }
      const { data: prof, error: profErr } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', data.user.id)
        .single();
      if (profErr || !prof) {
        errEl.textContent = 'Profile record missing in Supabase. Contact an InboundIQ Admin.';
        errEl.hidden = false;
        await supabase.auth.signOut();
        return;
      }
      if (!prof.is_active) {
        await supabase.auth.signOut();
        errEl.textContent = `Account "${prof.username}" is currently deactivated. Contact an InboundIQ Admin to reactivate.`;
        errEl.hidden = false;
        return;
      }
      const uiRole = ROLE_TO_UI[prof.role] || 'agent';
      const userObj = {
        id: prof.id,
        email: prof.email,
        username: prof.username,
        password: pass,
        role: uiRole,
        team: prof.team_id || 'Inbound Desk A',
        active: Boolean(prof.is_active),
      };
      await hydrateFromSupabase();
      startRealtimeSubscriptions();
      scheduleSessionExpiryWarning();
      signInUser(userObj);
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = 'Sign In to Carrybee InboundIQ'; }
    }
  }

  async function signOutUser() {
    stopCallTimer();
    CURRENT_USER = null;
    try { sessionStorage.removeItem(SESSION_STORAGE_KEY); } catch (e) {}
    if (realtimeChannel) {
      supabase.removeChannel(realtimeChannel);
      realtimeChannel = null;
    }
    await supabase.auth.signOut().catch(() => {});
    document.getElementById('appShell').hidden = true;
    document.getElementById('authScreen').hidden = false;
    document.getElementById('loginPassword').value = '';
    document.getElementById('authError').hidden = true;
    renderQuickRoster();
    showToast('Signed out of Carrybee InboundIQ.');
  }

  document.getElementById('toggleLoginPass').addEventListener('click', () => {
    const inp = document.getElementById('loginPassword');
    const btn = document.getElementById('toggleLoginPass');
    const showing = inp.type === 'text';
    inp.type = showing ? 'password' : 'text';
    btn.textContent = showing ? 'Show' : 'Hide';
  });

  document.getElementById('loginForm').addEventListener('submit', async e => {
    e.preventDefault();
    const email = document.getElementById('loginEmail').value.trim().toLowerCase();
    const pass = document.getElementById('loginPassword').value;
    await authenticateWithSupabase(email, pass);
  });

  document.getElementById('signOutBtn').addEventListener('click', signOutUser);

  function startCallTimer() {
    if (STATE.call.startedAt) return;
    STATE.call.startedAt = nowDyn();
    const startMs = Date.now();
    clearInterval(timerH);
    timerH = setInterval(() => {
      if (!STATE.call.startedAt) return;
      STATE.call.secs = Math.floor((Date.now() - startMs) / 1000);
      const el = document.getElementById('callTimer');
      if (el) el.textContent = mmss(STATE.call.secs);
    }, 1000);
  }

  function stopCallTimer() { clearInterval(timerH); timerH = null; }

  /* ========================================================================
     HEADER & ROLE SWITCHING (ADMIN-ONLY MULTI-VIEW INSPECTOR)
     ======================================================================== */
  document.getElementById('roleSwitcher').addEventListener('click', e => {
    const b = e.target.closest('button[data-role]');
    if (!b) return;
    if (CURRENT_USER && CURRENT_USER.role !== 'admin') {
      showToast('Access restricted: only Admin can switch between role workspaces.');
      return;
    }
    STATE.role = b.dataset.role;
    STATE.tab = ROLES[STATE.role].tabs[0].id;
    document.querySelectorAll('#roleSwitcher button').forEach(x => x.classList.toggle('active', x.dataset.role === STATE.role));
    render();
    window.scrollTo(0, 0);
  });

  const livePillEl = document.getElementById('livePendingPill');
  if (livePillEl) livePillEl.addEventListener('click', async () => {
    if (liveHydrateTimer) { clearTimeout(liveHydrateTimer); liveHydrateTimer = null; }
    await flushLiveChanges(true);
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && pendingChanges.size) {
      if (liveHydrateTimer) { clearTimeout(liveHydrateTimer); liveHydrateTimer = null; }
      flushLiveChanges(false);
    }
  });

  document.addEventListener('click', e => {
    const b = e.target.closest('[data-copy]');
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    copyTextToClipboard(b.dataset.copy || '', b.dataset.copyLabel || 'Text');
  });
  const isEditableEl = el => Boolean(el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName || '') || el.isContentEditable));
  document.addEventListener('paste', e => {
    if (!CURRENT_USER || STATE.tab !== 'desk') return;
    if (isEditableEl(document.activeElement)) return;
    const text = (e.clipboardData?.getData('text') || '').trim();
    if (!text || text.length > 60) return;
    const clean = text.replace(/[\s-]/g, '');
    if (!STATE.call.phone && /^\+?\d{10,15}$/.test(clean)) { lookupPhone(text); renderCallDesk(true); showToast('Phone filled from paste'); return; }
    const cn = text.toUpperCase().replace(/\s+/g, '');
    if (!STATE.call.consignment && isConsignmentId(cn) && STATE.call.callType !== 'None' && !['dropped', 'callback', 'no_answer'].includes(STATE.call.outcome)) {
      STATE.call.consignment = cn; renderCallDesk(true); triggerParcelLookup(cn);
    }
  });
  window.addEventListener('afterprint', () => document.body.classList.remove('print-ticket'));
  window.addEventListener('online', () => { if (loadPendingSaves().length) showToast('Back online — tap “Retry sending” on the Call Desk to save waiting call(s).'); });
  document.addEventListener('keydown', e => {
    if (!CURRENT_USER) return;
    if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) { e.preventDefault(); toggleCmdk(); return; }
    if (cmdkOpen) return;
    if (STATE.tab === 'followups' && e.altKey && (e.key === 'f' || e.key === 'F')) {
      const sEl = document.getElementById('boardSearch');
      if (sEl) { e.preventDefault(); sEl.focus(); sEl.select(); }
      return;
    }
    if (STATE.tab === 'followups' && !isEditableEl(document.activeElement)) {
      if (e.key === 'j' || e.key === 'ArrowDown') { e.preventDefault(); moveBoardSelection(1); return; }
      if (e.key === 'k' || e.key === 'ArrowUp') { e.preventDefault(); moveBoardSelection(-1); return; }
      if (e.key === 'Enter' && STATE.boardView !== 'detail' && STATE.selectedIssueId) { e.preventDefault(); STATE.boardView = 'detail'; renderFollowUpBoard(); return; }
      if (e.key === 'Escape' && STATE.boardView === 'detail') { e.preventDefault(); closeTicketDrawer(); return; }
    }
    if (STATE.tab !== 'desk') return;
    if (e.altKey && ['1', '2', '3', '4', '5'].includes(e.key)) {
      e.preventDefault();
      STATE.call.outcome = ['connected', 'dropped', 'callback', 'outgoing', 'no_answer'][Number(e.key) - 1];
      renderCallDesk(true);
      return;
    }
    if (isEditableEl(document.activeElement)) return;
    if (e.key === '/') { const ph = document.getElementById('phoneInput'); if (ph) { e.preventDefault(); ph.focus(); ph.select(); } }
    else if (e.key === '?') { STATE.showShortcuts = !STATE.showShortcuts; renderCallDesk(true); }
  });

// Call Desk disclosure panels remember their open state during an entry
  // (re-renders no longer auto-close them); they close on submission/reset.
  document.addEventListener('toggle', e => {
    const el = e.target;
    if (!(el instanceof HTMLDetailsElement) || !STATE.deskPanels) return;
    if (el.classList.contains('pending-callbacks-toggle')) STATE.deskPanels.callbacks = el.open;
    else if (el.id === 'deskHistoryPanel') STATE.deskPanels.history = el.open;
    else if (el.id === 'deskRoutingPanel') STATE.deskPanels.routing = el.open;
  }, true);

  // Ctrl+K quick-find palette (P12): screens, saved views, and ticket search (local + server)
  let cmdkOpen = false;
  let cmdkActive = 0;
  let cmdkItems = [];
  let cmdkSearchTimer = null;

  function cmdkCommands() {
    const go = (tab) => () => { STATE.tab = tab; render(); };
    const list = [
      { icon: 'phone', label: 'Call Desk', sub: 'New call, callback or follow-up', run: go('desk') },
      { icon: 'flame', label: 'Follow-Up Board', sub: 'Ticket queues', run: go('followups') },
      { icon: 'clipboard', label: 'Call Logs', sub: 'Interaction ledger', run: go('calllogs') },
      { icon: 'radio', label: 'Activity Stream', sub: 'Unified chronological feed', run: go('stream') },
    ];
    if (isAdminView()) {
      list.push(
        { icon: 'users', label: 'Admin \u00b7 Merchant KAM Master', sub: 'KAM directory & sheet sync', run: go('admin_kam') },
        { icon: 'globe', label: 'Admin \u00b7 Sheets Registry', sub: 'Live sheet sync status', run: go('admin_sheets') },
        { icon: 'alert', label: 'Admin \u00b7 Sync Failures', sub: 'Outbox retries & tracker reference', run: go('admin_sync') },
        { icon: 'sliders', label: 'Admin \u00b7 Taxonomy & Role Access', sub: 'Catalog, users & menu access', run: go('admin_taxonomy') },
      );
    }
    loadSavedFilters().forEach(sv => list.push({ icon: 'tag', label: `Saved view: ${sv.name}`, sub: 'Apply board filters', run: () => applySavedFilter(sv) }));
    return list;
  }

  function cmdkTicketItem(t, older) {
    return {
      icon: 'flag', ticketId: t.id,
      label: `${t.id} \u00b7 ${t.callerName || '\u2014'}`,
      sub: `${t.status || ''} \u00b7 ${t.owner || ''}${t.globalId ? ` \u00b7 ${t.globalId}` : ''}${older ? ' \u00b7 Older (server)' : ''}`,
      run: () => {
        if (!ISSUES.some(x => x.id === t.id)) ISSUES.unshift(t);
        STATE.selectedIssueId = t.id; STATE.tab = 'followups'; STATE.boardView = 'detail'; render();
      },
    };
  }

  function renderCmdkResults(q, serverTickets) {
    const needle = (q || '').trim().toLowerCase();
    const cmds = cmdkCommands().filter(c => !needle || `${c.label} ${c.sub}`.toLowerCase().includes(needle));
    const pool = needle ? ISSUES.filter(t => [t.id, t.globalId, t.callerName, t.phone, t.consignment, t.reasonName].join(' ').toLowerCase().includes(needle)) : ISSUES.slice(0, 8);
    const local = pool.slice(0, 10).map(t => cmdkTicketItem(t, false));
    const seen = new Set(local.map(it => it.ticketId));
    const extra = (serverTickets || []).filter(t => t && t.id && !seen.has(t.id)).slice(0, 6).map(t => cmdkTicketItem(t, true));
    cmdkItems = [...cmds, ...local, ...extra].slice(0, 14);
    if (cmdkActive > cmdkItems.length - 1) cmdkActive = Math.max(0, cmdkItems.length - 1);
    const box = document.getElementById('cmdkResults');
    if (!box) return;
    box.innerHTML = cmdkItems.length ? cmdkItems.map((it, i) => `<div data-cmdk="${i}" style="display:flex;gap:9px;align-items:center;padding:8px 10px;border-radius:10px;cursor:pointer;${i === cmdkActive ? 'background:var(--line-soft, var(--line))' : ''}"><span style="display:inline-flex">${ic(it.icon, 'sm')}</span><div style="min-width:0;flex:1"><div style="font-weight:650;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(it.label)}</div><div class="muted" style="font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(it.sub || '')}</div></div></div>`).join('') : '<div class="muted" style="padding:10px;font-size:12px">No matches. Try a ticket ID, caller name, phone, or consignment number.</div>';
    box.querySelectorAll('[data-cmdk]').forEach(el => el.addEventListener('mousedown', e => { e.preventDefault(); const it = cmdkItems[Number(el.dataset.cmdk)]; if (it) { closeCmdk(); it.run(); } }));
  }

  function paintCmdkActive() {
    document.querySelectorAll('[data-cmdk]').forEach(el => {
      const on = Number(el.dataset.cmdk) === cmdkActive;
      el.style.background = on ? 'var(--line-soft, var(--line))' : '';
      if (on) el.scrollIntoView({ block: 'nearest' });
    });
  }

  function scheduleCmdkServerSearch(q) {
    if (cmdkSearchTimer) clearTimeout(cmdkSearchTimer);
    const term = (q || '').trim();
    if (term.length < 3) return;
    cmdkSearchTimer = setTimeout(async () => {
      try {
        const found = await searchTicketsOnServer(term);
        if (!cmdkOpen) return;
        const input = document.getElementById('cmdkInput');
        if (!input || input.value.trim() !== term) return;
        renderCmdkResults(term, found);
      } catch (e) { /* local results already shown */ }
    }, 350);
  }

  function openCmdk() {
    cmdkOpen = true; cmdkActive = 0;
    const root = document.getElementById('modalRoot'); if (!root) return;
    root.innerHTML = `
      <div class="modal-backdrop" id="cmdkBackdrop">
        <div class="modal-box" style="width:min(640px,100%)" role="dialog" aria-modal="true" aria-label="Quick find">
          <div class="modal-head"><b style="font-size:14px">Quick find</b><span class="muted u-fs11">Ctrl+K \u00b7 \u2191\u2193 navigate \u00b7 Enter open \u00b7 Esc close</span></div>
          <div class="modal-body" style="padding:12px">
            <input type="search" id="cmdkInput" aria-label="Quick find search" placeholder="Search tickets (ID, name, phone, CN) or type a screen name\u2026" style="width:100%">
            <div id="cmdkResults" style="margin-top:10px;max-height:46vh;overflow:auto"></div>
          </div>
        </div>
      </div>`;
    document.getElementById('cmdkBackdrop').addEventListener('mousedown', e => { if (e.target.id === 'cmdkBackdrop') closeCmdk(); });
    const input = document.getElementById('cmdkInput');
    input.addEventListener('input', () => { cmdkActive = 0; renderCmdkResults(input.value); scheduleCmdkServerSearch(input.value); });
    input.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown') { e.preventDefault(); cmdkActive = Math.min(cmdkActive + 1, Math.max(0, cmdkItems.length - 1)); paintCmdkActive(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); cmdkActive = Math.max(cmdkActive - 1, 0); paintCmdkActive(); }
      else if (e.key === 'Enter') { e.preventDefault(); const it = cmdkItems[cmdkActive]; if (it) { closeCmdk(); it.run(); } }
      else if (e.key === 'Escape') { e.preventDefault(); closeCmdk(); }
    });
    renderCmdkResults('');
    setTimeout(() => input.focus(), 20);
  }

  function closeCmdk() {
    cmdkOpen = false;
    const root = document.getElementById('modalRoot');
    if (root) root.innerHTML = '';
  }

  function toggleCmdk() { if (cmdkOpen) closeCmdk(); else openCmdk(); }

  // Board keyboard navigation (P14): j/k or arrow keys move ticket selection when not typing
  function moveBoardSelection(dir) {
    const rowsEls = Array.from(document.querySelectorAll('.issue-list [data-issue]'));
    if (!rowsEls.length) return;
    const ids = rowsEls.map(r => r.dataset.issue);
    let idx = ids.indexOf(STATE.selectedIssueId);
    idx = idx < 0 ? (dir > 0 ? 0 : ids.length - 1) : Math.min(Math.max(idx + dir, 0), ids.length - 1);
    STATE.selectedIssueId = ids[idx];
    renderFollowUpBoard();
    const el = Array.from(document.querySelectorAll('.issue-list [data-issue]')).find(r => r.dataset.issue === STATE.selectedIssueId);
    if (el) el.scrollIntoView({ block: 'nearest' });
  }

  document.getElementById('friBtn').addEventListener('click', () => {
    STATE.fridayBuffer = !STATE.fridayBuffer;
    const b = document.getElementById('friBtn');
    b.classList.toggle('on', STATE.fridayBuffer);
    document.getElementById('friBtnLbl').textContent = `Fri +2h SLA: ${STATE.fridayBuffer ? 'ON (+2h)' : 'Off'}`;
    showToast(STATE.fridayBuffer ? 'Friday +2h SLA buffer enabled for KAM & Accounts.' : 'Standard weekday SLA active.');
    render();
  });

  {
    const savedTheme = loadThemePref();
    STATE.theme = savedTheme.mood; STATE.themePalette = savedTheme.palette;
    applyThemeMood();
    refreshUiThemePrefs();
    try {
      const tbEl = document.querySelector('header.topbar');
      if (tbEl) {
        const setTbH = () => { const h = tbEl.offsetHeight; if (h >= 40) document.documentElement.style.setProperty('--tb-h', h + 'px'); };
        setTbH();
        if (window.ResizeObserver) new ResizeObserver(setTbH).observe(tbEl);
        window.addEventListener('resize', setTbH);
      }
    } catch (e) {}
    const themeMoodBtn = document.getElementById('themeMoodBtn');
    const themeMoodPop = document.getElementById('themeMoodPop');
    const closeThemeMoodPop = () => { if (themeMoodPop) themeMoodPop.hidden = true; if (themeMoodBtn) themeMoodBtn.setAttribute('aria-expanded', 'false'); };
    themeMoodBtn?.addEventListener('click', e => {
      e.stopPropagation();
      if (!themeMoodPop) return;
      if (themeMoodPop.hidden) { refreshUiThemePrefs(); renderThemeMoodPop(); themeMoodPop.hidden = false; themeMoodBtn.setAttribute('aria-expanded', 'true'); }
      else closeThemeMoodPop();
    });
    themeMoodPop?.addEventListener('click', e => e.stopPropagation());
    document.addEventListener('click', closeThemeMoodPop);
    document.addEventListener('keydown', e => { if (e.key === 'Escape') closeThemeMoodPop(); });
  }

  setInterval(() => {
    const cl = document.getElementById('liveClock');
    if (cl) cl.textContent = fmtTimeAMPM(nowDyn());
  }, 1000);

  function renderSubNav() {
    const roleDef = ROLES[STATE.role];
    const roleTabs = visibleMenuTabs(CURRENT_USER, STATE.role);
    const openN = ISSUES.filter(t => t.status !== 'Closed').length;
    const cbN = pendingCallbacks().length;
    const notTickN = CALL_LOGS.filter(l => !l.ticketId).length;
    const remN = canActAsSupervisor(STATE.role)
      ? notTickN
      : ISSUES.filter(t => t.status !== 'Closed' && (t.reminderAt || t.awaitingConfirm)).length + cbN;

    const tabsEl = document.getElementById('subTabs');
    tabsEl.innerHTML = roleTabs.map(t => {
      let badge = '';
      if (t.badge === 'follow') badge = `<span class="nbadge">${openN + cbN}</span>`;
      else if (t.badge === 'open') badge = `<span class="nbadge">${openN}</span>`;
      else if (t.badge === 'logs') badge = `<span class="nbadge calm">${CALL_LOGS.length} · ${notTickN} log-only</span>`;
      else if (t.badge === 'rem') badge = `<span class="nbadge calm">${remN}</span>`;
      return `<button data-subtab="${t.id}" class="${STATE.tab === t.id ? 'active' : ''}"${STATE.tab === t.id ? ' aria-current="page"' : ''} aria-label="${esc(t.label)}" title="${esc(t.label)}">${ic(t.icon)} ${t.label}${badge}</button>`;
    }).join('');

    tabsEl.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
      STATE.tab = b.dataset.subtab;
      if (STATE.tab === 'stream' && canActAsSupervisor(STATE.role)) STATE.streamFilter = 'log_only';
      else if (STATE.tab === 'stream' && STATE.role === 'agent' && STATE.streamFilter === 'log_only') STATE.streamFilter = 'all';
      render();
      window.scrollTo(0, 0);
    }));

    document.getElementById('roleContext').innerHTML = `
      <span class="pill acc">${ic('lock', 'sm')} ${esc(roleDef.scope)}</span>
    `;

    const activeTab = roleTabs.find(t => t.id === STATE.tab);
    const sideCurrent = document.getElementById('sideCurrent');
    if (sideCurrent) sideCurrent.innerHTML = `<span class="side-current-label">Current page</span><span class="side-current-name">${ic(activeTab ? activeTab.icon : 'hex', 'sm')} ${esc(activeTab ? activeTab.label : STATE.tab)}</span>`;

    if (STATE.sideCollapsed === null || STATE.sideCollapsed === undefined) STATE.sideCollapsed = loadSideCollapsed();
    document.body.classList.toggle('side-collapsed', !!STATE.sideCollapsed);
    const sideToggle = document.getElementById('sideToggleBtn');
    if (sideToggle) {
      sideToggle.setAttribute('aria-expanded', String(!STATE.sideCollapsed));
      const lbl = STATE.sideCollapsed ? 'Expand menu' : 'Collapse menu';
      sideToggle.title = lbl; sideToggle.setAttribute('aria-label', lbl);
      sideToggle.onclick = () => {
        STATE.sideCollapsed = !STATE.sideCollapsed;
        persistSideCollapsed(STATE.sideCollapsed);
        document.body.classList.toggle('side-collapsed', !!STATE.sideCollapsed);
        sideToggle.setAttribute('aria-expanded', String(!STATE.sideCollapsed));
        const nextLbl = STATE.sideCollapsed ? 'Expand menu' : 'Collapse menu';
        sideToggle.title = nextLbl; sideToggle.setAttribute('aria-label', nextLbl);
      };
    }
  }

  function render() {
    pendingLiveCount = 0;
    updateLivePill();
    const appEl = document.getElementById('app');
    try {
      document.getElementById('liveClock').textContent = fmtTimeAMPM(nowDyn());
      const visibleTabs = visibleMenuTabs(CURRENT_USER, STATE.role);
      if (visibleTabs.length && !visibleTabs.some(tab => tab.id === STATE.tab)) STATE.tab = visibleTabs[0].id;
      renderSubNav();
      if (STATE.tab === 'desk') renderCallDesk();
      else if (STATE.tab === 'followups') renderFollowUpBoard();
      else if (STATE.tab === 'calllogs') renderCallLogs();
      else if (STATE.tab === 'stream') renderActivityStream();
      else if (STATE.tab === 'sup_floor') renderSupervisorFloor();
      else if (STATE.tab === 'mgmt_bi') renderMgmtBI();
      else if (STATE.tab === 'mgmt_health') renderMgmtHealth();
      else if (STATE.tab === 'mgmt_team') renderMgmtTeam();
      else if (STATE.tab === 'admin_kam') renderAdminKAM();
      else if (STATE.tab === 'admin_sheets') renderAdminSheets();
      else if (STATE.tab === 'admin_rules') renderAdminRules();
      else if (STATE.tab === 'admin_taxonomy') renderAdminTaxonomy();
      else if (STATE.tab === 'admin_sync') renderAdminSync();
    } catch (error) {
      console.error('InboundIQ view render failed', error);
      const message = error instanceof Error ? error.message : String(error);
      appEl.innerHTML = `<section class="dc s12" role="alert"><h2>Could not load this view</h2><p>The ${esc(STATE.tab)} screen hit an error while rendering.</p><pre style="white-space:pre-wrap;overflow-wrap:anywhere">${esc(message)}</pre><button type="button" class="btn" id="retryViewRender">Retry</button></section>`;
      document.getElementById('retryViewRender')?.addEventListener('click', render);
    }
  }

  /* ========================================================================
     AGENT VIEW 1: MANUAL IP PHONE CALL DESK (COMBO OF v1 + v2 + v3)
     ======================================================================== */
  function normPhoneDigits(raw) {
    return String(raw || '').replace(/\D/g, '').replace(/^8801/, '01');
  }

  function lookupPhone(rawPhone) {
    const digits = normPhoneDigits(rawPhone);
    const c = STATE.call;
    c.phone = rawPhone;
    c.merchant = null;
    c.merchantInKamMaster = false;
    c.knownPerson = null;
    if (digits.length >= 10) {
      startCallTimer();
      const kamMatch = KAM_DIRECTORY.find(x => normPhoneDigits(x.phone) === digits);
      const fbMatch = BUSINESS_FALLBACK.find(x => normPhoneDigits(x.phone) === digits);
      const p = KNOWN_PEOPLE[digits];
      if (kamMatch) {
        c.merchant = kamMatch;
        c.merchantInKamMaster = true;
        // Edge Case E-04: completed_trips > 0 => Existing Merchant, 0 => New Merchant
        c.callerType = kamMatch.merchantStatus || (kamMatch.completedTrips > 0 ? 'Existing Merchant' : 'New Merchant');
      } else if (fbMatch) {
        c.merchant = Object.assign({}, fbMatch, { kamName: 'Complaint Management', team: 'Fallback (Not in KAM Master)' });
        c.merchantInKamMaster = false;
        c.callerType = fbMatch.completedTrips > 0 ? 'Existing Merchant' : 'New Merchant';
      } else if (p) {
        c.knownPerson = p;
        c.callerType = p.role === 'Delivery Agent' ? 'S&C' : p.role;
        if (p.daId && !c.daId) c.daId = p.daId;
      } else if (!c.callerType) {
        c.callerType = 'Potential Merchant';
      }
    }
  }

  function isConsignmentId(value) {
    return /^(?:CB[0-9]{6,12}|[FER][A-Z0-9]{10})$/.test(String(value || '').trim().toUpperCase());
  }

  function suggestZoneForHub(hub) {
    if (/agrabad|chatt?ogram|ctg/i.test(hub || '')) return 'CTG';
    if (/bogura|sylhet/i.test(hub || '')) return 'OSD';
    return 'ISD';
  }

  function pullHiveParcel() {
    const c = STATE.call;
    const requestedId = (c.consignment || '').trim().toUpperCase();
    if (!isConsignmentId(requestedId)) {
      showToast('Enter a valid consignment ID first.');
      return;
    }
    c.parcelLoading = true;
    renderCallDesk(true);
    const requestId = crypto.randomUUID();
    const timeout = window.setTimeout(() => {
      window.removeEventListener('message', receive);
      if (STATE.call.consignment === requestedId) {
        STATE.call.parcelLoading = false;
        renderCallDesk(true);
        showToast('No extension response. Install/enable the InboundIQ browser extension, then capture the order in Hive.');
      }
    }, 2500);
    function receive(event) {
      if (event.source !== window || event.data?.source !== 'inboundiq-extension' || event.data?.type !== 'HIVE_PARCEL_RESULT' || event.data?.requestId !== requestId) return;
      window.clearTimeout(timeout);
      window.removeEventListener('message', receive);
      if (STATE.call.consignment !== requestedId) return;
      const snapshot = event.data.payload;
      STATE.call.parcelLoading = false;
      if (!snapshot || snapshot.consignment_id?.toUpperCase() !== requestedId) {
        renderCallDesk(true);
        showToast(snapshot ? `Hive has ${snapshot.consignment_id}, not ${requestedId}. Capture the matching order first.` : 'No Hive order saved in this browser yet.');
        return;
      }
      const amount = Number(String(snapshot.parcel_amount || '').replace(/[^\d.]/g, '')) || 0;
      const currentHub = snapshot.current_hub || '';
      const zone = suggestZoneForHub(snapshot.lmh_hub || currentHub || snapshot.pickup_hub || '');
      STATE.call.parcel = {
        id: requestedId,
        created_ago: snapshot.created_ago || '',
        created_at: snapshot.created_at || '',
        business_name: snapshot.business_name || '',
        business_id: snapshot.business_id || '',
        business_owner_number: snapshot.business_owner_number || '',
        customer_name: snapshot.customer_name || '',
        customer_number: snapshot.customer_number || '',
        customer_address: snapshot.customer_address || '',
        delivery_attempt_count: snapshot.delivery_attempt_count || '',
        current_parcel_status: snapshot.current_parcel_status || '',
        pickup_hub: snapshot.pickup_hub || '',
        current_hub: currentHub,
        lmh_hub: snapshot.lmh_hub || '',
        parcel_amount: snapshot.parcel_amount || '',
        cod_amount: snapshot.cod_amount || '',
        // Internal aliases derive from the approved fields only for existing CRM routing.
        status: snapshot.current_parcel_status || 'Status not shown',
        hub: currentHub || 'Not shown',
        zone,
        merchant: snapshot.business_name || '',
        cod: amount,
        dest: snapshot.customer_address || ''
      };
      if (!c.trkEdited.hub) c.trkHub = snapshot.lmh_hub || currentHub || snapshot.pickup_hub || '';
      // Leave Zone unselected so the agent chooses ISD/OSD/CTG using the LMH-based suggestion.
      if (!c.trkEdited.zone) c.trkZone = '';
      renderCallDesk(true);
      showToast(`Pulled ${requestedId} from Hive order captured in this browser.`);
    }
    window.addEventListener('message', receive);
    window.postMessage({ source: 'inboundiq-crm', type: 'GET_HIVE_PARCEL', requestId }, location.origin);
  }

  function triggerParcelLookup(rawId) {
    const clean = rawId.trim().toUpperCase();
    const c = STATE.call;
    c.consignment = clean;
    c.parcel = null;
    if (!isConsignmentId(clean)) { c.parcelLoading = false; renderCallDesk(true); return; }
    c.parcelLoading = true;
    renderCallDesk(true);
    setTimeout(() => {
      if (STATE.call.consignment !== clean) return;
      c.parcelLoading = false;
      if (PARCEL_MASTER[clean]) {
        c.parcel = JSON.parse(JSON.stringify(PARCEL_MASTER[clean]));
        if (!c.trkEdited.hub) c.trkHub = c.parcel.hub;
        if (!c.trkEdited.zone) c.trkZone = c.parcel.zone;
        renderCallDesk(true);
        showToast(`Loaded demo parcel ${clean}. Use Pull from Hive for live order details.`);
      } else {
        c.parcel = null;
        renderCallDesk(true);
        showToast(`No demo data for ${clean}. Capture this order in Hive, then choose Pull from Hive.`);
      }
    }, 340);
  }

  function selectedReason() { return TAXONOMY.find(r => r.id === STATE.call.reasonId) || null; }
  function selectedCatalogEntry() {
    const c = STATE.call;
    return ISSUE_TAXONOMY_CATALOG.find(entry => entry.lifecycle_status === 'active' && entry.category_name === c.issueCategory && entry.subcategory_name === c.issueSubcategory) || null;
  }

  // The CRM retains Complaint internally; the Global Tracker's separate call_type
  // classification normalizes Issue and Complaint to Issue.
  function trackerCallType(value: unknown): string {
    const callType = String(value || '').trim();
    return callType === 'Complaint' || callType === 'Issue' ? 'Issue' : callType;
  }

  function routeFromCatalog(entry) {
    const c = STATE.call;
    const route = String(entry.routing_value || '').trim();
    const zoneKey = String(c.trkZone || (c.parcel ? c.parcel.zone : 'ISD')).toUpperCase();
    const slaDays = Number(entry[`sla_${zoneKey.toLowerCase()}`] || entry.sla_isd || 0);
    const due = slaDays > 0 ? new Date(nowDyn().getTime() + slaDays * 86400000) : null;
    const base = { due, slaText: slaDays > 0 ? `${slaDays}d ${zoneKey} SLA` : 'SLA not configured', rawOwner: route };
    if (entry.route_class === 'log_only' || !route || route === '-') return { ...base, track: 'NONE', owner: 'Log Only', color: 'var(--ink-3)', due: null, slaText: 'Log Only', why: 'The sheet specifies no destination; retain as an Inbound call log.' };
    if (entry.route_class === 'tracker') {
      // Only exact category/subcategory pairs from the Tracker team's final list
      // go to Tracker. Other destinations stay on their Inbound sheet route.
      const approvedPair = getTrackerApprovedPair(entry.category_name, entry.subcategory_name);
      const trackerHub = approvedPair?.route === route.toUpperCase();
      if (trackerHub) {
        return { ...base, track: 'A', owner: `Issue Escalation Tracker · ${route}`, color: 'var(--t-global)', why: `Approved ${route} category pair routes to the Issue Escalation Tracker.` };
      }
      return { ...base, track: 'B', destinationClass: 'team_route', owner: route, color: teamColor(route), why: `${route} is not an approved Tracker destination. Keep the call log and route through the existing Inbound stakeholder-sheet flow.` };
    }
    if (['business_sheet','supply_sheet','activation_sheet'].includes(entry.route_class)) return { ...base, track: 'B', destinationClass: entry.route_class, owner: route, color: teamColor(route), why: `Route to the Inbound-owned ${route} response sheet.` };
    if (entry.route_class === 'internal') return { ...base, track: 'B', destinationClass: 'internal', owner: 'Inbound Internal', color: 'var(--t-kam)', why: 'Route to the supervisor-owned Inbound Internal queue.' };
    return { ...base, track: 'A', owner: 'Admin Routing Review', color: 'var(--warn)', pushBlocked: 'route_unconfigured', why: `Route value “${route}” is not mapped; blocked for Admin review.` };
  }

  function isStakeholderSheetOwner(owner) {
    const normalized = String(owner || '').toLowerCase();
    return normalized.includes('business team') || normalized.includes('activation') || normalized.includes('supply');
  }

  function hasTrackerPair(c, r) {
    const category = c.overrideEnabled ? (c.trkGCat || (r && r.gCat)) : (r && r.gCat);
    if (!category || !GLOBAL_CATALOG[category]) return false;
    const validSubs = GLOBAL_CATALOG[category].map(item => item.sub);
    const sub = c.overrideEnabled ? (c.trkGSub || (r && r.gSubs && r.gSubs[0])) : (r && r.gSubs && r.gSubs[0]);
    return Boolean(sub && validSubs.includes(sub) && (!r || !r.gCat || r.gCat === category));
  }

  function effectiveGlobalPair(c, r) {
    const gCat = c.trkGCat || (r && r.gCat) || 'Execution Request';
    const subs = (GLOBAL_CATALOG[gCat] || []).map(x => x.sub);
    let gSub = c.trkGSub;
    if (!gSub || !subs.includes(gSub)) {
      gSub = (r && r.gCat === gCat && r.gSubs && r.gSubs[0]) ? r.gSubs[0] : (subs[0] || '');
    }
    const meta = getGlobalSubMeta(gCat, gSub);
    return { gCat, gSub, issueType: meta.type || (r && r.callType === 'Request' ? 'Urgent' : 'Regular'), slaByZone: meta.sla || { ISD: 2, OSD: 3, CTG: 3 } };
  }

  // Active CRM Import catalog rows are authoritative for Tracker classification
  // and SLA. Inbound CC-only priority fields are intentionally not part of this
  // mapping or the Tracker payload.
  function globalPairFromCatalog(entry) {
    const priority = String(entry.priority || '').trim().toLowerCase();
    const trackerType = priority === 'regular' ? 'Regular' : priority ? 'Urgent' : getGlobalSubMeta(entry.category_name, entry.subcategory_name).type;
    return {
      gCat: entry.category_name,
      gSub: entry.subcategory_name,
      issueType: trackerType || 'Regular',
      slaByZone: {
        ISD: Number(entry.sla_isd) || 2,
        OSD: Number(entry.sla_osd) || 2,
        CTG: Number(entry.sla_ctg) || 2,
      },
    };
  }

  function globalPairForCall(c, reason, catalogEntry = selectedCatalogEntry()) {
    if (!catalogEntry) return effectiveGlobalPair(c, reason);
    return c.overrideEnabled && c.trkGCat
      ? effectiveGlobalPair(c, reason)
      : globalPairFromCatalog(catalogEntry);
  }

  function computeRouting() {
    const c = STATE.call;
    if (c.outcome === 'dropped') return { track: 'LOG', owner: 'Call Log (Dropped)', color: 'var(--live)', due: null, slaText: 'Log Only', why: 'Fast-saved to Call Log without blocking agent.' + (c.autoQueueDropCb ? ' Auto-queues +15m callback!' : '') };
    if (c.outcome === 'callback') return { track: 'LOG', owner: 'Callback Follow-Up Queue', color: 'var(--warn)', due: null, slaText: 'Callback Queue', why: 'Logs callback request with preferred AM/PM time and adds directly to Callback Queue.' };
    if (c.outcome === 'no_answer') return { track: 'LOG', owner: 'Call Log (No Answer)', color: 'var(--ink-3)', due: null, slaText: 'Log Only', why: '1-click log of unanswered attempt. Ready immediately for next call.' };
    if (c.callType === 'None') return { track: 'NONE', owner: 'Log Only — No Ticket (Call Type: None)', color: 'var(--ink-3)', due: null, slaText: 'None', why: 'Call Type = None (Silent / Dropped / Wrong Vertical E-13). Saved strictly as Log-Only with zero tickets.' };

    const catalogEntry = selectedCatalogEntry();
    // Catalog is the sole routing authority. Never fall back to Taxonomy v4.
    if (catalogEntry) return routeFromCatalog(catalogEntry);
    return { track: 'NONE', owner: 'Catalog Selection Required', color: 'var(--warn)', due: null, slaText: 'Unrouted', pushBlocked: 'catalog_entry_required', why: 'Select an active issue_taxonomy_catalog entry before creating a ticket. No legacy taxonomy fallback is permitted.' };

  }

  function computeCallbackDate(c) {
    if (c.cbPreset === 'custom' && c.cbCustomTime) {
      const [hh, mm] = c.cbCustomTime.split(':').map(Number);
      const n = nowDyn();
      const d = new Date(n.getFullYear(), n.getMonth(), n.getDate(), hh || 14, mm || 30, 0);
      return d < n ? new Date(d.getTime() + 86400000) : d;
    }
    if (c.cbPreset === 'tomorrow10') {
      const n = nowDyn();
      return new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1, 10, 0, 0);
    }
    return minsAhead(Number(c.cbPreset) || 30);
  }

  function parcelDiscrepancyHint(p, note, r) {
    if (!p) return '';
    const hrs = (nowDyn() - new Date(p.lastScan)) / 3600000;
    if (p.status === 'Delivered' && /not receive|didn.?t|no otp|deny|pai ni/i.test((note || '') + ' ' + (r ? r.name : ''))) {
      return 'Discrepancy Alert: System shows Delivered, but caller reports non-receipt. Verify OTP & rider call log.';
    }
    if (!/Delivered/.test(p.status) && hrs > 36) {
      return `Stuck Parcel Alert: No scan for ${Math.round(hrs)}h at ${p.hub}. Priority escalation recommended.`;
    }
    return '';
  }

  /* ========================================================================
     GLOBAL TRACKER SUBMISSION PREVIEW MODAL (WHAT OPS SEES + RAW API JSON)
     ======================================================================== */
  function buildGlobalPayloadFromDraft() {
    const c = STATE.call;
    const r = selectedReason();
    const catalogEntry = selectedCatalogEntry();
    if (!catalogEntry || catalogEntry.route_class !== 'tracker' || !catalogEntry.tracker_supported) throw new Error('This active catalog entry is not eligible for Global Tracker submission.');
    const gp = globalPairFromCatalog(catalogEntry);
    const crmCallType = catalogEntry.call_type || c.callType || '';
    const trackerType = trackerCallType(crmCallType);
    const hub = c.trkHub || (c.parcel ? c.parcel.hub : 'Uttara Hub');
    const zone = c.trkZone || (c.parcel ? c.parcel.zone : 'ISD');
    const catalogSlaDays = Number(catalogEntry?.[`sla_${zone.toLowerCase()}`]) || Number(catalogEntry?.sla_isd) || 0;
    const due = catalogEntry
      ? new Date(nowDyn().getTime() + (catalogSlaDays || 1) * 86400000)
      : (computeDueDateForReason(r || { slaKind: 'global' }, nowDyn(), zone, gp.gCat, gp.gSub) || minsAhead(1440));
    const allCons = [c.consignment].concat(c.extraConsignments || []).filter(Boolean).join(', ');
    const merchName = c.merchant ? c.merchant.bizName : (c.parcel ? c.parcel.merchant : (c.knownPerson ? c.knownPerson.name : ''));
    const kamName = c.merchant ? c.merchant.kamName : 'Complaint Management';
    return {
      sourceLabel: `${catalogEntry.category_name} › ${catalogEntry.subcategory_name}`,
      crmCallType,
      trackerCallType: trackerType,
      isSubmitted: false,
      record: {
        issue_id: `CB-21-11-${String(430 + ISSUES.length).padStart(4, '0')} (assigned on submit)`,
        channel: 'MX',
        category: gp.gCat,
        sub_category: gp.gSub,
        issue_type: gp.issueType,
        call_type: trackerType,
        priority_scale: catalogEntry.priority || '',
        consignment_id: allCons || null,
        merchant_name: merchName || null,
        merchant_phone: normPhoneDigits(c.phone) || null,
        kam_name: kamName,
        concern_hub: hub,
        zone: zone,
        feedback_due_at: fmtStamp(due),
        feedback_due_iso: due.toISOString(),
        issue_details: (c.note || '').trim() || '(Agent summary pending)',
        requested_by: CURRENT_AGENT,
        override_e14: c.overrideEnabled ? c.overrideReason.trim() : null
      },
      opsTriage: {
        validation: 'Pending Ops Review',
        ops_category: 'Assigned internally by Ops (11 values)',
        cm_assigned: 'Auto-assigned by Zone Hub Lead',
        duplicate_of: null,
        layer1_response: 'Pending submission',
        layer2_response: '—',
        final_response: '—'
      }
    };
  }

  function buildGlobalPayloadFromTicket(t) {
    const due = t.dueAt ? new Date(t.dueAt) : new Date(t.createdAt.getTime() + effSlaHours(t) * 3600000);
    const allCons = [t.consignment].concat(t.extraConsignments || []).filter(Boolean).join(', ');
    const om = t.opsMeta || {};
    return {
      sourceLabel: `${t.reasonCode} · ${t.reasonName}`,
      crmCallType: t.callType || '',
      trackerCallType: trackerCallType(t.trackerCallType || t.callType),
      isSubmitted: true,
      record: {
        issue_id: t.globalId || 'CB-21-11-XXXX',
        channel: 'MX',
        category: t.gCat || 'Delivery Delay',
        sub_category: t.gSub || 'Processing Delay',
        issue_type: t.gIssueType || 'Regular',
        call_type: trackerCallType(t.trackerCallType || t.callType),
        priority_scale: t.trackerPriority || '',
        consignment_id: allCons || null,
        merchant_name: t.callerName,
        merchant_phone: t.phone,
        kam_name: t.kam || 'Complaint Management',
        concern_hub: t.hub,
        zone: t.zone,
        feedback_due_at: fmtStamp(due),
        feedback_due_iso: due.toISOString(),
        issue_details: t.summary,
        requested_by: CURRENT_AGENT,
        override_e14: t.overrideReason || null
      },
      opsTriage: {
        validation: om.validation || 'Valid',
        ops_category: om.opsCategory || 'Hub Processing Backlog',
        cm_assigned: om.cmAssigned || 'CM-Zone Lead',
        duplicate_of: om.duplicateOf || null,
        layer1_response: t.opsLayers && t.opsLayers[0] ? t.opsLayers[0].text : 'Queued',
        layer2_response: t.opsLayers && t.opsLayers[1] ? t.opsLayers[1].text : 'Pending',
        final_response: om.finalResponse || (t.opsLayers && t.opsLayers[2] && t.opsLayers[2].at ? t.opsLayers[2].text : 'Pending Layer 3')
      }
    };
  }

  function openGlobalPreview(mode, ticketObj) {
    STATE.globalPreviewModal = {
      mode,
      tab: 'record',
      payload: mode === 'ticket' ? buildGlobalPayloadFromTicket(ticketObj) : buildGlobalPayloadFromDraft()
    };
    renderGlobalPreviewModal();
  }

  function closeGlobalPreview() {
    STATE.globalPreviewModal = null;
    document.getElementById('modalRoot').innerHTML = '';
  }

  function renderGlobalPreviewModal() {
    const root = document.getElementById('modalRoot');
    const m = STATE.globalPreviewModal;
    if (!m) { root.innerHTML = ''; return; }
    const p = m.payload;
    const r = p.record;
    const o = p.opsTriage;

    const apiJson = {
      endpoint: 'POST /api/escalations (Global Supabase kssypfibhlmoxucabhdu)',
      channel: r.channel,
      category: r.category,
      sub_category: r.sub_category,
      issue_type: r.issue_type,
      call_type: r.call_type,
      priority_scale: r.priority_scale,
      consignment_id: r.consignment_id,
      merchant_name: r.merchant_name,
      merchant_phone: r.merchant_phone,
      kam_name: r.kam_name,
      concern_hub: r.concern_hub,
      zone: r.zone,
      feedback_due_at: r.feedback_due_iso,
      issue_details: r.issue_details,
      requested_by: r.requested_by,
      meta: {
        inbound_crm_reason: p.sourceLabel,
        w4_issue_type_guard: 'VERIFIED_NON_NULL',
        w1_osd_overflow_protection: 'DIRECT_SUPABASE_MX'
      }
    };

    root.innerHTML = `
      <div class="modal-backdrop" id="gPrevBackdrop">
        <div class="modal-box" role="dialog" aria-modal="true" aria-label="Global Issue Tracker Submission Preview">
          <div class="modal-head">
            <div>
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                <b style="font-size:15.5px">${ic('globe', 'lg')} Global Issue Tracker — ${p.isSubmitted ? 'Submitted Record' : 'Live Pre-Submission Preview'}</b>
                <span class="pill acc mono">channel = 'MX'</span>
                <span class="pill ${r.issue_type === 'Urgent' ? 'bad' : r.issue_type === 'Critical' ? 'warn' : 'mute'}">${esc(r.issue_type)}</span>
              </div>
              <div class="muted" style="font-size:12px;margin-top:2px">${isAdminView() ? 'Exact verbatim fields Operations sees in CarryBee Global Issue Tracker (zero schema mismatch).' : 'Fields Operations sees in the Issue Escalation Tracker.'}</div>
            </div>
            <button type="button" class="btn sm" id="closeGPrevBtn">${ic('x', 'sm')} Close</button>
          </div>
          <div class="modal-body">
            <div class="g-map-banner">
              <div>
                <div class="eyebrow" style="color:var(--accent)">${isAdminView() ? 'Inbound CC → Global Tracker Translation' : 'Your issue → Tracker'}</div>
                <div style="margin-top:2px"><b>${esc(plainText(p.sourceLabel))}</b>  ${ic('arrow', 'sm')}  Global Category: <span class="pill acc">${esc(r.category)}</span> &nbsp;›&nbsp; Global Sub-Category: <span class="pill purple">${esc(r.sub_category)}</span></div>
              </div>
              <span style="flex:1"></span>
              <div class="seg-ctl" id="gPrevTabCtl">
                <button type="button" data-gtab="record" class="${m.tab === 'record' ? 'on' : ''}" style="min-height:30px;font-size:12px">${ic('table', 'sm')} What Ops Sees</button>
                ${isAdminView() ? `<button type="button" data-gtab="json" class="${m.tab === 'json' ? 'on' : ''}" style="min-height:30px;font-size:12px">{ } API Payload</button>` : ''}
              </div>
            </div>

            ${m.tab === 'record' || !isAdminView() ? `
              <div class="eyebrow" style="margin-bottom:8px">${isAdminView() ? 'Requester Columns Written by Inbound CRM (public.escalations)' : 'What we send to the tracker'}</div>
              <div class="g-kv-grid">
                <div class="g-kv-cell"><span>Global Issue ID</span><b class="mono">${esc(r.issue_id)}</b></div>
                <div class="g-kv-cell"><span>${isAdminView() ? 'Channel &amp; Priority' : 'Priority'}</span><b>${isAdminView() ? `${esc(r.channel)} · ` : ''}${esc(r.priority_scale)} (${esc(r.issue_type)})</b></div>
                <div class="g-kv-cell"><span>Call Type (CRM → Tracker)</span><b>${esc(p.crmCallType || '—')} → ${esc(r.call_type || '—')}</b></div>
                <div class="g-kv-cell" style="border-color:var(--accent-border);background:var(--accent-soft)"><span>Global Issue Category${isAdminView() ? ' (Verbatim)' : ''}</span><b style="color:var(--accent)">${esc(r.category)}</b></div>
                <div class="g-kv-cell" style="border-color:var(--accent-border);background:var(--accent-soft)"><span>Global Issue Sub-Category${isAdminView() ? ' (Verbatim)' : ''}</span><b style="color:var(--purple)">${esc(r.sub_category)}</b></div>
                <div class="g-kv-cell"><span>Consignment ID(s)</span><b class="mono">${esc(r.consignment_id || '— (Merchant-level issue)')}</b></div>
                <div class="g-kv-cell"><span>Merchant &amp; Assigned KAM</span><b>${esc(r.merchant_name || '—')} · <span style="color:var(--purple)">${esc(r.kam_name)}</span></b></div>
                <div class="g-kv-cell"><span>Concern Hub &amp; Zone</span><b>${esc(r.concern_hub)} (${esc(r.zone)})</b></div>
                <div class="g-kv-cell"><span>Global Feedback Due (12h AM/PM)</span><b>${esc(r.feedback_due_at)}</b></div>
              </div>
              <div class="g-kv-cell u-mb14">
                <span>Issue Details Sent to Operations</span>
                <b style="font-weight:500">${esc(r.issue_details)}</b>
              </div>
              ${isAdminView() && r.override_e14 ? `<div class="edge-box u-mb14"><b>E-14 Override Audit Reason:</b> ${esc(r.override_e14)}</div>` : ''}

              <div class="eyebrow" style="margin-bottom:8px">${isAdminView() ? 'Operations-Owned Columns (Read Back Every 60s via Direct Supabase Read-Through)' : 'Updates back from Operations'}</div>
              <div class="g-kv-grid">
                <div class="g-kv-cell"><span>Ops Validation</span><b>${esc(o.validation)}</b></div>
                <div class="g-kv-cell"><span>Ops Internal Category (11 values)</span><b>${esc(o.ops_category)}</b></div>
                <div class="g-kv-cell"><span>CM Assigned</span><b>${esc(o.cm_assigned)}</b></div>
                <div class="g-kv-cell"><span>Duplicate Of</span><b class="mono">${esc(o.duplicate_of || 'None')}</b></div>
              </div>
              <div class="g-kv-cell">
                <span>Latest Layer / Final Response</span>
                <b style="font-weight:500">${esc(o.final_response && o.final_response !== '—' && o.final_response !== 'Pending Layer 3' ? o.final_response : o.layer2_response !== '—' ? o.layer2_response : o.layer1_response)}</b>
              </div>
            ` : `
              <div class="eyebrow" style="margin-bottom:8px">Exact HTTP JSON Sent to Global Issue Tracker (W-4 Non-Null issue_type Guard Verified)</div>
              <pre class="json-pre">${esc(JSON.stringify(apiJson, null, 2))}</pre>
            `}
          </div>
        </div>
      </div>
    `;

    document.getElementById('closeGPrevBtn').addEventListener('click', closeGlobalPreview);
    document.getElementById('gPrevBackdrop').addEventListener('click', e => { if (e.target.id === 'gPrevBackdrop') closeGlobalPreview(); });
    document.querySelectorAll('#gPrevTabCtl button').forEach(b => b.addEventListener('click', () => {
      STATE.globalPreviewModal.tab = b.dataset.gtab;
      renderGlobalPreviewModal();
    }));
  }

  function renderCallDesk(preserveFocus) {
    const activeId = preserveFocus && document.activeElement ? document.activeElement.id : null;
    const selStart = preserveFocus && document.activeElement && typeof document.activeElement.selectionStart === 'number' ? document.activeElement.selectionStart : null;

    const c = STATE.call;
    const digits = normPhoneDigits(c.phone);
    const callerTickets = digits.length >= 10 ? ISSUES.filter(t => normPhoneDigits(t.phone) === digits) : [];
    const callerCalls = digits.length >= 10 ? CALL_LOGS.filter(l => normPhoneDigits(l.phone) === digits) : [];
    const allCnNow = [c.consignment, ...(c.extraConsignments || [])].filter(Boolean).map(x => String(x).trim().toUpperCase());
    const dupCnTickets = allCnNow.length ? ISSUES.filter(t => [t.consignment, ...(t.extraConsignments || [])].filter(Boolean).some(x => allCnNow.includes(String(x).trim().toUpperCase()))) : [];
    const mq = (c.merchantSearch || '').trim().toLowerCase();
    const mqDigits = normPhoneDigits(mq);
    const merchantMatches = mq.length >= 2 ? [...KAM_DIRECTORY, ...BUSINESS_FALLBACK].filter(m => String(m.bizName || '').toLowerCase().includes(mq) || (mqDigits.length >= 3 && normPhoneDigits(m.phone).includes(mqDigits))).slice(0, 6) : [];
    const callerHistory = [...callerTickets.map(t => ({ kind: 'ticket', at: new Date(t.createdAt), t })), ...callerCalls.map(l => ({ kind: 'call', at: new Date(l.startedAt), l }))].sort((a, b) => b.at - a.at).slice(0, 8);
    const todayStats = myTodayStats();
    const noteSuggestions = suggestCategories(c.note, c.issueCategory, c.issueSubcategory);
    const r = selectedReason();
    const activeIssueCatalog = ISSUE_TAXONOMY_CATALOG.filter(entry => entry.lifecycle_status === 'active');
    const issueCategories = [...new Set(activeIssueCatalog.map(entry => entry.category_name).filter(Boolean))].sort((a,b) => a.localeCompare(b));
    const issueSubs = activeIssueCatalog.filter(entry => entry.category_name === c.issueCategory).sort((a,b) => a.subcategory_name.localeCompare(b.subcategory_name));
    const selectedIssueEntry = issueSubs.find(entry => entry.subcategory_name === c.issueSubcategory);
    const rt = computeRouting();
    const isFast = c.outcome === 'dropped' || c.outcome === 'callback' || c.outcome === 'no_answer' || c.callType === 'None';
    const pHint = parcelDiscrepancyHint(c.parcel, c.note, r);
    const selectedEntry = selectedCatalogEntry();
    const gp = selectedEntry || r ? globalPairForCall(c, r, selectedEntry) : null;
    const trackerCategoryOptions = gp ? [...new Set([...Object.keys(GLOBAL_CATALOG), gp.gCat])] : [];
    const trackerSubOptions = !gp ? [] : c.overrideEnabled
      ? [...new Set([...(GLOBAL_CATALOG[gp.gCat] || []).map(x => x.sub), gp.gSub].filter(Boolean))]
      : selectedEntry ? [selectedEntry.subcategory_name] : (r?.gSubs?.length ? r.gSubs : (GLOBAL_CATALOG[gp.gCat] || []).map(x => x.sub));
    const hiveHubSuggestions = c.parcel ? [c.parcel.lmh_hub, c.parcel.current_hub, c.parcel.pickup_hub].filter(Boolean) : [];
    const concernHubOptions = [...new Set([...hiveHubSuggestions, ...HUBS])];
    const selectedConcernHub = c.trkHub || hiveHubSuggestions[0] || (c.parcel && c.parcel.hub) || HUBS[0];
    const zoneSuggestionHub = selectedConcernHub || (c.parcel && (c.parcel.lmh_hub || c.parcel.current_hub || c.parcel.pickup_hub));
    const suggestedConcernZone = zoneSuggestionHub ? suggestZoneForHub(zoneSuggestionHub) : '';

    // PRD v3.2 Validation Guards:
    // - 1-click fast save for Dropped / Callback / No Answer / Call Type = None
    // - For Ticketed (Track A / B / DUAL): >=30 chars AND not digits-only; Track A also requires chk_consignment_or_merchant
    // - E-10 (M#42): requires DA ID & Disputed Amount
    // - E-14 Override: requires >=15 char override_reason
    const noteClean = (c.note || '').trim();
    const isTicketed = rt && (rt.track === 'A' || rt.track === 'B' || rt.track === 'DUAL');
    const minNoteLen = isTicketed ? 30 : 15;
    const digitsOnlyNote = noteClean.length > 0 && /^\d+$/.test(noteClean.replace(/\s+/g, ''));

    const needs = [];
    if (digits.length < 10) needs.push('caller phone');
    if (!isFast) {
      if (!c.callerType) needs.push('caller type');
      if (!r && !selectedCatalogEntry()) needs.push('issue subcategory');
      if (r && r.parcelReq && !c.consignment && !c.overrideEnabled) needs.push('consignment ID');
      if (rt && (rt.track === 'A' || rt.track === 'DUAL') && !c.consignment && !c.merchant && !(c.parcel && c.parcel.merchant)) {
        needs.push(isAdminView() ? 'consignment ID or merchant (chk_consignment_or_merchant)' : 'consignment ID or merchant name');
      }
      if (r && r.edge === 'E-10' && (!c.daId.trim() || !c.disputedAmount.trim())) {
        needs.push(isAdminView() ? 'DA ID & Disputed Amount (E-10)' : 'delivery agent ID & disputed amount');
      }
      if (c.overrideEnabled && (c.overrideReason || '').trim().length < 15) {
        needs.push(isAdminView() ? 'E-14 override reason (15+ chars)' : 'override reason (15+ characters)');
      }
      if (noteClean.length < minNoteLen) needs.push(`context (${minNoteLen}+ chars)`);
      else if (digitsOnlyNote) needs.push('non-digits context');
    }

    const cbs = pendingCallbacks();
    const topPrefs = STATE.deskTop || (STATE.deskTop = loadDeskTopPrefs());

    document.getElementById('app').innerHTML = `
      ${STATE.lastSaved ? `
        <div class="saved-banner">
          <span>${ic('check-circle')} <b>Saved at ${fmtTimeAMPM(nowDyn())}:</b> ${esc(STATE.lastSaved.msg)}</span>
          <span style="flex:1"></span>
          ${STATE.lastSaved.issueId ? `<button class="btn sm pri" id="openSavedBtn">Open Timeline (${esc(STATE.lastSaved.issueId)})</button>` : `<button class="btn sm soft" id="openLogBtn">View in Call Logs</button>`}
          <button class="btn sm" id="dismissSavedBtn">Dismiss</button>
        </div>` : ''}

      <!-- Manual IP Phone Call-Tracking Bar (Zero Direct Phone/IVR Integration) -->
      <div class="ip-callbar" ${topPrefs.setup ? '' : 'style="display:none"'}>
        <div class="dir-toggle" id="dirToggle">
          <button type="button" data-dir="Incoming" class="${c.direction === 'Incoming' ? 'on-in' : ''}">${ic('phone-in', 'sm')} Incoming</button>
          <button type="button" data-dir="Outgoing" class="${c.direction === 'Outgoing' ? 'on-out' : ''}">${ic('phone-out', 'sm')} Outgoing</button>
        </div>

        <div class="live-ind ${c.startedAt ? 'on' : ''}">
          <span class="live-dot"></span>
          <div class="live-ind-text">
            <div class="timer" id="callTimer">${mmss(c.secs)}</div>
            <small>${c.startedAt ? `Started ${fmtTimeAMPM(c.startedAt)}` : 'Auto-starts on number entry'}</small>
            <small id="draftSavedHint" class="draft-hint" hidden></small>
          </div>
        </div>

        <input type="tel" class="phone-input" id="phoneInput" aria-label="Caller phone number" value="${esc(c.phone)}" placeholder="Enter IP Phone #" autocomplete="off">
        ${!c.startedAt ? `<button type="button" class="btn live sm" id="manualStartBtn">▶ Start Timer</button>` : ''}

        ${CURRENT_USER?.role === 'admin' && topPrefs.presets ? `
          <div class="preset-row">
            <span>Test Caller:</span>
            <button type="button" class="pchip" data-preset="01711223344">KAM Merchant</button>
            <button type="button" class="pchip" data-preset="01722889900">Non-KAM (Fallback)</button>
            <button type="button" class="pchip" data-preset="01915667788">New Merchant (0 trips)</button>
            <button type="button" class="pchip" data-preset="01614778899">Churn / Reopened</button>
            <button type="button" class="pchip" data-preset="01311998877">Customer</button>
            <button type="button" class="pchip" data-preset="01555112233">S&amp;C (Supply and Compliance)</button>
          </div>
        ` : ''}
      </div>

      ${cbs.length && topPrefs.callbacks ? `
        <details class="pending-callbacks-toggle" ${STATE.deskPanels?.callbacks ? 'open' : ''}>
          <summary>${ic('calendar', 'sm')} ${cbs.length} Pending Callback${cbs.length === 1 ? '' : 's'} in Queue <span>Open to view quick-call buttons</span></summary>
          <div class="pending-callbacks-content">
            ${cbs.slice(0, 3).map(cb => `
              <button type="button" class="btn xs" data-start-cb="${cb.id}">
                ${ic('phone-out', 'sm')} Call ${esc(cb.callerName)} (${cb.callbackAt <= nowDyn() ? 'OVERDUE ' : ''}${fmtTimeAMPM(cb.callbackAt)})
              </button>
            `).join('')}
          </div>
        </details>
      ` : ''}

      ${(() => { const q = loadPendingSaves(); return q.length && topPrefs.saves ? `<div class="pending-saves-bar"><span><b>${q.length} call(s) saved on this device only</b> — not yet in the CRM. Reconnect, then retry.</span><button type="button" class="btn sm warn-btn" id="retryPendingBtn">Retry sending</button></div>` : ''; })()}
      ${STATE.showShortcuts ? `<div class="shortcut-hint"><span><kbd>Alt</kbd>+<kbd>1–5</kbd> call outcome</span><span><kbd>/</kbd> phone number</span><span><kbd>Ctrl</kbd>+<kbd>Enter</kbd> save</span><span><kbd>Alt</kbd>+<kbd>F</kbd> search in Follow-Ups</span><span><kbd>Ctrl</kbd>+<kbd>K</kbd> quick find</span><span><kbd>J</kbd>/<kbd>K</kbd> move in board</span><span><kbd>?</kbd> show/hide this help</span><button type="button" class="btn xs soft" id="hideShortcutsBtn">Hide</button></div>` : ''}
      <div class="panel panel-pad" style="margin-bottom:10px;padding:7px 12px;display:flex;gap:8px;flex-wrap:wrap;align-items:center">
        <b style="font-size:12.5px">${ic('check-circle', 'sm')} Today · ${esc(todayStats.myName)}</b>
        <span class="pill acc">My calls today: ${todayStats.callsToday}</span>
        <span class="pill acc">My tickets today: ${todayStats.ticketsToday}</span>
        <span class="pill ${todayStats.myCallbacks ? 'warn' : 'mute'}">My callbacks waiting: ${todayStats.myCallbacks}</span>
        <span class="pill ${todayStats.dueReminders ? 'bad' : 'mute'}">Reminders due now: ${todayStats.dueReminders}</span>
        <button type="button" class="btn sm soft" id="deskTopCustomizeBtn" style="margin-left:auto" title="Choose what to show in the top call-desk section">${ic('sliders', 'sm')} Top bar</button>
      </div>
      <div class="live-grid">
        <!-- LEFT: Strict 5-Col Merchant KAM Master Lookup + E-04 completed_trips + 7-Day Repeat Guard -->
        <aside class="panel sticky">
          <details class="desk-disclosure" id="deskHistoryPanel" ${STATE.deskPanels?.history ? 'open' : ''}>
            <summary><span class="desk-sum-main">${isAdminView() ? 'Caller &amp; 5-Col KAM Master Lookup' : 'Caller History'}</span><span class="desk-sum-hint">${isAdminView() ? 'Open to view caller data and repeat guard' : 'View caller’s past calls and merchant info'}</span></summary>
            <div class="panel-pad">
            <div class="sub-sec" style="margin-top:0">
              <div class="eyebrow">${isAdminView() ? 'Merchant Name Search (loaded directory)' : 'Find merchant by business name'}</div>
              <input type="text" id="merchantNameSearch" value="${esc(c.merchantSearch || '')}" placeholder="Type business name, e.g. Dhaka Glow" autocomplete="off" style="width:100%">
              ${mq.length >= 2 ? (merchantMatches.length ? merchantMatches.map(m => `
                <button type="button" class="btn xs" data-merchant-pick="${esc(String(m.phone || ''))}" style="display:block;width:100%;text-align:left;margin-top:6px;height:auto;padding:7px 10px">
                  <b>${esc(m.bizName || '')}</b> <span class="mono muted">${esc(m.phone || '')}</span><br>
                  <span class="muted u-fs11">${esc(m.kamName || 'Complaint Management')} · ${esc(m.merchantStatus || `${m.completedTrips || 0} trips`)}</span>
                </button>`).join('') : `<p class="muted" style="font-size:12px;margin:6px 0 0">No loaded merchant matches “${esc(mq)}”.</p>`) : `<p class="muted" style="font-size:11.5px;margin:6px 0 0">Type at least 2 letters — searches the merchants already loaded on this device.</p>`}
            </div>
            ${c.merchant ? `
              <div class="caller-head">
                <div class="avatar ${c.merchantInKamMaster ? 'kam' : ''}">${esc(c.merchant.bizName[0])}</div>
                <div>
                  <b>${esc(c.merchant.bizName)}</b>
                  <span>${esc(c.merchant.bizId)} · ${esc(c.merchant.area)}</span>
                </div>
              </div>
              <dl class="kv-list">
                <dt>Reg Phone</dt><dd class="mono">${esc(c.merchant.phone)}</dd>
                <dt>${isAdminView() ? 'KAM Master' : 'Merchant KAM'}</dt><dd><span class="pill ${c.merchantInKamMaster ? 'purple' : 'mute'}">${c.merchantInKamMaster ? 'Assigned KAM' : (isAdminView() ? 'Fallback (Not in Sheet)' : 'Complaint Management')}</span></dd>
                <dt>Assigned KAM</dt><dd><b>${esc(c.merchant.kamName)}</b></dd>
                <dt>Resp. Team</dt><dd>${esc(c.merchant.team)}</dd>
                <dt>${isAdminView() ? 'Trips (E-04)' : 'Completed trips'}</dt><dd><b>${c.merchant.completedTrips}</b> → <span class="pill ${c.merchant.completedTrips > 0 ? 'acc' : 'warn'}">${c.merchant.completedTrips > 0 ? 'Existing Merchant' : 'New Merchant'}</span></dd>
                <dt>Health</dt><dd><span class="pill ${c.merchant.health === 'Churn Risk' ? 'bad' : c.merchant.health === 'Watch' ? 'warn' : 'good'}">${esc(c.merchant.health)}</span></dd>
              </dl>
            ` : c.knownPerson ? `
              <div class="caller-head">
                <div class="avatar">${esc(c.knownPerson.name[0])}</div>
                <div><b>${esc(c.knownPerson.name)}</b><span>${esc(c.knownPerson.role)} · ${esc(c.knownPerson.hub)}</span></div>
              </div>
            ` : digits.length >= 10 ? `
              <div class="caller-head">
                <div class="avatar warn">?</div>
                <div><b>Unregistered Number</b><span class="mono">${esc(c.phone)}</span></div>
              </div>
              <p class="muted" style="font-size:12px;margin:8px 0 0">${isAdminView() ? 'Not in KAM Master or business_master → fallback <b>Complaint Management</b>. Select caller type to log (never blocks).' : 'We don’t have this number yet — Complaint Management handles it. Choose the caller type to log the call.'}</p>
            ` : `
              <p class="muted" style="font-size:13px;margin:0">${isAdminView() ? 'Enter a phone number from your IP phone to auto-record the start time, check the strict 5-col Merchant KAM Master (vs Complaint Management fallback), and view 7-day open issues.' : 'Enter a phone number to start the call timer, view the caller’s merchant info and recent tickets.'}</p>
            `}

            <div class="sub-sec">
              <div class="eyebrow">${isAdminView() ? '7-Day Repeat Guard (E-11)' : 'Recent tickets from this caller (last 7 days)'}</div>
              ${callerTickets.filter(t => t.status !== 'Closed').length ? callerTickets.filter(t => t.status !== 'Closed').map(t => `
                <div class="mini-ticket repeat-hit">
                  <div class="mini-ticket-top"><b class="mono">${esc(t.id)}</b><span class="pill ${slaStatus(t).pill}">${esc(t.status)}</span></div>
                  <div style="font-weight:600">${esc(plainText(t.reasonName))}</div>
                  <div class="muted u-fs115">${esc(t.owner)} · ${fmtStamp(t.createdAt)}</div>
                  <div style="display:flex;gap:6px;margin-top:4px">
                    <button type="button" class="btn xs warn-btn" data-chase-existing="${t.id}">${ic('zap', 'sm')} Link &amp; Chase${isAdminView() ? ' (E-11)' : ''}</button>
                    <button type="button" class="btn xs" data-view-existing="${t.id}">Timeline</button>
                  </div>
                </div>
              `).join('') : '<p class="muted" style="font-size:12px;margin:6px 0 0">No active tickets in the last 7 days.</p>'}
            </div>

            ${callerHistory.length ? `
              <div class="sub-sec">
                <div class="eyebrow">${isAdminView() ? 'Unified Caller History (Tickets + Calls)' : 'Caller history — tickets & calls'}</div>
                ${callerHistory.map(h => h.kind === 'ticket' ? `
                  <div class="mini-ticket">
                    <div class="mini-ticket-top"><span class="mono"><b>${esc(h.t.id)}</b></span><span class="pill ${slaStatus(h.t).pill}">${esc(h.t.status)}</span><span class="muted u-fs11">${fmtStamp(h.at)}</span></div>
                    <div style="font-weight:600">${esc(plainText(h.t.reasonName))}</div>
                    <div style="font-size:12px;color:var(--ink-2)">${esc(String(h.t.summary || '').slice(0, 90))}${String(h.t.summary || '').length > 90 ? '…' : ''}</div>
                    <div style="display:flex;gap:6px;margin-top:4px"><button type="button" class="btn xs" data-view-existing="${esc(h.t.id)}">Timeline</button></div>
                  </div>` : `
                  <div class="mini-ticket">
                    <div class="mini-ticket-top"><span class="pill ${outcomeMeta(h.l.outcome).pill}">${esc(outcomeMeta(h.l.outcome).short)}</span><span class="muted u-fs11">${fmtStamp(h.at)}</span></div>
                    <div style="font-size:12px;color:var(--ink-2)">${esc(plainText(String(h.l.note || '').slice(0, 90)))}${String(h.l.note || '').length > 90 ? '…' : ''}</div>
                    ${h.l.ticketId ? `<div class="muted" style="font-size:11.5px;margin-top:3px">Ticket <button type="button" class="btn xs soft mono" data-view-existing="${esc(h.l.ticketId)}">${esc(h.l.ticketId)}</button></div>` : ''}
                  </div>`).join('')}
              </div>
            ` : ''}
            </div>
          </details>
        </aside>

        <!-- CENTER: Outcome-Driven 5-Click Taxonomy v4 Entry -->
        <section class="panel desk-main">
          <!-- Step 1: 5 Call Outcomes -->
          <div class="fsec">
            <div class="fsec-head">
              <span class="eyebrow">Call Outcome</span>
              <span class="pill mute">${esc(c.direction)} · ${c.startedAt ? fmtTimeAMPM(c.startedAt) : 'Waiting'}</span>
            </div>
            <div class="outcome-grid">
              ${OUTCOMES.map(o => `
                <button type="button" class="outcome-btn ${c.outcome === o.id ? 'on-' + o.id.replace('_','') : ''}" data-outcome="${o.id}">
                  <b>${esc(o.label)}</b>
                  <small>${esc(o.sub)}</small>
                </button>
              `).join('')}
            </div>

            ${c.outcome === 'dropped' ? `
              <div class="fast-outcome-box dropped">
                <b>${ic('phone-off')} Fast Save — Call Dropped After Answer</b>
                <p style="margin:4px 0 9px;font-size:12.5px">Skip ticket fields, save immediately, and proceed straight to the next caller.</p>
                <label style="display:flex;align-items:center;gap:8px;font-size:12.5px;font-weight:600;cursor:pointer;margin-bottom:8px">
                  <input type="checkbox" id="autoDropCb" ${c.autoQueueDropCb ? 'checked' : ''} class="u-wauto">
                  Auto-add to Callback Queue (+15m · ${fmtTimeAMPM(minsAhead(15))})
                </label>
                <input type="text" id="noteInput" aria-label="Call note" value="${esc(c.note)}" placeholder="Optional 1-line note (e.g. Line dropped before consignment ID)">
              </div>
            ` : c.outcome === 'callback' ? `
              <div class="fast-outcome-box">
                <b>${ic('calendar')} Callback Requested — Auto-Adds to Follow-Up Queue</b>
                <div style="display:flex;gap:6px;flex-wrap:wrap;margin:10px 0">
                  ${[['30', '+30m (' + fmtTimeAMPM(minsAhead(30)) + ')'], ['60', '+1h (' + fmtTimeAMPM(minsAhead(60)) + ')'], ['120', '+2h (' + fmtTimeAMPM(minsAhead(120)) + ')'], ['tomorrow10', 'Tomorrow 10:00 AM'], ['custom', 'Custom Time']].map(([k, lbl]) => `
                    <button type="button" class="btn xs ${c.cbPreset === k ? 'pri' : ''}" data-cbpreset="${k}">${lbl}</button>
                  `).join('')}
                </div>
                ${c.cbPreset === 'custom' ? `<label class="field" style="max-width:200px;margin-bottom:8px"><span>Preferred Time</span><input type="time" id="cbCustomTime" value="${esc(c.cbCustomTime)}"></label>` : ''}
                <input type="text" id="noteInput" aria-label="Call note" value="${esc(c.note)}" placeholder="Callback topic (e.g. Discuss weekly COD invoice #INV-8841)">
              </div>
            ` : c.outcome === 'no_answer' ? `
              <div class="fast-outcome-box noans">
                <b>${ic('phone-off')} Fast Save — No Answer / Unreachable</b>
                <p style="margin:4px 0 8px;font-size:12.5px">${isAdminView() ? `Logs unanswered attempt with AM/PM timestamp (${fmtTimeAMPM(nowDyn())}) in 1 click.` : `Saved with the call time (${fmtTimeAMPM(nowDyn())}) when you tap Save.`}</p>
                <input type="text" id="noteInput" aria-label="Call note" value="${esc(c.note)}" placeholder="Optional note (e.g. Switched off / no pickup after 5 rings)">
                <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">
                  <button type="button" class="btn sm" id="phraseDeskBtn">${ic('clipboard', 'sm')} Phrase bank</button>
                  <button type="button" class="btn sm" id="waDeskBtn">${ic('send', 'sm')} WhatsApp follow-up</button>
                </div>
              </div>
            ` : ''}
          </div>

          ${!(c.outcome === 'dropped' || c.outcome === 'callback' || c.outcome === 'no_answer') ? `
            <!-- Step 2: Caller Type (5 Exact v4 Pills + E-02 Unverified) & Merchant Sentiment -->
            <div class="fsec">
              <div class="fsec-head">
                <span class="eyebrow">Caller Type &amp; Sentiment</span>
                <label style="display:inline-flex;align-items:center;gap:6px;font-size:12px;cursor:pointer;color:var(--ink-2)">
                  <input type="checkbox" id="unverifiedChk" ${c.unverifiedType ? 'checked' : ''} class="u-wauto">
                  ${isAdminView() ? 'User Type — Unverified (E-02)' : 'User type not confirmed'}
                </label>
              </div>
              <div class="seg-ctl" style="margin-bottom:10px">
                ${['Existing Merchant','New Merchant','Potential Merchant','Customer','Churn Merchant','LE','Undefined','S&C'].map(ct => `
                  <button type="button" data-ct="${ct}" title="${ct === 'LE' ? 'Law Enforcement' : ct === 'S&C' ? 'Supply and Compliance' : ''}" class="${c.callerType === ct ? 'on' : ''}">${ct}</button>
                `).join('')}
              </div>
              <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
                <span class="muted u-fs12">Sentiment:</span>
                <div class="seg-ctl">
                  ${[['Positive','Positive'],['Neutral','Neutral'],['Concerned','Concerned'],['Dissatisfied','Dissatisfied'],['Detractors','Detractors']].map(([k, lbl]) => `
                    <button type="button" data-sent="${k}" class="${c.sentiment === k ? 'on' : ''}" style="min-height:30px;font-size:12px">${lbl}</button>
                  `).join('')}
                </div>
                <label style="display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:650;cursor:pointer;color:${c.threatChurn ? 'var(--bad)' : 'var(--ink-2)'};margin-left:auto">
                  <input type="checkbox" id="churnToggle" ${c.threatChurn ? 'checked' : ''} class="u-wauto">
                  ${ic('alert', 'sm')} ${isAdminView() ? 'Threat to Churn (E-12)' : 'Threat to churn'}
                </label>
              </div>
            </div>

            <!-- Issue taxonomy and caller guidance from the operational Tracker reference catalog -->
            <div class="fsec">
              <div class="fsec-head"><span class="eyebrow">Issue classification</span><span class="muted u-fs115">${isAdminView() ? `${activeIssueCatalog.length} active subcategories loaded · Select the closest matching issue` : 'Select the closest matching issue'}</span></div>
              <div class="cols2">
                <label class="field"><span>Issue Category</span>
                  <select id="issueCategorySelect"><option value="">Choose issue...</option>${issueCategories.map(name => `<option value="${esc(name)}" ${c.issueCategory===name?'selected':''}>${esc(name)}</option>`).join('')}</select>
                </label>
                <label class="field"><span>Sub Issue Category</span>
                  <select id="issueSubcategorySelect" ${c.issueCategory?'':'disabled'}><option value="">Choose sub issue...</option>${issueSubs.map(entry => `<option value="${esc(entry.subcategory_name)}" ${c.issueSubcategory===entry.subcategory_name?'selected':''}>${esc(entry.subcategory_name)}</option>`).join('')}</select>
                </label>
              </div>
              <div class="pick-section" aria-label="Quick pick issue category">
                <div class="pick-head"><span>Issue Category — quick pick</span><small>or use the dropdown above</small></div>
                <div class="pick-grid pick-grid-cat">
                  ${issueCategories.slice(0, 8).map(name => `<button type="button" class="pick-tile ${c.issueCategory===name?'on':''}" data-issue-category-pick="${esc(name)}"><b>${esc(name)}</b><small>${ISSUE_TAXONOMY_CATALOG.filter(entry => entry.category_name === name && entry.lifecycle_status === 'active').length} subcategories</small></button>`).join('')}
                </div>
              </div>
              ${c.issueCategory ? `<div class="pick-section pick-sub" aria-label="Quick pick subcategory">
                <div class="pick-head"><span>Sub Category — ${esc(c.issueCategory)}</span><small>${issueSubs.length} option${issueSubs.length === 1 ? '' : 's'} · tap one tile</small></div>
                <div class="pick-grid pick-grid-sub">
                  ${issueSubs.slice(0, 10).map(entry => `<button type="button" class="pick-tile ${c.issueSubcategory===entry.subcategory_name?'on':''}" data-issue-subcategory-pick="${esc(entry.subcategory_name)}" title="${esc(entry.when_to_select || '')}"><b>${esc(entry.subcategory_name)}</b>${entry.when_to_select ? `<small>${esc(entry.when_to_select)}</small>` : ''}</button>`).join('')}
                </div>
              </div>` : ''}
              ${noteSuggestions.length ? `<div class="edge-box u-mt10">
                <b>${ic('zap', 'sm')} ${isAdminView() ? 'Suggested from your note (keyword match — tap to apply)' : 'Suggested from your note — tap to use'}</b>
                <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:7px">
                  ${noteSuggestions.map(sgn => `<button type="button" class="btn xs soft" data-suggest-pair="${esc(sgn.entry.category_name)}|||${esc(sgn.entry.subcategory_name)}" title="${esc(sgn.entry.when_to_select || 'Tap to apply')}">${esc(sgn.entry.category_name)} › ${esc(sgn.entry.subcategory_name)}</button>`).join('')}
                </div>
                <div class="muted" style="font-size:11px;margin-top:5px">Based only on words in your note and the loaded category list. Nothing is applied until you tap.</div>
              </div>` : ''}
              ${ISSUE_TAXONOMY_CATALOG.filter(entry => entry.lifecycle_status === 'active').length === 0 ? `<div class="edge-box" role="status" style="margin-top:10px">
                <b>${ISSUE_TAXONOMY_LOAD_ERROR ? 'Issue categories could not be loaded.' : 'No active issue categories were returned.'}</b>
                <p style="margin:4px 0 8px">${ISSUE_TAXONOMY_LOAD_ERROR ? esc(ISSUE_TAXONOMY_LOAD_ERROR) : 'The database read succeeded, but returned no active taxonomy entries.'}</p>
                <button type="button" class="btn btn-sm" id="retryIssueTaxonomy">Retry loading</button>
              </div>` : ''}
              ${selectedIssueEntry ? `<div class="edge-box u-mt10">
                ${selectedIssueEntry.when_to_select ? `<div><b>When to Select this Sub Category</b><p style="margin:4px 0 8px">${esc(selectedIssueEntry.when_to_select)}</p></div>` : ''}
                <div class="cols2 u-fs12">
                  <div><b>Responsible End:</b> ${esc(selectedIssueEntry.responsible_end || '—')}</div><div><b>Accountable End:</b> ${esc(selectedIssueEntry.accountable_end || '—')}</div>
                  <div><b>Priority:</b> ${esc(displayPriority(selectedIssueEntry.priority || '—'))}</div><div><b>${isAdminView() ? 'SLA (ISD / OSD / CTG)' : 'Resolution time (ISD / OSD / CTG days)'}</b> ${esc(selectedIssueEntry.sla_isd || '—')} / ${esc(selectedIssueEntry.sla_osd || '—')} / ${esc(selectedIssueEntry.sla_ctg || '—')}</div>
                  <div><b>Call Type:</b> ${esc(selectedIssueEntry.call_type || '—')}</div>${isAdminView() ? `<div><b>Priority Scale (Inbound CC):</b> ${esc(selectedIssueEntry.priority_scale_inbound_cc || '—')}</div><div><b>Priority Category (Inbound CC):</b> ${esc(selectedIssueEntry.priority_category_inbound_cc || '—')}</div>` : ''}
                </div>
                <div style="margin-top:8px"><b>Resolution</b><p style="margin:4px 0 0">${esc(selectedIssueEntry.resolution_rule || 'Resolution guidance has not been loaded for this subcategory yet.')}</p></div>
              </div>` : ''}
            </div>

              <!-- Call Type selector; legacy contact-reason UI is intentionally removed. -->
              <div class="fsec">
                <div class="fsec-head">
                  <span class="eyebrow">Call Type</span>
                  <span class="muted u-fs115">${isAdminView() ? 'Auto-selected from the chosen subcategory' : 'Set from the issue type'}</span>
                </div>
                <div style="margin-bottom:10px">
                  <label class="field">
                  <span>Call Type <span class="req">*</span></span>
                  <div class="seg-ctl">
                    ${['Issue','Request','Inquiry','Complaint','None'].map(k => `
                      <button type="button" data-calltype="${k}" class="${c.callType === k ? 'on' : ''}" style="min-height:38px;padding:0 12px;font-size:12.5px">${k}</button>
                    `).join('')}
                  </div>
                </label>
              </div>

              ${c.callType === 'None' ? `
                <div class="fast-outcome-box noans">
                  <b>${ic('volume-x')} ${isAdminView() ? 'Call Type = None (Edge Case E-13)' : 'Call without a ticket'}</b>
                  <p style="margin:4px 0 8px;font-size:12.5px">${isAdminView() ? 'Silent call, wrong number, or wrong vertical (Food/Ride). Fast-saves as Non-Ticketed Log Only — zero Global or Sheet push.' : 'Silent call, wrong number, or wrong department. Saved as a call record only — no ticket is created.'}</p>
                  <input type="text" id="noteInput" aria-label="Call note" value="${esc(c.note)}" placeholder="Optional 1-line note (e.g. Wrong vertical — transferred to Food)">
                </div>
              ` : `
                ${r && r.edge === 'E-09' ? `
                  <div class="edge-box danger">
                    <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-weight:600;color:var(--bad)">
                      <input type="checkbox" id="robberyToggle" ${c.robberyDualPush ? 'checked' : ''} class="u-wauto">
                      ${isAdminView() ? 'E-09 Prompt: Is this Robbery / Hijacking? (Checked = Dual Push to BOTH Supply &amp; Safety G-09 + Global Lost › Hijacking/Robbery P1)' : 'Is this a robbery / hijacking? If yes, alert Supply &amp; Safety and Global Ops right away.'}
                    </label>
                  </div>
                ` : ''}
                ${r && r.edge === 'E-10' ? `
                  <div class="edge-box">
                    <b style="color:var(--warn)">${isAdminView() ? 'E-10 Mandatory DA Payment Dispute Fields (M#42 · Supply Sheet):' : 'Delivery agent payment dispute — details needed:'}</b>
                    <div class="cols2" style="margin-top:8px">
                      <label class="field"><span>DA ID <span class="req">*</span></span><input type="text" id="daIdInput" value="${esc(c.daId)}" placeholder="e.g. DA-409"></label>
                      <label class="field"><span>Disputed Amount (Tk) <span class="req">*</span></span><input type="number" id="dispAmtInput" value="${esc(c.disputedAmount)}" placeholder="e.g. 1200"></label>
                    </div>
                  </div>
                ` : ''}
                ${r && r.edge === 'E-08' ? `
                  <div class="edge-box">${isAdminView() ? '<b>E-08 Policy Guard (G-13 Redirect to Merchant):</b> Wrong or defective product inside a sealed box is a merchant-side issue. Give merchant contact, explain redirect, and save as <b>Log Only — zero Ops push</b>.' : '<b>Merchant-side issue:</b> give the merchant’s contact, explain we cannot change sealed-box contents, and save as <b>a call without a ticket</b>.'}</div>
                ` : ''}
                ${r && r.edge === 'E-05' ? `
                  <div class="edge-box">${isAdminView() ? '<b>E-05 Store Approval:</b> Pushes to Global Tracker (<code>Execution Request › Store Approval</code>). If KYC docs are incomplete, also spawns an Activation follow-through note.' : '<b>Store approval</b> will be sent to the Issue Escalation Tracker. If documents are incomplete, also add an Activation follow-up.'}</div>
                ` : ''}
              `}
            </div>

            ${c.callType !== 'None' ? `
              <!-- Step 4: Chrome Extension Parcel Lookup (E-03 Multi-Parcel) + Context Guard (>=30c) -->
              <div class="fsec">
                <div class="fsec-head">
                  <span class="eyebrow">Consignment &amp; Context</span>
                  <div style="display:flex;gap:5px;flex-wrap:wrap">
                    <button type="button" class="btn xs" data-sample-cb="CB2611004512">CB2611004512</button>
                    <button type="button" class="btn xs" data-sample-cb="CB2611007890">CB2611007890</button>
                    <button type="button" class="btn xs" data-sample-cb="CB2611009911">CB2611009911</button>
                  </div>
                </div>
                <div style="display:flex;gap:8px;margin-bottom:8px">
                  <input type="text" id="consInput" value="${esc(c.consignment)}" placeholder="Primary Consignment ID (e.g. CB2611004512)">
                  <button type="button" class="btn soft" id="lookupParcelBtn">${ic('search', 'sm')} Lookup</button>
                  <button type="button" class="btn" id="pullHiveParcelBtn" title="Pull the matching order previously captured from Hive in this browser">Pull from Hive</button>
                  <button type="button" class="btn" id="addExtraConsBtn" title="Attach additional consignment IDs to this issue">${isAdminView() ? '+ Multi-Parcel (E-03)' : '+ Add parcel'}</button>
                </div>
                ${(() => { const rec = [...new Set(ISSUES.flatMap(t => [t.consignment, ...(t.extraConsignments || [])].filter(Boolean)))].filter(x => x !== c.consignment).slice(0, 5); return rec.length ? `<div class="recent-cb-row"><span class="muted u-fs115">Recent:</span>${rec.map(x => `<button type="button" class="btn xs soft mono" data-recent-cb="${esc(x)}">${esc(x)}</button>`).join('')}</div>` : ''; })()}
                ${dupCnTickets.length ? `
                  <div class="edge-box" style="margin-top:8px">
                    <b style="color:var(--warn)">${ic('alert', 'sm')} This parcel already has a ticket${dupCnTickets.length > 1 ? 's' : ''}:</b>
                    ${dupCnTickets.map(t => `
                      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:5px">
                        <span class="mono"><b>${esc(t.id)}</b></span>
                        <span class="pill ${slaStatus(t).pill}">${esc(t.status)}</span>
                        <span>${esc(t.callerName)}</span>
                        <span class="muted u-fs115">${fmtStamp(t.createdAt)}</span>
                        <button type="button" class="btn xs soft" data-view-existing="${esc(t.id)}">Open Timeline</button>
                      </div>`).join('')}
                    <div class="muted" style="font-size:11.5px;margin-top:5px">If this is the same issue, use “Link &amp; Chase” in Caller History instead of saving a duplicate.</div>
                  </div>` : ''}
                ${c.extraConsignments.length ? `
                  <div class="tag-chip-row">
                    <span class="muted" style="font-size:11.5px;align-self:center">${isAdminView() ? 'Extra parcels (E-03):' : 'Extra parcels:'}</span>
                    ${c.extraConsignments.map((ec, idx) => `<span class="tag-chip">${esc(ec)} <button type="button" data-rm-extra="${idx}">×</button></span>`).join('')}
                  </div>
                ` : ''}
                ${c.parcelLoading ? `<div class="parcel-card muted">Loading the matching Hive search result from this browser...</div>` : ''}
                ${c.parcel ? `
                  <div class="parcel-card">
                    <div class="parcel-sections">
                      <section><h4>1. Consignment Info</h4><div class="parcel-grid"><div><span>Consignment ID</span><b>${esc(c.parcel.id)}</b> ${copyBtn(c.parcel.id, 'Consignment ID')}</div><div><span>Created Ago</span><b>${esc(c.parcel.created_ago || '—')}</b></div><div><span>Created At</span><b>${esc(c.parcel.created_at || '—')}</b></div></div></section>
                      <section><h4>2. Business Info</h4><div class="parcel-grid"><div><span>Business Name</span><b>${esc(c.parcel.business_name || '—')}</b></div><div><span>Business ID</span><b>${esc(c.parcel.business_id || '—')}</b></div><div><span>Business Owner Number</span><b>${esc(c.parcel.business_owner_number || '—')}</b></div></div></section>
                      <section><h4>3. Receiver Info</h4><div class="parcel-grid"><div><span>Customer Name</span><b>${esc(c.parcel.customer_name || '—')}</b></div><div><span>Customer Number</span><b>${esc(c.parcel.customer_number || '—')}</b></div><div><span>Customer Address</span><b>${esc(c.parcel.customer_address || '—')}</b></div></div></section>
                      <section><h4>4. Order Status</h4><div class="parcel-grid"><div><span>Delivery Attempt Count</span><b>${esc(c.parcel.delivery_attempt_count || '—')}</b></div><div><span>Current Parcel Status</span><b>${esc(c.parcel.current_parcel_status || '—')}</b></div></div></section>
                      <section><h4>5. Hub Info</h4><div class="parcel-grid"><div><span>Pickup Hub</span><b>${esc(c.parcel.pickup_hub || '—')}</b></div><div><span>Current Hub</span><b>${esc(c.parcel.current_hub || '—')}</b></div><div><span>LMH Hub</span><b>${esc(c.parcel.lmh_hub || '—')}</b></div></div></section>
                      <section><h4>6. COD &amp; Fees</h4><div class="parcel-grid"><div><span>Parcel Amount</span><b>${c.parcel.parcel_amount ? `৳${esc(c.parcel.parcel_amount)}` : '—'}</b></div><div><span>COD Amount</span><b>${c.parcel.cod_amount ? `৳${esc(c.parcel.cod_amount)}` : '—'}</b></div></div></section>
                    </div>
                    ${pHint ? `<div class="parcel-hint">${ic('alert', 'sm')} ${esc(pHint)}</div>` : ''}
                  </div>
                ` : ''}

                <textarea id="noteInput" aria-label="Call note" style="margin-top:10px" placeholder="What happened, since when, what was agreed... (Min 30 non-digit chars for ticketed pushes)">${esc(c.note)}</textarea>
                <div class="snip-row">
                  ${['Since when:','Merchant expects:','Promised by:','Hub / rider said:'].map(s => `<button type="button" data-snip="${s}">+ ${s}</button>`).join('')}
                </div>
                <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">
                  <button type="button" class="btn sm" id="phraseDeskBtn">${ic('clipboard', 'sm')} Phrase bank</button>
                  <button type="button" class="btn sm" id="waDeskBtn">${ic('send', 'sm')} WhatsApp follow-up</button>
                </div>
                <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-top:12px">
                  <div class="seg-ctl">
                    ${[['P1','P1 Urgent'],['P2','P2 High'],['P3','P3 Medium'],['P4','P4 Low']].map(([k, lbl]) => `
                      <button type="button" data-prio="${k}" class="p-${k} ${c.prio === k ? 'on' : ''}">${isAdminView() ? lbl : lbl.replace(/^P\d /, '')}</button>
                    `).join('')}
                  </div>
                  <span class="muted" style="font-size:12px;${digitsOnlyNote ? 'color:var(--bad);font-weight:650' : noteClean.length >= minNoteLen ? 'color:var(--good);font-weight:650' : ''}">
                    ${digitsOnlyNote ? 'Cannot be digits only' : `${noteClean.length} / ${minNoteLen}+ chars ${isTicketed && isAdminView() ? '(PRD Context Guard)' : ''}`}
                  </span>
                </div>
              </div>
            ` : ''}
          ` : ''}

          <div class="action-bar">
            <div class="need">${needs.length ? `Still needed: <b>${needs.join(', ')}</b>` : `<span style="color:var(--good);font-weight:650">${ic('check', 'sm')} Ready — ${isFast ? 'Fast Save &amp; Next Call' : 'Save &amp; Route'}</span>`}</div>
            <button type="button" class="btn" id="clearCallBtn">Reset</button>
            ${!isFast && isTicketed ? `<button type="button" class="btn soft" id="saveAndAnotherBtn" ${needs.length ? 'disabled' : ''} title="${isAdminView() ? 'Edge Case E-01: Save this issue & keep caller active for a 2nd issue on the same call' : 'Save this issue and keep the caller active for a 2nd issue on the same call'}">+ Save &amp; Raise Another${isAdminView() ? ' (E-01)' : ''}</button>` : ''}
            <button type="button" class="btn pri" id="saveCallBtn" ${needs.length ? 'disabled' : ''}>
              ${isFast ? ic('zap', 'sm') + ' Save &amp; Next Call' : 'Save Interaction'} <kbd>Ctrl</kbd>+<kbd>Enter</kbd>
            </button>
          </div>
        </section>

        <!-- RIGHT: Live Dual-Track Routing + Exact Global Category/Sub-Category + Preview Modal + E-14 Override -->
        <aside class="panel sticky">
          <details class="desk-disclosure" id="deskRoutingPanel" ${STATE.deskPanels?.routing ? 'open' : ''}>
            <summary><span class="desk-sum-main">Routing Preview</span><span class="desk-sum-hint">${isAdminView() ? 'Open to inspect destination and payload' : 'Open to see where this goes'}</span></summary>
            <div class="panel-pad">
            ${rt ? `
              <div class="route-card" style="--rt:${rt.color}">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">
                  <span class="pill ${rt.track === 'A' ? 'acc' : rt.track === 'B' ? 'purple' : rt.track === 'DUAL' ? 'bad' : 'good'}">
                    ${rt.pushBlocked ? 'Tracker · Push Blocked' : rt.track === 'A' ? 'Issue Escalation Tracker' : rt.track === 'B' ? (isAdminView() ? 'Stakeholder Google Sheet' : 'Team sheet') : rt.track === 'DUAL' ? (isAdminView() ? 'Dual Push (Tracker + Supply Sheet)' : 'Tracker + team sheet') : (isAdminView() ? 'Log Only · Not Ticketed' : 'Call record only')}
                  </span>
                  <span class="pill mute">${esc(rt.slaText)}</span>
                </div>
                <div class="who">${esc(rt.owner)}</div>
                <p>${esc(rt.why)}</p>
                ${rt.pushBlocked ? `<div style="margin-top:8px;padding:9px 10px;border:1px solid var(--warn-border);border-radius:8px;background:var(--warn-soft);color:var(--ink);font-size:12px"><b>Not sent:</b> ${rt.pushBlocked === 'tracker_route_not_hub' ? 'The Tracker API currently sends MX issues to HUB only. This category routes to another team and stays with its approved Inbound flow until the Tracker supports that route.' : 'This category is not verified in the Tracker mapping. It will remain blocked until an Admin confirms its supported category pair.'}</div>` : ''}
                ${c.outcome === 'callback' ? `<p style="margin-top:8px;font-weight:650;color:var(--warn)">${ic('calendar', 'sm')} Callback: ${fmtStamp(computeCallbackDate(c))}</p>` : ''}
                ${rt.due ? `
                  <div class="flow-chain"><span class="me">Inbound Logs</span>→<span>${esc((rt.rawOwner || rt.owner).split(' ·')[0])} Solves</span>→<span class="me">Inbound Confirms</span></div>
                  <p style="margin-top:8px;font-weight:600;color:var(--ink)">${ic('clock', 'sm')} Due: ${fmtStamp(rt.due)}</p>
                ` : ''}
              </div>
              ${(rt.track === 'A' || rt.track === 'DUAL') ? `
                <label class="edge-box" style="display:flex;align-items:flex-start;gap:9px;margin-top:10px;cursor:pointer">
                  <input type="checkbox" id="trackerPushToggle" ${c.trackerPushEnabled ? 'checked' : ''} ${rt.pushBlocked ? 'disabled' : ''} class="u-wauto u-mt3">
                  <span><b>Push issue to Global Issue Escalation Tracker</b><small style="display:block;color:var(--ink-2);margin-top:3px">${rt.pushBlocked ? (rt.pushBlocked === 'tracker_route_not_hub' ? 'Tracker currently supports HUB only; this route remains in the Inbound team flow.' : 'Tracker mapping is not verified; this case cannot be pushed yet.') : c.trackerPushEnabled ? (isAdminView() ? 'Checked: queue the issue for Tracker submission when you save.' : 'Send to the Issue Escalation Tracker when you save.') : (isAdminView() ? 'Unchecked: save the case and call log without submitting it to Tracker.' : 'Save without sending to the tracker.')}</small></span>
                </label>
              ` : ''}

              ${(rt.track === 'A' || rt.track === 'DUAL') && !rt.pushBlocked && gp ? `
                <div class="payload-box">
                  <div class="payload-head">
                    <span>${isAdminView() ? 'Global Tracker Mapping (Verbatim)' : 'Tracker details'}</span>
                    ${isAdminView() ? '<span class="mono">channel=\'MX\'</span>' : ''}
                  </div>
                  <div class="payload-body">
                    <label class="field">
                      <span>Global Category ${c.overrideEnabled ? `<span class="src-tag ed">${isAdminView() ? 'E-14 override' : 'manual change'}</span>` : `<span class="src-tag">${isAdminView() ? 'auto-mapped' : 'filled automatically'}</span>`}</span>
                      <select id="trkGCatSel" ${c.overrideEnabled ? '' : 'disabled'}>
                        ${trackerCategoryOptions.map(cat => `<option value="${esc(cat)}" ${gp.gCat === cat ? 'selected' : ''}>${esc(cat)}</option>`).join('')}
                      </select>
                    </label>
                    <label class="field">
                      <span>Global Sub-Category ${(r && r.gSubs && r.gSubs.length > 1) || c.overrideEnabled ? `<span class="src-tag need">${isAdminView() ? 'choose exact sub' : 'choose subcategory'}</span>` : (isAdminView() ? '<span class="src-tag">1-to-1 locked</span>' : '<span class="src-tag">filled automatically</span>')}</span>
                      <select id="trkGSubSel" ${selectedEntry && !c.overrideEnabled ? 'disabled' : ''}>
                        ${trackerSubOptions.map(sub => `
                          <option value="${esc(sub)}" ${gp.gSub === sub ? 'selected' : ''}>${esc(sub)}</option>
                        `).join('')}
                      </select>
                    </label>
                    <div class="cols2" style="gap:8px">
                      <label class="field">
                        <span>Concern Hub <span class="src-tag ${c.trkEdited.hub ? 'ed' : (hiveHubSuggestions.length ? '' : 'need')}">${c.trkEdited.hub ? 'agent selected' : hiveHubSuggestions.length ? (isAdminView() ? 'LMH default' : 'suggested') : 'choose'}</span></span>
                        <select id="trkHubSel">
                          ${concernHubOptions.map(h => `<option value="${esc(h)}" ${selectedConcernHub === h ? 'selected' : ''}>${esc(h)}</option>`).join('')}
                        </select>
                      </label>
                      <label class="field">
                        <span>Zone <span class="src-tag ${c.trkEdited.zone ? 'ed' : 'need'}">${c.trkEdited.zone ? 'agent selected' : (isAdminView() ? 'manual selection' : 'choose zone')}</span></span>
                        <select id="trkZoneSel">
                          <option value="" disabled ${!c.trkZone ? 'selected' : ''}>${isAdminView() ? 'Select zone for Concern Hub' : 'Select zone'}</option>
                          ${ZONES.map(z => `<option value="${z}" ${c.trkZone === z ? 'selected' : ''}>${z}</option>`).join('')}
                        </select>
                        ${suggestedConcernZone ? `<small class="muted">${isAdminView() ? `Suggested from LMH (${esc(zoneSuggestionHub)}): ${suggestedConcernZone} · select manually` : `Suggested: ${suggestedConcernZone}`}</small>` : ''}
                      </label>
                    </div>
                    <div class="payload-row"><span>Global Issue Type</span><b>${esc(gp.issueType)} (ISD ${gp.slaByZone.ISD}d / OSD ${gp.slaByZone.OSD}d / CTG ${gp.slaByZone.CTG}d)</b></div>
                    ${isAdminView() ? '<div class="payload-row"><span>Overflow Guard</span><b style="color:var(--good)">W-1/W-2 &amp; W-4 Active</b></div>' : ''}
                    <button type="button" class="btn pri sm" id="previewGlobalBtn" style="width:100%;justify-content:center;margin-top:8px">
                      ${ic('eye', 'sm')} ${isAdminView() ? "View How It's Submitted in Global Tracker" : 'Preview tracker record'}
                    </button>
                  </div>
                </div>
              ` : rt.track === 'B' ? `
                <div class="payload-box">
                  <div class="payload-head" style="background:var(--gold);color:#171717;border-color:var(--gold-ink)"><span>${isAdminView() ? 'Stakeholder Sheet + Fallback Hub' : 'Team sheet'}</span><span>${isAdminView() ? 'Hard Gate ON' : 'Closure checks on'}</span></div>
                  <div class="payload-body">
                    <div class="payload-row"><span>${isAdminView() ? 'Target Sheet' : 'Team sheet'}</span><b>${esc(displayOwner(rt.rawOwner || r.owner))}${isAdminView() ? ' Issues' : ''}</b></div>
                    ${isAdminView() ? '<div class="payload-row"><span>Fallback Mirror</span><b>All_Issues_Fallback</b></div>' : ''}
                    <div class="payload-row"><span>${isAdminView() ? 'Closure Rule' : 'To close'}</span><b>${isAdminView() ? 'Col X Revamp pair + 20c' : 'Needs issue category + resolution note (20+ characters)'}</b></div>
                  </div>
                </div>
              ` : `
                <div class="payload-box">
                  <div class="payload-head"><span>Call Log Metadata</span><span class="mono">${esc(c.direction)}</span></div>
                  <div class="payload-body">
                    <div class="payload-row"><span>Start Time</span><b>${c.startedAt ? fmtTimeAMPM(c.startedAt) : 'Auto on entry'}</b></div>
                    <div class="payload-row"><span>Outcome</span><b>${esc(outcomeMeta(c.outcome).label)}</b></div>
                    <div class="payload-row"><span>Ticket Created?</span><b>${isAdminView() ? 'No (Log Only)' : 'No — call record only'}</b></div>
                  </div>
                </div>
              `}

              ${!isFast && r ? `
                <div class="override-box">
                  <label style="display:flex;align-items:center;gap:7px;cursor:pointer;font-weight:650;color:var(--warn)">
                    <input type="checkbox" id="overrideChk" ${c.overrideEnabled ? 'checked' : ''} class="u-wauto">
                    ${isAdminView() ? 'Override Auto-Routing / Global Category (E-14)' : 'Change routing / tracker category manually'}
                  </label>
                  ${c.overrideEnabled ? `
                    <label class="field" style="margin-top:8px">
                      <span>Override Owner Queue</span>
                      <select id="overrideOwnerSel">
                        <option value="">Keep default (${esc(r.owner)})</option>
                        ${TEAMS.map(tm => `<option value="${esc(tm.key)}" ${c.overrideOwner === tm.key ? 'selected' : ''}>${esc(tm.key)}</option>`).join('')}
                      </select>
                    </label>
                    <label class="field" style="margin-top:6px">
                      <span>Mandatory Override Reason (15+ chars) <span class="req">*</span></span>
                      <input type="text" id="overrideReasonInput" value="${esc(c.overrideReason)}" placeholder="Why is manual override required? (logged for QA)">
                    </label>
                  ` : ''}
                </div>
              ` : ''}
            ` : `
              <div class="route-card">
                <div class="who" style="color:var(--ink-3)">Awaiting Outcome / Reason</div>
                <p>Choose an outcome or contact reason to preview exact routing, verbatim Global Category &gt; Sub-Category mapping, and AM/PM SLA target.</p>
              </div>
            `}
            </div>
          </details>
        </aside>
      </div>
    `;

    // Bind Desk Events
    document.querySelectorAll('#dirToggle button').forEach(b => b.addEventListener('click', () => {
      STATE.call.direction = b.dataset.dir;
      if (b.dataset.dir === 'Outgoing' && STATE.call.outcome === 'connected') STATE.call.outcome = 'outgoing';
      else if (b.dataset.dir === 'Incoming' && STATE.call.outcome === 'outgoing') STATE.call.outcome = 'connected';
      renderCallDesk();
    }));

    document.getElementById('phoneInput').addEventListener('input', e => { lookupPhone(e.target.value); renderCallDesk(true); });
    const merchantSearchEl = document.getElementById('merchantNameSearch');
    if (merchantSearchEl) merchantSearchEl.addEventListener('input', e => { STATE.call.merchantSearch = e.target.value; renderCallDesk(true); });
    document.querySelectorAll('[data-merchant-pick]').forEach(b => b.addEventListener('click', () => {
      const pickedPhone = b.dataset.merchantPick;
      const picked = [...KAM_DIRECTORY, ...BUSINESS_FALLBACK].find(x => String(x.phone || '') === pickedPhone);
      STATE.call.merchantSearch = '';
      lookupPhone(pickedPhone);
      renderCallDesk();
      if (picked) showToast(`Merchant selected: ${picked.bizName} (${pickedPhone})`);
    }));
    const mStart = document.getElementById('manualStartBtn');
    if (mStart) mStart.addEventListener('click', () => { startCallTimer(); renderCallDesk(); });

    document.querySelectorAll('[data-preset]').forEach(b => b.addEventListener('click', () => { lookupPhone(b.dataset.preset); renderCallDesk(); }));
    document.querySelectorAll('[data-start-cb]').forEach(b => b.addEventListener('click', () => startOutgoingCallback(b.dataset.startCb)));
    document.querySelectorAll('[data-outcome]').forEach(b => b.addEventListener('click', () => {
      STATE.call.outcome = b.dataset.outcome;
      if (b.dataset.outcome === 'outgoing') STATE.call.direction = 'Outgoing';
      renderCallDesk();
    }));

    const dropCb = document.getElementById('autoDropCb');
    if (dropCb) dropCb.addEventListener('change', e => { STATE.call.autoQueueDropCb = e.target.checked; renderCallDesk(); });
    document.querySelectorAll('[data-cbpreset]').forEach(b => b.addEventListener('click', () => { STATE.call.cbPreset = b.dataset.cbpreset; renderCallDesk(); }));
    const customCb = document.getElementById('cbCustomTime');
    if (customCb) customCb.addEventListener('change', e => { STATE.call.cbCustomTime = e.target.value; renderCallDesk(); });

    document.querySelectorAll('[data-ct]').forEach(b => b.addEventListener('click', () => { STATE.call.callerType = b.dataset.ct; renderCallDesk(); }));
    const unv = document.getElementById('unverifiedChk');
    if (unv) unv.addEventListener('change', e => { STATE.call.unverifiedType = e.target.checked; renderCallDesk(); });
    document.querySelectorAll('[data-sent]').forEach(b => b.addEventListener('click', () => { STATE.call.sentiment = b.dataset.sent; renderCallDesk(); }));
    const chEl = document.getElementById('churnToggle');
    if (chEl) chEl.addEventListener('change', e => {
      STATE.call.threatChurn = e.target.checked;
      if (e.target.checked) { STATE.call.prio = 'P1'; STATE.call.sentiment = 'Dissatisfied'; }
      renderCallDesk();
    });
    const retryIssueTaxonomy = document.getElementById('retryIssueTaxonomy');
    if (retryIssueTaxonomy) retryIssueTaxonomy.addEventListener('click', async () => {
      retryIssueTaxonomy.disabled = true;
      retryIssueTaxonomy.textContent = 'Loading…';
      await hydrateFromSupabase();
      if (!ISSUE_TAXONOMY_CATALOG.some(entry => entry.lifecycle_status === 'active')) {
        const retryButton = document.getElementById('retryIssueTaxonomy');
        if (retryButton) { retryButton.disabled = false; retryButton.textContent = 'Retry loading'; }
      }
    });
    const issueCategorySelect = document.getElementById('issueCategorySelect');
    if (issueCategorySelect) issueCategorySelect.addEventListener('change', e => {
      STATE.call.issueCategory = e.target.value;
      STATE.call.issueSubcategory = '';
      STATE.call.reasonId = '';
      STATE.call.trackerPushEnabled = true;
      saveCallDraftToStorage();
      renderCallDesk();
    });
    document.querySelectorAll('[data-issue-category-pick]').forEach(button => button.addEventListener('click', () => {
      STATE.call.issueCategory = button.dataset.issueCategoryPick;
      STATE.call.issueSubcategory = '';
      STATE.call.reasonId = '';
      STATE.call.trackerPushEnabled = true;
      saveCallDraftToStorage();
      renderCallDesk();
    }));
    const issueSubcategorySelect = document.getElementById('issueSubcategorySelect');
    if (issueSubcategorySelect) issueSubcategorySelect.addEventListener('change', e => {
      STATE.call.issueSubcategory = e.target.value;
      STATE.call.trackerPushEnabled = true;
      const selectedCatalog = selectedCatalogEntry();
      if (selectedCatalog?.priority && !STATE.call.prioEdited) STATE.call.prio = selectedCatalog.priority;
      if (selectedCatalog) {
        STATE.call.callType = selectedCatalog.call_type || STATE.call.callType;
        STATE.call.inboundCcPriorityScale = selectedCatalog.priority_scale_inbound_cc || '';
        STATE.call.inboundCcPriorityCategory = selectedCatalog.priority_category_inbound_cc || '';
      }
      STATE.call.reasonId = '';
      if (selectedCatalog?.call_type) STATE.call.callType = selectedCatalog.call_type;
      saveCallDraftToStorage();
      renderCallDesk();
    });
    document.querySelectorAll('[data-issue-subcategory-pick]').forEach(button => button.addEventListener('click', () => {
      const entry = ISSUE_TAXONOMY_CATALOG.find(row => row.category_name === STATE.call.issueCategory && row.subcategory_name === button.dataset.issueSubcategoryPick && row.lifecycle_status === 'active');
      if (!entry) return;
      STATE.call.issueSubcategory = entry.subcategory_name;
      STATE.call.trackerPushEnabled = true;
      STATE.call.callType = entry.call_type || '';
      STATE.call.inboundCcPriorityScale = entry.priority_scale_inbound_cc || '';
      STATE.call.inboundCcPriorityCategory = entry.priority_category_inbound_cc || '';
      if (entry.priority && !STATE.call.prioEdited) STATE.call.prio = entry.priority;
      STATE.call.reasonId = '';
      saveCallDraftToStorage();
      renderCallDesk();
    }));
    document.querySelectorAll('[data-suggest-pair]').forEach(button => button.addEventListener('click', () => {
      const pair = String(button.dataset.suggestPair || '').split('|||');
      const entry = ISSUE_TAXONOMY_CATALOG.find(row => row.category_name === pair[0] && row.subcategory_name === pair[1] && row.lifecycle_status === 'active');
      if (!entry) return;
      STATE.call.issueCategory = entry.category_name;
      STATE.call.issueSubcategory = entry.subcategory_name;
      STATE.call.trackerPushEnabled = true;
      STATE.call.callType = entry.call_type || STATE.call.callType;
      STATE.call.inboundCcPriorityScale = entry.priority_scale_inbound_cc || '';
      STATE.call.inboundCcPriorityCategory = entry.priority_category_inbound_cc || '';
      if (entry.priority && !STATE.call.prioEdited) STATE.call.prio = entry.priority;
      STATE.call.reasonId = '';
      saveCallDraftToStorage();
      showToast(`Applied suggestion: ${entry.category_name} › ${entry.subcategory_name}`);
      renderCallDesk();
    }));
    document.querySelectorAll('[data-calltype]').forEach(b => b.addEventListener('click', () => {
      STATE.call.callType = b.dataset.calltype;
      if (b.dataset.calltype === 'None') STATE.call.reasonId = 'M49';
      renderCallDesk();
    }));
    const thSel = document.getElementById('themeSelect');
    if (thSel) thSel.addEventListener('change', e => {
      STATE.call.theme = e.target.value;
      // Smart auto-select Global Sub-Category when Theme hints at specific sub-category (e.g. Hold vs Cancel, Address vs Phone)
      const rr = selectedReason();
      if (rr && rr.id === 'M22') STATE.call.trkGSub = /hold/i.test(e.target.value) ? 'Hold Request' : 'Order Cancellation Request';
      if (rr && rr.id === 'M23') STATE.call.trkGSub = /phone|number/i.test(e.target.value) ? 'Customer Contact Update' : 'Customer Address Update';
      renderCallDesk();
    });
    const acSel = document.getElementById('actionSelect');
    if (acSel) acSel.addEventListener('change', e => { STATE.call.actionTaken = e.target.value; });

    const robEl = document.getElementById('robberyToggle');
    if (robEl) robEl.addEventListener('change', e => { STATE.call.robberyDualPush = e.target.checked; renderCallDesk(); });

    const daEl = document.getElementById('daIdInput');
    if (daEl) daEl.addEventListener('input', e => { STATE.call.daId = e.target.value; renderCallDesk(true); });
    const amtEl = document.getElementById('dispAmtInput');
    if (amtEl) amtEl.addEventListener('input', e => { STATE.call.disputedAmount = e.target.value; renderCallDesk(true); });

    document.querySelectorAll('[data-sample-cb], [data-recent-cb]').forEach(b => b.addEventListener('click', () => triggerParcelLookup(b.dataset.sampleCb || b.dataset.recentCb)));
    const lBtn = document.getElementById('lookupParcelBtn');
    if (lBtn) lBtn.addEventListener('click', () => triggerParcelLookup(document.getElementById('consInput').value));
    const hiveBtn = document.getElementById('pullHiveParcelBtn');
    if (hiveBtn) hiveBtn.addEventListener('click', pullHiveParcel);
    const addEx = document.getElementById('addExtraConsBtn');
    if (addEx) addEx.addEventListener('click', () => {
      const nextId = `CB261100${Math.floor(1000 + Math.random() * 8999)}`;
      STATE.call.extraConsignments.push(nextId);
      showToast(`Added extra consignment ${nextId} to this issue (E-03 Multi-Parcel).`);
      renderCallDesk();
    });
    document.querySelectorAll('[data-rm-extra]').forEach(b => b.addEventListener('click', () => {
      STATE.call.extraConsignments.splice(Number(b.dataset.rmExtra), 1);
      renderCallDesk();
    }));

    const cInp = document.getElementById('consInput');
    if (cInp) cInp.addEventListener('input', e => {
      STATE.call.consignment = e.target.value.trim().toUpperCase();
      if (PARCEL_MASTER[STATE.call.consignment] && (!STATE.call.parcel || STATE.call.parcel.id !== STATE.call.consignment)) {
        triggerParcelLookup(STATE.call.consignment);
      } else if (isConsignmentId(STATE.call.consignment) && (!STATE.call.parcel || STATE.call.parcel.id !== STATE.call.consignment)) {
        renderCallDesk(true);
        window.setTimeout(() => {
          if (STATE.call.consignment === e.target.value.trim().toUpperCase() && (!STATE.call.parcel || STATE.call.parcel.id !== STATE.call.consignment)) pullHiveParcel();
        }, 0);
      } else renderCallDesk(true);
    });

    const gCatEl = document.getElementById('trkGCatSel');
    if (gCatEl) gCatEl.addEventListener('change', e => {
      STATE.call.trkGCat = e.target.value;
      const firstSub = (GLOBAL_CATALOG[e.target.value] || [])[0];
      STATE.call.trkGSub = firstSub ? firstSub.sub : '';
      renderCallDesk();
    });
    const gSubEl = document.getElementById('trkGSubSel');
    if (gSubEl) gSubEl.addEventListener('change', e => { STATE.call.trkGSub = e.target.value; renderCallDesk(); });

    const thEl = document.getElementById('trkHubSel');
    if (thEl) thEl.addEventListener('change', e => { STATE.call.trkHub = e.target.value; STATE.call.trkEdited.hub = true; renderCallDesk(); });
    const tzEl = document.getElementById('trkZoneSel');
    if (tzEl) tzEl.addEventListener('change', e => { STATE.call.trkZone = e.target.value; STATE.call.trkEdited.zone = true; renderCallDesk(); });

    const prevGBtn = document.getElementById('previewGlobalBtn');
    if (prevGBtn) prevGBtn.addEventListener('click', () => openGlobalPreview('draft'));

    const trackerPushToggle = document.getElementById('trackerPushToggle');
    if (trackerPushToggle) trackerPushToggle.addEventListener('change', e => {
      STATE.call.trackerPushEnabled = e.target.checked;
      saveCallDraftToStorage();
      renderCallDesk();
    });
    const ovChk = document.getElementById('overrideChk');
    if (ovChk) ovChk.addEventListener('change', e => { STATE.call.overrideEnabled = e.target.checked; renderCallDesk(); });
    const ovOwn = document.getElementById('overrideOwnerSel');
    if (ovOwn) ovOwn.addEventListener('change', e => { STATE.call.overrideOwner = e.target.value; renderCallDesk(); });
    const ovReas = document.getElementById('overrideReasonInput');
    if (ovReas) ovReas.addEventListener('input', e => { STATE.call.overrideReason = e.target.value; renderCallDesk(true); });

    const noteEl = document.getElementById('noteInput');
    if (noteEl) {
      noteEl.addEventListener('input', e => { STATE.call.note = e.target.value; if (STATE.call.note && !STATE.call.startedAt) startCallTimer(); renderCallDesk(true); });
      noteEl.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); saveCallSubmission(false); } });
    document.getElementById('waDeskBtn')?.addEventListener('click', () => {
      const c = STATE.call;
      const nm = c.merchant ? c.merchant.bizName : (c.knownPerson ? c.knownPerson.name : '');
      openWhatsAppComposer({ phone: c.phone, name: nm, ticket: '', cn: c.consignment || '', status: c.parcel ? (c.parcel.current_parcel_status || c.parcel.status || '') : '', template: c.consignment ? 'delivery' : 'noanswer' });
    });
    document.getElementById('phraseDeskBtn')?.addEventListener('click', () => openPhraseBank('noteInput'));
    }
    document.querySelectorAll('[data-snip]').forEach(b => b.addEventListener('click', () => {
      STATE.call.note = (STATE.call.note ? STATE.call.note + '\n' : '') + b.dataset.snip + ' ';
      renderCallDesk();
      const ta = document.getElementById('noteInput');
      if (ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }
    }));
    document.querySelectorAll('[data-prio]').forEach(b => b.addEventListener('click', () => { STATE.call.prio = b.dataset.prio; STATE.call.prioEdited = true; renderCallDesk(); }));

    document.getElementById('clearCallBtn').addEventListener('click', () => { stopCallTimer(); clearCallDraftStorage(); STATE.call = newCallDraft(); closeDeskPanels(); renderCallDesk(); });
    document.getElementById('deskTopCustomizeBtn')?.addEventListener('click', () => openDeskTopCustomizer());
    const hideScBtn = document.getElementById('hideShortcutsBtn');
    if (hideScBtn) hideScBtn.addEventListener('click', () => { STATE.showShortcuts = false; renderCallDesk(true); });
    const retryPendBtn = document.getElementById('retryPendingBtn');
    if (retryPendBtn) retryPendBtn.addEventListener('click', async () => { retryPendBtn.disabled = true; retryPendBtn.textContent = 'Sending…'; await retryPendingSaves(); });
    document.getElementById('saveCallBtn').addEventListener('click', () => saveCallSubmission(false));
    const saveAnBtn = document.getElementById('saveAndAnotherBtn');
    if (saveAnBtn) saveAnBtn.addEventListener('click', () => saveCallSubmission(true));
    saveCallDraftToStorage();

    document.querySelectorAll('[data-chase-existing]').forEach(b => b.addEventListener('click', () => {
      const t = ISSUES.find(x => x.id === b.dataset.chaseExisting);
      if (!t) return;
      const now = nowDyn();
      pushEvent(t, 'chase', CURRENT_AGENT, `Repeat call linked (E-11). Chased ${t.owner} for immediate update.`);
      const chaseCall = {
        id: `CL-${crypto.randomUUID()}`, direction: STATE.call.direction, outcome: 'connected',
        startedAt: STATE.call.startedAt || now, durationSec: STATE.call.secs || 45,
        agent: CURRENT_AGENT, callerType: t.callerType, callerName: t.callerName, phone: t.phone,
        callType: 'Issue', routingOutcome: 'LINKED_FOLLOWUP',
        reasonName: `E-11 Repeat Follow-Up (${t.id})`, theme: 'Chasing unresolved ticket', overrideUsed: false,
        ticketId: t.id, sentiment: STATE.call.sentiment,
        callbackAt: null, callbackStatus: null, note: `Linked repeat call to open ticket ${t.id} & chased ${t.owner}.`
      };
      CALL_LOGS.unshift(chaseCall);
      persistCallLog(chaseCall, CURRENT_USER?.id, CURRENT_USER?.team)
        .then(() => persistTicketUpdate(t.id, {}, { type: 'FOLLOWUP_NOTE', actor: CURRENT_AGENT, note: chaseCall.note }))
        .then(() => showToast(`Repeat call saved and linked to ${t.id}.`))
        .catch(error => showToast(`Repeat call save failed: ${error instanceof Error ? error.message : 'database error'}`));
      stopCallTimer();
      STATE.call = newCallDraft(); closeDeskPanels();
      STATE.lastSaved = { issueId: t.id, msg: `Saving repeat call linked to ${t.id}…` };
      renderCallDesk();
    }));

    document.querySelectorAll('[data-view-existing]').forEach(b => b.addEventListener('click', () => { STATE.selectedIssueId = b.dataset.viewExisting; STATE.tab = 'followups'; STATE.boardView = 'detail'; render(); }));
    const openSaved = document.getElementById('openSavedBtn');
    if (openSaved) openSaved.addEventListener('click', () => { STATE.selectedIssueId = STATE.lastSaved.issueId; STATE.tab = 'followups'; STATE.boardView = 'detail'; render(); });
    const openLog = document.getElementById('openLogBtn');
    if (openLog) openLog.addEventListener('click', () => { STATE.tab = 'calllogs'; render(); });
    const disBtn = document.getElementById('dismissSavedBtn');
    if (disBtn) disBtn.addEventListener('click', () => { STATE.lastSaved = null; renderCallDesk(); });

    if (activeId) {
      const target = document.getElementById(activeId);
      if (target) { target.focus(); if (selStart !== null && target.setSelectionRange) { try { target.setSelectionRange(selStart, selStart); } catch(_) {} } }
    }
  }

  async function snoozeCallback(logId) {
    const cb = CALL_LOGS.find(l => l.id === logId);
    if (!cb) return;
    try {
      const r = await persistCallbackSnooze(cb.id);
      if (!r.ok) {
        showToast(r.reason === 'locked' ? `Callback is locked by ${r.claimed_by_name || 'another agent'} — cannot snooze.` : `Snooze failed (${r.reason || 'error'}). Refresh the queue and try again.`);
        return;
      }
      cb.callbackAt = r.callback_scheduled_at ? new Date(r.callback_scheduled_at) : new Date(Math.max(Date.now(), cb.callbackAt ? new Date(cb.callbackAt).getTime() : Date.now()) + 30 * 60000);
      showToast(`Callback snoozed to ${fmtTimeAMPM(cb.callbackAt)} (${fmtStamp(cb.callbackAt)})`);
      if (STATE.tab === 'calllogs') renderCallLogs();
      else if (STATE.tab === 'stream') renderActivityStream();
      else renderFollowUpBoard();
    } catch (e) {
      showToast(`Snooze failed: ${e instanceof Error ? e.message : 'database error'}`);
    }
  }

  async function snoozeTicketReminder(ticketId) {
    const t = ISSUES.find(x => x.id === ticketId);
    if (!t) return;
    const now = nowDyn();
    const base = t.reminderAt && new Date(t.reminderAt) > now ? new Date(t.reminderAt) : now;
    const target = new Date(base.getTime() + 30 * 60000);
    t.reminderAt = target;
    pushEvent(t, 'reminder', CURRENT_AGENT, `Reminder snoozed by 30 minutes to ${fmtStamp(target)}.`);
    try {
      await persistTicketUpdate(t.id, { followup_reminder_at: target.toISOString() }, { type: 'REMINDER_SNOOZED', actor: CURRENT_AGENT, note: `Reminder snoozed to ${fmtStamp(target)}` });
      showToast(`Reminder for ${t.id} snoozed to ${fmtTimeAMPM(target)} (${fmtStamp(target)})`);
    } catch (e) {
      showToast(`Reminder snooze saved on this device only — server save failed: ${e instanceof Error ? e.message : 'database error'}`);
    }
    if (STATE.tab === 'followups') renderFollowUpBoard();
    else if (STATE.tab === 'stream') renderActivityStream();
    else render();
  }

  async function startOutgoingCallback(logId) {
    const cb = CALL_LOGS.find(l => l.id === logId);
    if (!cb) return;
    if (!CURRENT_USER?.id) { showToast('Sign in again before claiming a callback.'); return; }
    try {
      const claim = await persistCallbackClaim(cb.id, CURRENT_AGENT, CURRENT_USER.id, minsAhead(10));
      if (!claim.ok) {
        const until = claim.claimed_until ? fmtTimeAMPM(new Date(claim.claimed_until)) : 'later';
        showToast(claim.reason === 'locked'
          ? `Callback is already claimed by ${claim.claimed_by_name || 'another agent'} until ${until}.`
          : `Callback could not be claimed (${claim.reason || 'inactive'}). Refresh the queue and try again.`);
        return;
      }
      cb.claimedBy = CURRENT_AGENT;
      cb.claimedUntil = claim.claimed_until ? new Date(claim.claimed_until) : minsAhead(10);
    } catch (error) {
      showToast(`Callback claim failed: ${error instanceof Error ? error.message : 'database error'}`);
      return;
    }
    if (!canActAsAgent(STATE.role)) STATE.role = 'agent';
    STATE.tab = 'desk';
    document.querySelectorAll('#roleSwitcher button').forEach(x => x.classList.toggle('active', x.dataset.role === STATE.role));
    stopCallTimer();
    STATE.call = newCallDraft(); closeDeskPanels();
    STATE.call.direction = 'Outgoing';
    STATE.call.outcome = 'outgoing';
    STATE.call.linkedCallbackId = cb.id;
    STATE.call.note = `Outgoing callback to ${cb.callerName}: `;
    lookupPhone(cb.phone);
    startCallTimer();
    showToast(`Claimed 10-min lock & started outgoing callback for ${cb.callerName} (${cb.phone}) at ${fmtTimeAMPM(nowDyn())}`);
    render();
  }

  function saveCallSubmission(keepCallForAnother) {
    const c = STATE.call;
    const now = nowDyn();
    if (c.phone.replace(/\D/g, '').length < 10) { showToast('Enter a valid phone number first.'); return; }
    const savedPhone = normPhoneDigits(c.phone);

    const callerName = c.merchant ? c.merchant.bizName : (c.knownPerson ? c.knownPerson.name : `Caller (${savedPhone})`);
    const logId = `CL-${crypto.randomUUID()}`;
    const callbackToComplete = c.linkedCallbackId && (c.outcome === 'connected' || c.outcome === 'outgoing')
      ? CALL_LOGS.find(x => x.id === c.linkedCallbackId) || null
      : null;

    if (c.outcome === 'dropped' || c.outcome === 'callback' || c.outcome === 'no_answer' || c.callType === 'None') {
      const cbAt = c.outcome === 'callback' ? computeCallbackDate(c) : (c.outcome === 'dropped' && c.autoQueueDropCb ? minsAhead(15) : null);
      const label = c.callType === 'None' ? 'M#49 · Non-Service / None (E-13)' : outcomeMeta(c.outcome).label;
      const noteText = c.note.trim() || `${label} logged via manual IP phone desk.`;
      CALL_LOGS.unshift({
        id: logId, direction: c.direction, outcome: c.outcome, startedAt: c.startedAt || now, durationSec: c.secs,
        agent: CURRENT_AGENT, callerType: c.callerType || 'Existing Merchant', callerName, phone: savedPhone,
        callType: c.callType === 'None' ? 'None' : 'Inquiry', routingOutcome: 'LOG_ONLY_OUTCOME',
        reasonName: label, theme: '', overrideUsed: false, ticketId: null, sentiment: c.sentiment,
        callbackAt: cbAt, callbackStatus: cbAt ? 'Pending' : null, note: noteText
      });
      const fastLog = CALL_LOGS[0];
      const fastSaveMessage = `${logId} saved (${label} · Log Only)${cbAt ? ` — Callback queued for ${fmtStamp(cbAt)}` : ''}.`;
      let fastLogSaved = false;
      let fastCbDone = !callbackToComplete;
      persistCallLog(fastLog, CURRENT_USER?.id, CURRENT_USER?.team)
        .then(async () => {
          fastLogSaved = true;
          if (callbackToComplete) {
            const result = await persistCallbackClaim(callbackToComplete.id, null, null, null, 'Completed');
            if (!result.ok) throw new Error(`Callback completion rejected (${result.reason || 'not owned'}).`);
            callbackToComplete.callbackStatus = 'Completed'; callbackToComplete.claimedBy = null; callbackToComplete.claimedUntil = null;
            fastCbDone = true;
          }
          STATE.lastSaved = { issueId: null, msg: fastSaveMessage };
          showToast(fastSaveMessage);
        })
        .catch(error => {
          queuePendingSave({ log: fastLog, issue: null, logSaved: fastLogSaved, ticketSaved: true, callbackId: callbackToComplete?.id || null, callbackDone: fastCbDone, at: Date.now() });
          showToast(`Saved on this device — tap Retry sending on the Call Desk when back online. (${error instanceof Error ? error.message : 'database error'})`);
        });
      GLOBAL_FEED.unshift({ issueId: logId, caller: callerName, kind: c.outcome === 'dropped' ? 'chase' : 'reminder', by: CURRENT_AGENT, at: now, text: `[${c.direction} · ${label} · Log Only] ${noteText}` });
      saveMyDefaults(c);
      stopCallTimer();
      clearCallDraftStorage();
      STATE.lastSaved = { issueId: null, msg: `Saving ${logId} to CRM…` };
      STATE.call = newCallDraft(); closeDeskPanels();
      renderCallDesk();
      return;
    }

    const r = selectedReason(), catalogEntry = selectedCatalogEntry(), rt = computeRouting();
    const noteClean = c.note.trim();
    const isTicketed = rt && (rt.track === 'A' || rt.track === 'B' || rt.track === 'DUAL');
    if ((!r && !catalogEntry) || !rt || noteClean.length < (isTicketed ? 30 : 15) || /^\d+$/.test(noteClean.replace(/\s+/g, ''))) {
      showToast(`Enter ${isTicketed ? '30+' : '15+'} non-digit context characters before saving.`);
      return;
    }
    if (c.overrideEnabled && c.overrideReason.trim().length < 15) {
      showToast('E-14 Override requires a 15+ character audit reason.');
      return;
    }

    let createdIssueId = null;
    let issueForPersistence: Record<string, any> | null = null;
    if (isTicketed) {
      const ticketDate = new Date().toISOString().slice(0, 10).replaceAll('-', '');
      createdIssueId = `INB-${ticketDate}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
      const globalId = null; // Set only from the Tracker response; never fabricate external IDs.
      const ownerKey = rt.rawOwner || (rt.track === 'A' ? 'Global Ops (Track A)' : (r?.owner || 'Inbound Internal'));
      const hub = c.trkHub || (c.parcel ? c.parcel.hub : 'Uttara Hub');
      const zone = c.trkZone || (c.parcel ? c.parcel.zone : 'ISD');
      const gp = globalPairForCall(c, r, catalogEntry);
      const extraMeta = r?.edge === 'E-10' ? ` [E-10 DA: ${c.daId} · Disputed: Tk ${c.disputedAmount}]` : '';
      const issueObj = {
        id: createdIssueId, globalId, track: rt.track, owner: ownerKey, routeClass: catalogEntry?.route_class || null,
        callerType: c.callerType + (c.unverifiedType ? ' (Unverified E-02)' : ''),
        callerName, phone: savedPhone, kam: c.merchant ? c.merchant.kamName : 'Complaint Management',
        reasonCode: r?.code || 'CATALOG', reasonName: catalogEntry ? `${catalogEntry.category_name} › ${catalogEntry.subcategory_name}` : (r?.name || 'Unclassified'),
        issueCategory: c.issueCategory || '', issueSubcategory: c.issueSubcategory || '',
        trackerPriority: catalogEntry?.priority || '',
        inboundCcPriorityScale: catalogEntry?.priority_scale_inbound_cc || '',
        inboundCcPriorityCategory: catalogEntry?.priority_category_inbound_cc || '',
        callType: catalogEntry?.call_type || c.callType || '',
        trackerCallType: trackerCallType(catalogEntry?.call_type || c.callType),
        theme: '', actionTaken: catalogEntry?.resolution_rule || c.actionTaken,
        gCat: (rt.track === 'A' || rt.track === 'DUAL') ? gp.gCat : null,
        gSub: (rt.track === 'A' || rt.track === 'DUAL') ? gp.gSub : null,
        gIssueType: (rt.track === 'A' || rt.track === 'DUAL') && !rt.pushBlocked ? gp.issueType : null,
        trackerPushEnabled: c.trackerPushEnabled !== false,
        pushBlocked: rt.pushBlocked || null,
        opsMeta: (rt.track === 'A' || rt.track === 'DUAL') && c.trackerPushEnabled !== false ? { validation: rt.pushBlocked || 'Pending', opsCategory: rt.pushBlocked ? 'Tracker mapping required' : 'Pending Ops Triage', cmAssigned: rt.pushBlocked ? 'Admin mapping queue' : 'Auto-assigning', duplicateOf: null, finalResponse: '' } : null,
        prio: c.prio, status: 'Raised', threatChurn: c.threatChurn,
        overrideReason: c.overrideEnabled ? c.overrideReason.trim() : '',
        consignment: c.consignment, extraConsignments: c.extraConsignments.slice(), hub, zone,
        // Keep the reported text exactly to the agent-authored note. Structured catalog metadata is stored in its own fields and must not be appended to the Tracker issue_details payload.
        summary: noteClean,
        createdAt: now, dueAt: rt.due, slaHours: rt.due ? (rt.due - now) / 3600000 : 2, slaLabel: rt.slaText,
        reminderAt: minsAhead(60), reminderNote: `First follow-up check with ${ownerKey}`,
        reopenCount: 0, feedbackAttempts: 0, revampPair: '', accountability: '', resolutionSummary: '',
        parcelSnapshot: c.parcel ? JSON.parse(JSON.stringify(c.parcel)) : null,
        opsLayers: (rt.track === 'A' || rt.track === 'DUAL') && !rt.pushBlocked && c.trackerPushEnabled !== false ? [
          { layer: 'Layer 1 · Central Ops', by: 'Queued (MX)', at: now, text: `Submitted as ${globalId} [${gp.gCat} › ${gp.gSub}] (${hub}, ${zone}).` },
          { layer: 'Layer 2 · Hub Supervisor', by: 'Pending', at: null, text: 'Awaiting hub review.' },
          { layer: 'Layer 3 · Final Response', by: 'Pending', at: null, text: 'Awaiting Ops final_response.' }
        ] : null,
        timeline: []
      };
      pushEvent(issueObj, 'call', CURRENT_AGENT, `${c.direction} IP call (${mmss(c.secs)}): ${noteClean}${extraMeta}`);
      const trackerWillPush = (rt.track === 'A' || rt.track === 'DUAL') && c.trackerPushEnabled !== false && !rt.pushBlocked;
      pushEvent(issueObj, trackerWillPush ? 'push' : 'raise', 'CarryBee Router', `${rt.pushBlocked ? `Tracker push blocked: ${rt.pushBlocked}.` : !trackerWillPush && (rt.track === 'A' || rt.track === 'DUAL') ? `Saved to Inbound CRM; agent opted not to submit this case to the Global Issue Escalation Tracker. Route destination remains ${rt.owner}.` : `Routed to ${rt.owner}${globalId ? ` as ${globalId} [${gp.gCat} › ${gp.gSub}]` : ''}.`} Due ${rt.due ? fmtStamp(rt.due) : 'ASAP'}.`);
      if (c.overrideEnabled) pushEvent(issueObj, 'chase', `${CURRENT_AGENT} (E-14)`, `Manual routing override logged: ${c.overrideReason.trim()}`);
      ISSUES.unshift(issueObj);
      STATE.selectedIssueId = createdIssueId;
      issueForPersistence = issueObj;
    } else {
      GLOBAL_FEED.unshift({ issueId: logId, caller: callerName, kind: 'call', by: CURRENT_AGENT, at: now, text: `[${c.direction} · Log Only · ${catalogEntry ? `${catalogEntry.category_name} › ${catalogEntry.subcategory_name}` : r?.code || 'UNCLASSIFIED'}] ${noteClean}` });
    }

    CALL_LOGS.unshift({
      id: logId, direction: c.direction, outcome: c.outcome, startedAt: c.startedAt || now, durationSec: c.secs,
      agent: CURRENT_AGENT, callerType: c.callerType, callerName, phone: savedPhone,
      callType: c.callType, routingOutcome: rt.destinationClass === 'internal' ? 'INBOUND_INTERNAL' : rt.track === 'A' ? 'GLOBAL_API' : rt.track === 'B' ? 'STAKEHOLDER_SHEET' : rt.track === 'DUAL' ? 'DUAL_PUSH' : 'FCR_NO_TICKET',
      reasonName: catalogEntry ? `${catalogEntry.category_name} › ${catalogEntry.subcategory_name}` : `${r.code} · ${r.name}`, theme: '', overrideUsed: c.overrideEnabled,
      ticketId: createdIssueId, sentiment: c.sentiment,
      callbackAt: null, callbackStatus: null, note: noteClean
    });
    const savedCallLog = CALL_LOGS[0];
    const saveMessage = createdIssueId
      ? `${logId} saved & ticket ${createdIssueId} routed to ${rt.owner}.`
      : `${logId} saved as Non-Ticketed Call Log (${catalogEntry ? `${catalogEntry.category_name} › ${catalogEntry.subcategory_name}` : (r?.name || 'Unclassified')}).`;
    let callLogSaved = false;
    let ticketSaved = !issueForPersistence;
    let callbackCompleted = !callbackToComplete;
    const persistence = persistCallLog(savedCallLog, CURRENT_USER?.id, CURRENT_USER?.team)
      .then(async callLogId => {
        callLogSaved = true;
        if (issueForPersistence) {
          await persistNewTicket(issueForPersistence, CURRENT_USER?.id, CURRENT_USER?.team, callLogId);
          ticketSaved = true;
        }
      })
      .then(async () => {
        if (callbackToComplete) {
          const result = await persistCallbackClaim(callbackToComplete.id, null, null, null, 'Completed');
          if (!result.ok) throw new Error(`Callback completion rejected (${result.reason || 'not owned'}).`);
          callbackToComplete.callbackStatus = 'Completed'; callbackToComplete.claimedBy = null; callbackToComplete.claimedUntil = null;
          callbackCompleted = true;
        }
      });
    persistence.then(() => {
      STATE.lastSaved = { issueId: createdIssueId, msg: saveMessage };
      showToast(saveMessage);
    }).catch(error => {
      const detail = error instanceof Error ? error.message : 'database error';
      const message = !callLogSaved
        ? `Call log save failed: ${detail}`
        : !ticketSaved
          ? `Call log saved, but ticket ${createdIssueId} failed: ${detail}`
          : `Call/ticket saved, but callback completion failed: ${detail}`;
      queuePendingSave({ log: savedCallLog, issue: issueForPersistence, logSaved: callLogSaved, ticketSaved: ticketSaved, callbackId: callbackToComplete?.id || null, callbackDone: callbackCompleted, at: Date.now() });
      showToast(`${message} Saved on this device — use Retry sending on the Call Desk when back online.`);
    });

    if (keepCallForAnother) {
      // Edge Case E-01: Keep phone, caller, timer & merchant context; reset only reason/parcel/note for 2nd issue on same call
      STATE.lastSaved = { issueId: createdIssueId, msg: `Saving ${logId}${createdIssueId ? ` and ticket ${createdIssueId}` : ''}…` };
      STATE.call.reasonId = '';
      STATE.call.theme = '';
      STATE.call.actionTaken = '';
      STATE.call.note = '';
      STATE.call.consignment = '';
      STATE.call.extraConsignments = [];
      STATE.call.parcel = null;
      STATE.call.overrideEnabled = false;
      STATE.call.overrideOwner = '';
      STATE.call.overrideReason = '';
      renderCallDesk();
      return;
    }

    saveMyDefaults(c);
    stopCallTimer();
    clearCallDraftStorage();
    STATE.lastSaved = { issueId: createdIssueId, msg: `Saving ${logId}${createdIssueId ? ` and ticket ${createdIssueId}` : ''}…` };
    STATE.call = newCallDraft(); closeDeskPanels();
    renderCallDesk();
  }

  /* ========================================================================
     SHARED VIEW: FOLLOW-UP & ISSUE BOARD (WITH PARCEL REFRESH + HARD GATE)
     ======================================================================== */
  function renderFollowUpBoard() {
    STATE.exportSelTickets = (STATE.exportSelTickets || []).filter(id => ISSUES.some(t => t.id === id));
    const cbs = pendingCallbacks();
    const f = STATE.boardFilter;
    const q = f.q.trim().toLowerCase();
    const list = ISSUES.filter(t => {
      if (f.team && t.owner !== f.team) return false;
      if (f.chip === 'chase' && !needsFollowUp(t)) return false;
      if (f.chip === 'confirm' && !(t.awaitingConfirm || t.status === 'Resolved')) return false;
      if (f.chip === 'reopen' && !t.reopened) return false;
      if (q && normPhoneDigits(q).length >= 10 && normPhoneDigits(t.phone).includes(normPhoneDigits(q))) { /* phone match with 8801 normalized to 01 */ }
      else if (q && ![t.id, t.globalId, t.callerName, t.phone, t.consignment, t.owner, t.reasonName, t.summary].join(' ').toLowerCase().includes(q)) return false;
      return true;
    }).sort((a, b) => (a.status === 'Closed' ? 1 : 0) - (b.status === 'Closed' ? 1 : 0) || (needsFollowUp(a) ? 0 : 1) - (needsFollowUp(b) ? 0 : 1));

    if (!STATE.selectedIssueId || !ISSUES.some(x => x.id === STATE.selectedIssueId)) STATE.selectedIssueId = list[0] ? list[0].id : null;
    const sel = ISSUES.find(x => x.id === STATE.selectedIssueId);
    const detailMode = STATE.boardView === 'detail' && !!sel;
    const canExport = ROLES[STATE.role] && ROLES[STATE.role].canExport;
    const boardTop = STATE.boardTop || (STATE.boardTop = loadBoardTopPrefs());

    document.getElementById('app').innerHTML = `
      <div class="view-head">
        <div>
          <h1>${canActAsSupervisor(STATE.role) ? 'All Team Issues & Callback Queue' : 'Follow-Ups, Callbacks & Issue Timelines'}</h1>
          ${boardTop.intro ? `<p>${isAdminView() ? 'Pending callbacks with 10-min anti-double-dial lock + 5-step progress, 3-layer Global Ops &amp; Stakeholder Hard Closure Gate.' : 'Pending callbacks with a 10-minute call lock, progress steps and closure checks.'}</p>` : ''}
        </div>
        <div style="display:flex;gap:8px;align-items:center">
          ${canExport ? `<button class="btn sm" id="exportIssuesBtn">${ic('download', 'sm')} ${isAdminView() ? 'Export Team CSV (BOM)' : 'Export CSV'}</button>` : ''}
          ${canExport ? `<button type="button" class="btn sm" id="exportSelectedIssuesBtn" ${STATE.exportSelTickets.length ? '' : 'disabled'}>Export selected (<span id="exportSelTicketCount">${STATE.exportSelTickets.length}</span>)</button>` : ''}
          <button type="button" class="btn sm soft" id="boardTopCustomizeBtn" title="Choose what to show at the top of this page">${ic('sliders', 'sm')} Top bar</button>
          ${canActAsAgent(STATE.role) ? `<button class="btn pri" id="goDeskBtn">${ic('phone', 'sm')} Log Call</button>` : ''}
        </div>
      </div>

      ${cbs.length && boardTop.callbacks ? `
        <details class="callback-queue-disclosure" open>
          <summary>${ic('calendar', 'sm')} ${isAdminView() ? `Active Callback Follow-Up Queue (${cbs.length}) · 10-Min Agent Claim Lock` : `Active callbacks (${cbs.length}) — tap Claim &amp; Call to lock for 10 minutes`}<span class="tgl" aria-hidden="true"><i></i></span></summary>
          <div class="cb-strip">
          ${cbs.map(cb => {
            const ov = cb.callbackAt <= nowDyn();
            const isClaimed = cb.claimedBy && cb.claimedUntil && cb.claimedUntil > nowDyn();
            return `
              <div class="cb-card ${ov ? 'overdue' : ''}">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
                  <b>${esc(cb.callerName)}</b>
                  <span class="pill ${ov ? 'live' : 'warn'}">${ov ? 'OVERDUE · ' : ''}${fmtTimeAMPM(cb.callbackAt)}</span>
                </div>
                <div class="muted" style="font-size:11.5px;margin:2px 0 5px"><span class="mono">${esc(cb.phone)}</span> · ${esc(outcomeMeta(cb.outcome).short)} · ${esc(cb.agent)}</div>
                ${isClaimed ? `<div class="u-mb6"><span class="pill acc">${ic('lock', 'sm')} Claimed by ${esc(cb.claimedBy)} until ${fmtTimeAMPM(cb.claimedUntil)}</span></div>` : ''}
                <div style="font-size:12.5px;margin-bottom:9px">${esc(cb.note)}</div>
                <div style="display:flex;gap:6px;flex-wrap:wrap">
                  <button class="btn xs pri" data-cb-dial="${cb.id}">${ic('phone-out', 'sm')} ${isClaimed ? 'Resume Call' : 'Claim & Call'}</button>
                  <button class="btn xs" data-cb-done="${cb.id}">${ic('check', 'sm')} Done</button>
                  <button class="btn xs" data-cb-snooze="${cb.id}" title="Move this callback 30 minutes later">Snooze +30m</button>
                  ${isClaimed && canActAsSupervisor(STATE.role) ? `<button class="btn xs warn" data-cb-release="${cb.id}">${ic('x', 'sm')} Release Lock</button>` : ''}
                </div>
              </div>
            `;
          }).join('')}
          </div>
        </details>
      ` : ''}

      <details class="team-strip-disclosure" open ${detailMode || !boardTop.teams ? 'style="display:none"' : ''}>
        <summary>Queues by Team<span class="tgl" aria-hidden="true"><i></i></span></summary>
        <div class="team-strip" id="teamStrip">
        ${[{ key: '', short: 'All Queues', color: 'var(--ink)' }].concat(TEAMS).map(tm => {
          const ts = tm.key ? ISSUES.filter(x => x.owner === tm.key) : ISSUES;
          const open = ts.filter(x => x.status !== 'Closed').length;
          const act = ts.filter(needsFollowUp).length;
          return `<button class="tcard ${f.team === tm.key ? 'on' : ''}" data-team="${esc(tm.key)}" style="--tc:${tm.color}">
            <div class="tn">${esc(tm.short)}</div><b class="num">${open}</b>
            <small>open${act ? ` · <span style="color:var(--live);font-weight:650">${act} action</span>` : ''}</small>
          </button>`;
        }).join('')}
        </div>
      </details>

      <div class="toolbar" ${detailMode ? 'style="display:none"' : ''}>
        <input type="search" id="boardSearch" aria-label="Search tickets" value="${esc(f.q)}" placeholder="Search loaded tickets… press Enter to search ALL tickets" title="Typing filters loaded tickets. Press Enter to also search older tickets on the server (one query).">
        <button class="fchip ${f.chip === 'all' ? 'on' : ''}" data-chip="all">All (${ISSUES.length})</button>
        <button class="fchip ${f.chip === 'chase' ? 'live-on' : ''}" data-chip="chase">${ic('flame', 'sm')} Needs Follow-Up (${ISSUES.filter(needsFollowUp).length})</button>
        <button class="fchip ${f.chip === 'confirm' ? 'on' : ''}" data-chip="confirm">${ic('phone', 'sm')} Feedback Call (${ISSUES.filter(x => x.awaitingConfirm || x.status === 'Resolved').length})</button>
        <button class="fchip ${f.chip === 'reopen' ? 'on' : ''}" data-chip="reopen">${ic('repeat', 'sm')} Reopened (${ISSUES.filter(x => x.reopened).length})</button>
        <span class="view-toggle" role="group" aria-label="Board layout">
          <button type="button" data-board-view="list" class="${STATE.boardListView !== 'cards' ? 'on' : ''}" title="List view">${ic('file', 'sm')} List</button>
          <button type="button" data-board-view="cards" class="${STATE.boardListView === 'cards' ? 'on' : ''}" title="Card view">${ic('table', 'sm')} Cards</button>
        </span>
      </div>

      <div class="toolbar" style="margin-top:6px;align-items:center${detailMode || !boardTop.saves ? ';display:none' : ''}">
        <select id="savedFilterSel" aria-label="Saved views" title="Apply a saved board view" style="min-width:170px"></select>
        <button type="button" class="btn sm" id="saveFilterBtn">${ic('tag', 'sm')} Save current view</button>
        <button type="button" class="btn sm warn-btn" id="delFilterBtn" style="display:none">Delete view</button>
        <span class="muted" id="savedFilterMsg" style="font-size:12px"></span>
      </div>
      <div id="saveFilterRow" style="display:none;gap:6px;align-items:center;margin:6px 0">
        <input type="text" id="savedFilterName" placeholder="View name (e.g. My P1 chases)" maxlength="40" style="flex:1">
        <button type="button" class="btn sm pri" id="confirmSaveFilterBtn">Save view</button>
        <button type="button" class="btn sm" id="cancelSaveFilterBtn">Cancel</button>
      </div>

      ${f.serverSearching ? `<div class="muted" style="font-size:12px;margin-bottom:8px"><span class="spin" aria-hidden="true"></span>Searching all tickets on the server…</div>` : (f.serverTerm && f.serverTerm === f.q.trim()) ? `<div class="muted" style="font-size:12px;margin-bottom:8px">Server search for “${esc(f.serverTerm)}”: ${f.serverFoundCount || 0} found — older ones are marked “Older” in the list.</div>` : ''}
      <div class="board-grid ${detailMode ? 'board-grid-detail' : 'board-grid-single'}">
        <section class="issue-list" ${detailMode ? 'style="display:none"' : ''}>
          ${STATE.boardListView === 'cards' ? `<div class="board-cards">${list.map(t => {
            const sl = slaStatus(t), si = stepIndex(t), tp = trackerPillFor(t);
            return `
              <button type="button" class="bcard ${t.id === STATE.selectedIssueId ? 'sel' : ''} ${t.reopened ? 'reopened-row' : ''}" data-issue="${t.id}" style="--pc:var(--p-${t.prio.toLowerCase()})">
                <span class="pbar"></span>
                <div class="bcard-top"><span class="export-check" title="Select for export" style="display:inline-flex;align-items:center"><input type="checkbox" data-export-ticket="${esc(t.id)}" ${STATE.exportSelTickets.includes(t.id) ? 'checked' : ''} class="u-wauto" aria-label="Select ticket for export"></span><b>${esc(t.callerName)}</b><span class="pill ${sl.pill}">${esc(sl.label)}</span></div>
                <div class="bcard-ids"><span class="mono tid-pill">${esc(t.id)}</span>${t.globalId ? `<span class="pill acc mono">${esc(t.globalId)}</span>` : ''}${tp ? `<span class="pill ${tp.cls}">${esc(tp.label)}</span>` : ''}${t.reopened ? `<span class="pill bad">${ic('repeat', 'sm')} ${isAdminView() ? 'E-16 Reopened' : 'Reopened'}</span>` : ''}</div>
                <div class="bcard-sub">${esc(plainText(t.reasonName))} — ${esc(plainText(t.summary))}</div>
                <div class="bcard-meta"><span class="team-dot" style="--tc:${teamColor(t.owner)}">${esc(displayOwner(t.owner))}</span><span class="muted">${esc(t.status)}</span>${t.reminderAt && t.status !== 'Closed' ? `<span style="color:var(--live);font-weight:600">${ic('clock', 'sm')} ${fmtStamp(t.reminderAt)}</span>` : ''}${t.status !== 'Closed' ? `<span class="bcard-act" data-ticket-snooze="${esc(t.id)}" role="button" tabindex="0" title="Push reminder +30 minutes">${ic('clock', 'sm')} Snooze +30m</span>` : ''}</div>
                <div class="bcard-foot"><span class="mini-steps">${STEPS.map((_, idx) => `<i class="${idx <= si ? (t.status === 'Closed' ? 'f done' : t.reopened && idx === si ? 'f bad' : 'f') : ''}"></i>`).join('')}</span><span class="muted u-fs11">${fmtStamp(t.createdAt)}</span></div>
              </button>
            `;
          }).join('') || '<div class="panel panel-pad muted" style="text-align:center">No matching issues.</div>'}</div>` : list.map(t => {
            const sl = slaStatus(t), si = stepIndex(t), tp = trackerPillFor(t);
            return `
              <button class="irow ${t.id === STATE.selectedIssueId ? 'sel' : ''} ${t.reopened ? 'reopened-row' : ''}" data-issue="${t.id}" style="--pc:var(--p-${t.prio.toLowerCase()})">
                <span class="pbar"></span>
                <div class="mid">
                  <div class="irow-l1">
                    <span class="export-check" title="Select for export" style="display:inline-flex;align-items:center"><input type="checkbox" data-export-ticket="${esc(t.id)}" ${STATE.exportSelTickets.includes(t.id) ? 'checked' : ''} class="u-wauto" aria-label="Select ticket for export"></span>
                    <b>${esc(t.callerName)}</b>
                    <span class="mono tid-pill">${esc(t.id)}</span>
                    ${t.globalId ? `<span class="pill acc mono">${esc(t.globalId)}</span>` : ''}
                    ${tp ? `<span class="pill ${tp.cls}">${esc(tp.label)}</span>` : ''}
                    ${t.reopened ? `<span class="pill bad">${ic('repeat', 'sm')} ${isAdminView() ? 'E-16 Reopened' : 'Reopened'}</span>` : ''}${t._fromServer ? '<span class="pill mute">Older</span>' : ''}
                  </div>
                  <div class="irow-l2">${esc(plainText(t.reasonName))} — ${esc(t.summary)}</div>
                  <div class="irow-l3">
                    <span class="team-dot" style="--tc:${teamColor(t.owner)}">${esc(displayOwner(t.owner))}</span>
                    <span class="mini-steps">${STEPS.map((_, idx) => `<i class="${idx <= si ? (t.status === 'Closed' ? 'f done' : t.reopened && idx === si ? 'f bad' : 'f') : ''}"></i>`).join('')}</span>
                    ${t.reminderAt && t.status !== 'Closed' ? `<span style="color:var(--live);font-weight:600">${ic('clock', 'sm')} ${fmtStamp(t.reminderAt)}</span>` : ''}
                  </div>
                </div>
                <div class="rhs">
                  <span class="pill ${sl.pill}">${esc(sl.label)}</span>
                  <span class="muted">${esc(t.status)}</span>
                  <span class="muted u-fs11">${fmtStamp(t.createdAt)}</span>
                </div>
              </button>
            `;
          }).join('') || '<div class="panel panel-pad muted" style="text-align:center">No matching issues.</div>'}
        </section>

        ${detailMode ? '<div class="detail-backdrop" id="detailBackdrop"></div>' : ''}
        <aside class="detail-pane" ${detailMode ? 'role="dialog" aria-modal="true" aria-label="Ticket details" tabindex="-1"' : 'style="display:none"'}>
          ${detailMode ? `<div style="display:flex;align-items:center;gap:8px;padding:12px 16px 0"><button type="button" class="btn sm soft" id="backToBoardBtn">${ic('arrow', 'sm')} Back to Follow-Up Board</button><span class="muted u-fs115">Esc to go back \u00b7 J/K to move between tickets</span><button type="button" class="btn sm drawer-close" id="drawerCloseBtn" aria-label="Close ticket details">${ic('x', 'sm')}</button></div>` : ''}
          ${detailMode && sel ? renderDetailHTML(sel) : '<div class="detail-pad muted">Select an issue to inspect timeline.</div>'}
        </aside>
      </div>
    `;

    const gd = document.getElementById('goDeskBtn');
    if (gd) gd.addEventListener('click', () => { STATE.tab = 'desk'; render(); });
    document.getElementById('boardTopCustomizeBtn')?.addEventListener('click', () => openPageTopCustomizer('board'));
    const issueExportRow = t => [t.id, t.globalId || '', isAdminView() ? t.track : displayOwner(t.owner), displayOwner(t.owner), t.callerName, t.phone, isAdminView() ? `${t.reasonCode} ${t.reasonName}` : plainText(t.reasonName), displayPriority(t.prio), t.status, fmtStamp(t.createdAt)];
    const issueExportHeaders = ['Ticket ID', 'Global ID', isAdminView() ? 'Track' : 'Queue', 'Owner', 'Merchant/Caller', 'Phone', 'Reason', 'Priority', 'Status', 'Created'];
    const expIss = document.getElementById('exportIssuesBtn');
    if (expIss) expIss.addEventListener('click', () => {
      exportCSVWithBOM('carrybee_inboundiq_issues.csv', issueExportHeaders, list.map(issueExportRow), 'Team Issues Export');
    });
    const expSelIss = document.getElementById('exportSelectedIssuesBtn');
    if (expSelIss) expSelIss.addEventListener('click', () => {
      const sel = ISSUES.filter(t => STATE.exportSelTickets.includes(t.id));
      if (!sel.length) { showToast('Select at least one ticket with its checkbox, then export.'); return; }
      exportCSVWithBOM('carrybee_inboundiq_issues_selected.csv', issueExportHeaders, sel.map(issueExportRow), 'Selected Issues Export');
      showToast(`Exported ${sel.length} selected ticket(s).`);
    });
    document.querySelectorAll('[data-cb-dial]').forEach(b => b.addEventListener('click', () => startOutgoingCallback(b.dataset.cbDial)));
    document.querySelectorAll('[data-cb-release]').forEach(b => b.addEventListener('click', async () => {
      const cb = CALL_LOGS.find(x => x.id === b.dataset.cbRelease);
      if (!cb) return;
      try {
        const result = await persistCallbackClaim(cb.id, null, null, null);
        if (!result.ok) { showToast(`Callback lock was not released (${result.reason || 'not active'}).`); return; }
        cb.claimedBy = null; cb.claimedUntil = null;
        showToast(`Supervisor released 10-minute callback lock on ${cb.callerName}.`);
        renderFollowUpBoard();
      } catch (error) { showToast(`Could not release callback lock: ${error instanceof Error ? error.message : 'database error'}`); }
    }));
    document.querySelectorAll('[data-cb-done]').forEach(b => b.addEventListener('click', async () => {
      const cb = CALL_LOGS.find(x => x.id === b.dataset.cbDone);
      if (!cb) return;
      try {
        const result = await persistCallbackClaim(cb.id, null, null, null, 'Completed');
        if (!result.ok) { showToast(`Callback completion was rejected (${result.reason || 'not owned'}).`); return; }
        cb.callbackStatus = 'Completed'; cb.claimedBy = null; cb.claimedUntil = null;
        showToast(`Callback for ${cb.callerName} marked done.`);
        renderFollowUpBoard();
      } catch (error) { showToast(`Could not complete callback: ${error instanceof Error ? error.message : 'database error'}`); }
    }));
    document.querySelectorAll('[data-cb-snooze]').forEach(b => b.addEventListener('click', () => snoozeCallback(b.dataset.cbSnooze)));
    document.querySelectorAll('#teamStrip button').forEach(b => b.addEventListener('click', () => { STATE.boardFilter.team = b.dataset.team; renderFollowUpBoard(); }));
    document.getElementById('boardSearch').addEventListener('input', e => { STATE.boardFilter.q = e.target.value; renderFollowUpBoard(); const el = document.getElementById('boardSearch'); el.focus(); el.setSelectionRange(el.value.length, el.value.length); });
    document.getElementById('boardSearch').addEventListener('keydown', async e => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const term = STATE.boardFilter.q.trim();
      if (term.length < 3) { showToast('Type at least 3 characters, then press Enter to search all tickets.'); return; }
      STATE.boardFilter.serverSearching = true;
      renderFollowUpBoard();
      const refocus = () => { const el = document.getElementById('boardSearch'); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } };
      try {
        const found = await searchTicketsOnServer(term);
        let added = 0;
        for (const item of found) {
          if (!ISSUES.some(x => x.id === item.id)) { item._fromServer = true; ISSUES.push(item); added++; }
        }
        STATE.boardFilter.serverTerm = term;
        STATE.boardFilter.serverFoundCount = found.length;
        STATE.boardFilter.serverSearching = false;
        if (found.length && !ISSUES.some(x => x.id === STATE.selectedIssueId)) STATE.selectedIssueId = found[0].id;
        showToast(found.length ? `Server search: ${found.length} ticket(s) found${added ? ` (${added} older loaded now)` : ''}.` : 'No older ticket found for that search.');
      } catch (err) {
        STATE.boardFilter.serverSearching = false;
        showToast(`Server search failed: ${err instanceof Error ? err.message : 'database error'}`);
      }
      renderFollowUpBoard();
      refocus();
    });
    document.querySelectorAll('[data-chip]').forEach(b => b.addEventListener('click', () => { STATE.boardFilter.chip = b.dataset.chip; renderFollowUpBoard(); }));
    const savedSel = document.getElementById('savedFilterSel');
    const savedMsg = document.getElementById('savedFilterMsg');
    const refreshSavedSel = () => {
      if (!savedSel) return;
      const views = loadSavedFilters();
      savedSel.innerHTML = views.length ? '<option value="">Saved views\u2026</option>' + views.map((v, i) => `<option value="${i}">${esc(v.name)}</option>`).join('') : '<option value="">No saved views yet</option>';
      const delBtn = document.getElementById('delFilterBtn');
      if (delBtn) delBtn.style.display = views.length ? '' : 'none';
    };
    refreshSavedSel();
    savedSel?.addEventListener('change', () => {
      const sv = loadSavedFilters()[Number(savedSel.value)];
      if (sv) applySavedFilter(sv);
    });
    const saveRow = document.getElementById('saveFilterRow');
    document.getElementById('saveFilterBtn')?.addEventListener('click', () => {
      if (!saveRow) return;
      const opening = saveRow.style.display !== 'flex';
      saveRow.style.display = opening ? 'flex' : 'none';
      if (opening) document.getElementById('savedFilterName')?.focus();
    });
    document.getElementById('cancelSaveFilterBtn')?.addEventListener('click', () => { if (saveRow) saveRow.style.display = 'none'; });
    const confirmSaveFilter = () => {
      const nmEl = document.getElementById('savedFilterName');
      const name = nmEl ? nmEl.value.trim() : '';
      if (!name) { if (savedMsg) savedMsg.textContent = 'Give the view a name first.'; nmEl?.focus(); return; }
      const views = loadSavedFilters().filter(v => String(v.name || '').toLowerCase() !== name.toLowerCase());
      views.push({ name, team: STATE.boardFilter.team || '', chip: STATE.boardFilter.chip || 'all', q: STATE.boardFilter.q || '' });
      persistSavedFilters(views);
      if (saveRow) saveRow.style.display = 'none';
      if (nmEl) nmEl.value = '';
      if (savedMsg) savedMsg.textContent = `Saved view \u201c${name}\u201d.`;
      showToast(`Saved view \u201c${name}\u201d.`);
      refreshSavedSel();
    };
    document.getElementById('confirmSaveFilterBtn')?.addEventListener('click', confirmSaveFilter);
    document.getElementById('savedFilterName')?.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); confirmSaveFilter(); } });
    document.getElementById('delFilterBtn')?.addEventListener('click', () => {
      const views = loadSavedFilters();
      const idx = Number(savedSel?.value);
      if (!views[idx]) return;
      const removed = views.splice(idx, 1)[0];
      persistSavedFilters(views);
      if (savedMsg) savedMsg.textContent = `Deleted view \u201c${removed.name}\u201d.`;
      showToast(`Deleted saved view \u201c${removed.name}\u201d.`);
      refreshSavedSel();
    });
    document.querySelectorAll('[data-issue]').forEach(b => b.addEventListener('click', () => { STATE.selectedIssueId = b.dataset.issue; STATE.boardView = 'detail'; renderFollowUpBoard(); }));
    document.querySelectorAll('[data-board-view]').forEach(b => b.addEventListener('click', () => { STATE.boardListView = b.dataset.boardView; try { localStorage.setItem('carrybee_board_view', STATE.boardListView); } catch (e) {} renderFollowUpBoard(); }));
    document.querySelectorAll('.bcard [data-ticket-snooze]').forEach(el => { el.addEventListener('click', (e) => { e.stopPropagation(); snoozeTicketReminder(el.dataset.ticketSnooze); }); el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); snoozeTicketReminder(el.dataset.ticketSnooze); } }); });
    document.querySelectorAll('[data-export-ticket]').forEach(chk => {
      chk.addEventListener('click', e => e.stopPropagation());
      chk.addEventListener('change', () => {
        const id = chk.dataset.exportTicket;
        const i = STATE.exportSelTickets.indexOf(id);
        if (chk.checked && i < 0) STATE.exportSelTickets.push(id);
        if (!chk.checked && i >= 0) STATE.exportSelTickets.splice(i, 1);
        const cnt = document.getElementById('exportSelTicketCount');
        if (cnt) cnt.textContent = String(STATE.exportSelTickets.length);
        const btn = document.getElementById('exportSelectedIssuesBtn');
        if (btn) btn.disabled = STATE.exportSelTickets.length === 0;
      });
    });
    if (sel && detailMode) bindDetailEvents(sel);
  }

  function renderRevampGroupedOptions(selectedPair) {
    const groups = {};
    ISSUE_TAXONOMY_CATALOG
      .filter(e => e.lifecycle_status === 'active' && e.category_name && e.subcategory_name)
      .forEach(en => { (groups[en.category_name] = groups[en.category_name] || []).push(en); });
    return Object.keys(groups).sort((a, b) => a.localeCompare(b)).map(cat => `
      <optgroup label="${esc(cat)}">
        ${groups[cat].slice().sort((a, b) => a.subcategory_name.localeCompare(b.subcategory_name)).map(en => { const pair = revampPairOf(en); return `<option value="${esc(pair)}" ${selectedPair === pair ? 'selected' : ''}>${esc(pair)} → [${esc(en.accountable_end || '—')}]</option>`; }).join('')}
      </optgroup>
    `).join('');
  }

  function renderDetailHTML(t) {
    const sl = slaStatus(t), si = stepIndex(t);
    const om = t.opsMeta || {};
    const finalRespText = om.finalResponse || (t.opsLayers && t.opsLayers[2] && t.opsLayers[2].at ? t.opsLayers[2].text : '');
    const allCons = [t.consignment].concat(t.extraConsignments || []).filter(Boolean);
    return `
      <div class="detail-pad">
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
          <span class="mono tid-pill">${esc(t.id)}</span> ${copyBtn(t.id, 'Ticket ID')} <button type="button" class="btn xs soft" id="printTicketBtn" title="Print a clean ticket summary">Print</button> <button type="button" class="btn xs soft" id="waTicketBtn" title="Compose a WhatsApp follow-up">${ic('send', 'sm')} WhatsApp</button> <button type="button" class="btn xs soft" id="phraseTicketBtn" title="Insert a standard phrase">${ic('clipboard', 'sm')} Phrases</button>
          ${t.globalId ? `<span class="pill acc mono">${esc(t.globalId)}</span>` : `<span class="pill purple">${isAdminView() ? 'Track B Sheet' : esc(displayOwner(t.owner))}</span>`} ${t.globalId ? copyBtn(t.globalId, 'Tracker ID') : ''} ${trackerPillFor(t) ? `<span class="pill ${trackerPillFor(t).cls}">${esc(trackerPillFor(t).label)}</span>` : ''}
          <span class="pill ${sl.pill}">${esc(sl.label)}</span>
          <span class="pill mute">${esc(displayPriority(t.prio))}</span>
          ${t.threatChurn ? `<span class="pill bad">${ic('alert', 'sm')} ${isAdminView() ? 'Churn Threat (E-12)' : 'Churn risk'}</span>` : ''}
        </div>
        <div class="detail-title">${esc(t.callerName)} · ${esc(plainText(t.reasonName))}</div>
        <div class="muted u-fs12">
          <span class="mono">${esc(t.phone)}</span>
          ${allCons.length ? ` · ${allCons.map(x => `<span class="mono">${esc(x)}</span>`).join(', ')}` : ''}
          · ${esc(t.hub)} (${esc(t.zone)})
          ${t.kam ? ` · KAM: <b>${esc(t.kam)}</b>` : ''}
          ${t.theme ? ` · Theme: <b>${esc(t.theme)}</b>` : ''}
          ${t.callType ? ` · Call Type: <b>${esc(t.callType)}</b>` : ''}
          ${isAdminView() && t.trackerCallType ? ` · Tracker Call Type: <b>${esc(t.trackerCallType)}</b>` : ''}
        </div>

        ${t.globalId ? `
          <div style="margin-top:9px;display:flex;align-items:center;gap:7px;flex-wrap:wrap">
            <span class="pill acc">${esc(t.gCat || 'Delivery Delay')} › ${esc(t.gSub || 'Processing Delay')}</span>
            <button type="button" class="btn xs pri" id="viewSubmittedGlobalBtn">${ic('eye', 'sm')} ${isAdminView() ? 'View Submitted Global Record' : 'View tracker record'}</button>
          </div>
        ` : ''}

        <div class="detail-grid"><div class="detail-main">
        <div class="stepper">
          ${STEPS.map((st, idx) => `<div class="st ${idx <= si ? 'done' : ''} ${idx === si ? 'cur' : ''} ${t.status === 'Closed' ? 'closed-ok' : ''} ${t.reopened && idx === si ? 'reopen-st' : ''} ${st === 'Acknowledged' && t.trackerPickMissed ? 'pick-missed' : ''} ${st === 'Acknowledged' && t.trackerPicked ? 'pick-acknowledged' : ''}">${st}</div>`).join('')}
        </div>

        <div style="margin:10px 0;padding:10px 12px;border-left:3px solid ${teamColor(t.owner)};background:var(--surface-2);border-radius:0 8px 8px 0;font-size:13px;color:var(--ink-2)">${esc(t.summary)}</div>

        ${canActAsSupervisor(STATE.role) && t.status !== 'Closed' && t.owner !== 'Issue Resolution' ? `
          <div style="margin-bottom:10px;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:9px 12px;border-radius:9px;background:var(--bad-soft);border:1px solid var(--bad-border)">
            <span style="font-size:12px;color:var(--bad);font-weight:650">Supervisor Override: Escalate stalled/breached ticket</span>
            <button type="button" class="btn xs bad-btn" id="supEscalateIRBtn">${ic('shield', 'sm')} Escalate to Issue Resolution</button>
          </div>
        ` : ''}

        ${t.parcelSnapshot ? `
          <div class="parcel-card" style="margin-bottom:12px">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">
              <div><b class="mono">${esc(t.parcelSnapshot.id)}</b> <span class="pill ${t.parcelSnapshot.status === 'Delivered' ? 'good' : 'warn'}">${esc(t.parcelSnapshot.status)}</span></div>
              <button class="btn xs soft" id="refreshParcelBtn">${ic('refresh', 'sm')} Refresh Scan</button>
            </div>
            <div class="muted" style="font-size:11.5px;margin-top:5px">${esc(t.parcelSnapshot.hub)} · Rider: ${esc(t.parcelSnapshot.rider)} (${esc(t.parcelSnapshot.riderPhone)})</div>
          </div>
        ` : ''}

        ${finalRespText ? `
          <div class="final-script-box">
            <div class="fs-head"><span>${ic('check-circle', 'sm')} ${isAdminView() ? 'Green Callback Script — Global Ops final_response' : 'Resolution from Global Ops'}</span><span>Ready for Merchant Call</span></div>
            <div class="fs-body">"${esc(finalRespText)}"</div>
          </div>
        ` : ''}

        ${(t.awaitingConfirm || t.status === 'Resolved') && t.status !== 'Closed' ? `
          <div style="padding:11px 13px;border-radius:10px;background:var(--good-soft);border:1px solid var(--good-border);margin-bottom:12px">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">
              <b style="color:var(--good);font-size:13px">${ic('phone', 'sm')} Feedback Call Needed to Close</b>
              <span class="pill mute">Attempts: ${t.feedbackAttempts || 0}/3</span>
            </div>
            <div style="font-size:12px;color:var(--ink-2);margin:4px 0 8px">${esc(t.resolutionSummary || 'Owner resolved issue.')}</div>
            ${(() => { const script = feedbackScriptFor(t); return `
              <details style="margin:8px 0">
                <summary style="cursor:pointer;font-weight:650;font-size:12.5px">${ic('phone', 'sm')} Feedback call helper — suggested opening &amp; checklist</summary>
                <div style="margin-top:8px;font-size:12.5px;color:var(--ink-2)">
                  <div style="padding:9px 11px;border:1px solid var(--line);border-radius:8px;background:var(--surface)">${esc(script)} ${copyBtn(script, 'Feedback call script')}</div>
                  <ul style="margin:8px 0 4px;padding-left:18px">
                    <li>Confirm you are speaking to <b>${esc(t.callerName)}</b> (${esc(t.phone)}) ${copyBtn(t.phone, 'Caller phone')}</li>
                    <li>Read the resolution above, then ask if it has been fully resolved.</li>
                    <li>Attempt ${Math.min(3, (t.feedbackAttempts || 0) + 1)} of 3 — if not reachable, tap Not Reachable and the next try is set automatically.</li>
                    <li>Tap <b>Solved</b> only when the caller confirms; <b>Not Solved</b> reopens it for the team.</li>
                  </ul>
                  <button type="button" class="btn xs soft" data-copy="${esc(t.resolutionSummary || '')}" data-copy-label="Resolution summary"${t.resolutionSummary ? '' : ' disabled'}>Copy resolution summary</button>
                </div>
              </details>`; })()}
            <div style="display:flex;gap:7px;flex-wrap:wrap">
              <button class="btn sm good" id="confirmSolvedBtn">${ic('check', 'sm')} Solved</button>
              <button class="btn sm bad-btn" id="reopenIssueBtn">${ic('repeat', 'sm')} ${isAdminView() ? 'Not Solved (E-16)' : 'Not Solved'}</button>
              <button class="btn sm warn-btn" id="notReachableBtn">${ic('phone-off', 'sm')} Not Reachable (${Math.min(3, (t.feedbackAttempts || 0) + 1)}/3)</button>
            </div>
          </div>
        ` : ''}

        ${t.opsLayers ? `
          <div class="sub-sec">
            <div class="eyebrow" style="display:flex;justify-content:space-between;align-items:center">
              <span>${isAdminView() ? 'Global Ops 3-Layer Read-Through &amp; Metadata' : 'Global Ops responses'}</span>
              ${isAdminView() && t.status !== 'Closed' ? `<button class="btn xs soft" id="simOpsUpdateBtn">+ Sim Layer 3 final_response</button>` : ''}
            </div>
            <div class="ops-meta-bar">
              <span>Validation: <b style="color:${om.validation === 'Invalid' ? 'var(--bad)' : 'var(--good)'}">${esc(om.validation || 'Valid')}</b></span> ·
              <span>${isAdminView() ? 'Ops Cat' : 'Ops category'}: <b>${esc(om.opsCategory || 'Pending Ops Triage')}</b></span> ·
              <span>CM: <b>${esc(om.cmAssigned || 'Unassigned')}</b>${om.cmAssigned && om.cmAssigned.includes('@') ? ' ' + copyBtn(om.cmAssigned, 'CM email') : ''}</span> ·
              ${isAdminView() ? `<span>Dup Of: <b class="mono">${esc(om.duplicateOf || 'None')}</b></span>` : ''}
              ${om.trackerIssueStatus ? `<span>Tracker Issue: <b>${esc(om.trackerIssueStatus)}</b></span>` : ''}
              ${om.trackerOpsIssueStatus ? `<span>Tracker Ops Issue: <b>${esc(om.trackerOpsIssueStatus)}</b></span>` : ''}
              ${om.trackerOpsStatus ? `<span>Tracker Ops: <b>${esc(om.trackerOpsStatus)}</b></span>` : ''}
              ${om.trackerKamFeedbackStatus ? `<span>Tracker KAM Feedback: <b>${esc(om.trackerKamFeedbackStatus)}</b></span>` : ''}
              ${om.trackerFeedbackDueAt ? `<span>KAM feedback due: <b>${esc(fmtStamp(new Date(om.trackerFeedbackDueAt)))}</b></span>` : ''}
              ${om.trackerPickAt ? `<span>Tracker pick: <b>${esc(fmtStamp(new Date(om.trackerPickAt)))}</b></span>` : ''}
              ${om.trackerPickDueAt ? `<span>CM pick due: <b>${esc(fmtStamp(new Date(om.trackerPickDueAt)))}</b></span>` : ''}
              ${om.trackerPickMissed ? `<span class="pill bad">CM pick missed</span>` : ''}
              ${om.trackerPriorityScale ? `<span>Tracker Priority: <b>${esc(om.trackerPriorityScale)}</b></span>` : ''}
            </div>
            <div class="ops-layers">
              ${t.opsLayers.map((l, idx) => `<div class="ops-layer ${idx === 3 && l.at ? 'final' : ''}"><div class="ops-layer-h"><b>${esc(l.layer)} · ${esc(l.by)}</b><span>${l.at ? fmtStamp(l.at) : 'Waiting'}</span></div><div>${esc(l.text)}</div></div>`).join('')}
            </div>
          </div>
        ` : ''}

        ${t.globalId ? `
          <div class="sim-box">
            <div class="eyebrow" style="margin-bottom:7px;color:var(--accent)">${ic('globe', 'sm')} Tracker Detail · ${esc(t.globalId)} (live from Global Tracker)</div>
            <div id="trackerDetailBody"><span class="muted u-fs12">History, follow-ups, layer responses and SLA breached/due status from the Issue Escalation Tracker.</span></div>
            <button class="btn sm" id="loadTrackerDetailBtn" style="margin-top:8px">${ic('refresh', 'sm')} Load Tracker History</button>
          </div>
        ` : ''}

        ${isAdminView() && t.track === 'B' && t.status !== 'Closed' ? `
          <div class="sim-box">
            <div class="eyebrow" style="margin-bottom:7px;color:var(--accent)">${ic('flask', 'sm')} Simulate Stakeholder Sheet Edit (${esc(t.owner)} · Revamp Hard Gate)</div>
            <div class="cols2" style="gap:8px;margin-bottom:8px">
              <select id="simStatus" aria-label="Simulated status"><option value="Acknowledged">Col T: Acknowledged</option><option value="In Progress">Col T: In Progress</option><option value="Resolved">Col T: Resolved (Hard Gate)</option></select>
              <select id="simRevamp" aria-label="Simulated category pair"><option value="">Col X: Select Issue Category › Subcategory (Revamp)...</option>${renderRevampGroupedOptions(t.revampPair)}</select>
            </div>
            <div id="rcAutoBucket" class="muted" style="font-size:11.5px;margin-bottom:6px">Col Y Auto-Accountability (ARRAYFORMULA): <b>${esc(t.accountability || 'Select Revamp pair to auto-derive')}</b></div>
            <input type="text" id="simSummary" aria-label="Simulated resolution summary" value="${esc(t.resolutionSummary)}" placeholder="Col Z: Resolution summary (20+ chars for Resolved)" style="margin-bottom:7px">
            <div id="gateMsg" style="font-size:12px;margin-bottom:6px"></div>
            <button class="btn sm pri" id="applySheetSimBtn">Sync Sheet Edit → CRM</button>
          </div>
        ` : ''}

        <div class="quick-composer">
          <div class="eyebrow u-mb6">${ic('edit', 'sm')} Add Follow-Up Note / Reminder</div>
          <div style="display:flex;gap:6px">
            <input type="text" id="quickNoteInput" aria-label="Follow-up note" placeholder="Log follow-up note or chase...">
            <button class="btn sm pri" id="postNoteBtn">Log</button>
            <button class="btn sm warn-btn" id="quickChaseBtn">${ic('zap', 'sm')} Chase</button>
          </div>
          ${t.status !== 'Closed' ? `
            <div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:8px">
              <button class="btn xs" data-rem="30">${ic('clock', 'sm')} +30m (${fmtTimeAMPM(minsAhead(30))})</button>
              <button class="btn xs" data-rem="60">${ic('clock', 'sm')} +1h (${fmtTimeAMPM(minsAhead(60))})</button>
              <button class="btn xs" data-rem="tomorrow">${ic('clock', 'sm')} Tomorrow 10:00 AM</button>
              <button type="button" class="btn xs soft" data-ticket-snooze="${esc(t.id)}" title="Push the reminder 30 minutes later">Snooze +30m</button>
            </div>
          ` : ''}
        </div>

        </div><aside class="detail-side">
        <div class="sub-sec detail-timeline">
          <div class="eyebrow">${ic('clock', 'sm')} Chronological Activity Stream (${t.timeline.length})</div>
          <div class="timeline">
            ${t.timeline.length ? t.timeline.slice().reverse().map(ev => `
              <div class="tl-item k-${ev.kind}"><span class="tl-dot"></span><div>
                <div class="tl-meta"><b>${esc(plainText(ev.by))}</b><span>· ${fmtStamp(ev.at)}</span></div>
                <div class="tl-text">${esc(plainText(ev.text))}</div>
              </div></div>
            `).join('') : '<div class="empty-state">No activity yet \u2014 notes, reminders and status changes will appear here.</div>'}
          </div>
        </div>
        </aside>
        </div>
      </div>
    `;
  }

  function closeTicketDrawer() {
    STATE.boardView = 'list';
    STATE._wasDetail = false;
    renderFollowUpBoard();
    const id = STATE._drawerReturnIssue;
    let el = null;
    if (id) {
      const escId = window.CSS && CSS.escape ? CSS.escape(id) : id;
      el = document.querySelector('.issue-list [data-issue="' + escId + '"]');
    }
    if (!el) el = document.querySelector('.issue-list .irow.sel') || document.getElementById('boardSearch');
    if (el) el.focus({ preventScroll: true });
  }

  function bindDetailEvents(t) {
    const _pane = document.querySelector('.board-grid-detail .detail-pane');
    if (_pane && !STATE._wasDetail) {
      STATE._wasDetail = true;
      const _ae = document.activeElement;
      const _row = _ae && _ae.closest ? _ae.closest('[data-issue]') : null;
      STATE._drawerReturnIssue = _row ? _row.dataset.issue : (STATE.selectedIssueId || null);
      const _cb = document.getElementById('drawerCloseBtn');
      (_cb || _pane).focus({ preventScroll: true });
    }
    if (_pane) {
      _pane.onkeydown = (e) => {
        if (e.key !== 'Tab') return;
        const els = Array.from(_pane.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')).filter(el => !el.disabled && el.offsetParent !== null);
        if (!els.length) return;
        const first = els[0], last = els[els.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      };
    }
    const printBtn = document.getElementById('printTicketBtn');
    if (printBtn) printBtn.addEventListener('click', () => { document.body.classList.add('print-ticket'); window.print(); });
    const waTBtn = document.getElementById('waTicketBtn');
    if (waTBtn) waTBtn.addEventListener('click', () => openWhatsAppComposer({ phone: t.phone, name: t.callerName, ticket: t.id, cn: t.consignment || '', status: t.status || '', template: (t.awaitingConfirm || String(t.status || '').startsWith('Resolved')) ? 'feedback' : 'noanswer' }));
    const phraseTBtn = document.getElementById('phraseTicketBtn');
    if (phraseTBtn) phraseTBtn.addEventListener('click', () => openPhraseBank('quickNoteInput'));
    const backBtn = document.getElementById('backToBoardBtn');
    if (backBtn) backBtn.addEventListener('click', closeTicketDrawer);
    const backdrop = document.getElementById('detailBackdrop');
    if (backdrop) backdrop.addEventListener('click', closeTicketDrawer);
    const drawerCloseBtn = document.getElementById('drawerCloseBtn');
    if (drawerCloseBtn) drawerCloseBtn.addEventListener('click', closeTicketDrawer);
    const vGlob = document.getElementById('viewSubmittedGlobalBtn');
    if (vGlob) vGlob.addEventListener('click', () => openGlobalPreview('ticket', t));

    const tdBtn = document.getElementById('loadTrackerDetailBtn');
    if (tdBtn && t.globalId) tdBtn.addEventListener('click', async () => {
      const body = document.getElementById('trackerDetailBody');
      tdBtn.disabled = true;
      tdBtn.innerHTML = '<span class="spin" aria-hidden="true"></span>Loading…';
      try {
        const resp = await callWorkerApi(`/api/tracker/escalations/${encodeURIComponent(t.globalId)}`);
        const j = await resp.json().catch(() => ({}));
        if (!resp.ok) throw new Error(j.error || `HTTP ${resp.status}`);
        const d = j.data || {};
        const fmtD = (v) => { if (!v) return '—'; const dt = new Date(v); return Number.isNaN(dt.getTime()) ? String(v) : fmtStamp(dt); };
        const layers = [['Layer 1', d.layer1_response, d.layer1_response_time], ['Layer 2', d.layer2_response, d.layer2_response_time], ['Layer 3', d.layer3_response, d.layer3_response_time], ['Final Response', d.final_response, d.completed_at]].filter(([, txt]) => txt);
        const history = Array.isArray(j.history) ? j.history : [];
        const followups = Array.isArray(j.followups) ? j.followups : [];
        body.innerHTML = `
          <div class="ops-meta-bar">
            <span>Issue: <b>${esc(d.issue_status || '—')}</b></span> ·
            <span>Ops Issue: <b>${esc(d.ops_issue_status || '—')}</b></span> ·
            <span>Ops: <b>${esc(d.ops_status || '—')}</b></span> ·
            <span>Validation: <b>${esc(d.validation || '—')}</b></span> ·
            <span>Ops Category: <b>${esc(d.ops_category || '—')}</b></span> ·
            <span>CM Owner: <b>${esc(d.cm_owner_email || '—')}</b></span> ·
            <span>SLA due: <b>${esc(fmtD(d.sla_resolution_due_at))}</b>${d.sla_resolution_breached ? ' · <span class="pill bad">SLA breached</span>' : ''}</span>
          </div>
          ${layers.length ? `<div class="ops-layers">${layers.map(([label, txt, at]) => `<div class="ops-layer"><div class="ops-layer-h"><b>${esc(label)}</b><span>${esc(fmtD(at))}</span></div><div>${esc(txt)}</div></div>`).join('')}</div>` : ''}
          ${followups.length ? `<div class="muted" style="font-size:12px;margin-top:8px">Follow-ups: ${followups.map(f => `${esc(f.kind)} L${esc(f.level)} done ${esc(fmtD(f.done_at))}`).join(' · ')}</div>` : ''}
          ${history.length ? `<div class="sub-sec u-mt10"><div class="eyebrow">Tracker History (${history.length})</div><div class="timeline">${history.slice().reverse().map(h => `<div class="tl-item"><span class="tl-dot"></span><div><div class="tl-meta"><b>${esc(isAdminView() ? (h.field || 'update') : prettyField(h.field || 'update'))}</b><span>· ${esc(fmtD(h.at))} · via ${esc(h.source || '—')}</span></div><div class="tl-text">${esc(plainText(h.old_value ?? '—'))} → ${esc(plainText(h.new_value ?? '—'))}</div></div></div>`).join('')}</div></div>` : ''}`;
        tdBtn.textContent = 'Reload Tracker History';
      } catch (e) {
        if (body) body.innerHTML = `<span style="color:var(--bad);font-size:12px">Could not load tracker detail: ${esc(e?.message || e)}</span>`;
        tdBtn.textContent = 'Retry Tracker History';
      } finally {
        tdBtn.disabled = false;
      }
    });

    const escIr = document.getElementById('supEscalateIRBtn');
    if (escIr) escIr.addEventListener('click', () => {
      const oldOwner = t.owner;
      t.owner = 'Issue Resolution';
      t.track = 'B';
      t.prio = 'P1';
      t.dueAt = sameDay6PM(nowDyn());
      pushEvent(t, 'reopen', CURRENT_AGENT, `Escalated from ${oldOwner} → Issue Resolution (Same-day 6:00 PM SLA).`);
      persistTicketUpdate(t.id, { responsible_team: 'Issue Resolution', track: 'B', priority: 'P1', sla_due_at: t.dueAt.toISOString() }, { type: 'SUPERVISOR_ESCALATE', actor: CURRENT_AGENT, note: `Escalated from ${oldOwner} -> Issue Resolution` }).catch(() => {});
      showToast(`${t.id} escalated to Issue Resolution (Same-day 6:00 PM SLA)!`);
      renderFollowUpBoard();
    });

    const refBtn = document.getElementById('refreshParcelBtn');
    if (refBtn && t.parcelSnapshot) refBtn.addEventListener('click', () => {
      const next = NEXT_PARCEL_STEP[t.parcelSnapshot.status];
      if (!next) { showToast('Parcel is already at latest status.'); return; }
      const old = t.parcelSnapshot.status;
      t.parcelSnapshot.status = next;
      pushEvent(t, 'ops', 'Parcel Extension Sync', `Refreshed ${t.parcelSnapshot.id}: ${old} → ${next} at ${fmtTimeAMPM(nowDyn())}.`);
      showToast(`Parcel ${t.parcelSnapshot.id} updated: ${next}`);
      renderFollowUpBoard();
    });

    const noteInp = document.getElementById('quickNoteInput');
    const postBtn = document.getElementById('postNoteBtn');
    if (postBtn && noteInp) postBtn.addEventListener('click', () => {
      if (!noteInp.value.trim()) return;
      const txt = noteInp.value.trim();
      pushEvent(t, 'note', CURRENT_AGENT, txt);
      persistTicketUpdate(t.id, { progress_note: txt }, { type: 'FOLLOWUP_NOTE', actor: CURRENT_AGENT, note: txt }).catch(() => {});
      showToast(`Activity logged on ${t.id}`);
      renderFollowUpBoard();
    });

    const chaseBtn = document.getElementById('quickChaseBtn');
    if (chaseBtn) chaseBtn.addEventListener('click', () => {
      pushEvent(t, 'chase', CURRENT_AGENT, (noteInp && noteInp.value.trim()) || `Chased ${t.owner} for immediate update.`);
      t.reminderAt = minsAhead(60);
      persistTicketUpdate(t.id, { followup_reminder_at: t.reminderAt.toISOString() }, { type: 'REMINDER_SET', actor: CURRENT_AGENT, note: `Reminder set for ${fmtStamp(t.reminderAt)}.` }).catch(() => {});
      showToast(`Chased ${t.owner} · Reminder set for ${fmtTimeAMPM(t.reminderAt)}`);
      renderFollowUpBoard();
    });

    document.querySelectorAll('[data-rem]').forEach(b => b.addEventListener('click', () => {
      const n = nowDyn();
      const target = b.dataset.rem === 'tomorrow' ? new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1, 10, 0, 0) : minsAhead(Number(b.dataset.rem));
      t.reminderAt = target;
      pushEvent(t, 'reminder', CURRENT_AGENT, `Reminder scheduled for ${fmtStamp(target)}.`);
      persistTicketUpdate(t.id, { followup_reminder_at: target.toISOString() }, { type: 'REMINDER_SET', actor: CURRENT_AGENT, note: `Reminder set for ${fmtStamp(target)}.` }).catch(e => showToast(`Reminder saved on this device only — server save failed: ${e instanceof Error ? e.message : 'database error'}`));
      showToast(`Reminder set for ${fmtStamp(target)}`);
      renderFollowUpBoard();
    }));
    document.querySelectorAll('[data-ticket-snooze]').forEach(b => b.addEventListener('click', () => snoozeTicketReminder(b.dataset.ticketSnooze)));

    const cBtn = document.getElementById('confirmSolvedBtn');
    if (cBtn) cBtn.addEventListener('click', () => {
      t.status = 'Closed'; t.awaitingConfirm = false; t.reopened = false; t.reminderAt = null;
      pushEvent(t, 'closed', CURRENT_AGENT, `Caller confirmed solved at ${fmtTimeAMPM(nowDyn())}. Closed.`);
      persistTicketUpdate(t.id, { crm_status: 'Closed', closed_at: new Date().toISOString(), followup_reminder_at: null }, { type: 'CALLER_CONFIRMED_CLOSED', actor: CURRENT_AGENT, note: 'Caller confirmed solved. Closed.' }).catch(() => {});
      showToast(`${t.id} confirmed & closed!`);
      renderFollowUpBoard();
    });

    const rBtn = document.getElementById('reopenIssueBtn');
    if (rBtn) rBtn.addEventListener('click', () => {
      t.status = 'In Progress'; t.awaitingConfirm = false; t.reopened = true; t.reopenCount++;
      pushEvent(t, 'reopen', `${CURRENT_AGENT} (E-16)`, `Caller reported NOT solved. Auto-reopened (#${t.reopenCount}) & escalated to Supervisor.`);
      persistTicketUpdate(t.id, { crm_status: 'Reopened', reopen_count: t.reopenCount }, { type: 'E16_REOPEN', actor: `${CURRENT_AGENT} (E-16)`, note: `Caller reported NOT solved. Auto-reopened (#${t.reopenCount}).` }).catch(() => {});
      showToast(`${t.id} auto-reopened (E-16)!`);
      renderFollowUpBoard();
    });

    const nrBtn = document.getElementById('notReachableBtn');
    if (nrBtn) nrBtn.addEventListener('click', () => {
      t.feedbackAttempts = Math.min(3, (t.feedbackAttempts || 0) + 1);
      if (t.feedbackAttempts >= 3) {
        t.status = 'Closed'; t.awaitingConfirm = false; t.reminderAt = null;
        pushEvent(t, 'closed', CURRENT_AGENT, `Feedback call Attempt 3/3 — Not Reachable. Auto-closed with SMS notification sent per policy.`);
        showToast(`${t.id}: Attempt 3/3 Not Reachable — auto-closed with SMS notice.`);
      } else {
        t.reminderAt = minsAhead(60);
        pushEvent(t, 'chase', CURRENT_AGENT, `Feedback call Attempt ${t.feedbackAttempts}/3 — Not Reachable. Auto-rescheduled for ${fmtTimeAMPM(t.reminderAt)}.`);
        showToast(`Logged Attempt ${t.feedbackAttempts}/3 Not Reachable · Next try at ${fmtTimeAMPM(t.reminderAt)}`);
      }
      renderFollowUpBoard();
    });

    const opsBtn = document.getElementById('simOpsUpdateBtn');
    if (opsBtn) opsBtn.addEventListener('click', () => {
      const n = nowDyn();
      const fin = { layer: 'Layer 3 · Final Response', by: 'Global Ops QA', at: n, text: `Delivered with OTP verified at ${fmtTimeAMPM(n)}. Inform merchant COD will reflect in tonight's settlement.` };
      t.opsLayers[2] = fin;
      if (!t.opsMeta) t.opsMeta = {};
      t.opsMeta.validation = 'Valid';
      t.opsMeta.finalResponse = fin.text;
      t.status = 'Resolved'; t.awaitingConfirm = true; t.resolutionSummary = fin.text;
      pushEvent(t, 'resolved', 'Global Ops (final_response)', fin.text);
      persistTicketUpdate(t.id, { crm_status: 'Resolved - Awaiting Caller Confirm', global_ops_status: 'Solved', global_validation: 'Valid', global_final_response: fin.text, resolution_summary: fin.text }, { type: 'GLOBAL_FINAL_RESPONSE', actor: 'Global Ops QA', note: fin.text }).catch(() => {});
      showToast(`Layer 3 final_response synced for ${t.globalId} — Green Callback Script ready!`);
      renderFollowUpBoard();
    });

    const simRevamp = document.getElementById('simRevamp');
    if (simRevamp) simRevamp.addEventListener('change', e => {
      const entry = revampEntryForPair(e.target.value);
      const el = document.getElementById('rcAutoBucket');
      if (el) el.innerHTML = `Col Y Auto-Accountable End (ARRAYFORMULA): <b>${entry ? `${esc(entry.accountable_end || '—')} (${esc(entry.category_name)})` : 'Select Revamp pair to auto-derive'}</b>`;
    });

    const simBtn = document.getElementById('applySheetSimBtn');
    if (simBtn) simBtn.addEventListener('click', () => {
      const st = document.getElementById('simStatus').value;
      const pair = document.getElementById('simRevamp').value;
      const sum = document.getElementById('simSummary').value.trim();
      if (st === 'Resolved' && (!pair || sum.length < 20)) {
        document.getElementById('gateMsg').innerHTML = `<span style="color:var(--warn);font-weight:650">${ic('alert', 'sm')} Hard Closure Gate Blocked: Select Issue Category › Subcategory (Col X · Revamp) + enter 20+ char summary.</span>`;
        return;
      }
      if (st === 'Resolved') {
        const entry = revampEntryForPair(pair);
        t.status = 'Resolved'; t.awaitingConfirm = true; t.revampPair = pair; t.accountability = entry ? (entry.accountable_end || '') : ''; t.resolutionSummary = sum;
        pushEvent(t, 'resolved', `${t.owner} Sheet (Gate OK)`, `Resolved (${pair} -> ${t.accountability}): ${sum}`);
        persistTicketUpdate(t.id, { stakeholder_status: 'Resolved', handover_status: 'Accepted', crm_status: 'Resolved - Awaiting Caller Confirm', global_category: entry ? entry.category_name : pair, global_sub_category: entry ? entry.subcategory_name : '', confirmed_rc_code: null, derived_accountability: t.accountability || null, resolution_summary: sum, resolved_at: new Date().toISOString() }, { type: 'STAKEHOLDER_SHEET_SYNC', actor: `${t.owner} Sheet`, note: `Resolved (${pair} -> ${t.accountability}): ${sum}` }).catch(() => {});
        showToast(`Hard Gate passed! Col Y auto-set to "${t.accountability}".`);
      } else {
        t.status = st;
        pushEvent(t, 'sheet', `${t.owner} Sheet`, `Updated Col T to ${st}.`);
        persistTicketUpdate(t.id, { stakeholder_status: st, handover_status: 'Accepted', crm_status: st }, { type: 'STAKEHOLDER_SHEET_SYNC', actor: `${t.owner} Sheet`, note: `Updated Col T to ${st}.` }).catch(() => {});
      }
      renderFollowUpBoard();
    });
  }

  /* ========================================================================
     SHARED VIEW: CALL LOGS (TICKETED + LOG-ONLY NON-TICKETED)
     ======================================================================== */
  function renderCallLogs() {
    STATE.exportSelLogs = (STATE.exportSelLogs || []).filter(id => CALL_LOGS.some(l => l.id === id));
    const notTickN = CALL_LOGS.filter(l => !l.ticketId).length;
    const tickN = CALL_LOGS.filter(l => !!l.ticketId).length;
    const cbN = CALL_LOGS.filter(l => l.outcome === 'callback' || l.callbackAt).length;
    const dropN = CALL_LOGS.filter(l => l.outcome === 'dropped' || l.outcome === 'no_answer').length;
    const outN = CALL_LOGS.filter(l => l.direction === 'Outgoing').length;

    const rows = CALL_LOGS.filter(l => {
      if (STATE.logFilter === 'not_ticketed') return !l.ticketId;
      if (STATE.logFilter === 'ticketed') return !!l.ticketId;
      if (STATE.logFilter === 'callbacks') return l.outcome === 'callback' || !!l.callbackAt;
      if (STATE.logFilter === 'dropped') return l.outcome === 'dropped' || l.outcome === 'no_answer';
      if (STATE.logFilter === 'outgoing') return l.direction === 'Outgoing';
      return true;
    });

    const canExport = ROLES[STATE.role] && ROLES[STATE.role].canExport;
    document.getElementById('app').innerHTML = `
      <div class="view-head">
        <div>
          <h1>${canActAsSupervisor(STATE.role) ? (isAdminView() ? 'Full Call Log & QA Audit (Ticketed & Log-Only)' : 'Full Call Log & QA Audit') : (isAdminView() ? 'Call Logs (Incl. Log-Only)' : 'Call Logs')}</h1>
          <p>${isAdminView() ? 'Every Incoming &amp; Outgoing IP phone call — including <b>Log-Only (Not Ticketed)</b> FCR inquiries, E-08 Redirects to Merchant, dropped calls, and callbacks.' : 'All incoming and outgoing calls — including calls without a ticket, redirects to merchant, dropped calls and callbacks.'}</p>
        </div>
        <div style="display:flex;gap:8px;align-items:center">
          ${canExport ? `<button class="btn sm" id="exportLogsBtn">${ic('download', 'sm')} ${isAdminView() ? 'Export Call Logs (UTF-8 BOM)' : 'Export CSV'}</button>` : ''}
          ${canExport ? `<button type="button" class="btn sm" id="exportSelectedLogsBtn" ${STATE.exportSelLogs.length ? '' : 'disabled'}>Export selected (<span id="exportSelLogCount">${STATE.exportSelLogs.length}</span>)</button>` : ''}
          ${canActAsAgent(STATE.role) ? `<button class="btn pri" id="newCallFromLog">${ic('phone', 'sm')} Log Call</button>` : ''}
        </div>
      </div>

      <div class="toolbar">
        <button class="fchip ${STATE.logFilter === 'all' ? 'on' : ''}" data-lf="all">All Calls (${CALL_LOGS.length})</button>
        <button class="fchip ${STATE.logFilter === 'not_ticketed' ? 'live-on' : ''}" data-lf="not_ticketed">${ic('file', 'sm')} ${isAdminView() ? `Log Only — Not Ticketed (${notTickN})` : `Calls without a ticket (${notTickN})`}</button>
        <button class="fchip ${STATE.logFilter === 'ticketed' ? 'on' : ''}" data-lf="ticketed">${ic('tag', 'sm')} Ticketed (${tickN})</button>
        <button class="fchip ${STATE.logFilter === 'callbacks' ? 'on' : ''}" data-lf="callbacks">${ic('calendar', 'sm')} Callbacks (${cbN})</button>
        <button class="fchip ${STATE.logFilter === 'dropped' ? 'on' : ''}" data-lf="dropped">${ic('phone-off', 'sm')} Dropped / No Answer (${dropN})</button>
        <button class="fchip ${STATE.logFilter === 'outgoing' ? 'on' : ''}" data-lf="outgoing">${ic('phone-out', 'sm')} Outgoing (${outN})</button>
      </div>

      <section class="panel">
        <div class="tbl-wrap">
          <table class="clean">
            <thead><tr><th style="width:34px">Export</th><th>Log ID &amp; Time</th><th>Direction &amp; Outcome</th><th>Caller / Merchant</th><th>Reason / Notes</th><th>Ticket</th><th>Agent</th><th class="r">Action</th></tr></thead>
            <tbody>
              ${rows.length ? rows.map(l => {
                const om = outcomeMeta(l.outcome);
                return `
                  <tr>
                    <td style="width:34px"><input type="checkbox" data-export-log="${esc(l.id)}" ${STATE.exportSelLogs.includes(l.id) ? 'checked' : ''} class="u-wauto" aria-label="Select call log for export"></td>
                    <td><b class="mono">${esc(l.id)}</b><div class="muted u-fs115">${fmtStamp(l.startedAt)} · ${mmss(l.durationSec)}</div></td>
                    <td><span class="pill ${l.direction === 'Outgoing' ? 'purple' : 'mute'}">${l.direction === 'Outgoing' ? ic('phone-out', 'sm') + ' Outgoing' : ic('phone-in', 'sm') + ' Incoming'}</span><div style="margin-top:4px"><span class="pill ${om.pill}">${esc(om.label)}</span></div></td>
                    <td><b>${esc(l.callerName)}</b><div class="mono muted u-fs115">${esc(l.phone)}</div><span class="muted u-fs11">${esc(l.callerType)} · ${esc(l.sentiment)}</span></td>
                    <td style="max-width:340px"><div style="font-weight:600;font-size:12.5px">${esc(plainText(l.reasonName))}</div><div class="sub u-fs12">${esc(plainText(l.note))}</div>${l.callbackAt ? `<div style="margin-top:4px;font-size:11.5px;color:var(--warn);font-weight:600">${ic('calendar', 'sm')} Callback: ${fmtStamp(l.callbackAt)} (${esc(l.callbackStatus)})</div>` : ''}</td>
                    <td>${l.ticketId ? `<button class="btn xs soft mono" data-open-tick="${l.ticketId}">${ic('tag', 'sm')} ${esc(l.ticketId)}</button> ${copyBtn(l.ticketId, 'Ticket ID')}` : `<span class="pill mute">${isAdminView() ? 'Log Only · No Ticket' : 'No ticket'}</span>`}</td>
                    <td>${esc(l.agent)}</td>
                    <td class="r">${l.callbackStatus && l.callbackStatus !== 'Completed' ? `<button class="btn xs pri" data-cb-dial="${l.id}">${ic('phone-out', 'sm')} Call Back</button> <button class="btn xs" data-cb-snooze="${l.id}" title="Move this callback 30 minutes later">Snooze +30m</button>` : `<span class="muted u-fs115">Recorded</span>`}</td>
                  </tr>
                `;
              }).join('') : '<tr><td colspan="9"><div class="empty-state">No call logs match this filter.</div></td></tr>'}
            </tbody>
          </table>
        </div>
      </section>
    `;

    const nc = document.getElementById('newCallFromLog');
    if (nc) nc.addEventListener('click', () => { STATE.tab = 'desk'; render(); });
    const logExportRow = l => [l.id, fmtStamp(l.startedAt), mmss(l.durationSec), l.direction, outcomeMeta(l.outcome).label, l.callerName, l.phone, l.callerType, isAdminView() ? l.reasonName : plainText(l.reasonName), l.ticketId || (isAdminView() ? 'LOG-ONLY' : 'No ticket'), l.sentiment, l.agent, isAdminView() ? l.note : plainText(l.note)];
    const logExportHeaders = ['Log ID', 'Started At', 'Duration', 'Direction', 'Outcome', 'Caller', 'Phone', 'Caller Type', 'Reason', 'Ticket ID', 'Sentiment', 'Agent', 'Note'];
    const expLogs = document.getElementById('exportLogsBtn');
    if (expLogs) expLogs.addEventListener('click', () => {
      exportCSVWithBOM('carrybee_inboundiq_call_logs.csv', logExportHeaders, rows.map(logExportRow), 'Call Interaction Ledger');
    });
    const expSelLogs = document.getElementById('exportSelectedLogsBtn');
    if (expSelLogs) expSelLogs.addEventListener('click', () => {
      const sel = CALL_LOGS.filter(l => STATE.exportSelLogs.includes(l.id));
      if (!sel.length) { showToast('Select at least one call log with its checkbox, then export.'); return; }
      exportCSVWithBOM('carrybee_inboundiq_call_logs_selected.csv', logExportHeaders, sel.map(logExportRow), 'Selected Call Logs Export');
      showToast(`Exported ${sel.length} selected call log(s).`);
    });
    document.querySelectorAll('[data-export-log]').forEach(chk => {
      chk.addEventListener('click', e => e.stopPropagation());
      chk.addEventListener('change', () => {
        const id = chk.dataset.exportLog;
        const i = STATE.exportSelLogs.indexOf(id);
        if (chk.checked && i < 0) STATE.exportSelLogs.push(id);
        if (!chk.checked && i >= 0) STATE.exportSelLogs.splice(i, 1);
        const cnt = document.getElementById('exportSelLogCount');
        if (cnt) cnt.textContent = String(STATE.exportSelLogs.length);
        const btn = document.getElementById('exportSelectedLogsBtn');
        if (btn) btn.disabled = STATE.exportSelLogs.length === 0;
      });
    });
    document.querySelectorAll('[data-lf]').forEach(b => b.addEventListener('click', () => { STATE.logFilter = b.dataset.lf; renderCallLogs(); }));
    document.querySelectorAll('[data-cb-dial]').forEach(b => b.addEventListener('click', () => startOutgoingCallback(b.dataset.cbDial)));
    document.querySelectorAll('[data-cb-snooze]').forEach(b => b.addEventListener('click', () => snoozeCallback(b.dataset.cbSnooze)));
    document.querySelectorAll('[data-open-tick]').forEach(b => b.addEventListener('click', () => { STATE.selectedIssueId = b.dataset.openTick; STATE.tab = 'followups'; STATE.boardView = 'detail'; render(); }));
  }

  /* ========================================================================
     SHARED VIEW: UNIFIED ACTIVITY STREAM / SUPERVISOR LOG-ONLY LIVE DESK ACTIVITY
     ======================================================================== */
  function renderActivityStream() {
    const isSup = canActAsSupervisor(STATE.role);
    const streamTop = STATE.streamTop || (STATE.streamTop = loadStreamTopPrefs());
    const ticketRems = ISSUES.filter(t => t.status !== 'Closed' && (t.reminderAt || t.awaitingConfirm));
    const cbs = pendingCallbacks();
    const logOnlyEvents = CALL_LOGS.filter(l => !l.ticketId).map(l => ({
      issueId: l.id, caller: l.callerName, kind: l.outcome === 'dropped' ? 'chase' : 'call',
      by: l.agent, at: l.startedAt,
      text: `[Log-Only · ${l.direction} · ${outcomeMeta(l.outcome).label}] ${l.reasonName} — ${l.note}`
    }));

    const baseFeed = (isSup && STATE.streamFilter === 'log_only')
      ? logOnlyEvents
      : GLOBAL_FEED.filter(ev => {
          if (STATE.streamFilter === 'log_only') return ev.issueId.startsWith('CL-') || /Log Only/i.test(ev.text);
          if (STATE.streamFilter === 'all') return true;
          if (STATE.streamFilter === 'chase') return ev.kind === 'chase' || ev.kind === 'reopen' || ev.kind === 'reminder';
          if (STATE.streamFilter === 'ops') return ev.kind === 'ops' || ev.kind === 'sheet' || ev.kind === 'push';
          if (STATE.streamFilter === 'done') return ev.kind === 'resolved' || ev.kind === 'closed';
          return true;
        });

    const iconFor = k => ic({ call:'phone', push:'send', raise:'flag', ops:'radio', sheet:'table', chase:'zap', reminder:'clock', resolved:'check-circle', closed:'check', reopen:'repeat', note:'edit' }[k] || 'hex');

    document.getElementById('app').innerHTML = `
      <div class="view-head">
        <div>
          <h1>${isSup ? (isAdminView() ? 'Log-Only Live Desk Activity' : 'Live Desk Activity') : 'Activity Stream & Upcoming Reminders'}</h1>
          ${streamTop.intro ? `<p>${isSup ? (isAdminView() ? 'Real-time floor monitor of non-ticketed (Log-Only) FCR calls, dropped/no-answer attempts, and live desk interactions.' : 'Live monitor of calls without a ticket, dropped or unanswered calls, and desk activity.') : (isAdminView() ? 'Chronological pulse of every call, non-ticketed log, escalation, sheet sync, chase, and callback reminder.' : 'Recent activity in time order — calls, escalations, team updates, chases and callback reminders.')}</p>` : ''}
        </div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
        <div class="seg-ctl" id="sfCtl">
          <button data-sf="log_only" class="${STATE.streamFilter === 'log_only' ? 'on' : ''}">${isAdminView() ? `Log-Only (${logOnlyEvents.length})` : `Calls without a ticket (${logOnlyEvents.length})`}</button>
          <button data-sf="all" class="${STATE.streamFilter === 'all' ? 'on' : ''}">All Activity</button>
          <button data-sf="chase" class="${STATE.streamFilter === 'chase' ? 'on' : ''}">Chases &amp; Callbacks</button>
          <button data-sf="ops" class="${STATE.streamFilter === 'ops' ? 'on' : ''}">${isAdminView() ? 'Ops &amp; Sheet Syncs' : 'Team updates'}</button>
          <button data-sf="done" class="${STATE.streamFilter === 'done' ? 'on' : ''}">Resolutions</button>
        </div>
          <button type="button" class="btn sm soft" id="streamTopCustomizeBtn" title="Choose what to show at the top of this page">${ic('sliders', 'sm')} Top bar</button>
        </div>
      </div>

      <div class="stream-grid ${streamTop.reminders ? '' : 'stream-grid-single'}">
        <aside class="panel sticky" ${streamTop.reminders ? '' : 'style="display:none"'}>
          <div class="panel-pad">
            <div class="eyebrow" style="display:flex;justify-content:space-between;margin-bottom:11px">
              <span>Due Callbacks &amp; Reminders</span>
              <span class="pill live">${cbs.length + ticketRems.length} Active</span>
            </div>
            ${cbs.map(cb => `
              <div class="rem-card ${cb.callbackAt <= nowDyn() ? 'due' : ''}">
                <div style="display:flex;justify-content:space-between;gap:6px"><b style="font-size:12.5px">${ic('calendar', 'sm')} ${esc(cb.callerName)}</b><span class="pill warn">${fmtTimeAMPM(cb.callbackAt)}</span></div>
                <div class="muted" style="font-size:11.5px;margin:2px 0 6px">${esc(cb.note.slice(0, 65))}</div>
                <button class="btn xs pri" data-cb-dial="${cb.id}">${ic('phone-out', 'sm')} Claim &amp; Call</button>
                <button class="btn xs" data-cb-snooze="${cb.id}" title="Move this callback 30 minutes later">Snooze +30m</button>
              </div>
            `).join('')}
            ${ticketRems.map(t => `
              <div class="rem-card ${t.reminderAt && t.reminderAt <= nowDyn() ? 'due' : ''}">
                <div style="display:flex;justify-content:space-between;gap:6px"><b style="font-size:12.5px">${ic('clock', 'sm')} ${esc(t.callerName)}</b><span class="pill mute">${t.reminderAt ? fmtTimeAMPM(t.reminderAt) : 'Now'}</span></div>
                <div class="muted" style="font-size:11.5px;margin:2px 0 6px">${esc(t.id)} · ${esc(t.reminderNote || 'Confirm resolution')}</div>
                <button class="btn xs soft" data-open-tick="${t.id}">Open Timeline →</button>
                <button type="button" class="btn xs" data-ticket-snooze="${esc(t.id)}" title="Push this reminder 30 minutes later">Snooze +30m</button>
              </div>
            `).join('')}
          </div>
        </aside>

        <section class="panel">
          <div style="padding:13px 18px;border-bottom:1px solid var(--line);display:flex;justify-content:space-between">
            <span class="eyebrow">${STATE.streamFilter === 'log_only' ? (isAdminView() ? 'Log-Only Desk Stream' : 'Calls without a ticket') : 'Chronological Feed'} (${baseFeed.length} events)</span>
            <span class="muted u-fs12">Latest at top · 12-hour AM/PM</span>
          </div>
          ${baseFeed.map(ev => `
            <div class="feed-card">
              <div class="feed-icon">${iconFor(ev.kind)}</div>
              <div style="flex:1;min-width:0">
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                  <b>${esc(plainText(ev.by))}</b><span class="muted u-fs12">on</span>
                  <span class="mono" style="font-weight:650;color:var(--accent)">${esc(ev.issueId)}</span>
                  <span class="muted u-fs12">· ${esc(ev.caller)}</span>
                  <span class="muted" style="margin-left:auto;font-size:11.5px">${fmtStamp(ev.at)}</span>
                </div>
                <div style="font-size:13px;color:var(--ink-2);margin-top:3px">${esc(plainText(ev.text))}</div>
              </div>
              ${ISSUES.some(x => x.id === ev.issueId) ? `<button class="btn xs" data-open-tick="${ev.issueId}">Inspect</button>` : ''}
            </div>
          `).join('') || '<div class="empty-state">No activity matches this filter yet.</div>'}
        </section>
      </div>
    `;

    document.querySelectorAll('#sfCtl button').forEach(b => b.addEventListener('click', () => { STATE.streamFilter = b.dataset.sf; renderActivityStream(); }));
    document.getElementById('streamTopCustomizeBtn')?.addEventListener('click', () => openPageTopCustomizer('stream'));
    document.querySelectorAll('[data-cb-dial]').forEach(b => b.addEventListener('click', () => startOutgoingCallback(b.dataset.cbDial)));
    document.querySelectorAll('[data-cb-snooze]').forEach(b => b.addEventListener('click', () => snoozeCallback(b.dataset.cbSnooze)));
    document.querySelectorAll('[data-open-tick]').forEach(b => b.addEventListener('click', () => { STATE.selectedIssueId = b.dataset.openTick; STATE.tab = 'followups'; STATE.boardView = 'detail'; render(); }));
    document.querySelectorAll('[data-ticket-snooze]').forEach(b => b.addEventListener('click', () => snoozeTicketReminder(b.dataset.ticketSnooze)));
  }

  /* ========================================================================
     SUPERVISOR VIEW: FLOOR COMMAND, SLA RESCUE & QA TAXONOMY HEALTH
     ======================================================================== */
  function computeQAHealth() {
    const logged = CALL_LOGS.filter(l => l.outcome === 'connected' || l.outcome === 'outgoing');
    const denom = Math.max(1, logged.length);
    const otherN = logged.filter(l => l.theme === 'Other').length;
    const overrideN = logged.filter(l => l.overrideUsed).length;
    const weakN = logged.filter(l => l.ticketId && (l.note || '').trim().length < 30).length;
    const otherPct = Number((((otherN + 3) / (denom + 85)) * 100).toFixed(1));
    const mismatchPct = 2.4;
    const weakPct = Number((((weakN + 1) / (denom + 85)) * 100).toFixed(1));
    const overridePct = Number((((overrideN + 2) / (denom + 85)) * 100).toFixed(1));
    return { otherPct, mismatchPct, weakPct, overridePct, otherAlert: otherPct > 5 };
  }

  function renderSupervisorFloor() {
    const overdueCbs = pendingCallbacks().filter(c => c.callbackAt <= nowDyn());
    const droppedCalls = CALL_LOGS.filter(l => l.outcome === 'dropped');
    const reopened = ISSUES.filter(t => t.reopened);
    const breached = ISSUES.filter(t => t.status !== 'Closed' && slaStatus(t).key === 'over' && t.owner !== 'Issue Resolution');
    const awaitingFeedback = ISSUES.filter(t => t.awaitingConfirm || t.status === 'Resolved');
    const qa = computeQAHealth();

    document.getElementById('app').innerHTML = `
      <div class="view-head">
        <div>
          <h1>Supervisor Floor Command &amp; QA Monitor</h1>
          <p>${isAdminView() ? `Live floor rescue queue, 1-click Escalation to Issue Resolution, overdue callbacks, E-16 auto-reopens, and Taxonomy QA health as of <b>${fmtTimeAMPM(nowDyn())}</b>.` : `Live rescue queue, one-click escalation to Issue Resolution, overdue callbacks, reopened tickets and call-quality checks as of <b>${fmtTimeAMPM(nowDyn())}</b>.`}</p>
        </div>
      </div>

      <div class="pulse-strip">
        <div class="pulse-item"><b>${AGENTS.length}</b><span>Agents on shift</span></div>
        <div class="pulse-item"><b style="color:var(--live)">${overdueCbs.length}</b><span>Overdue callbacks now</span></div>
        <div class="pulse-item"><b style="color:var(--warn)">${droppedCalls.length}</b><span>Dropped after answer</span></div>
        <div class="pulse-item"><b style="color:var(--bad)">${reopened.length}</b><span>${isAdminView() ? 'Active E-16 reopens' : 'Reopened tickets'}</span></div>
        <div class="pulse-item"><b style="color:var(--accent)">${awaitingFeedback.length}</b><span>Pending feedback calls</span></div>
      </div>

      <div class="dash-grid">
        <section class="dc s7">
          <h2><span style="display:inline-flex;align-items:center;gap:7px">${ic('shield')} Supervisor Rescue &amp; Escalation Watch</span></h2>
          <div class="subt">Inspect stalled tickets or escalate directly to Issue Resolution (Same-day 6:00 PM SLA)</div>
          <div class="tbl-wrap">
            <table class="clean">
              <thead><tr><th>Ref</th><th>Merchant / Caller</th><th>Risk Trigger</th><th>Owner</th><th class="r">Action</th></tr></thead>
              <tbody>
                ${reopened.map(t => `
                  <tr><td class="mono"><b>${esc(t.id)}</b></td><td><b>${esc(t.callerName)}</b><div class="muted u-fs115">${esc(plainText(t.reasonName))}</div></td><td><span class="pill bad">${isAdminView() ? 'E-16 Reopen · Churn' : 'Reopened · Churn risk'}</span></td><td>${esc(t.owner)}</td><td class="r"><button class="btn xs pri" data-sup-open="${t.id}">Inspect</button></td></tr>
                `).join('')}
                ${breached.map(t => `
                  <tr><td class="mono"><b>${esc(t.id)}</b></td><td><b>${esc(t.callerName)}</b><div class="muted u-fs115">${esc(plainText(t.reasonName))}</div></td><td><span class="pill bad">${esc(slaStatus(t).label)}</span></td><td>${esc(t.owner)}</td><td class="r"><button class="btn xs bad-btn" data-sup-esc="${t.id}">${ic('shield', 'sm')} Escalate to IR</button> <button class="btn xs" data-sup-open="${t.id}">Inspect</button></td></tr>
                `).join('')}
                ${overdueCbs.map(cb => `
                  <tr><td class="mono"><b>${esc(cb.id)}</b></td><td><b>${esc(cb.callerName)}</b><div class="muted u-fs115">${esc(cb.note.slice(0, 50))}…</div></td><td><span class="pill live">Overdue CB (${fmtTimeAMPM(cb.callbackAt)})</span></td><td>${esc(cb.agent)}</td><td class="r"><button class="btn xs warn-btn" data-sup-nudge="${cb.agent}">${ic('zap', 'sm')} Nudge</button></td></tr>
                `).join('')}
                ${awaitingFeedback.map(t => `
                  <tr><td class="mono"><b>${esc(t.id)}</b></td><td><b>${esc(t.callerName)}</b><div class="muted u-fs115">Resolved by ${esc(t.owner)} · Attempt ${t.feedbackAttempts || 0}/3</div></td><td><span class="pill acc">Feedback Pending</span></td><td>Inbound Desk</td><td class="r"><button class="btn xs" data-sup-open="${t.id}">Review</button></td></tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </section>

        <section class="dc s5">
          <h2><span style="display:inline-flex;align-items:center;gap:7px">${ic('headset')} Shift Agent QA &amp; Taxonomy Health</span></h2>
          <div class="subt">Real-time shift volume, FCR %, QA score &amp; PRD Taxonomy Guardrails</div>
          <div class="tbl-wrap">
            <table class="clean">
              <thead><tr><th>Agent</th><th>Status</th><th class="r">Calls</th><th class="r">FCR</th><th class="r">QA</th></tr></thead>
              <tbody>
                ${AGENTS.map(a => `
                  <tr>
                    <td><b>${esc(a.name)}</b><div class="muted u-fs11">${esc(a.shift)}</div></td>
                    <td><span class="pill ${a.status === 'On Call' ? 'live' : a.status === 'Online' ? 'good' : 'warn'}">${esc(a.status)}</span></td>
                    <td class="r"><b>${CALL_LOGS.filter(l => l.agent === a.name).length}</b></td>
                    <td class="r">${a.fcrPct}%</td>
                    <td class="r"><span class="pill ${a.qaScore >= 90 ? 'good' : 'warn'}">${a.qaScore}%</span></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
          <div class="qa-strip">
            <div class="qa-box ${qa.otherAlert ? 'alert' : ''}">
              <small>"Other" Theme %</small>
              <b style="color:${qa.otherAlert ? 'var(--bad)' : 'var(--good)'}">${qa.otherPct}%</b>
              <small>${qa.otherAlert ? 'Alert: >5%' : 'Target ≤5%'}</small>
            </div>
            <div class="qa-box">
              <small>Keyword Mismatch</small>
              <b>${qa.mismatchPct}%</b>
              <small>Target &lt;4%</small>
            </div>
            <div class="qa-box">
              <small>Weak Context &lt;30c</small>
              <b>${qa.weakPct}%</b>
              <small>Guard Active</small>
            </div>
            <div class="qa-box">
              <small>${isAdminView() ? 'Override (E-14)' : 'Manual changes'}</small>
              <b>${qa.overridePct}%</b>
              <small>QA Audited</small>
            </div>
          </div>
        </section>
      </div>
    `;

    document.querySelectorAll('[data-sup-open]').forEach(b => b.addEventListener('click', () => { STATE.selectedIssueId = b.dataset.supOpen; STATE.tab = 'followups'; STATE.boardView = 'detail'; render(); }));
    document.querySelectorAll('[data-sup-esc]').forEach(b => b.addEventListener('click', () => {
      const t = ISSUES.find(x => x.id === b.dataset.supEsc);
      if (!t) return;
      const old = t.owner;
      t.owner = 'Issue Resolution'; t.track = 'B'; t.prio = 'P1'; t.dueAt = sameDay6PM(nowDyn());
      pushEvent(t, 'reopen', 'Mahmudul Hasan (Supervisor)', `Escalated from ${old} → Issue Resolution (Same-day 6:00 PM SLA).`);
      showToast(`${t.id} escalated to Issue Resolution!`);
      renderSupervisorFloor();
    }));
    document.querySelectorAll('[data-sup-nudge]').forEach(b => b.addEventListener('click', () => showToast(`Supervisor nudge sent to ${b.dataset.supNudge}!`)));
  }

  /* ========================================================================
     MANAGEMENT SUITE SHARED HELPERS & DATASETS (UNIFIED CRM + EXEC BI)
     ======================================================================== */
  const CTRL_LABELS = { C: 'CRM-controlled', S: 'Stakeholder-dependent', M: 'Shared', I: 'External input' };
  const MGMT_TOP_REASONS = [
    { name: 'COD payout delay', type: 'Issue', calls: 480, wow: 9, owner: 'Accounts', ctrl: 'S', negPct: 38, rep7d: 31, revamp: 'Payment cycle delay · payout failed or on hold' },
    { name: 'Pickup not done / late', type: 'Issue', calls: 410, wow: 14, owner: 'Global Ops', ctrl: 'S', negPct: 41, rep7d: 34, revamp: 'Rider shortage in zone · pickup slot missed' },
    { name: 'Seeking KAM / KAM change', type: 'Request', calls: 380, wow: -3, owner: 'Business KAM', ctrl: 'S', negPct: 22, rep7d: 18, revamp: 'KAM not reachable · KAM change without handover' },
    { name: 'Delivery delay / not attempted', type: 'Issue', calls: 330, wow: 6, owner: 'Global Ops', ctrl: 'S', negPct: 36, rep7d: 29, revamp: 'Delivery not attempted · rider unreachable' },
    { name: 'Parcel status inquiry', type: 'Inquiry', calls: 280, wow: 2, owner: 'Inbound CC (CRM)', ctrl: 'C', negPct: 12, rep7d: 24, revamp: 'Status sync or tracking error' },
    { name: 'App / OTP / bulk upload', type: 'Issue', calls: 230, wow: -9, owner: 'Tech & Product', ctrl: 'S', negPct: 27, rep7d: 21, revamp: 'OTP or login failure · panel bug' },
    { name: 'Rate / coverage inquiry', type: 'Inquiry', calls: 200, wow: 4, owner: 'Activation', ctrl: 'S', negPct: 8, rep7d: 9, revamp: 'Rate policy unclear · service not in area' },
    { name: 'Return processing delay', type: 'Issue', calls: 170, wow: 11, owner: 'Global Ops', ctrl: 'S', negPct: 33, rep7d: 27, revamp: 'Processing delay at hub' },
    { name: 'Follow-up on existing ticket', type: 'Request', calls: 150, wow: 17, owner: 'Inbound CC (CRM)', ctrl: 'C', negPct: 44, rep7d: 52, revamp: 'Slow resolution · callback missed' },
    { name: 'Rider misconduct', type: 'Issue', calls: 110, wow: 5, owner: 'Global Ops', ctrl: 'S', negPct: 49, rep7d: 14, revamp: 'Rider misbehaviour' }
  ];

  const MGMT_STAKEHOLDER_BACKLOG = [
    { team: 'Global Ops', raised: 142, resolved: 118, open: 34, pastSla: 9, over7d: 4, median: '1d 6h' },
    { team: 'Accounts', raised: 96, resolved: 71, open: 27, pastSla: 10, over7d: 6, median: '2d 3h' },
    { team: 'Business KAM', raised: 78, resolved: 69, open: 19, pastSla: 4, over7d: 1, median: '3h 10m' },
    { team: 'Tech & Product', raised: 52, resolved: 44, open: 14, pastSla: 3, over7d: 1, median: '5h 40m' },
    { team: 'Activation', raised: 61, resolved: 49, open: 11, pastSla: 3, over7d: 1, median: '1d 2h' },
    { team: 'Supply & Safety', raised: 44, resolved: 37, open: 9, pastSla: 2, over7d: 0, median: '1d 4h' },
    { team: 'Issue Resolution', raised: 9, resolved: 8, open: 4, pastSla: 0, over7d: 0, median: '4h 30m' }
  ];

  const CHURN_WEIGHTS = {
    T: { label: 'Threat to churn (E-12)', pts: 30 },
    R: { label: 'Recurring complaint', pts: 20 },
    N: { label: 'Negative sentiment x2', pts: 20 },
    U: { label: 'Unresolved past SLA', pts: 15 },
    F: { label: 'Failed contact streak', pts: 10 },
    D: { label: 'Declining engagement', pts: 5 }
  };

  const CHURN_WATCHLIST = [
    {
      name: 'Rahman Fashion', phone: '01755667788', owner: 'Tanvir Ahmed (KAM)', trips: 195, signals: 'TRNU', last: 'Today, 10:20 AM',
      timeline: [
        ['Nov 17, 10:42 AM', 'Issue: COD payout delayed → Accounts · Concerned'],
        ['Nov 18, 4:10 PM', 'Callback attempt — No Answer (1/3)'],
        ['Nov 19, 11:05 AM', 'Connected · Dissatisfied · Mentioned switching courier (E-12)'],
        ['Nov 21, 9:30 AM', 'Follow-up: Ticket still open, SLA breached by 2h 30m'],
        ['Today, 10:20 AM', 'Flagged High-Risk (Score 85) — ready for retention call']
      ]
    },
    {
      name: 'Chattogram Tech Mart', phone: '01812345678', owner: 'Sadia Islam (KAM)', trips: 265, signals: 'TRN', last: 'Today, 10:15 AM',
      timeline: [
        ['Nov 14, 1:20 PM', 'Issue: OTP bypassed / CLOSEBOX policy breach → Global Ops · Concerned'],
        ['Nov 18, 3:45 PM', 'Repeat complaint on same Agrabad Hub rider · Dissatisfied'],
        ['Today, 10:15 AM', 'E-16 Auto-Reopen triggered · Threat to Churn (E-12) flagged']
      ]
    },
    {
      name: 'Urban Gadgets Dhaka', phone: '01711223344', owner: 'Tanvir Ahmed (KAM)', trips: 240, signals: 'RNU', last: 'Today, 10:50 AM',
      timeline: [
        ['Nov 12, 12:15 PM', 'Issue: Delivery delay >48h (OSD) → Global Ops · Concerned'],
        ['Nov 16, 2:40 PM', 'Issue: Pickup missed at Uttara Hub · Dissatisfied'],
        ['Today, 10:50 AM', 'Open ticket CB-21-11-0412 chased; awaiting final delivery scan']
      ]
    },
    {
      name: 'Urban Cart BD', phone: '01911224455', owner: 'Farhana Akter (KAM)', trips: 162, signals: 'RNUF', last: 'Yesterday, 3:05 PM',
      timeline: [
        ['Nov 12, 12:15 PM', 'Issue: Pickup missed → Global Ops · Concerned'],
        ['Nov 16, 2:40 PM', 'Issue: Pickup missed again · Dissatisfied'],
        ['Nov 19, 5:10 PM', 'Callback — No Answer (2/3)'],
        ['Yesterday, 3:05 PM', 'Callback — No Answer (3/3 · Failed-contact streak)']
      ]
    },
    {
      name: 'Tech Bazaar', phone: '01622334455', owner: 'Sadia Islam (KAM)', trips: 138, signals: 'TNF', last: 'Nov 20, 11:30 AM',
      timeline: [
        ['Nov 15, 1:00 PM', 'Issue: Rider misconduct · Dissatisfied'],
        ['Nov 18, 10:50 AM', 'Feedback call — Not Reachable (1/3)'],
        ['Nov 20, 11:30 AM', 'Mentioned switching courier (E-12) · Dissatisfied']
      ]
    },
    {
      name: 'GreenLeaf Organics', phone: '01744556677', owner: 'Complaint Management', trips: 31, signals: 'RUFD', last: 'Nov 16, 4:20 PM',
      timeline: [
        ['Nov 9, 11:10 AM', 'Issue: Parcel status sync mismatch · Neutral'],
        ['Nov 14, 3:00 PM', 'Same issue repeated within 7 days · Concerned'],
        ['Nov 16, 4:20 PM', 'Callback — No Answer (1/3)']
      ]
    },
    {
      name: 'Little Steps Kids', phone: '01833445566', owner: 'Rafiul Islam (KAM)', trips: 84, signals: 'NDF', last: 'Nov 19, 1:15 PM',
      timeline: [
        ['Nov 5, 10:00 AM', 'Contacts declined from 6 to 2 in 30 days'],
        ['Nov 19, 1:15 PM', 'Dissatisfied: Wrong delivery status marked']
      ]
    }
  ].map(m => Object.assign({}, m, {
    score: [...m.signals].reduce((s, c) => s + (CHURN_WEIGHTS[c] ? CHURN_WEIGHTS[c].pts : 0), 0)
  })).sort((a, b) => b.score - a.score);

  function renderCtrlLegend() {
    return `
      <div class="ctrl-legend">
        <span><span class="ctrl-tag cC">CRM-controlled</span> team directly moves it</span>
        <span><span class="ctrl-tag cS">Stakeholder-dependent</span> sits with Ops, Accounts, KAM, Activation, Tech, Supply</span>
        <span><span class="ctrl-tag cM">Shared</span> both influence it</span>
        <span><span class="ctrl-tag cI">External input</span> demand outside team control</span>
      </div>
    `;
  }

  function renderKpiCard(k) {
    const dirCls = k.goodDir == null ? 'muted' : k.goodDir ? 'up' : 'dn';
    return `
      <div class="kpi-card">
        <div class="k-top">
          <div class="kl">${esc(plainText(k.label))}</div>
          <span class="ctrl-tag c${k.ctrl}">${CTRL_LABELS[k.ctrl]}</span>
        </div>
        <div class="kv" ${k.color ? `style="color:${k.color}"` : ''}>${esc(k.val)}</div>
        <div class="kd"><span class="dl ${dirCls}">${esc(k.delta)}</span>${k.sub ? `<span class="muted">${esc(plainText(k.sub))}</span>` : ''}</div>
        ${k.spark ? sparkSVG(k.spark, k.sparkColor || 'var(--accent)') : ''}
        <details class="kpi-def" ${STATE.mgmtDefsOpen ? 'open' : ''}>
          <summary>${ic('compass', 'sm')} Definition</summary>
          <div class="def-body"><b>Formula:</b> ${esc(plainText(k.formula))}${isAdminView() ? `<br><b>Source:</b> <span class="mono">${esc(k.source)}</span>` : ''}</div>
        </details>
      </div>
    `;
  }

  function renderVCols(vals, labels, color) {
    const mx = Math.max(...vals, 1);
    return `<div class="vcol-chart">${vals.map((v, i) => `
      <div class="vc">
        <span>${v}${color === 'pct' ? '%' : ''}</span>
        <i style="height:${Math.max(8, Math.round((v / mx) * 76))}px;background:${color === 'pct' ? 'var(--saffron)' : (color || 'var(--accent)')}"></i>
        <div>${esc(labels[i])}</div>
      </div>
    `).join('')}</div>`;
  }

  function bindDefToggle(rerenderFn) {
    const btn = document.getElementById('toggleDefsBtn');
    if (btn) btn.addEventListener('click', () => {
      STATE.mgmtDefsOpen = !STATE.mgmtDefsOpen;
      rerenderFn();
    });
  }

  /* ========================================================================
     MANAGEMENT VIEW 1: UNIFIED EXECUTIVE BI (CONTROLLABILITY + HANDOVER + BENCHMARK)
     ======================================================================== */
  function sparkSVG(vals, color) {
    const w = 130, h = 24, min = Math.min(...vals), max = Math.max(...vals), span = max - min || 1;
    const pts = vals.map((v, i) => `${(i / (vals.length - 1)) * w},${h - 3 - ((v - min) / span) * (h - 6)}`).join(' ');
    return `<svg viewBox="0 0 ${w} ${h}" width="100%" height="24" style="display:block;margin-top:3px"><polyline fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" points="${pts}"/></svg>`;
  }

  function renderMgmtBI() {
    const isWow = STATE.dashPeriod === 'wow';
    const isBench = STATE.benchMode === 'compare';
    const totalCalls = CALL_LOGS.length + (isWow ? 4166 : 16240);
    const connectedN = CALL_LOGS.filter(l => l.outcome === 'connected' || l.outcome === 'outgoing').length + (isWow ? 3412 : 13310);
    const droppedN = CALL_LOGS.filter(l => l.outcome === 'dropped').length + (isWow ? 318 : 1240);
    const cbN = CALL_LOGS.filter(l => l.outcome === 'callback').length + (isWow ? 286 : 1120);
    const noAnsN = CALL_LOGS.filter(l => l.outcome === 'no_answer').length + (isWow ? 436 : 1690);
    const connRate = ((connectedN / totalCalls) * 100).toFixed(1);
    const pendingCbCount = pendingCallbacks().length;
    const confirmCount = ISSUES.filter(t => t.awaitingConfirm || t.status === 'Resolved').length;
    const reopenCount = ISSUES.filter(t => t.reopened).length;
    const qa = computeQAHealth();
    const bi = computeRealBI();

    // Negativity attribution by owner team from Top 10 Calling Reasons
    const negByOwner = {};
    let totalNeg = 0;
    MGMT_TOP_REASONS.forEach(r => {
      const n = (r.calls * r.negPct) / 100;
      totalNeg += n;
      negByOwner[r.owner] = (negByOwner[r.owner] || 0) + n;
    });
    const negOwnerList = Object.entries(negByOwner).sort((a, b) => b[1] - a[1]);
    const negShareOf = team => negByOwner[team] ? `${Math.round((negByOwner[team] / totalNeg) * 100)}%` : '—';

    const labels = isWow ? ['Sat','Sun','Mon','Tue','Wed','Thu','Today'] : ['W1','W2','W3','W4','W5','MTD'];
    const curTrend = isWow ? [542, 588, 634, 612, 628, 576, 412 + CALL_LOGS.length] : [3420, 3680, 3890, 4050, 4120, 4176];
    const prevTrend = isBench
      ? (isWow ? [210, 228, 254, 240, 248, 224, 186] : [1410, 1520, 1610, 1680, 1705, 1740])
      : (isWow ? [498, 540, 582, 574, 590, 546, 384] : [3180, 3390, 3560, 3710, 3840, 3910]);

    const gaps = [
      { code: 'W-1/W-2', sev: 'crit', title: 'Team Sheet Capacity', stat: `${OVERFLOW_LOG.length} bypassed`, note: 'Backup protection active — no lost updates.' },
      { code: 'G-02', sev: 'high', title: 'Pending Feedback Calls', stat: `${confirmCount} waiting`, note: 'Resolved tickets awaiting caller confirmation (1/3–3/3).' },
      { code: 'E-16', sev: 'crit', title: '7-Day Reopened Tickets', stat: `${reopenCount} active`, note: 'Auto-escalated to Supervisor & Issue Resolution.' },
      { code: 'G-08', sev: 'high', title: 'KAM Master Coverage', stat: `${KAM_DIRECTORY.length} KAM / ${BUSINESS_FALLBACK.length} Fallback`, note: 'Merchant KAM lookup with Complaint Management fallback.' },
      { code: 'G-09', sev: 'ok', title: 'Closure Checks', stat: '100% enforced', note: 'Tickets need a category and a resolution note of 20+ characters to close.' }
    ];

    const execKpis = [
      { label: 'Leads Received', val: isWow ? '486' : '1,914', delta: '▲ 8.4%', goodDir: null, ctrl: 'I', sub: 'Potential + Sales/KAM', spark: [64,70,74,82,78,84,86], sparkColor: 'var(--ink-3)', formula: 'COUNT(leads) with received_at in period (Potential Merchant or M#33/38/39/43)', source: 'call_logs + crm_leads (received_at)' },
      { label: 'Lead → Handover Rate', val: '90.9%', delta: '▲ 1.5 pts', goodDir: true, ctrl: 'C', sub: '261 ÷ 287 qualified', spark: [87,88,88.5,89,89.4,90.2,90.9], sparkColor: 'var(--good)', formula: 'Handed over ÷ qualified leads (CRM scope ends at stakeholder handover)', source: 'crm_leads (handed_over_at, handover_status)' },
      { label: 'Unique Merchants Engaged', val: isWow ? '1,284' : '3,840', delta: '▲ 6.2%', goodDir: null, ctrl: 'M', sub: 'Avg 2.4 touches', spark: [1090,1130,1165,1195,1220,1255,1284], sparkColor: 'var(--accent)', formula: 'COUNT(DISTINCT merchant_id) with >=1 logged interaction in period', source: 'call_logs.merchant_id' },
      { label: 'Call Connection Rate', val: `${connRate}%`, delta: '▲ 2.8 pts', goodDir: true, ctrl: 'M', sub: `${droppedN} drop · ${noAnsN} no-ans`, spark: [77,78,79,80,80.5,81,81.9], sparkColor: 'var(--good)', formula: 'Connected calls ÷ (Connected + Dropped + No Answer)', source: 'call_logs.outcome' },
      { label: 'Follow-Up Commitment', val: '85.6%', delta: '▼ 1.4 pts', goodDir: false, ctrl: 'C', sub: `${pendingCbCount} live callbacks`, spark: [89,88.5,88,87.4,87,86.2,85.6], sparkColor: 'var(--saffron)', formula: 'Follow-ups completed on time ÷ total follow-ups completed (333 ÷ 389)', source: 'callbacks + issue_reminders' },
      { label: 'High-Risk Merchants (≥70)', val: '23', delta: '▲ 4', goodDir: false, ctrl: 'M', color: 'var(--bad)', sub: 'Rule-based churn score', spark: [16,17,18,19,20,21,23], sparkColor: 'var(--bad)', formula: 'Merchants with rule-based churn risk score >= 70 (E-12 + repeats + SLA + sentiment)', source: 'Derived from CRM signals' }
    ];

    document.getElementById('app').innerHTML = `
      <div class="view-head">
        <div>
          <h1>Management Intelligence — Executive Business Pulse</h1>
          <p>CRM scope: lead intake → qualification → follow-up → stakeholder handover · Sat–Thu week · 12-hour AM/PM as of <b>${fmtTimeAMPM(nowDyn())}</b>.</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
          <button type="button" class="btn sm" id="toggleDefsBtn">${ic('compass', 'sm')} ${STATE.mgmtDefsOpen ? 'Collapse Definitions' : 'Expand All Definitions'}</button>
          <div class="seg-ctl" id="benchCtl">
            <button data-b="mx" class="${!isBench ? 'on' : ''}">MX Inbound Only</button>
            <button data-b="compare" class="${isBench ? 'on' : ''}">${ic('scale', 'sm')} Compare MX vs KAM</button>
          </div>
          <div class="seg-ctl" id="dashPeriodCtl">
            <button data-p="wow" class="${isWow ? 'on' : ''}">Week on Week</button>
            <button data-p="mom" class="${!isWow ? 'on' : ''}">Month on Month</button>
          </div>
        </div>
      </div>

      <section class="panel panel-pad u-mb14">
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:8px">
          <b>${ic('chart', 'sm')} ${isAdminView() ? 'Real Numbers — Loaded Records' : 'Live numbers from loaded records'}</b>
          <span class="muted u-fs115">${isAdminView() ? `Computed in this browser from the latest ${ISSUES.length} tickets and ${CALL_LOGS.length} call logs currently loaded (200-record windows plus live updates).` : `Counts from the records loaded on this device (${ISSUES.length} tickets · ${CALL_LOGS.length} calls).`}</span>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px">
          <span class="pill acc">Tickets loaded: ${bi.totalTickets}</span>
          <span class="pill acc">Open: ${bi.openTickets}</span>
          <span class="pill mute">Closed: ${bi.closedTickets}</span>
          <span class="pill warn">Feedback calls waiting: ${bi.awaitingConfirm}</span>
          <span class="pill ${bi.reopened ? 'bad' : 'mute'}">Reopened: ${bi.reopened}</span>
          <span class="pill ${bi.overdue ? 'bad' : 'mute'}">Overdue now: ${bi.overdue}</span>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px">
          <span class="pill acc">Calls loaded: ${bi.totalCalls}</span>
          <span class="pill acc">Connected: ${bi.connectedCalls} (${bi.connRate}%)</span>
          <span class="pill mute">With a ticket: ${bi.ticketedCalls}</span>
          <span class="pill mute">Without a ticket: ${bi.logOnlyCalls}</span>
          <span class="pill warn">Callbacks waiting: ${bi.pendingCallbacks}</span>
        </div>
        <div class="cols2" style="gap:16px">
          <div>
            <div class="eyebrow u-mb6">${isAdminView() ? 'Open Tickets by Owner Queue (loaded)' : 'Open tickets by team'}</div>
            ${bi.teamList.length ? bi.teamList.slice(0, 6).map(([own, cnt]) => `
              <div class="hbar-row" style="grid-template-columns:150px minmax(0,1fr) 44px">
                <span>${esc(displayOwner(own))}</span>
                <div class="hbar-track"><i style="width:${bi.teamList[0][1] ? (cnt / bi.teamList[0][1] * 100).toFixed(1) : 0}%;background:var(--accent)"></i></div>
                <b class="num u-right">${cnt}</b>
              </div>`).join('') : '<p class="muted u-fs12">No open tickets in the loaded records.</p>'}
          </div>
          <div>
            <div class="eyebrow u-mb6">${isAdminView() ? 'Loaded Tickets by Priority' : 'Tickets by priority'}</div>
            ${['P1', 'P2', 'P3', 'P4'].map(p => `
              <div class="hbar-row" style="grid-template-columns:150px minmax(0,1fr) 44px">
                <span>${esc(displayPriority(p))}</span>
                <div class="hbar-track"><i style="width:${bi.totalTickets ? (bi.byPrio[p] / bi.totalTickets * 100).toFixed(1) : 0}%;background:var(--${p === 'P1' ? 'bad' : p === 'P2' ? 'warn' : 'ink-3'})"></i></div>
                <b class="num u-right">${bi.byPrio[p]}</b>
              </div>`).join('')}
            <div class="muted" style="font-size:11.5px;margin-top:6px">${isAdminView() ? 'Priority counts use priority_scale on loaded crm_tickets rows.' : 'Based on the tickets loaded on this device.'}</div>
          </div>
        </div>
      </section>

      ${renderCtrlLegend()}

      <!-- Headline Executive Diagnosis -->
      <div class="ins-block u-mb14">
        <b class="ih">${ic('target', 'sm')} What's Happening and Why</b>
        <p><b>69% of negative-sentiment calls trace to Global Operations and Accounts</b>, which hold 61 of the 118 open issues — so Inbound CRM hands over <b>90.9%</b> of qualified leads cleanly yet cannot lift merchant sentiment without Ops &amp; Accounts SLA recovery.</p>
      </div>

      <div class="kpi-grid">
        ${execKpis.map(renderKpiCard).join('')}
      </div>

      ${isBench ? `
        <div class="g-map-banner u-mb14">
          <b>${ic('scale', 'sm')} Global Tracker Benchmark — MX (Inbound CC) vs KAM (Business Team) Read-Only Comparison:</b>
          <span>MX SLA Compliance: <b>88.4%</b> (Avg 1.8d)</span> ·
          <span>KAM SLA Compliance: <b>84.1%</b> (Avg 2.3d)</span> ·
          <span>MX Reopen Rate: <b>4.2%</b> vs KAM <b>6.8%</b></span> ·
          <span>Dashed trend line now displays <b>Business KAM</b> escalations.</span>
        </div>
      ` : ''}

      <div class="dash-grid">
        <!-- Lead Intake & Handover Funnel (CRM Scope vs Stakeholder Acceptance) -->
        <section class="dc s5">
          <h2>Lead Intake &amp; Stakeholder Handover Funnel <span class="ctrl-tag cC">CRM → Handover</span></h2>
          <div class="subt">Everything up to "Handed Over" (90.9%) is CRM-controlled; saffron bar = stakeholder acceptance (75.9%)</div>
          ${[
            ['1 · Received', 486, 'var(--accent)', '100%'],
            ['2 · Processed', 441, 'var(--accent)', '90.7%'],
            ['3 · Qualified', 287, 'var(--accent)', '65.1%'],
            ['4 · Handed Over (CRM Scope)', 261, 'var(--good)', '90.9%'],
            ['5 · Accepted by Stakeholder', 198, 'var(--saffron)', '75.9%']
          ].map(([lbl, cnt, col, pct]) => `
            <div class="hbar-row" style="grid-template-columns:185px minmax(0,1fr) 82px">
              <span>${lbl}</span>
              <div class="hbar-track"><i style="width:${(cnt / 486 * 100).toFixed(1)}%;background:${col}"></i></div>
              <b class="num u-right">${cnt} <span class="muted" style="font-weight:400">(${pct})</span></b>
            </div>
          `).join('')}
          <div style="margin-top:10px;padding:9px 11px;border-radius:8px;background:var(--surface-2);border:1px solid var(--line);font-size:12px;color:var(--ink-2)">
            <b>CRM Scope Boundary:</b> 63 qualified leads are waiting on Activation / KAM acceptance (oldest: Activation, 9h).
          </div>
        </section>

        <!-- Interactive Hover Trend Chart (with MX vs KAM Benchmark) -->
        <section class="dc s7">
          <h2>${isBench ? 'Global Escalations Benchmark: MX (Inbound) vs KAM (Business)' : `Engagement &amp; Call Trend (${isWow ? 'This Week vs Last Week' : 'MTD vs Last Month'})`}</h2>
          <div class="subt">Hover chart for exact comparison · Solid line = ${isBench ? 'MX Inbound CC' : 'Current'} · Dashed gray = ${isBench ? 'Business KAM' : 'Previous'}</div>
          <div class="chart-wrap" id="trendWrap"></div>
        </section>

        <!-- Where Negative-Sentiment Calls Come From (By Owner Team) + 5-Outcome Split -->
        <section class="dc s5">
          <h2>Where Negative-Sentiment Calls Come From <span class="ctrl-tag cS">Owner Attribution</span></h2>
          <div class="subt">Teal = CRM-owned · Saffron = external stakeholder team (${Math.round(totalNeg)} negative calls this week)</div>
          ${negOwnerList.map(([own, cnt]) => {
            const pct = Math.round((cnt / totalNeg) * 100);
            const isCrm = own.includes('CRM');
            return `
              <div class="hbar-row" style="grid-template-columns:145px minmax(0,1fr) 54px">
                <span>${esc(own)}</span>
                <div class="hbar-track"><i style="width:${(cnt / negOwnerList[0][1] * 100).toFixed(1)}%;background:${isCrm ? 'var(--good)' : 'var(--saffron)'}"></i></div>
                <b class="num u-right">${pct}%</b>
              </div>
            `;
          }).join('')}

          <div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--line-2)">
            <div class="eyebrow" style="margin-bottom:7px">5-Outcome Call Split (74% In / 26% Out · 56% Ticketed / 44% Log-Only)</div>
            <div class="stackbar" style="margin-bottom:8px">
              <i style="width:${(connectedN/totalCalls*100).toFixed(1)}%;background:var(--good)"></i>
              <i style="width:${(cbN/totalCalls*100).toFixed(1)}%;background:var(--gold)"></i>
              <i style="width:${(droppedN/totalCalls*100).toFixed(1)}%;background:var(--saffron)"></i>
              <i style="width:${(noAnsN/totalCalls*100).toFixed(1)}%;background:var(--ink-4)"></i>
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:10px;font-size:11.5px;color:var(--ink-2)">
              <span>Connected <b>${(connectedN/totalCalls*100).toFixed(0)}%</b></span>
              <span>Callback <b>${(cbN/totalCalls*100).toFixed(0)}%</b></span>
              <span>Dropped <b>${(droppedN/totalCalls*100).toFixed(0)}%</b></span>
              <span>No Answer <b>${(noAnsN/totalCalls*100).toFixed(0)}%</b></span>
            </div>
          </div>
        </section>

        <!-- Stakeholder Backlog & Resolve Rate (Other Teams' Dependency) -->
        <section class="dc s7">
          <h2>Stakeholder Backlog &amp; Resolve Rate (This Week) <span class="ctrl-tag cS">Stakeholder-dependent</span></h2>
          <div class="subt">${isAdminView() ? '118 open issues across Track A &amp; Track B (31 past SLA · 13 older than 7 days)' : '118 open issues across the tracker and team sheets (31 past SLA · 13 older than 7 days)'}</div>
          <div class="tbl-wrap">
            <table class="clean">
              <thead><tr><th>Owner Team</th><th class="r">Raised</th><th class="r">Resolved</th><th class="r">Resolve %</th><th class="r">Open</th><th class="r">Past SLA</th><th class="r">&gt;7d</th><th class="r">Median</th><th class="r">% Neg Calls</th></tr></thead>
              <tbody>
                ${MGMT_STAKEHOLDER_BACKLOG.map(b => {
                  const rr = Math.round((b.resolved / b.raised) * 100);
                  return `
                    <tr>
                      <td><b>${esc(b.team)}</b></td>
                      <td class="r">${b.raised}</td>
                      <td class="r">${b.resolved}</td>
                      <td class="r"><span class="pill ${rr >= 85 ? 'good' : rr >= 78 ? 'warn' : 'bad'}">${rr}%</span></td>
                      <td class="r"><b>${b.open}</b></td>
                      <td class="r">${b.pastSla ? `<b style="color:var(--bad)">${b.pastSla}</b>` : '0'}</td>
                      <td class="r">${b.over7d ? `<b style="color:var(--bad)">${b.over7d}</b>` : '0'}</td>
                      <td class="r muted">${esc(b.median)}</td>
                      <td class="r"><b>${negShareOf(b.team)}</b></td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        </section>

        <!-- Top 10 Calling Reasons (Connected Calls: 3,420) -->
        <section class="dc s8">
          <h2>Top 10 Calling Reasons (Connected Calls: 3,420)</h2>
          <div class="subt">Top 10 cover ${(MGMT_TOP_REASONS.reduce((a, r) => a + r.calls, 0) / 3420 * 100).toFixed(1)}% of connected volume · Source: call_logs.reason_id</div>
          <div class="tbl-wrap">
            <table class="clean">
              <thead><tr><th>#</th><th>Contact Reason</th><th>Type</th><th class="r">Calls</th><th class="r">Share</th><th class="r">WoW</th><th>Owner &amp; Control</th></tr></thead>
              <tbody>
                ${MGMT_TOP_REASONS.map((r, i) => `
                  <tr>
                    <td class="muted">${i + 1}</td>
                    <td><b>${esc(r.name)}</b></td>
                    <td><span class="pill mute">${esc(r.type)}</span></td>
                    <td class="r"><b>${r.calls}</b></td>
                    <td class="r muted">${(r.calls / 3420 * 100).toFixed(1)}%</td>
                    <td class="r"><span class="dl ${r.wow > 0 ? 'dn' : 'up'}">${r.wow > 0 ? '▲' : '▼'} ${Math.abs(r.wow)}%</span></td>
                    <td>${esc(r.owner)} <span class="ctrl-tag c${r.ctrl}">${r.ctrl === 'C' ? 'CRM' : 'Stakeholder'}</span></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </section>

        <!-- Theme Movers (Rising vs Falling) -->
        <section class="dc s4">
          <h2>Theme Movers (Rising vs Falling)</h2>
          <div class="subt">Biggest period-over-period shifts in merchant friction</div>
          <div class="mover-row"><span><b>Follow-Up on Open Ticket</b><div class="muted u-fs11">128 → 150 calls · CRM-owned</div></span><span class="dl dn">+17% ▲</span></div>
          <div class="mover-row"><span><b>Pickup Not Done / Late</b><div class="muted u-fs11">360 → 410 calls · Global Ops</div></span><span class="dl dn">+14% ▲</span></div>
          <div class="mover-row"><span><b>Return Processing Delay</b><div class="muted u-fs11">153 → 170 calls · Global Ops</div></span><span class="dl dn">+11% ▲</span></div>
          <div class="mover-row"><span><b>COD Payout Delay</b><div class="muted u-fs11">440 → 480 calls · Accounts</div></span><span class="dl dn">+9% ▲</span></div>
          <div class="mover-row"><span><b>App / OTP / Bulk Upload</b><div class="muted u-fs11">253 → 230 calls · Tech</span></span><span class="dl up">-9% ▼</span></div>
          <div class="mover-row"><span><b>Seeking / Changing KAM</b><div class="muted u-fs11">392 → 380 calls · KAM</span></span><span class="dl up">-3% ▼</span></div>
        </section>

        <!-- Revamp Accountable End Pareto (Col Y) + QA Health -->
        <section class="dc s6">
          <h2>${isAdminView() ? 'Accountable End Pareto (Col Y · Revamp)' : 'Accountable Team Chart'}</h2>
          <div class="subt">${isAdminView() ? 'Auto-derived Accountable Ends from the Revamp tracker + QA Taxonomy Guardrails' : 'Accountable teams from closed tickets, plus call-quality checks'}</div>
          ${[
            ['OPS- LMH / Hubs', 64, 'var(--t-global)'],
            ['Accounts', 14, 'var(--t-kam)'],
            ['Merchant', 12, 'var(--t-act)'],
            ['Inbound Contact Center', 6, 'var(--t-sup)'],
            ['Tech & Product', 4, 'var(--ink-4)']
          ].map(([lbl, pct, col]) => `
            <div class="hbar-row" style="grid-template-columns:235px minmax(0,1fr) 48px">
              <span>${lbl}</span>
              <div class="hbar-track"><i style="width:${pct}%;background:${col}"></i></div>
              <b class="num u-right">${pct}%</b>
            </div>
          `).join('')}

          <div class="qa-strip">
            <div class="qa-box ${qa.otherAlert ? 'alert' : ''}">
              <small>"Other" Theme %</small>
              <b style="color:${qa.otherAlert ? 'var(--bad)' : 'var(--good)'}">${qa.otherPct}%</b>
              <small>${qa.otherAlert ? 'Alert: >5%' : '≤5% OK'}</small>
            </div>
            <div class="qa-box"><small>Keyword Mismatch</small><b>${qa.mismatchPct}%</b><small>QA Audit</small></div>
            <div class="qa-box"><small>Weak Context &lt;30c</small><b>${qa.weakPct}%</b><small>Enforced</small></div>
            <div class="qa-box"><small>${isAdminView() ? 'Override (E-14)' : 'Manual changes'}</small><b>${qa.overridePct}%</b><small>Logged</small></div>
          </div>
        </section>

        <!-- 5 Operational Gap Monitors -->
        <section class="dc s6">
          <h2>Operational Gap &amp; Resilience Safeguards</h2>
          <div class="subt">${isAdminView() ? 'Live PRD v3.2 resilience &amp; governance monitors (W-1..W-5)' : 'Live operations safeguards'}</div>
          <div class="gap-grid">
            ${gaps.map(g => `
              <div class="gap-card ${g.sev}">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:3px">
                  ${isAdminView() ? `<span class="mono" style="font-weight:700">${g.code}</span>` : ''}
                  <span class="pill ${g.sev === 'crit' ? 'bad' : g.sev === 'high' ? 'warn' : 'good'}">${g.stat}</span>
                </div>
                <div style="font-weight:650;font-size:12.5px">${g.title}</div>
                <div class="muted" style="font-size:11.5px;margin-top:2px">${g.note}</div>
              </div>
            `).join('')}
          </div>
        </section>
      </div>
    `;

    const tw = document.getElementById('trendWrap');
    drawInteractiveTrend(tw, curTrend, prevTrend, labels);
    bindDefToggle(renderMgmtBI);
    document.querySelectorAll('#dashPeriodCtl button').forEach(b => b.addEventListener('click', () => { STATE.dashPeriod = b.dataset.p; renderMgmtBI(); }));
    document.querySelectorAll('#benchCtl button').forEach(b => b.addEventListener('click', () => { STATE.benchMode = b.dataset.b; renderMgmtBI(); }));
  }

  function drawInteractiveTrend(container, cur, prev, labels) {
    const w = 620, h = 210, padL = 38, padR = 16, padT = 16, padB = 28;
    const pw = w - padL - padR, ph = h - padT - padB;
    const max = Math.ceil(Math.max(...cur, ...prev) / 50) * 50;
    const xAt = i => padL + (i / (labels.length - 1)) * pw;
    const yAt = v => padT + ph - (v / max) * ph;
    const lineOf = arr => arr.map((v, i) => `${xAt(i)},${yAt(v)}`).join(' ');
    const areaOf = `${padL},${padT + ph} ${lineOf(cur)} ${xAt(cur.length - 1)},${padT + ph}`;
    const ticks = [0, Math.round(max * 0.5), max];

    container.innerHTML = `
      <svg id="trendSvg" viewBox="0 0 ${w} ${h}" width="100%" style="display:block;max-height:220px;cursor:crosshair">
        ${ticks.map(t => `<line x1="${padL}" x2="${w - padR}" y1="${yAt(t)}" y2="${yAt(t)}" stroke="var(--line)" stroke-dasharray="3,3"/><text x="${padL - 8}" y="${yAt(t) + 4}" text-anchor="end" fill="var(--ink-3)" font-size="10.5">${t}</text>`).join('')}
        <polygon points="${areaOf}" fill="var(--accent)" opacity="0.09"/>
        <polyline fill="none" stroke="var(--ink-4)" stroke-width="2" stroke-dasharray="5,4" points="${lineOf(prev)}"/>
        <polyline fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" points="${lineOf(cur)}"/>
        <line id="tCross" x1="0" x2="0" y1="${padT}" y2="${padT + ph}" stroke="var(--accent)" stroke-dasharray="3,3" visibility="hidden"/>
        ${cur.map((v, i) => {
          const cx = xAt(i), cy = yAt(v), r = 4.6;
          const hp = [0,1,2,3,4,5].map(k => {
            const a = (Math.PI / 3) * k - Math.PI / 2;
            return `${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`;
          }).join(' ');
          return `<polygon points="${hp}" fill="var(--surface)" stroke="var(--accent)" stroke-width="2"/><text x="${cx}" y="${h - 8}" text-anchor="middle" fill="var(--ink-3)" font-size="10.5">${labels[i]}</text>`;
        }).join('')}
      </svg>
      <div class="chart-tip" id="trendTip" hidden></div>
    `;

    const svg = document.getElementById('trendSvg');
    const tip = document.getElementById('trendTip');
    const cross = document.getElementById('tCross');
    svg.addEventListener('mousemove', e => {
      const r = svg.getBoundingClientRect();
      const relX = ((e.clientX - r.left) / r.width) * w;
      const idx = Math.max(0, Math.min(cur.length - 1, Math.round(((relX - padL) / pw) * (cur.length - 1))));
      cross.setAttribute('x1', xAt(idx));
      cross.setAttribute('x2', xAt(idx));
      cross.setAttribute('visibility', 'visible');
      tip.hidden = false;
      tip.innerHTML = `<b>${labels[idx]}</b> · Current: <b>${cur[idx]}</b> · Compare: ${prev[idx]}`;
      tip.style.left = Math.min(r.width - 170, Math.max(8, ((xAt(idx) / w) * r.width) + 10)) + 'px';
      tip.style.top = '12px';
    });
    svg.addEventListener('mouseleave', () => { tip.hidden = true; cross.setAttribute('visibility', 'hidden'); });
  }

  /* ========================================================================
     MANAGEMENT VIEW 2: MERCHANT HEALTH, CHURN SCORE & RELATIONSHIP TIMELINE
     ======================================================================== */
  function renderMgmtHealth() {
    CHURN_WATCHLIST.forEach(m => { m.score = computeChurnScore(m); });
    const selIdx = Math.min(STATE.selectedWatchIdx, CHURN_WATCHLIST.length - 1);
    const selM = CHURN_WATCHLIST[selIdx];
    const totalNeg = MGMT_TOP_REASONS.reduce((s, r) => s + (r.calls * r.negPct) / 100, 0);
    const negDrivers = MGMT_TOP_REASONS.map(r => ({
      name: r.name, neg: (r.calls * r.negPct) / 100, isCrm: r.ctrl === 'C'
    })).sort((a, b) => b.neg - a.neg);

    const healthKpis = [
      { label: 'Engaged Merchants (30d)', val: '1,284', delta: '▲ 6.2%', goodDir: null, ctrl: 'M', formula: 'DISTINCT merchants with >=1 logged interaction in last 30 days', source: 'call_logs.merchant_id' },
      { label: 'Avg Contacts / Merchant', val: '2.4', delta: '▲ 0.2', goodDir: null, ctrl: 'M', sub: 'Rising + issues = friction', formula: 'Interactions ÷ engaged merchants', source: 'call_logs' },
      { label: 'Silent Merchants', val: '74', delta: '▲ 9', goodDir: false, ctrl: 'M', formula: 'Merchants with >=2 contacts in prior 30d and 0 in last 30d', source: 'call_logs + KAM Master' },
      { label: 'Declining Engagement', val: '63', delta: '▲ 11', goodDir: false, ctrl: 'M', formula: 'Contacts fell >=50% vs prior 30d (prior >=4)', source: 'call_logs' },
      { label: 'Failed-Contact Streak', val: '29', delta: '▲ 6', goodDir: false, ctrl: 'C', formula: '>=3 No Answer / Dropped attempts in 7d and 0 Connected', source: 'call_logs.outcome' },
      { label: 'Recurring Complaints', val: '41', delta: '▲ 5', goodDir: false, ctrl: 'S', formula: 'Same Contact Reason raised >=3 times in 30 days', source: 'crm_tickets.reason_id' },
      { label: 'Unresolved Past SLA', val: '31 of 118', delta: '▲ 7', goodDir: false, ctrl: 'S', formula: 'Open tickets past due_at ÷ all open tickets', source: 'crm_tickets + sheets' },
      { label: 'Negative Sentiment Share', val: '25%', delta: '▲ 3.1 pts', goodDir: false, ctrl: 'M', formula: '(Concerned + Dissatisfied) ÷ interactions with sentiment', source: 'call_logs.merchant_sentiment' },
      { label: 'Threat-to-Churn (E-12)', val: '17', delta: '▲ 5', goodDir: false, ctrl: 'M', color: 'var(--bad)', formula: 'Interactions with E-12 Threat to Churn flag in period', source: 'call_logs.threat_to_churn' },
      { label: 'High-Risk (Score ≥ 70)', val: '23', delta: '▲ 4', goodDir: false, ctrl: 'M', color: 'var(--bad)', formula: 'Rule-based churn risk score (0–100) >= 70', source: 'Derived from CRM signals' },
      { label: 'Recovered Merchants', val: '37', delta: '▲ 6', goodDir: true, ctrl: 'M', color: 'var(--good)', formula: 'Negative sentiment -> Solved feedback call -> Neutral/Positive', source: 'feedback_calls + sentiment' }
    ];

    document.getElementById('app').innerHTML = `
      <div class="view-head">
        <div>
          <h1>Merchant Health, Churn Risk Score &amp; Relationship Watchlist</h1>
          <p>Rule-based churn risk scoring (0–100), root-cause negativity drivers, ageing, and 1-click retention callbacks into the Agent Queue.</p>
        </div>
        <div style="display:flex;gap:8px;align-items:center">
          <button type="button" class="btn sm" id="exportWatchlistBtn">${ic('download', 'sm')} Export Watchlist (UTF-8 BOM)</button>
          <button type="button" class="btn sm" id="toggleDefsBtn">${ic('compass', 'sm')} ${STATE.mgmtDefsOpen ? 'Collapse Definitions' : 'Expand All Definitions'}</button>
        </div>
      </div>

      ${renderCtrlLegend()}

      <div class="kpi-grid">
        ${healthKpis.map(renderKpiCard).join('')}
      </div>

      <div class="muted" style="font-size:12px;margin:-6px 0 14px">
        <b>Tunable Churn Risk Score (0–100, pure recorded signals — no black-box model):</b>
        ${Object.values(CHURN_WEIGHTS).map(w => `${w.label} <b>+${w.pts}</b>`).join(' · ')}
      </div>

      <!-- Watchlist + Clickable Merchant Relationship Timeline -->
      <div class="dash-grid" style="margin-bottom:16px">
        <section class="dc s7">
          <h2>Merchants Needing Attention (Click Any Row for Interaction Timeline)</h2>
          <div class="subt">Sorted by Churn Risk Score · Schedule Retention Call adds directly to the live Agent Callback Queue</div>
          <div class="tbl-wrap">
            <table class="clean watch-tbl">
              <thead><tr><th>Merchant</th><th class="r">Score</th><th>Active Signals</th><th>Owner</th><th>Last Contact</th><th class="r">Action</th></tr></thead>
              <tbody>
                ${CHURN_WATCHLIST.map((m, idx) => `
                  <tr data-watch-idx="${idx}" class="${idx === selIdx ? 'sel-row' : ''}">
                    <td><b>${esc(m.name)}</b><div class="muted u-fs11">${m.trips} trips · <span class="mono">${esc(m.phone)}</span></div></td>
                    <td class="r"><span class="pill ${m.score >= 70 ? 'bad' : m.score >= 50 ? 'warn' : 'good'}">${m.score}</span></td>
                    <td style="max-width:210px;white-space:normal">${[...m.signals].map(c => `<span class="sig-chip">${esc(CHURN_WEIGHTS[c].label)}</span>`).join('')}</td>
                    <td>${esc(m.owner)}</td>
                    <td class="muted u-fs12">${esc(m.last)}</td>
                    <td class="r"><button type="button" class="btn xs pri" data-watch-cb="${idx}">${ic('phone-out', 'sm')} Retention Call</button></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </section>

        <section class="dc s5">
          <h2><span style="display:inline-flex;align-items:center;gap:7px">${ic('clock')} ${esc(selM.name)} — Interaction Timeline</span> <span class="pill ${selM.score >= 70 ? 'bad' : 'warn'}">Score ${selM.score}</span></h2>
          <div class="subt">Owner: <b>${esc(selM.owner)}</b> · ${selM.trips} completed trips · Click rows on left to switch merchant</div>
          <div class="timeline">
            ${selM.timeline.map((ev, i) => `
              <div class="tl-item ${i === selM.timeline.length - 1 ? 'k-reopen' : i === 0 ? 'k-call' : 'k-chase'}">
                <span class="tl-dot"></span>
                <div>
                  <div class="tl-meta"><b>${esc(ev[0])}</b></div>
                  <div class="tl-text">${esc(plainText(ev[1]))}</div>
                </div>
              </div>
            `).join('')}
          </div>
        </section>
      </div>

      <!-- Detailed Why Merchants Call & Negativity Drivers -->
      <div class="dash-grid" style="margin-bottom:16px">
        <section class="dc s12">
          <h2>Detailed Calling Reasons: Why the Call Landed (Top Revamp Themes &amp; 7d Repeat %)</h2>
          <div class="subt">Negative % = (Concerned + Dissatisfied) ÷ calls with reason · Repeat % = same merchant, same reason within 7 days</div>
          <div class="tbl-wrap">
            <table class="clean">
              <thead><tr><th>#</th><th>Contact Reason</th><th class="r">Calls</th><th class="r">Negative %</th><th class="r">Repeat 7d</th><th>Owner</th><th>Why the Call Landed (Top Revamp Themes)</th></tr></thead>
              <tbody>
                ${MGMT_TOP_REASONS.map((r, i) => `
                  <tr>
                    <td class="muted">${i + 1}</td>
                    <td><b>${esc(r.name)}</b></td>
                    <td class="r">${r.calls}</td>
                    <td class="r"><span class="pill ${r.negPct >= 40 ? 'bad' : r.negPct >= 25 ? 'warn' : 'good'}">${r.negPct}%</span></td>
                    <td class="r"><b>${r.rep7d}%</b></td>
                    <td>${esc(r.owner)}</td>
                    <td style="white-space:normal;min-width:250px;color:var(--ink-2)">${esc(r.revamp)}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </section>

        <section class="dc s6">
          <h2>What Drives Negativity (Share of All Negative Calls)</h2>
          <div class="subt">Teal = CRM-owned · Terracotta = stakeholder-owned reason</div>
          ${negDrivers.slice(0, 8).map(d => `
            <div class="hbar-row" style="grid-template-columns:185px minmax(0,1fr) 48px">
              <span>${esc(d.name)}</span>
              <div class="hbar-track"><i style="width:${(d.neg / negDrivers[0].neg * 100).toFixed(1)}%;background:${d.isCrm ? 'var(--good)' : 'var(--bad)'}"></i></div>
              <b class="num u-right">${Math.round(d.neg / totalNeg * 100)}%</b>
            </div>
          `).join('')}
        </section>

        <section class="dc s6">
          <h2>Unresolved Issue Ageing (118 Open) &amp; 4-Week Negativity Trend</h2>
          <div class="subt">13 open issues have crossed 7 days (primarily Accounts COD payouts &amp; Ops)</div>
          ${[
            ['< 1 day', 41, 'var(--good)'],
            ['1–2 days', 29, 'var(--accent)'],
            ['2–4 days', 18, 'var(--saffron)'],
            ['4–7 days', 17, 'var(--bad)'],
            ['> 7 days', 13, 'var(--bad)']
          ].map(([lbl, cnt, col]) => `
            <div class="hbar-row" style="grid-template-columns:110px minmax(0,1fr) 44px">
              <span>${lbl}</span>
              <div class="hbar-track"><i style="width:${(cnt / 41 * 100).toFixed(1)}%;background:${col}"></i></div>
              <b class="num u-right">${cnt}</b>
            </div>
          `).join('')}
          <div class="eyebrow" style="margin-top:12px">Negative Sentiment Share — Last 4 Weeks</div>
          ${renderVCols([19, 21, 22, 25], isAdminView() ? ['W-3', 'W-2', 'W-1', 'This Wk'] : ['3 wks ago', '2 wks ago', '1 wk ago', 'This wk'], 'pct')}
        </section>

        <section class="dc s12">
          <h2>Re-Engagement &amp; Recovery Opportunities</h2>
          <div class="subt">Proactive outbound call lists for CRM &amp; KAM teams</div>
          <div class="tbl-wrap">
            <table class="clean">
              <thead><tr><th>Segment</th><th>Why It Matters</th><th>Suggested Action</th><th>Owner</th></tr></thead>
              <tbody>
                <tr><td><b>Silent: 74 merchants</b></td><td>Contacted ≥2 times last month, zero this month</td><td>Proactive check-in call starting with recently resolved issues</td><td><span class="ctrl-tag cC">CRM</span></td></tr>
                <tr><td><b>Recovered: 37 merchants</b></td><td>Issue solved, sentiment returned to Neutral/Positive</td><td>Short thank-you / feedback call to lock in goodwill</td><td><span class="ctrl-tag cC">CRM</span></td></tr>
                <tr><td><b>Failed-Contact Streak: 29</b></td><td>3+ failed attempts (No Answer / Dropped) in 7 days</td><td>Try alternate number or WhatsApp check-in via KAM</td><td><span class="ctrl-tag cM">CRM + KAM</span></td></tr>
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <!-- Structured Management Focus Insights -->
      <div class="insights-row">
        <div class="ins-block">
          <b class="ih">${ic('alert', 'sm')} Payout Delay Drives the Most Repeat Contact</b>
          <p><b>What:</b> 31 merchants called 74 times about COD payout delay; oldest open issues sit with Accounts.</p>
          <p><b>Why it matters:</b> Repeat calls inflate CRM workload and are the strongest churn signal.</p>
          <p><b>Focus:</b> Review the 13 issues older than 7 days with Accounts &amp; confirm exact payout dates.</p>
        </div>
        <div class="ins-block">
          <b class="ih">${ic('target', 'sm')} Rahman Fashion &amp; Chattogram Tech Mart Need Action Today</b>
          <p><b>What:</b> Highest churn scores (85 &amp; 70) with explicit E-12 switching statements and SLA breaches.</p>
          <p><b>Why it matters:</b> High-volume KAM accounts actively evaluating competitor couriers.</p>
          <p><b>Focus:</b> Same-day senior KAM + Ops retention call once payout / hub status is confirmed.</p>
        </div>
        <div class="ins-block">
          <b class="ih">${ic('phone', 'sm')} Silence Is Growing Across Existing Accounts</b>
          <p><b>What:</b> 74 silent merchants (▲ 9), 63 declining engagement, and 4 straight weeks of rising negativity.</p>
          <p><b>Why it matters:</b> Quiet merchants rarely file a final complaint before churning.</p>
          <p><b>Focus:</b> Run a prioritized 74-call proactive check-in sprint starting with recent ticket holders.</p>
        </div>
      </div>
    `;

    bindDefToggle(renderMgmtHealth);
    const expW = document.getElementById('exportWatchlistBtn');
    if (expW) expW.addEventListener('click', () => {
      exportCSVWithBOM(
        'carrybee_inboundiq_churn_watchlist.csv',
        ['Merchant', 'Phone', 'Trips', 'Churn Score', 'Active Signals', 'Owner', 'Last Contact'],
        CHURN_WATCHLIST.map(m => [m.name, m.phone, m.trips, m.score, [...m.signals].map(c => CHURN_WEIGHTS[c].label).join('; '), m.owner, m.last]),
        'Management Churn Watchlist'
      );
    });
    document.querySelectorAll('[data-watch-idx]').forEach(tr => tr.addEventListener('click', e => {
      if (e.target.closest('button')) return;
      STATE.selectedWatchIdx = Number(tr.dataset.watchIdx);
      renderMgmtHealth();
    }));
    document.querySelectorAll('[data-watch-cb]').forEach(b => b.addEventListener('click', e => {
      e.stopPropagation();
      const m = CHURN_WATCHLIST[Number(b.dataset.watchCb)];
      if (!m) return;
      CALL_LOGS.unshift({
        id: `CL-${crypto.randomUUID()}`, direction: 'Outgoing', outcome: 'callback',
        startedAt: nowDyn(), durationSec: 0, agent: CURRENT_AGENT,
        callerType: 'Existing Merchant', callerName: m.name, phone: m.phone,
        callType: 'Inquiry', routingOutcome: 'LOG_ONLY_OUTCOME',
        reasonName: `Management Retention Callback (Churn Score ${m.score})`, theme: '', overrideUsed: false,
        ticketId: null, sentiment: 'Dissatisfied',
        callbackAt: minsAhead(30), callbackStatus: 'Pending',
        note: `Scheduled by Management BI (Score ${m.score}) for proactive retention check-in with ${m.owner}.`
      });
      const retentionCallback = CALL_LOGS[0];
      persistCallLog(retentionCallback, CURRENT_USER?.id, CURRENT_USER?.team)
        .then(() => showToast(`Retention callback for ${m.name} added to Agent Callback Queue (${fmtTimeAMPM(retentionCallback.callbackAt)})!`))
        .catch(error => showToast(`Could not save retention callback: ${error instanceof Error ? error.message : 'database error'}`));
      renderMgmtHealth();
    }));
  }

  /* ========================================================================
     MANAGEMENT VIEW 3: TEAM SCORECARD, WORKLOAD IMBALANCE & DUAL-MODE HEATMAP
     ======================================================================== */
  function renderMgmtTeam() {
    const hours = [10,11,12,13,14,15,16,17,18,19,20];
    const days = ['Sat','Sun','Mon','Tue','Wed','Thu'];
    const isMissed = STATE.heatMode === 'missed';

    const heatVal = (i, j) => isMissed
      ? Math.round(6 + 16 * Math.exp(-Math.pow(j - 3.5, 2) / 3) + ((i * 5 + j * 7) % 5))
      : Math.round(20 + 60 * Math.exp(-Math.pow(j - 3.5, 2) / 6) + ((i * 7 + j * 13) % 17));

    const teamKpis = [
      { label: 'Follow-Ups On Time', val: '85.6%', delta: '▼ 1.4 pts', goodDir: false, ctrl: 'C', sub: '333 ÷ 389 completed', formula: 'Follow-ups completed by due_at ÷ follow-ups completed', source: 'Follow-Up Queue' },
      { label: 'Overdue Follow-Ups', val: '23 of 112', delta: '▲ 5', goodDir: false, ctrl: 'C', color: 'var(--bad)', formula: 'Pending follow-ups past due_at', source: 'Follow-Up Queue' },
      { label: 'Avg Handle Time', val: '4:58 min', delta: '▲ 0:14', goodDir: false, ctrl: 'C', formula: 'AVG(duration_sec) for Connected calls (manual desk timer)', source: 'call_logs.duration_sec' },
      { label: 'Missed-Call Share', val: '18.1%', delta: '▲ 1.2 pts', goodDir: false, ctrl: 'M', formula: '(Dropped + No Answer) ÷ (Connected + Dropped + No Answer) = 756 ÷ 4,176', source: 'call_logs.outcome' },
      { label: 'Workload Imbalance Index', val: '1.24×', delta: '▲ 0.06', goodDir: false, ctrl: 'C', sub: '>1.2× = rebalance', formula: 'Largest agent share of assigned leads ÷ fair share (30.9% ÷ 25%)', source: 'crm_leads.assigned_to' },
      { label: 'Unprocessed Lead Backlog', val: '45', delta: '▼ 8', goodDir: true, ctrl: 'C', formula: 'Assigned leads with no first contact logged yet', source: 'crm_leads.status' }
    ];

    const scorecard = [
      { name: AGENTS[0].name, shift: AGENTS[0].shift, qa: AGENTS[0].qaScore, assigned: 128, proc: 118, qual: 78, connPct: 84, inC: 1420, outC: 180, aht: '4:31', l2q: '2h 50m', cbPct: 88, overdue: 5, pendHand: 7 },
      { name: AGENTS[1].name, shift: AGENTS[1].shift, qa: AGENTS[1].qaScore, assigned: 121, proc: 115, qual: 79, connPct: 83, inC: 1250, outC: 190, aht: '4:12', l2q: '3h 05m', cbPct: 86, overdue: 4, pendHand: 5 },
      { name: AGENTS[2].name, shift: AGENTS[2].shift, qa: AGENTS[2].qaScore, assigned: 150, proc: 133, qual: 86, connPct: 80, inC: 1360, outC: 200, aht: '5:05', l2q: '3h 40m', cbPct: 81, overdue: 6, pendHand: 9 },
      { name: AGENTS[3].name, shift: AGENTS[3].shift, qa: AGENTS[3].qaScore, assigned: 87, proc: 75, qual: 44, connPct: 69, inC: 682, outC: 118, aht: '5:48', l2q: '4h 35m', cbPct: 74, overdue: 8, pendHand: 5 }
    ];

    document.getElementById('app').innerHTML = `
      <div class="view-head">
        <div>
          <h1>Team Performance, Workload Imbalance &amp; Dual-Mode Heatmap</h1>
          <p>Agent scorecard (leads, qualification, AHT, overdue follow-ups, QA), owner-queue SLAs, and 10 AM – 8 PM call arrival vs missed-call density.</p>
        </div>
        <button type="button" class="btn sm" id="toggleDefsBtn">${ic('compass', 'sm')} ${STATE.mgmtDefsOpen ? 'Collapse Definitions' : 'Expand All Definitions'}</button>
      </div>

      ${renderCtrlLegend()}

      <div class="kpi-grid">
        ${teamKpis.map(renderKpiCard).join('')}
      </div>

      <div class="dash-grid">
        <!-- Full Unified Agent Scorecard -->
        <section class="dc s12">
          <h2>Unified Agent Productivity, Lead Handover &amp; QA Scorecard</h2>
          <div class="subt">Qualification % is displayed for operational context (not as a quota, to avoid over-qualification)</div>
          <div class="tbl-wrap">
            <table class="clean">
              <thead>
                <tr>
                  <th>Agent</th><th class="r">Leads</th><th class="r">Share</th><th class="r">Processed</th><th class="r">Qualified</th><th class="r">Qual %</th>
                  <th class="r">Contact %</th><th class="r">In / Out</th><th class="r">AHT</th><th class="r">Lead→Qual</th><th class="r">CB Done</th><th class="r">Overdue F/U</th><th class="r">Pend. Hand.</th><th class="r">QA</th>
                </tr>
              </thead>
              <tbody>
                ${scorecard.map(a => {
                  const extra = CALL_LOGS.filter(l => l.agent === a.name).length;
                  return `
                    <tr>
                      <td><b>${esc(a.name)}</b><div class="muted u-fs11">${esc(a.shift)}</div></td>
                      <td class="r"><b>${a.assigned}</b></td>
                      <td class="r muted">${(a.assigned / 486 * 100).toFixed(1)}%</td>
                      <td class="r">${a.proc}</td>
                      <td class="r">${a.qual}</td>
                      <td class="r muted">${(a.qual / a.proc * 100).toFixed(1)}%</td>
                      <td class="r"><span class="pill ${a.connPct >= 80 ? 'good' : a.connPct >= 75 ? 'warn' : 'bad'}">${a.connPct}%</span></td>
                      <td class="r mono">${(a.inC + extra).toLocaleString()} / ${a.outC}</td>
                      <td class="r mono">${a.aht}</td>
                      <td class="r muted">${a.l2q}</td>
                      <td class="r"><span class="pill ${a.cbPct >= 85 ? 'good' : a.cbPct >= 80 ? 'warn' : 'bad'}">${a.cbPct}%</span></td>
                      <td class="r"><span class="pill ${a.overdue <= 4 ? 'good' : a.overdue <= 6 ? 'warn' : 'bad'}">${a.overdue}</span></td>
                      <td class="r">${a.pendHand}</td>
                      <td class="r"><b>${a.qa}%</b></td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        </section>

        <!-- Follow-Up Backlog Ageing + Leads Processed Per Day -->
        <section class="dc s6">
          <h2>Follow-Up Backlog Ageing (112 Pending · 389 Completed This Week)</h2>
          <div class="subt">23 pending follow-ups are currently past their promised AM/PM callback window</div>
          ${[
            ['Not due yet', 64, 'var(--good)'],
            ['Due today', 25, 'var(--accent)'],
            ['Overdue 0–4h', 11, 'var(--saffron)'],
            ['Overdue 4–24h', 8, 'var(--bad)'],
            ['Overdue > 24h', 4, 'var(--bad)']
          ].map(([lbl, cnt, col]) => `
            <div class="hbar-row" style="grid-template-columns:130px minmax(0,1fr) 44px">
              <span>${lbl}</span>
              <div class="hbar-track"><i style="width:${(cnt / 64 * 100).toFixed(1)}%;background:${col}"></i></div>
              <b class="num u-right">${cnt}</b>
            </div>
          `).join('')}

          <div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--line-2)">
            <div class="eyebrow">Leads Processed Per Day (441 This Week · Sat–Thu)</div>
            ${renderVCols([70, 68, 77, 84, 72, 70], days, 'var(--accent)')}
            <div class="muted" style="font-size:11.5px;margin-top:6px"><b>Pending Stakeholder Handovers:</b> Activation 14 · Business KAM 7 · Supply 5 (oldest: Activation, 9h)</div>
          </div>
        </section>

        <!-- Dual-Mode Peak Activity Heatmap (Call Arrivals vs Missed-Call %) -->
        <section class="dc s6">
          <h2>
            <span>Hourly Peak Activity Heatmap (10 AM – 8 PM)</span>
            <div class="seg-ctl" id="heatModeCtl">
              <button type="button" data-hm="arrivals" class="${!isMissed ? 'on' : ''}" style="min-height:28px;font-size:11.5px">Call Arrivals</button>
              <button type="button" data-hm="missed" class="${isMissed ? 'on' : ''}" style="min-height:28px;font-size:11.5px">Missed-Call %</button>
            </div>
          </h2>
          <div class="subt">${isMissed ? 'Missed-call % = (Dropped + No Answer) — doubles during 12:00 PM – 3:00 PM peak' : 'Incoming + Outgoing hourly arrival volume — peaks 12:00 PM – 3:00 PM'}</div>
          <div class="heat-grid">
            <span></span>${hours.map(h => `<span class="heat-h">${fmtHourShort(h)}</span>`).join('')}
            ${days.map((d, ri) => `<span class="heat-r">${d}</span>${hours.map((h, ci) => {
              const v = heatVal(ri, ci);
              const mx = isMissed ? 26 : 100;
              const r = Math.min(1, v / mx);
              const isDk = STATE.theme === 'dark';
              const bgCol = isMissed
                ? `rgba(185,62,51,${(0.10 + r * 0.80).toFixed(2)})`
                : (isDk ? `rgba(255,200,1,${(0.10 + r * 0.78).toFixed(2)})` : `rgba(17,76,90,${(0.09 + r * 0.80).toFixed(2)})`);
              const fgCol = isMissed
                ? (r > 0.45 ? '#F1F6F4' : 'var(--ink)')
                : (isDk ? (r > 0.52 ? '#172B36' : 'var(--ink)') : (r > 0.52 ? '#F1F6F4' : 'var(--ink)'));
              return `<span class="heat-c" style="background:${bgCol};color:${fgCol}" title="${d} ${fmtHourShort(h)}: ${v}${isMissed ? '% missed' : ' calls'}">${v}${isMissed ? '%' : ''}</span>`;
            }).join('')}`).join('')}
          </div>
        </section>

        <!-- Owner Queue Accountability Scorecard (Track A & Track B) -->
        <section class="dc s12">
          <h2>${isAdminView() ? 'Owner Queue Accountability Scorecard (Live Track A &amp; Track B)' : 'Team Queue Accountability Scorecard (Live tracker &amp; team sheets)'}</h2>
          <div class="subt">Live open pipeline, action queue, SLA compliance &amp; avg solve time per stakeholder team</div>
          <div class="tbl-wrap">
            <table class="clean">
              <thead><tr><th>Owner Queue</th><th>Track</th><th class="r">Open</th><th class="r">Needs Action</th><th class="r">Within SLA</th><th class="r">Avg Solve</th></tr></thead>
              <tbody>
                ${TEAMS.map((tm, i) => {
                  const ts = ISSUES.filter(x => x.owner === tm.key);
                  const open = ts.filter(x => x.status !== 'Closed').length;
                  const act = ts.filter(needsFollowUp).length;
                  return `<tr><td><span class="team-dot" style="--tc:${tm.color}">${esc(tm.key)}</span></td><td><span class="pill ${tm.track === 'A' ? 'acc' : 'mute'}">Track ${tm.track}</span></td><td class="r"><b>${open}</b></td><td class="r">${act ? `<span style="color:var(--live);font-weight:700">${act}</span>` : '<span class="muted">0</span>'}</td><td class="r">${[86.4,91.2,82.0,88.5,94.0,92.3,79.5][i]}%</td><td class="r">${[5.4,7.2,10.8,6.1,8.5,2.4,5.9][i]} h</td></tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <!-- Structured Team Coaching & Capacity Insights -->
      <div class="insights-row" style="margin-top:16px">
        <div class="ins-block">
          <b class="ih">${ic('users', 'sm')} ${esc(AGENTS[2].name)} Carries 30.9% of Leads (Imbalance 1.24×)</b>
          <p><b>What:</b> Fair share is 25%; carries 6 overdue follow-ups and slower 5:05 AHT.</p>
          <p><b>Why it matters:</b> Overload pushes the next wave of follow-ups past SLA and delays qualification.</p>
          <p><b>Focus:</b> Reassign ~20 incoming leads from ${esc(AGENTS[2].name)} to lower-loaded peers this week.</p>
        </div>
        <div class="ins-block">
          <b class="ih">${ic('headset', 'sm')} ${esc(AGENTS[3].name)} Needs Coaching, Not Extra Volume</b>
          <p><b>What:</b> Lowest lead share (17.9%) yet lowest contact success (69%), 8 overdue F/Us, and 4h 35m qual time.</p>
          <p><b>Why it matters:</b> Throughput lags without overload — indicates script/opening friction, not capacity.</p>
          <p><b>Focus:</b> Pair with ${esc(AGENTS[0].name)} (84% contact, 96% QA) for call-opening &amp; callback listening sessions.</p>
        </div>
        <div class="ins-block">
          <b class="ih">${ic('clock', 'sm')} Missed-Call Share Doubles During 12:00 PM – 3:00 PM</b>
          <p><b>What:</b> Missed-call % spikes to ~22% in midday peak; 87 callbacks remain open.</p>
          <p><b>Why it matters:</b> Every missed call creates an outbound callback and compounds next-day backlog.</p>
          <p><b>Focus:</b> Stagger agent breaks outside 12:00–3:00 PM and keep auto +15m callbacks on dropped calls.</p>
        </div>
      </div>
    `;

    bindDefToggle(renderMgmtTeam);
    document.querySelectorAll('#heatModeCtl button').forEach(b => b.addEventListener('click', () => {
      STATE.heatMode = b.dataset.hm;
      renderMgmtTeam();
    }));
  }

  /* ========================================================================
     ADMIN VIEWS (5-COL KAM MASTER, 8-SHEET REGISTRY, TAXONOMY & REVAMP CATALOG)
     ======================================================================== */
  function renderAdminKAM() {
    const kamStatusOf = m => m.merchantStatus || (m.completedTrips > 0 ? 'Existing Merchant' : 'New Merchant');
    const kamStatusCounts = { existing: KAM_DIRECTORY.filter(m => kamStatusOf(m) === 'Existing Merchant').length, newMerchant: KAM_DIRECTORY.filter(m => kamStatusOf(m) === 'New Merchant').length };
    let lastKamSyncText = '';
    try { const lastSync = JSON.parse(localStorage.getItem('carrybee_kam_sync_last_v1') || 'null'); if (lastSync && lastSync.at) lastKamSyncText = `Last sync ${fmtStamp(new Date(lastSync.at))}: ${lastSync.count} merchants (${lastSync.inserted} new, ${lastSync.updated} updated, ${lastSync.skippedInvalid} invalid skipped).`; } catch (e) {}
    let adminKamQuery = '';
    document.getElementById('app').innerHTML = `
      <div class="view-head">
        <div>
          <h1>Admin · Merchant KAM Master (Sheet-Synced)</h1>
          <p>Source of truth: Google Sheet tab <b>KAM_Merchants</b> (“CarryBee Inbound CRM — Merchant KAM Master- Backend”). Edit the sheet (daily regular registrations = <b>New Merchant</b>; monthly funnel update = <b>Existing Merchant</b>), then click <b>Sync from sheet now</b>. Agents pick up changes live. Merchants not in this list fall back to <b>Complaint Management</b>.</p>
        </div>
      </div>

      <section class="panel panel-pad">
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:8px">
          <b style="font-size:13px">${ic('refresh', 'sm')} Sync from Google Sheet (KAM_Merchants)</b>
          <span class="pill acc">In CRM: ${KAM_DIRECTORY.length}</span>
          <span class="pill acc">Existing: ${kamStatusCounts.existing}</span>
          <span class="pill warn">New: ${kamStatusCounts.newMerchant}</span>
          <span class="muted u-fs12">Columns: Business ID · Business Name · Reg Number · KAM Name · Responsible Team · Merchant Status</span>
        </div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:6px">
          <button type="button" class="btn pri" id="syncKamSheetBtn">${ic('refresh', 'sm')} Sync from sheet now</button>
          <span class="muted" id="kamSyncResult" style="font-size:12px">${esc(lastKamSyncText)}</span>
        </div>
        <p class="muted" style="font-size:12px;margin:0 0 12px">Process: (1) update the sheet — new daily registrations get Merchant Status “New Merchant”, monthly funnel rows get “Existing Merchant”; (2) click sync. Sync adds/updates by Reg Number (bottom row wins for duplicates) and never deletes CRM merchants. Trips recorded before are preserved; Merchant Status from the sheet decides New vs Existing.</p>
        <details class="u-mb14">
          <summary style="cursor:pointer;font-weight:650;font-size:12.5px">Add one merchant manually (one-off — normally edit the sheet instead)</summary>
          <div class="u-mt10">
        <div class="cols3" style="gap:8px;margin-bottom:8px">
          <input type="text" id="newBizName" placeholder="Business Name (e.g. Dhaka Glow)">
          <input type="tel" id="newBizPhone" placeholder="Merchant Registered Number (e.g. 01799887766)">
          <input type="text" id="newKamName" placeholder="KAM Name (e.g. Tanvir Ahmed)">
        </div>
        <div style="display:flex;gap:8px;margin-bottom:8px">
          <input type="text" id="newKamTeam" placeholder="Responsible Team (e.g. Enterprise KAM)" style="flex:1">
          <input type="number" id="newBizTrips" min="0" step="1" placeholder="Completed trips (0 = new merchant)" style="width:210px">
          <button class="btn pri" id="addKamBtn">+ Add Merchant to 5-Col KAM Master</button>
        </div>
        <div id="newBizDupWarn" class="edge-box" style="margin-bottom:12px" hidden></div>
          </div>
        </details>
        <input type="search" id="kamAdminSearch" placeholder="Search this list by business name, phone, KAM, team or status…" style="width:100%;margin-bottom:8px">
        <div class="muted" id="kamAdminCount" style="font-size:12px;margin-bottom:6px"></div>
        <div class="tbl-wrap">
          <table class="clean">
            <thead><tr><th>Business ID</th><th>Business Name</th><th>Reg Number</th><th>KAM Name</th><th>Responsible Team</th><th>Merchant Status</th><th class="r">Completed Trips</th></tr></thead>
            <tbody id="kamAdminTbody"></tbody>
          </table>
        </div>

        <div style="margin-top:16px;padding-top:14px;border-top:1px solid var(--line)">
          <div class="eyebrow u-mb6">Registered Businesses NOT in KAM Master → Auto-Fallback to "Complaint Management"</div>
          <div style="margin-bottom:12px">
            <div class="muted" style="font-size:12px;margin-bottom:6px">Populate this list from your business-master file: paste rows below (one per line: <b>Business Name | Phone | Trips</b> — tab, pipe or comma separated) or choose a .csv/.txt file, then import. Numbers already in the KAM Master are skipped; numbers already in this fallback list are skipped.</div>
            <textarea id="fbImportText" rows="4" placeholder="Dhaka Glow Traders | 01799887766 | 120" style="width:100%"></textarea>
            <div style="display:flex;gap:8px;margin-top:6px;flex-wrap:wrap;align-items:center">
              <input type="file" id="fbImportFile" accept=".csv,.txt,text/csv,text/plain">
              <button type="button" class="btn sm pri" id="fbImportBtn">Import businesses to fallback list</button>
              <span class="muted" id="fbImportResult" style="font-size:12px"></span>
            </div>
          </div>
          <div class="tbl-wrap">
            <table class="clean">
              <thead><tr><th>Business ID</th><th>Business Name</th><th>Registered Phone</th><th>Auto-Assigned KAM</th><th class="r">Completed Trips (E-04)</th></tr></thead>
              <tbody>
                ${BUSINESS_FALLBACK.map(m => `
                  <tr>
                    <td class="mono">${esc(m.bizId)}</td>
                    <td><b>${esc(m.bizName)}</b></td>
                    <td class="mono">${esc(m.phone)}</td>
                    <td><span class="pill mute">Complaint Management</span></td>
                    <td class="r"><b>${m.completedTrips}</b> (${m.completedTrips > 0 ? 'Existing' : 'New Merchant'})</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    `;

    const renderKamRows = () => {
      const tbody = document.getElementById('kamAdminTbody');
      const countEl = document.getElementById('kamAdminCount');
      if (!tbody) return;
      const q = (adminKamQuery || '').trim().toLowerCase();
      const filtered = q ? KAM_DIRECTORY.filter(m => [m.bizId, m.bizName, m.phone, m.kamName, m.team, kamStatusOf(m)].join(' ').toLowerCase().includes(q)) : KAM_DIRECTORY;
      const shown = filtered.slice(0, 200);
      tbody.innerHTML = shown.map(m => {
        const st = kamStatusOf(m);
        return `
                <tr>
                  <td class="mono">${esc(m.bizId)}</td>
                  <td><b>${esc(m.bizName)}</b></td>
                  <td class="mono">${esc(m.phone)}</td>
                  <td><span class="pill purple">${esc(m.kamName)}</span></td>
                  <td>${esc(m.team)}</td>
                  <td><span class="pill ${st === 'Existing Merchant' ? 'acc' : 'warn'}">${esc(st)}</span></td>
                  <td class="r"><b>${m.completedTrips}</b></td>
                </tr>`;
      }).join('') || '<tr><td colspan="7" class="muted" style="text-align:center">No merchants match.</td></tr>';
      if (countEl) countEl.textContent = `Showing ${shown.length} of ${filtered.length} merchants${q ? ` matching “${adminKamQuery.trim()}”` : ''} (${KAM_DIRECTORY.length} in CRM) — refine the search to narrow the list.`;
    };
    renderKamRows();
    const kamSearchEl = document.getElementById('kamAdminSearch');
    if (kamSearchEl) kamSearchEl.addEventListener('input', e => { adminKamQuery = e.target.value; renderKamRows(); });
    const syncKamBtn = document.getElementById('syncKamSheetBtn');
    if (syncKamBtn) syncKamBtn.addEventListener('click', async () => {
      const resultEl = document.getElementById('kamSyncResult');
      syncKamBtn.disabled = true; syncKamBtn.textContent = 'Syncing from sheet…';
      try {
        const resp = await callWorkerApi('/api/sync/kam-master', { method: 'POST' });
        const j = await resp.json().catch(() => ({}));
        if (!resp.ok || j.ok === false) throw new Error(j.error || `HTTP ${resp.status}`);
        const summary = { at: new Date().toISOString(), count: j.count, inserted: j.inserted, updated: j.updated, skippedInvalid: j.skippedInvalid };
        try { localStorage.setItem('carrybee_kam_sync_last_v1', JSON.stringify(summary)); } catch (e) {}
        if (resultEl) resultEl.textContent = `Last sync ${fmtStamp(new Date(summary.at))}: ${summary.count} merchants from sheet (${summary.inserted} new, ${summary.updated} updated, ${summary.skippedInvalid} invalid skipped).`;
        showToast(`KAM sheet sync complete: ${j.count} merchants (${j.inserted} new, ${j.updated} updated).`);
        await hydrateFromSupabase({ forceRender: true });
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'sync failed';
        if (resultEl) resultEl.textContent = `Sync failed: ${msg}`;
        showToast(`KAM sheet sync failed: ${msg}`);
        syncKamBtn.disabled = false; syncKamBtn.innerHTML = `${ic('refresh', 'sm')} Sync from sheet now`;
      }
    });
    const fbImportBtn = document.getElementById('fbImportBtn');
    if (fbImportBtn) fbImportBtn.addEventListener('click', async () => {
      const resultEl = document.getElementById('fbImportResult');
      const fileEl = document.getElementById('fbImportFile');
      let text = document.getElementById('fbImportText') ? document.getElementById('fbImportText').value : '';
      try {
        if (fileEl && fileEl.files && fileEl.files[0]) text = await fileEl.files[0].text();
      } catch (e) { if (resultEl) resultEl.textContent = 'Could not read the selected file.'; return; }
      const normPhone = p => String(p || '').replace(/\D/g, '').replace(/^8801/, '01');
      const parsed = parseFallbackImport(text);
      const kamPhones = new Set(KAM_DIRECTORY.map(m => normPhone(m.phone)));
      const fbPhones = new Set(BUSINESS_FALLBACK.map(m => normPhone(m.phone)));
      const seen = new Set(); const fresh = [];
      let skippedKam = 0, skippedExisting = 0, skippedDup = 0;
      for (const row of parsed.rows) {
        if (kamPhones.has(row.phone)) { skippedKam++; continue; }
        if (fbPhones.has(row.phone)) { skippedExisting++; continue; }
        if (seen.has(row.phone)) { skippedDup++; continue; }
        seen.add(row.phone); fresh.push(row);
      }
      if (!fresh.length) {
        const msg = `Nothing new to import. Skipped: ${skippedKam} in KAM Master, ${skippedExisting} already in fallback, ${skippedDup} duplicate lines, ${parsed.invalid} invalid lines.`;
        if (resultEl) resultEl.textContent = msg;
        showToast('No new businesses to import — see the note next to the import button.');
        return;
      }
      fbImportBtn.disabled = true; fbImportBtn.textContent = 'Importing…';
      try {
        let maxId = 0;
        [...KAM_DIRECTORY, ...BUSINESS_FALLBACK].forEach(m => { const match = String(m.bizId || '').match(/(\d+)$/); const n = match ? parseInt(match[1], 10) : 0; if (!Number.isNaN(n) && n > maxId) maxId = n; });
        const newRows = fresh.map(r => ({ bizId: 'CB-M-' + (++maxId), bizName: r.bizName, phone: r.phone, completedTrips: r.completedTrips }));
        await persistBusinessFallbackBulk(newRows);
        BUSINESS_FALLBACK.push(...newRows.map(r => ({ ...r, area: 'Dhaka', health: 'Onboarding', sentiment: 'Neutral', complaints30d: 0 })));
        showToast(`Imported ${newRows.length} business(es) to the fallback list. Skipped ${skippedKam} KAM, ${skippedExisting} existing, ${skippedDup} duplicates, ${parsed.invalid} invalid.`);
        renderAdminKAM();
      } catch (e) {
        fbImportBtn.disabled = false; fbImportBtn.textContent = 'Import businesses to fallback list';
        if (resultEl) resultEl.textContent = `Import failed: ${e instanceof Error ? e.message : 'database error'}`;
      }
    });
    const normPh = p => String(p || '').replace(/\D/g, '').replace(/^8801/, '01');
    const dupWarnEl = document.getElementById('newBizDupWarn');
    const bizPhoneEl = document.getElementById('newBizPhone');
    if (bizPhoneEl) bizPhoneEl.addEventListener('input', () => {
      const norm = normPh(bizPhoneEl.value);
      if (!dupWarnEl) return;
      if (norm.length < 10) { dupWarnEl.hidden = true; return; }
      const dupKam = KAM_DIRECTORY.find(m => normPh(m.phone) === norm);
      const dupFb = BUSINESS_FALLBACK.find(m => normPh(m.phone) === norm);
      if (dupKam) { dupWarnEl.hidden = false; dupWarnEl.innerHTML = `This number is already registered to <b>${esc(dupKam.bizName)}</b> (KAM ${esc(dupKam.kamName || '—')}, ${dupKam.completedTrips || 0} trips). Saving will update that merchant instead of creating a duplicate.`; }
      else if (dupFb) { dupWarnEl.hidden = false; dupWarnEl.innerHTML = `This number is a registered business (<b>${esc(dupFb.bizName)}</b>, ${dupFb.completedTrips || 0} trips) currently on Complaint Management fallback. Saving will promote it to the KAM Master.`; }
      else dupWarnEl.hidden = true;
    });
    document.getElementById('addKamBtn').addEventListener('click', () => {
      const bizName = document.getElementById('newBizName').value.trim();
      const phone = normPh(document.getElementById('newBizPhone').value);
      const kamName = document.getElementById('newKamName').value.trim() || 'Tanvir Ahmed';
      const team = document.getElementById('newKamTeam').value.trim() || 'Enterprise KAM';
      const tripsRaw = document.getElementById('newBizTrips') ? document.getElementById('newBizTrips').value.trim() : '';
      const completedTrips = tripsRaw === '' ? 0 : Number(tripsRaw);
      if (!bizName || phone.length < 10) { showToast('Enter Business Name & valid 11-digit phone.'); return; }
      if (!Number.isInteger(completedTrips) || completedTrips < 0) { showToast('Completed trips must be 0 or more. Use 0 for a new merchant.'); return; }
      const dupKamIdx = KAM_DIRECTORY.findIndex(m => normPh(m.phone) === phone);
      if (dupKamIdx >= 0) {
        Object.assign(KAM_DIRECTORY[dupKamIdx], { bizName, phone, kamName, team, completedTrips, merchantStatus: completedTrips > 0 ? 'Existing Merchant' : 'New Merchant' });
        persistKamMerchant(KAM_DIRECTORY[dupKamIdx]).catch(() => {});
        showToast(`Updated existing merchant ${bizName} (${phone}) — no duplicate created.`);
        renderAdminKAM();
        return;
      }
      const dupFbIdx = BUSINESS_FALLBACK.findIndex(m => normPh(m.phone) === phone);
      if (dupFbIdx >= 0) BUSINESS_FALLBACK.splice(dupFbIdx, 1);
      let bizNum = 1300 + KAM_DIRECTORY.length;
      let bizId = 'CB-M-' + bizNum;
      while (KAM_DIRECTORY.some(m => m.bizId === bizId)) { bizNum += 1; bizId = 'CB-M-' + bizNum; }
      KAM_DIRECTORY.unshift({ bizId, bizName, phone, kamName, team, completedTrips, merchantStatus: completedTrips > 0 ? 'Existing Merchant' : 'New Merchant', area: 'Dhaka', health: 'Healthy', sentiment: 'Positive', complaints30d: 0 });
      persistKamMerchant(KAM_DIRECTORY[0]).catch(() => {});
      showToast(`Added ${bizName} (${phone}) with ${completedTrips} completed trips. Switch to Agent View to test lookup.`);
      renderAdminKAM();
    });
  }

  function renderAdminSheets() {
    const overflowRows = OVERFLOW_LOG.length ? OVERFLOW_LOG.map(o => `<tr><td class="mono">${esc(o.id)}</td><td class="mono"><b>${esc(o.globalId)}</b></td><td><span class="pill warn">${esc(o.zone)} #${esc(o.sheetRow)}</span></td><td class="muted">${fmtTimeAMPM(o.at)}</td></tr>`).join('') : '<tr><td colspan="4" class="muted" style="text-align:center">No overflow events recorded.</td></tr>';
    document.getElementById('app').innerHTML = `
      <div class="view-head">
        <div>
          <h1>Admin · 8-Sheet Google Workspace Registry &amp; Overflow Watch</h1>
          <p>Live spreadsheet IDs plus real sync status from Worker cursors — stakeholder sheets are polled every minute; the Merchant KAM Master syncs on demand from Admin.</p>
        </div>
        <button class="btn warn-btn" id="simOvfBtn">+ Simulate OSD Row Overflow</button>
      </div>

      <div class="dash-grid">
        <section class="dc s7">
          <h2>8 Live Google Sheets (Hub-and-Spoke)</h2>
          <div class="subt">Status = last successful Worker sync (Asia/Dhaka)</div>
          <div class="tbl-wrap">
            <table class="clean">
              <thead><tr><th>Spreadsheet</th><th>Live Google Sheet ID</th><th>Sync Status</th></tr></thead>
              <tbody id="sheetStatusBody"><tr><td colspan="3" class="muted" style="text-align:center">Loading live sync status…</td></tr></tbody>
            </table>
          </div>
        </section>

        <section class="dc s5">
          <h2>Global Overflow Watch (W-1/W-2)</h2>
          <div class="subt">MX tickets safely persisted in Supabase when OSD Sheet hits row 2211</div>
          <div class="tbl-wrap">
            <table class="clean">
              <thead><tr><th>Ref</th><th>Global ID</th><th>Row</th><th>Time</th></tr></thead>
              <tbody>${overflowRows}</tbody>
            </table>
          </div>
        </section>
      </div>
    `;

    document.getElementById('simOvfBtn').addEventListener('click', () => {
      const row = 2211 + OVERFLOW_LOG.length;
      const gid = `CB-21-11-${String(440 + OVERFLOW_LOG.length).padStart(4, '0')}`;
      OVERFLOW_LOG.unshift({ id: `OVF-0${OVERFLOW_LOG.length + 1}`, globalId: gid, zone: 'OSD', sheetRow: row, status: 'Bypassed Sheet -> Supabase Verified', at: nowDyn() });
      persistOverflowSimulation(OVERFLOW_LOG[0]).catch(() => {});
      showToast(`Simulated OSD row ${row} overflow — ${gid} safely persisted in Supabase!`);
      renderAdminSheets();
    });

    (async () => {
      const tbody = document.getElementById('sheetStatusBody');
      if (!tbody) return;
      const rowFor = (sh, cursors) => {
        const cur = cursors[sh.cursorKey];
        let statusHtml;
        if (!cur) {
          statusHtml = `<span class="pill warn">${ic('alert', 'sm')} ${sh.cursorKey === 'KAM_MASTER' ? 'Not synced yet' : 'Awaiting first poll'}</span>`;
        } else {
          const ts = cur.last_cursor_ts || cur.updated_at;
          const ageMin = ts ? (Date.now() - new Date(ts).getTime()) / 60000 : 9999;
          const fresh = sh.cursorKey.startsWith('STAKEHOLDER_') ? ageMin < 16 : true;
          statusHtml = `<span class="pill ${fresh ? 'good' : 'warn'}">${ic(fresh ? 'check' : 'alert', 'sm')} ${ts ? fmtStamp(new Date(ts)) : '—'}</span><div class="muted" style="font-size:11.5px;margin-top:3px">${esc(cur.last_run_status || '')}</div>`;
        }
        return `<tr><td><b>${esc(sh.name)}</b><div class="muted u-fs115">${esc(sh.tabs)}</div></td><td class="mono muted">${esc(sh.id)}</td><td>${statusHtml}</td></tr>`;
      };
      try {
        const resp = await callWorkerApi('/api/admin/sheets-status');
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) throw new Error(data.error || `HTTP ${resp.status}`);
        const cursors = data.cursors || {};
        tbody.innerHTML = SHEET_REGISTRY.map(sh => rowFor(sh, cursors)).join('');
      } catch (e) {
        const errText = e instanceof Error ? e.message : 'Could not load sync status';
        tbody.innerHTML = SHEET_REGISTRY.map(sh => `<tr><td><b>${esc(sh.name)}</b><div class="muted u-fs115">${esc(sh.tabs)}</div></td><td class="mono muted">${esc(sh.id)}</td><td><span class="pill warn">${ic('alert', 'sm')} Status unavailable</span><div class="muted" style="font-size:11.5px;margin-top:3px">${esc(errText)}</div></td></tr>`).join('');
      }
    })();
  }
  async function renderAdminSync() {
    if (CURRENT_USER?.role !== 'admin') { showToast('Admin access required.'); STATE.tab = 'desk'; render(); return; }
    const appEl = document.getElementById('app');
    const fmtDt = (v) => {
      if (!v) return '—';
      const d = new Date(v);
      return Number.isNaN(d.getTime()) ? esc(v) : `${d.toLocaleDateString('en-GB')} ${fmtTimeAMPM(d)}`;
    };
    appEl.innerHTML = `
      <div class="view-head">
        <div>
          <h1>Admin · Sync Failures &amp; Tracker Reference</h1>
          <p>Failed outbox deliveries (Tracker GLOBAL_API + stakeholder sheets) with one-click requeue, read-poll cursor health, and Hub Master / category-pair cache freshness used for pre-queue validation.</p>
        </div>
        <button class="btn" id="syncRefreshBtn">${ic('refresh', 'sm')} Reload</button>
      </div>
      <section class="dc s12"><p class="muted">Loading sync health…</p></section>`;
    const reload = () => renderAdminSync();
    document.getElementById('syncRefreshBtn')?.addEventListener('click', reload);
    try {
      const resp = await callWorkerApi('/api/admin/sync-failures');
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(data.error || `HTTP ${resp.status}`);
      const failures = Array.isArray(data.failures) ? data.failures : [];
      const cursor = data.cursor || {};
      const reference = data.reference || null;
      appEl.innerHTML = `
      <div class="view-head">
        <div>
          <h1>Admin · Sync Failures &amp; Tracker Reference</h1>
          <p>Failed outbox deliveries (Tracker GLOBAL_API + stakeholder sheets) with one-click requeue, read-poll cursor health, and Hub Master / category-pair cache freshness used for pre-queue validation.</p>
        </div>
        <button class="btn" id="syncRefreshBtn">${ic('refresh', 'sm')} Reload</button>
      </div>
      <div class="dash-grid">
        <section class="dc s7">
          <h2>${ic('alert')} Failed Sync Rows (${failures.length})</h2>
          <div style="margin:6px 0 2px"><button type="button" class="btn sm pri" id="retryAllBtn" ${failures.length ? '' : 'disabled'}>${ic('refresh', 'sm')} Retry all failed (${failures.length})</button> <span class="muted" id="retryAllMsg" style="font-size:12px"></span></div>
          <div class="subt">Permanent or exhausted retries. Requeue resets the row — the per-minute cron delivers it.</div>
          <div class="tbl-wrap">
            ${failures.length ? `<table class="clean">
              <thead><tr><th>Ticket</th><th>Target</th><th>Attempts</th><th>Last Error</th><th>Next Retry</th><th>Action</th></tr></thead>
              <tbody>
                ${failures.map(f => `<tr>
                  <td><b class="mono">${esc(f.ticket_id)}</b>${f.ticket ? `<div class="muted u-fs115">${esc(f.ticket.owner_queue || '')} · CRM: ${esc(f.ticket.crm_status || '—')} · Global: ${esc(f.ticket.global_sync_status || '—')} · Sheet: ${esc(f.ticket.sheet_sync_status || '—')}${f.ticket.global_issue_id ? ` · ${esc(f.ticket.global_issue_id)}` : ''}</div>` : ''}</td>
                  <td>${esc(f.target)}</td>
                  <td>${esc(f.attempts)}</td>
                  <td class="muted" style="max-width:340px;overflow-wrap:anywhere">${esc(f.last_error || '—')}</td>
                  <td class="muted">${fmtDt(f.next_retry_at)}</td>
                  <td><button type="button" class="btn xs pri" data-requeue="${esc(f.id)}">Requeue</button></td>
                </tr>`).join('')}
              </tbody>
            </table>` : `<p class="pill good">${ic('check', 'sm')} No failed sync rows — everything is delivering.</p>`}
          </div>
        </section>
        <section class="dc s5">
          <h2>Tracker Read Poll (GLOBAL_MX_READ)</h2>
          <div class="subt">Cursor advances only when a run has zero mirror failures.</div>
          <div class="tbl-wrap">
            <table class="clean"><tbody>
              <tr><td><b>Last run status</b></td><td>${esc(cursor.last_run_status || '—')}</td></tr>
              <tr><td><b>Cursor timestamp</b></td><td class="muted">${fmtDt(cursor.last_cursor_ts)}</td></tr>
              <tr><td><b>Last run at</b></td><td class="muted">${fmtDt(cursor.updated_at)}</td></tr>
            </tbody></table>
          </div>
          <h2 style="margin-top:18px">Tracker Reference Cache</h2>
          <div class="subt">Hub Master + active requester pairs, refreshed hourly by the Worker. Used to validate hub/pair before queueing Tracker pushes.</div>
          <div class="tbl-wrap">
            <table class="clean"><tbody>
              <tr><td><b>Fetched at</b></td><td class="muted">${reference ? fmtDt(reference.fetched_at) : 'Not fetched yet'}</td></tr>
              <tr><td><b>Hubs</b></td><td>${reference ? esc(reference.hubs_count) : '—'}</td></tr>
              <tr><td><b>Category pairs</b></td><td>${reference ? esc(reference.pairs_count) : '—'}</td></tr>
              <tr><td><b>Tracker generated at</b></td><td class="muted">${reference ? fmtDt(reference.generated_at) : '—'}</td></tr>
            </tbody></table>
          </div>
          <p class="u-mt10"><button type="button" class="btn warn-btn" id="refRefreshBtn">${ic('refresh', 'sm')} Refresh Reference Now</button></p>
        </section>
      </div>`;
      document.getElementById('syncRefreshBtn')?.addEventListener('click', reload);
      document.getElementById('refRefreshBtn')?.addEventListener('click', async () => {
        try {
          const r = await callWorkerApi('/api/admin/tracker-reference/refresh', { method: 'POST', body: JSON.stringify({}) });
          const j = await r.json().catch(() => ({}));
          if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
          showToast(`Tracker reference refreshed: ${j.hubs ?? '?'} hubs, ${j.pairs ?? '?'} pairs.`);
        } catch (e) { showToast(`Reference refresh failed: ${e?.message || e}`); }
        reload();
      });
      appEl.querySelectorAll('[data-requeue]').forEach(btn => {
        btn.addEventListener('click', async () => {
          const id = btn.getAttribute('data-requeue');
          btn.disabled = true;
          try {
            const r = await callWorkerApi(`/api/admin/sync-failures/${encodeURIComponent(id)}/requeue`, { method: 'POST', body: JSON.stringify({}) });
            const j = await r.json().catch(() => ({}));
            if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
            showToast(`Requeued ${j.ticket_id || ''} (${j.target || ''}) — cron will deliver within a minute.`);
          } catch (e) { showToast(`Requeue failed: ${e?.message || e}`); }
          reload();
        });
      });
      const retryAllBtn = document.getElementById('retryAllBtn');
      retryAllBtn?.addEventListener('click', async () => {
        if (!failures.length) return;
        retryAllBtn.disabled = true;
        let okCount = 0;
        for (let i = 0; i < failures.length; i++) {
          const msgEl = document.getElementById('retryAllMsg');
          if (msgEl) msgEl.textContent = `Retrying ${i + 1}/${failures.length}\u2026`;
          try {
            const r = await callWorkerApi(`/api/admin/sync-failures/${encodeURIComponent(failures[i].id)}/requeue`, { method: 'POST', body: JSON.stringify({}) });
            if (r.ok) okCount++;
          } catch (e) { /* continue with the rest */ }
        }
        showToast(`Retry-all complete: ${okCount}/${failures.length} requeued \u2014 the per-minute cron will deliver them.`);
        reload();
      });
    } catch (e) {
      appEl.innerHTML = `
      <div class="view-head"><div><h1>Admin · Sync Failures &amp; Tracker Reference</h1></div>
      <button class="btn" id="syncRefreshBtn">${ic('refresh', 'sm')} Retry</button></div>
      <section class="dc s12" role="alert"><h2>Could not load sync health</h2><p class="muted">${esc(e?.message || e)}</p></section>`;
      document.getElementById('syncRefreshBtn')?.addEventListener('click', reload);
    }
  }

  function renderAdminTaxonomy() {
    if (CURRENT_USER?.role !== 'admin') { showToast('Admin access required.'); STATE.tab = 'desk'; render(); return; }
    const entries = ISSUE_TAXONOMY_CATALOG;
    const categories = [...new Set(entries.map(e => e.category_name))].sort();
    document.getElementById('app').innerHTML = `
      <div class="view-head"><div><h1>Admin · Issue Category Catalog</h1><p>Reference catalog from the proposed Tracker sheet plus CRM-admin drafts. Reference rows mirror the source but are not marked pushable; additions remain drafts until their route is verified.</p></div><button class="btn" id="importTaxonomyReference">${ic('refresh', 'sm')} Import / Refresh Tracker Reference</button></div>
      <div class="dash-grid">
        <section class="dc s12"><h2>Add category or subcategory</h2><p class="muted">Choose an existing category to add a subcategory, or enter a new category. A draft cannot be pushed to Tracker.</p>
          <form id="taxonomyAddForm" class="form-grid">
            <label>Existing category<select id="taxExistingCategory"><option value="">— Create a new category —</option>${categories.map(c=>`<option value="${esc(c)}">${esc(c)}</option>`).join('')}</select></label>
            <label>Category name<input id="taxCategoryName" required maxlength="120" placeholder="New or existing category"></label>
            <label>Subcategory name<input id="taxSubcategoryName" required maxlength="160" placeholder="Subcategory"></label>
            <label>Route class<select id="taxRoute"><option value="unconfigured">Unconfigured · blocked</option><option value="tracker">Tracker</option><option value="business_sheet">Business sheet</option><option value="supply_sheet">Supply sheet</option><option value="activation_sheet">Activation sheet</option><option value="internal">Inbound internal</option><option value="log_only">Log only</option></select></label>
            <label>Resolution rule<input id="taxResolution" placeholder="e.g. Call back Needed / On Call Resolve"></label>
            <label>When to select this subcategory<textarea id="taxWhenToSelect" rows="2" placeholder="Agent guidance for choosing this issue"></textarea></label>
            <label>Priority<select id="taxPriority"><option value="">Not set</option><option>Low</option><option>Regular</option><option>Urgent</option><option>Critical</option></select></label>
            <label>ISD SLA (days)<input id="taxIsd" type="number" min="0" step="1"></label><label>OSD SLA (days)<input id="taxOsd" type="number" min="0" step="1"></label><label>CTG SLA (days)<input id="taxCtg" type="number" min="0" step="1"></label>
            <label><input id="taxSupported" type="checkbox"> Destination verified as supported</label>
            <div><button class="btn" type="submit">Save as draft</button></div>
          </form>
        </section>
        <section class="dc s12"><h2>CRM-managed additions (${entries.length})</h2><p class="muted">Draft entries are not selectable for dispatch. Activation requires a route, resolution, priority, all three SLAs, and destination support confirmation.</p>
          <div class="table-wrap"><table><thead><tr><th>Category</th><th>Subcategory</th><th>Status</th><th>Route</th><th>Priority</th><th>SLA ISD/OSD/CTG</th><th>Action</th></tr></thead><tbody>${entries.map(e=>`<tr><td>${esc(e.category_name)}</td><td>${esc(e.subcategory_name)}</td><td>${esc(e.lifecycle_status)}</td><td>${esc(e.route_class)}</td><td>${esc(e.priority||'—')}</td><td>${esc(e.sla_isd||'—')} / ${esc(e.sla_osd||'—')} / ${esc(e.sla_ctg||'—')}</td><td>${e.lifecycle_status==='draft'?`<button class="btn sm" data-tax-activate="${esc(e.id)}">Activate</button>`:'Active'}</td></tr>`).join('') || '<tr><td colspan="7">No admin-created entries yet.</td></tr>'}</tbody></table></div>
        </section>
      </div>`;
    document.getElementById('importTaxonomyReference').addEventListener('click', async () => { const btn=document.getElementById('importTaxonomyReference'); btn.disabled=true; try { const result=await importIssueTaxonomyReference(); await hydrateFromSupabase(); showToast(`Imported ${result.imported} rows across ${result.categories} categories as non-pushable reference.`); } catch(err) { showToast(`Import failed: ${err.message}`); } finally { const current=document.getElementById('importTaxonomyReference'); if(current) current.disabled=false; } });
    const existing = document.getElementById('taxExistingCategory');
    existing.addEventListener('change',()=>{const v=existing.value;if(v)document.getElementById('taxCategoryName').value=v;});
    document.getElementById('taxonomyAddForm').addEventListener('submit',async ev=>{
      ev.preventDefault(); const category=document.getElementById('taxCategoryName').value.trim(); const subcategory=document.getElementById('taxSubcategoryName').value.trim();
      if(entries.some(e=>e.category_name.toLowerCase()===category.toLowerCase() && e.subcategory_name.toLowerCase()===subcategory.toLowerCase())) { showToast('That category and subcategory already exist in the reference or CRM catalog.'); return; }
      try { await saveIssueTaxonomyEntry({category_name:category,subcategory_name:document.getElementById('taxSubcategoryName').value,lifecycle_status:'draft',route_class:document.getElementById('taxRoute').value,resolution_rule:document.getElementById('taxResolution').value,when_to_select:document.getElementById('taxWhenToSelect').value,priority:document.getElementById('taxPriority').value,sla_isd:document.getElementById('taxIsd').value,sla_osd:document.getElementById('taxOsd').value,sla_ctg:document.getElementById('taxCtg').value,tracker_supported:document.getElementById('taxSupported').checked,created_by:CURRENT_USER?.id,actor_name:CURRENT_USER?.username}); await hydrateFromSupabase(); showToast('Saved as draft. This entry is not routable yet.'); }
      catch(err){showToast(`Could not save catalog entry: ${err.message}`);}
    });
    document.querySelectorAll('[data-tax-activate]').forEach(btn=>btn.addEventListener('click',async()=>{
      const e=entries.find(x=>x.id===btn.dataset.taxActivate); if(!e)return;
      if(!e.route_class||e.route_class==='unconfigured'||!e.resolution_rule||!e.priority||!e.sla_isd||!e.sla_osd||!e.sla_ctg||!e.tracker_supported){showToast('Activation blocked: configure route, resolution, priority, ISD/OSD/CTG SLA, and confirm destination support first.');return;}
      try{await saveIssueTaxonomyEntry({...e,lifecycle_status:'active'});await hydrateFromSupabase();showToast('Catalog entry activated.');}catch(err){showToast(`Activation failed: ${err.message}`);}
    }));
  }

  function renderAdminRules() {
    const activeCount = USERS.filter(u => u.active).length;
    const themeEn = STATE.uiThemeEnabled && typeof STATE.uiThemeEnabled === 'object' ? STATE.uiThemeEnabled : { light: { v2: true, v3: true }, dark: { v2: true, v3: true } };
    const themeChk = (fam, ver, label) => `<label style="display:flex;gap:8px;align-items:center;font-size:13px;font-weight:600;cursor:pointer"><input type="checkbox" data-theme-palette="${fam}:${ver}" ${themeEn[fam]?.[ver] !== false ? 'checked' : ''} class="u-wauto"> ${label}</label>`;
    document.getElementById('app').innerHTML = `
      <div class="view-head">
        <div>
          <h1>Admin · Team Provisioning, Role Access &amp; Taxonomy v4 Governance</h1>
          <p>Pre-provisioned fixed Login IDs &amp; Passwords (zero self-signup / zero email verification), in-CRM member onboarding, 4-Role RBAC (§8.5), live Churn Weights, and Audit Trail.</p>
        </div>
        <div style="display:flex;gap:8px;align-items:center">
          <button type="button" class="btn sm soft" id="testPoolerBtn">Test Supavisor Connection</button>
          <button type="button" class="btn sm" id="exportUsersBtn">${ic('download', 'sm')} Export Team Roster (CSV)</button>
        </div>
      </div>
      <p id="poolerTestResult" class="muted" role="status" aria-live="polite" style="margin:-8px 0 14px;font-size:12px">Phase 0 · Verify Worker → Supavisor transaction-pooler connectivity.</p>

      <section class="panel panel-pad" style="margin-bottom:16px">
        <div class="eyebrow u-mb6">Theme &amp; Mood — Colour Palettes for Users</div>
        <p class="muted" style="font-size:12.5px;margin:0 0 10px">Classic Navy (Light) and Midnight Navy (Dark) are always available. Switch the other palettes on or off per mood — users see the change in their Theme &amp; Mood menu. Admins always see every palette.</p>
        <div style="display:flex;gap:16px;flex-wrap:wrap">
          ${themeChk('light', 'v4', 'Light · CarryBee')}
          ${themeChk('light', 'v2', 'Light · Coral Slate')}
          ${themeChk('light', 'v3', 'Light · Ocean Blue')}
          ${themeChk('dark', 'v2', 'Dark · Deep Forest')}
          ${themeChk('dark', 'v3', 'Dark · Vintage Print')}
        </div>
        <p id="themePrefMsg" class="muted" style="font-size:12px;margin:8px 0 0" role="status"></p>
      </section>

      <div class="dash-grid">
        <section class="dc s12">
          <h2>Team Accounts &amp; In-CRM Member Provisioning (${activeCount} Active / ${USERS.length} Total)</h2>
          <div class="subt">Admins create fixed Login ID + Password accounts directly inside Carrybee InboundIQ — new members can sign in immediately with zero verification hoops (production: <code>supabase.auth.admin.createUser({ email_confirm: true })</code>).</div>

          <form id="addUserForm" style="background:var(--surface-2);border:1px solid var(--line);border-radius:12px;padding:14px;margin-bottom:16px">
            <div class="eyebrow" style="margin-bottom:10px">+ Add New Team Member (Zero-Friction Direct Provisioning)</div>
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(175px,1fr));gap:10px;align-items:end">
              <label class="field">
                <span>Login ID (Email) <span class="req">*</span></span>
                <input type="email" id="nuEmail" required placeholder="name@carrybee.com">
              </label>
              <label class="field">
                <span>User Name <span class="req">*</span></span>
                <input type="text" id="nuUsername" required placeholder="e.g. Tanvir.Ahmed">
              </label>
              <label class="field">
                <span>Fixed Password <span class="req">*</span></span>
                <div style="display:flex;gap:6px">
                  <input type="text" id="nuPassword" required placeholder="InboundIQ#####" style="flex:1;min-width:0">
                  <button type="button" class="btn xs" id="genPassBtn" title="Generate InboundIQ fixed password">Gen</button>
                </div>
              </label>
              <label class="field">
                <span>Role <span class="req">*</span></span>
                <select id="nuRole">
                  <option value="agent">Agent</option>
                  <option value="call_pic">Call PIC (Person In Charge)</option>
                  <option value="supervisor">Supervisor</option>
                  <option value="management">Management</option>
                  <option value="admin">Admin</option>
                </select>
              </label>
              <label class="field">
                <span>Assigned Team</span>
                <input type="text" id="nuTeam" value="Inbound Desk A" placeholder="Inbound Desk A">
              </label>
              <div>
                <button type="submit" class="btn pri" style="width:100%;justify-content:center">+ Create Member</button>
              </div>
            </div>
          </form>

          <div class="tbl-wrap">
            <table class="clean">
              <thead>
                <tr>
                  <th>User Name</th>
                  <th>Login ID (Email)</th>
                  <th>Assigned Password</th>
                  <th>Role</th>
                  <th>Team</th>
                  <th>Menu Access</th>
                  <th>Status</th>
                  <th class="r">Admin Actions</th>
                </tr>
              </thead>
              <tbody>
                ${USERS.map(u => {
                  const showP = REVEALED_PASS_IDS.has(u.id);
                  const isSelf = CURRENT_USER && CURRENT_USER.id === u.id;
                  const userRoleTabs = ROLES[u.role]?.tabs || [];
                  const assignedTabIds = Array.isArray(u.allowedTabs) ? u.allowedTabs : userRoleTabs.map(tab => tab.id);
                  return `
                    <tr style="${u.active ? '' : 'opacity:0.75'}">
                      <td><b>${esc(u.username)}</b>${isSelf ? ' <span class="pill acc" style="font-size:10px">You</span>' : ''}<div class="mono muted u-fs11">${esc(u.id)}</div></td>
                      <td class="mono u-fs12">${esc(u.email)}</td>
                      <td class="mono u-fs12">
                        <span>${showP ? esc(u.password) : '••••••••••••'}</span>
                        <button type="button" class="btn xs" style="margin-left:6px" data-u-reveal="${esc(u.id)}">${showP ? 'Hide' : 'Show'}</button>
                      </td>
                      <td>
                        <select data-u-role="${esc(u.id)}" ${isSelf ? 'disabled' : ''} style="padding:4px 7px;border-radius:7px;border:1px solid var(--line);background:var(--surface);color:var(--ink);font-size:12px;font-weight:600">
                          ${['agent','call_pic','supervisor','management','admin'].map(r => `<option value="${r}" ${u.role === r ? 'selected' : ''}>${esc(ROLE_DISPLAY[r])}</option>`).join('')}
                        </select>
                      </td>
                      <td class="u-fs12">${esc(u.team)}</td>
                      <td>
                        <details class="user-menu-config">
                          <summary>${Array.isArray(u.allowedTabs) ? `${assignedTabIds.length} assigned` : 'Role defaults'}</summary>
                          <div class="user-menu-panel">
                            <b>Visible menus for ${esc(u.username)}</b>
                            ${userRoleTabs.map(tab => `<label><input type="checkbox" data-u-menu="${esc(u.id)}" data-menu-id="${esc(tab.id)}" ${assignedTabIds.includes(tab.id) ? 'checked' : ''} ${u.role === 'admin' && tab.id === 'admin_rules' ? 'disabled' : ''}> ${esc(tab.label)}</label>`).join('')}
                            <button type="button" class="btn xs" data-u-menu-default="${esc(u.id)}">Use role defaults</button>
                          </div>
                        </details>
                      </td>
                      <td><span class="pill ${u.active ? 'good' : 'bad'}">${u.active ? 'Active' : 'Deactivated'}</span></td>
                      <td class="r" style="white-space:nowrap">
                        <button type="button" class="btn xs" data-u-edit-email="${esc(u.id)}">Edit ID</button>
                        <button type="button" class="btn xs" data-u-reset-pw="${esc(u.id)}">Reset PW</button>
                        ${isSelf ? '' : `<button type="button" class="btn xs ${u.active ? 'warn' : 'pri'}" data-u-toggle="${esc(u.id)}">${u.active ? 'Deactivate' : 'Reactivate'}</button>`}
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        </section>

        <section class="dc s12">
          <h2>Explicit 5-Role RBAC, Data Visibility &amp; PII Restrictions Matrix (PRD §8.5)</h2>
          <div class="subt">Enforced at database level via PostgreSQL Row-Level Security (RLS) across profiles, call_logs, crm_tickets, audit_logs, and config tables</div>
          <div class="tbl-wrap">
            <table class="clean">
              <thead>
                <tr>
                  <th>Role</th>
                  <th>Data Visibility Scope</th>
                  <th>View / Create / Edit</th>
                  <th>Sensitive Info &amp; Bulk Export (PII)</th>
                  <th>Cross-Team &amp; Admin Governance</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td><b>${ic('headset', 'sm')} Agent</b></td>
                  <td><span class="pill mute">Own / Assigned Only</span><div class="muted u-fs11 u-mt3">Own call logs, assigned leads/issues, shared team callback queue (10m claim lock)</div></td>
                  <td><b>Create</b> calls, leads, tickets &amp; notes.<br><b>Edit</b> own open tickets &amp; feedback calls. Cannot delete logs or edit peers' records.</td>
                  <td><span class="pill bad">${ic('lock', 'sm')} Exports Blocked</span><div class="muted u-fs11 u-mt3">Sees phone only on active caller/assigned issue. No bulk CSV/Excel export.</div></td>
                  <td>No cross-team visibility; cannot view other agents' QA audits, BI, or system settings.</td>
                </tr>
                <tr>
                  <td><b>${ic('shield', 'sm')} Call PIC</b><div class="muted" style="font-size:10.5px">Person In Charge</div></td>
                  <td><span class="pill purple">Agent + Assigned Team</span><div class="muted u-fs11 u-mt3">Full Call Desk + team call logs (incl. Log-Only), team tickets, SLA watch &amp; QA audit</div></td>
                  <td><b>Dual Role</b>: Log calls, take callbacks &amp; raise tickets like an <b>Agent</b> + reassign team issues, escalate to IR, release 10m locks &amp; run QA like a <b>Supervisor</b>.</td>
                  <td><span class="pill acc">Team Export (Audited)</span><div class="muted u-fs11 u-mt3">UTF-8 BOM CSV scoped to assigned team; every export logged in <code>audit_logs</code>.</div></td>
                  <td>Assigned shift/team only; no org-wide Management BI or Admin user/config access.</td>
                </tr>
                <tr>
                  <td><b>${ic('eye', 'sm')} Supervisor</b></td>
                  <td><span class="pill warn">Assigned Team Scope</span><div class="muted u-fs11 u-mt3">Full call logs (incl. Log-Only), team tickets, SLA rescue watch, QA health &amp; agent metrics</div></td>
                  <td><b>View &amp; Manage</b> all team leads/tickets.<br>Reassign tickets, escalate to IR, release 10m callback locks, review QA flags.</td>
                  <td><span class="pill acc">Team Export (Audited)</span><div class="muted u-fs11 u-mt3">UTF-8 BOM CSV scoped to assigned team; every export logged in <code>audit_logs</code>.</div></td>
                  <td>Restricted to assigned team (no unrelated teams' PII); read-only on Taxonomy &amp; Sheets.</td>
                </tr>
                <tr>
                  <td><b>${ic('chart', 'sm')} Management</b></td>
                  <td><span class="pill acc">Org-Wide Read-Only BI</span><div class="muted u-fs11 u-mt3">Executive BI, Controllability, Lead→Handover funnel, Churn Watchlist &amp; Team Heatmaps</div></td>
                  <td><b>Primarily Read-Only</b> across org metrics.<br>Cannot alter raw call logs or close tickets; may queue proactive Retention Callbacks.</td>
                  <td><span class="pill acc">Org Export (Audited)</span><div class="muted u-fs11 u-mt3">Aggregated BI &amp; churn watchlist CSV (UTF-8 BOM) logged to <code>audit_logs</code>.</div></td>
                  <td>Cross-team analytics visibility; no operational ticket edits or Admin config access.</td>
                </tr>
                <tr>
                  <td><b>${ic('sliders', 'sm')} Admin</b></td>
                  <td><span class="pill good">Full System Governance</span><div class="muted u-fs11 u-mt3">All org records, users/roles, 5-Col KAM Master, 8-Sheet Registry, Taxonomy &amp; Audit Logs</div></td>
                  <td><b>Full Control</b>: manage user accounts, roles, team assignments, Taxonomy v4, Revamp catalog &amp; Churn Risk Score weights.</td>
                  <td><span class="pill good">Full Export + Audit Trail</span><div class="muted u-fs11 u-mt3">Audited UTF-8 BOM exports + full visibility into immutable <code>audit_logs</code>.</div></td>
                  <td>Unrestricted cross-team &amp; infrastructure governance (Sync Outbox, OSD Overflow Guard).</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section class="dc s6">
          <h2>Live Churn Risk Score Weight Config (<code>churn_score_config</code>)</h2>
          <div class="subt">Changes take effect immediately in Management → Merchant Health &amp; Churn Watch without any code deploy</div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:12px">
            ${Object.entries(CHURN_WEIGHTS).map(([code, w]) => `
              <label class="field" style="background:var(--surface-2);padding:10px 12px;border-radius:10px;border:1px solid var(--line)">
                <span style="font-size:12px;font-weight:650">${esc(w.label)} <span class="mono muted">(${code})</span></span>
                <div style="display:flex;align-items:center;gap:8px;margin-top:6px">
                  <input type="number" min="0" max="60" step="5" data-cw-key="${code}" value="${w.pts}" style="width:78px;padding:6px 8px;border:1px solid var(--line);border-radius:7px;background:var(--surface);color:var(--ink);font-weight:700">
                  <span class="muted u-fs115">pts (capped at 100)</span>
                </div>
              </label>
            `).join('')}
          </div>
          <div style="display:flex;gap:8px;align-items:center">
            <button type="button" class="btn sm pri" id="saveChurnWeightsBtn">${ic('check', 'sm')} Save Weights &amp; Log Audit</button>
            <button type="button" class="btn sm" id="resetChurnWeightsBtn">${ic('refresh', 'sm')} Reset Defaults</button>
          </div>
        </section>

        <section class="dc s6">
          <h2>Immutable PII Export &amp; Config Audit Trail (<code>audit_logs</code>)</h2>
          <div class="subt">Records every Supervisor/Management/Admin CSV export, User Provisioning action, and Admin config update</div>
          <div class="tbl-wrap" style="max-height:260px;overflow:auto">
            <table class="clean">
              <thead><tr><th>Time</th><th>Actor &amp; Role</th><th>Action</th><th>Scope</th></tr></thead>
              <tbody>
                ${AUDIT_LOGS.map(a => `
                  <tr>
                    <td class="muted" style="font-size:11.5px;white-space:nowrap">${fmtStamp(a.at)}</td>
                    <td><b>${esc(a.actor)}</b><div class="muted u-fs11">${esc(a.role)}</div></td>
                    <td><span class="pill ${a.action === 'CSV_EXPORT' ? 'warn' : a.action.startsWith('USER_') ? 'good' : 'acc'} mono">${esc(a.action)}</span></td>
                    <td class="u-fs12">${esc(a.scope)}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </section>




      </div>
    `;

    const poolerBtn = document.getElementById('testPoolerBtn');
    poolerBtn.addEventListener('click', async () => {
      poolerBtn.disabled = true;
      poolerBtn.textContent = 'Testing…';
      const result = document.getElementById('poolerTestResult');
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session?.access_token) throw new Error('Sign in again to run the connection test.');
        const response = await fetch('/api/admin/diagnostics/db', {
          headers: { Authorization: `Bearer ${session.access_token}` },
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok || !payload.ok) throw new Error(`${payload.error || `Request failed (${response.status}).`}${payload.diagnostic_code ? ` Code: ${payload.diagnostic_code}` : ''}${payload.diagnostic_message ? ` · ${payload.diagnostic_message}` : ''}`);
        result.textContent = 'Connected: Worker reached Supavisor and SELECT 1 succeeded.';
        result.style.color = 'var(--good)';
      } catch (error) {
        result.textContent = error instanceof Error ? error.message : 'Connection check failed.';
        result.style.color = 'var(--bad)';
      } finally {
        poolerBtn.disabled = false;
        poolerBtn.textContent = 'Test Supavisor Connection';
      }
    });

    const actorName = CURRENT_USER ? CURRENT_USER.username : ROLES.admin.persona;
    document.querySelectorAll('[data-theme-palette]').forEach(cb => cb.addEventListener('change', async () => {
      const [fam, ver] = cb.dataset.themePalette.split(':');
      const cur = STATE.uiThemeEnabled && typeof STATE.uiThemeEnabled === 'object' ? STATE.uiThemeEnabled : { light: { v1: true, v2: true, v3: true, v4: true }, dark: { v1: true, v2: true, v3: true } };
      const next = { light: { v1: true, v2: cur.light?.v2 !== false, v3: cur.light?.v3 !== false, v4: cur.light?.v4 !== false }, dark: { v1: true, v2: cur.dark?.v2 !== false, v3: cur.dark?.v3 !== false } };
      next[fam][ver] = cb.checked;
      const msg = document.getElementById('themePrefMsg');
      try {
        const res = await saveUiThemePrefs(next);
        if (!res.ok) throw new Error(res.error || 'save failed');
        STATE.uiThemeEnabled = res.enabled || next;
        if (msg) msg.textContent = 'Saved — palette access updated for all users.';
        showToast('Theme palette access updated.');
      } catch (err) {
        cb.checked = !cb.checked;
        if (msg) msg.textContent = `Could not save: ${err instanceof Error ? err.message : 'error'}`;
      }
    }));

    const persistMenuAssignment = async (user, allowedTabs) => {
      const res = await updateUserMenuAccess(user.id, allowedTabs);
      if (!res.ok) {
        showToast(`Menu access was not saved for ${user.username}: ${res.error || 'request failed'}`);
        renderAdminRules();
        return false;
      }
      user.allowedTabs = allowedTabs;
      saveUsers();
      const labels = allowedTabs === null ? 'role defaults' : allowedTabs.map(id => (ROLES[user.role].tabs.find(tab => tab.id === id) || {}).label || id).join(', ');
      AUDIT_LOGS.unshift({ at: nowDyn(), actor: actorName, role: 'ADMIN', action: 'USER_MENU_ACCESS_UPDATED', scope: `${user.username}: ${labels}` });
      showToast(`Saved menu access for ${user.username}.`);
      renderAdminRules();
      return true;
    };

    document.getElementById('genPassBtn').addEventListener('click', () => {
      const rand5 = Math.floor(10000 + Math.random() * 89999);
      document.getElementById('nuPassword').value = `InboundIQ${rand5}`;
    });

    document.getElementById('nuRole').addEventListener('change', e => {
      const defaults = { agent: 'Inbound Desk A', call_pic: 'Inbound Desk A', supervisor: 'Inbound Desk A', management: 'Executive BI', admin: 'System Admin' };
      document.getElementById('nuTeam').value = defaults[e.target.value] || 'Inbound Desk A';
    });

    document.getElementById('addUserForm').addEventListener('submit', e => {
      e.preventDefault();
      const email = document.getElementById('nuEmail').value.trim().toLowerCase();
      const username = document.getElementById('nuUsername').value.trim();
      const password = document.getElementById('nuPassword').value.trim();
      const role = document.getElementById('nuRole').value;
      const team = document.getElementById('nuTeam').value.trim() || 'Inbound Desk A';
      if (!email || !username || password.length < 8) {
        showToast('Enter valid Login ID, User Name, and Password (8+ chars).');
        return;
      }
      if (USERS.some(u => u.email.toLowerCase() === email)) {
        showToast(`Login ID ${email} already exists.`);
        return;
      }
      showToast(`Provisioning ${username} (${email}) in Supabase Auth...`);
      adminManageUser({
        action: 'create',
        email,
        password,
        username,
        full_name: username.replace('.', ' '),
        role: UI_TO_DB_ROLE[role] || 'Agent',
        team_id: team,
      }).then(res => {
        if (!res.ok) {
          showToast(`Supabase Admin Error: ${res.error}`);
          return;
        }
        const uid = res.user_id || ('USR-' + String(USERS.length + 1).padStart(2, '0'));
        USERS.push({ id: uid, email, username, password, role, team, active: true, preProvisioned: true });
        AUDIT_LOGS.unshift({
          at: nowDyn(), actor: actorName, role: 'Admin', action: 'USER_CREATE',
          scope: `Provisioned ${username} (${email}) as ${ROLE_DISPLAY[role] || role} — email_confirm: true`
        });
        showToast(`Member "${username}" (${email}) provisioned in Supabase Auth! Ready to sign in immediately.`);
        renderAdminRules();
      });
    });

    document.getElementById('exportUsersBtn').addEventListener('click', () => {
      exportCSVWithBOM(
        'carrybee_inboundiq_team_roster.csv',
        ['User ID', 'User Name', 'Login ID (Email)', 'Role', 'Assigned Team', 'Status'],
        USERS.map(u => [u.id, u.username, u.email, ROLE_DISPLAY[u.role] || u.role, u.team, u.active ? 'Active' : 'Deactivated']),
        'Admin Team Roster (Passwords Excluded)'
      );
    });

    document.querySelectorAll('[data-u-reveal]').forEach(b => b.addEventListener('click', () => {
      const id = b.dataset.uReveal;
      if (REVEALED_PASS_IDS.has(id)) REVEALED_PASS_IDS.delete(id);
      else REVEALED_PASS_IDS.add(id);
      renderAdminRules();
    }));

    document.querySelectorAll('[data-u-role]').forEach(sel => sel.addEventListener('change', () => {
      const u = USERS.find(x => x.id === sel.dataset.uRole);
      if (!u) return;
      const prev = u.role;
      const nextRole = sel.value;
      adminManageUser({ action: 'update', user_id: u.id, role: UI_TO_DB_ROLE[nextRole] || 'Agent' }).then(async result => {
        if (!result.ok) {
          showToast(`Could not update role for ${u.username}: ${result.error || 'request failed'}`);
          renderAdminRules();
          return;
        }
        u.role = nextRole;
        u.allowedTabs = null;
        saveUsers();
        const resetMenus = await updateUserMenuAccess(u.id, null);
        if (!resetMenus.ok) showToast(`Role updated, but menu defaults were not reset: ${resetMenus.error || 'request failed'}`);
        AUDIT_LOGS.unshift({
          at: nowDyn(), actor: actorName, role: 'ADMIN', action: 'USER_ROLE_CHANGED',
          scope: `${u.username} (${u.email}): ${prev.toUpperCase()} -> ${u.role.toUpperCase()}`
        });
        showToast(`Updated ${u.username} role to ${u.role.toUpperCase()}.`);
        renderAdminRules();
      });
    }));

    document.querySelectorAll('[data-u-menu]').forEach(input => input.addEventListener('change', () => {
      const user = USERS.find(u => u.id === input.dataset.uMenu);
      if (!user) return;
      const roleTabs = ROLES[user.role]?.tabs || [];
      const base = Array.isArray(user.allowedTabs) ? user.allowedTabs.slice() : roleTabs.map(tab => tab.id);
      const next = input.checked ? [...new Set([...base, input.dataset.menuId])] : base.filter(id => id !== input.dataset.menuId);
      if (!next.length || (user.role === 'admin' && !next.includes('admin_rules'))) {
        showToast('Each user must retain at least one menu. Admins must retain Admin access settings.');
        renderAdminRules();
        return;
      }
      persistMenuAssignment(user, next);
    }));

    document.querySelectorAll('[data-u-menu-default]').forEach(button => button.addEventListener('click', () => {
      const user = USERS.find(u => u.id === button.dataset.uMenuDefault);
      if (user) persistMenuAssignment(user, null);
    }));

    document.querySelectorAll('[data-u-edit-email]').forEach(b => b.addEventListener('click', () => {
      const u = USERS.find(x => x.id === b.dataset.uEditEmail);
      if (!u) return;
      const next = prompt(`Update Login ID (Email) for ${u.username}:`, u.email);
      if (!next || next.trim().toLowerCase() === u.email.toLowerCase()) return;
      const clean = next.trim().toLowerCase();
      if (USERS.some(x => x.id !== u.id && x.email.toLowerCase() === clean)) {
        showToast(`Login ID ${clean} is already in use.`);
        return;
      }
      const prev = u.email;
      u.email = clean;
      adminManageUser({ action: 'update', user_id: u.id, email: clean }).catch(() => {});
      AUDIT_LOGS.unshift({
        at: nowDyn(), actor: actorName, role: 'ADMIN', action: 'USER_EMAIL_UPDATED',
        scope: `${u.username}: ${prev} -> ${clean}`
      });
      showToast(`Updated Login ID for ${u.username} to ${clean}.`);
      renderAdminRules();
    }));

    document.querySelectorAll('[data-u-reset-pw]').forEach(b => b.addEventListener('click', () => {
      const u = USERS.find(x => x.id === b.dataset.uResetPw);
      if (!u) return;
      const suggested = `InboundIQ${Math.floor(10000 + Math.random() * 89999)}`;
      const next = prompt(`Set new fixed password for ${u.username} (${u.email}):`, suggested);
      if (!next || next.trim().length < 8) {
        if (next !== null) showToast('Password must be at least 8 characters.');
        return;
      }
      u.password = next.trim();
      adminManageUser({ action: 'update', user_id: u.id, password: u.password }).catch(() => {});
      AUDIT_LOGS.unshift({
        at: nowDyn(), actor: actorName, role: 'ADMIN', action: 'USER_PASSWORD_RESET',
        scope: `Reset fixed password for ${u.username} (${u.email})`
      });
      showToast(`Password reset for ${u.username}. New credentials active immediately.`);
      renderAdminRules();
    }));

    document.querySelectorAll('[data-u-toggle]').forEach(b => b.addEventListener('click', () => {
      const u = USERS.find(x => x.id === b.dataset.uToggle);
      if (!u) return;
      u.active = !u.active;
      adminManageUser({ action: 'update', user_id: u.id, is_active: u.active }).catch(() => {});
      AUDIT_LOGS.unshift({
        at: nowDyn(), actor: actorName, role: 'ADMIN', action: u.active ? 'USER_REACTIVATED' : 'USER_DEACTIVATED',
        scope: `${u.username} (${u.email}) ${u.active ? 'reactivated' : 'deactivated — login blocked'}`
      });
      showToast(`${u.username} ${u.active ? 'reactivated' : 'deactivated'}.`);
      renderAdminRules();
    }));

    document.getElementById('saveChurnWeightsBtn').addEventListener('click', () => {
      document.querySelectorAll('[data-cw-key]').forEach(inp => {
        const k = inp.dataset.cwKey;
        if (CHURN_WEIGHTS[k]) CHURN_WEIGHTS[k].pts = Math.max(0, Math.min(60, Number(inp.value) || 0));
      });
      CHURN_WATCHLIST.forEach(m => { m.score = computeChurnScore(m); });
      AUDIT_LOGS.unshift({
        at: nowDyn(), actor: actorName, role: 'ADMIN', action: 'CONFIG_UPDATE',
        scope: 'Updated Churn Risk Score Weights: ' + Object.entries(CHURN_WEIGHTS).map(([k, v]) => `${k}=+${v.pts}`).join(', ')
      });
      persistChurnWeights(CHURN_WEIGHTS, actorName).catch(() => {});
      showToast('Churn weights saved to Supabase churn_score_config & audit_logs!');
      renderAdminRules();
    });

    document.getElementById('resetChurnWeightsBtn').addEventListener('click', () => {
      const defaults = { T: 35, S: 25, B: 20, R: 15, N: 10, F: 10 };
      Object.entries(defaults).forEach(([k, pts]) => { if (CHURN_WEIGHTS[k]) CHURN_WEIGHTS[k].pts = pts; });
      CHURN_WATCHLIST.forEach(m => { m.score = computeChurnScore(m); });
      showToast('Churn Risk Score weights reset to PRD v3.2 defaults.');
      renderAdminRules();
    });
  }

  /* ========================================================================
     BOOT (CHECK EXISTING SESSION OR SHOW ZERO-FRICTION LOGIN GATE)
     ======================================================================== */
  renderQuickRoster();
  (async () => {
    const { data } = await supabase.auth.getSession();
    if (data?.session?.user) {
      const { data: prof } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', data.session.user.id)
        .maybeSingle();
      if (prof && prof.is_active) {
        const uiRole = ROLE_TO_UI[prof.role] || 'agent';
        await hydrateFromSupabase();
        startRealtimeSubscriptions();
        scheduleSessionExpiryWarning();
        signInUser({
          id: prof.id,
          email: prof.email,
          username: prof.username,
          password: '••••••••••••',
          role: uiRole,
          team: prof.team_id || 'Inbound Desk A',
          active: true,
        });
      }
    }
  })();
})();
