-- Align CRM row-level access with the owner-confirmed v2.1 operating rules.
-- Supervisor can inspect and act on all agent work. Agents are restricted to
-- their own records (plus the shared active callback worklist).

begin;

-- Ticket visibility and edit scope.
drop policy if exists tickets_select on public.crm_tickets;
create policy tickets_select on public.crm_tickets
for select to authenticated
using (
  (select public.fn_current_role()) in ('Admin', 'Management', 'Supervisor')
  or (
    (select public.fn_current_role()) = 'Call PIC'
    and team_id = (select public.fn_current_team())
  )
  or (
    (select public.fn_current_role()) = 'Agent'
    and (created_by = (select auth.uid()) or assigned_agent_id = (select auth.uid()))
  )
);

drop policy if exists tickets_update on public.crm_tickets;
create policy tickets_update on public.crm_tickets
for update to authenticated
using (
  (select public.fn_current_role()) in ('Admin', 'Supervisor')
  or (
    (select public.fn_current_role()) = 'Call PIC'
    and team_id = (select public.fn_current_team())
  )
  or (
    (select public.fn_current_role()) = 'Agent'
    and (created_by = (select auth.uid()) or assigned_agent_id = (select auth.uid()))
  )
)
with check (
  (select public.fn_current_role()) in ('Admin', 'Supervisor')
  or (
    (select public.fn_current_role()) = 'Call PIC'
    and team_id = (select public.fn_current_team())
  )
  or (
    (select public.fn_current_role()) = 'Agent'
    and (created_by = (select auth.uid()) or assigned_agent_id = (select auth.uid()))
  )
);

-- Shared ticket events follow the same row visibility as their parent ticket.
drop policy if exists ticket_events_select on public.crm_ticket_events;
create policy ticket_events_select on public.crm_ticket_events
for select to authenticated
using (
  exists (
    select 1
    from public.crm_tickets t
    where t.ticket_id = crm_ticket_events.ticket_id
  )
);

drop policy if exists ticket_events_insert on public.crm_ticket_events;
create policy ticket_events_insert on public.crm_ticket_events
for insert to authenticated
with check (
  (select public.fn_current_role()) in ('Admin', 'Supervisor')
  or exists (
    select 1
    from public.crm_tickets t
    where t.ticket_id = crm_ticket_events.ticket_id
      and (
        ((select public.fn_current_role()) = 'Call PIC' and t.team_id = (select public.fn_current_team()))
        or ((select public.fn_current_role()) = 'Agent' and (t.created_by = (select auth.uid()) or t.assigned_agent_id = (select auth.uid())))
      )
  )
);

-- Supervisors can see and operate all callback/call records; Call PIC is
-- team-scoped; agents retain their own records and shared active callbacks.
drop policy if exists call_logs_select on public.call_logs;
create policy call_logs_select on public.call_logs
for select to authenticated
using (
  (select public.fn_current_role()) in ('Admin', 'Management', 'Supervisor')
  or (
    (select public.fn_current_role()) = 'Call PIC'
    and team_id = (select public.fn_current_team())
  )
  or (
    (select public.fn_current_role()) = 'Agent'
    and (
      agent_id = (select auth.uid())
      or callback_status in ('Pending', 'Overdue')
    )
  )
);

drop policy if exists call_logs_update on public.call_logs;
create policy call_logs_update on public.call_logs
for update to authenticated
using (
  (select public.fn_current_role()) in ('Admin', 'Supervisor')
  or (
    (select public.fn_current_role()) = 'Call PIC'
    and team_id = (select public.fn_current_team())
  )
  or (
    (select public.fn_current_role()) = 'Agent'
    and (
      agent_id = (select auth.uid())
      or callback_status in ('Pending', 'Overdue')
    )
  )
)
with check (
  (select public.fn_current_role()) in ('Admin', 'Supervisor')
  or (
    (select public.fn_current_role()) = 'Call PIC'
    and team_id = (select public.fn_current_team())
  )
  or (
    (select public.fn_current_role()) = 'Agent'
    and (
      agent_id = (select auth.uid())
      or claimed_by = (select auth.uid())
      or callback_status in ('Pending', 'Overdue')
    )
  )
);

commit;
