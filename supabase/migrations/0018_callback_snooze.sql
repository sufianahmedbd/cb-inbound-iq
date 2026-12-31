-- Callback snooze: move a pending callback 30 minutes later (on-click only).
-- Same ownership rules as complete: claim owner, or Call PIC / Supervisor / Admin.
-- Also allowed when the callback is unclaimed or its claim has expired.

create or replace function public.fn_manage_callback(
  p_call_ref text,
  p_action text,
  p_claimed_by_name text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_uid uuid := auth.uid();
  v_role text := public.fn_current_role();
  v_row public.call_logs%rowtype;
  v_action text := lower(trim(p_action));
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if v_role not in ('Agent', 'Call PIC', 'Supervisor', 'Admin') then
    raise exception 'Role is not permitted to manage callbacks' using errcode = '42501';
  end if;

  if v_action = 'claim' then
    update public.call_logs
       set claimed_by = v_uid,
           claimed_by_name = coalesce(nullif(trim(p_claimed_by_name), ''), 'Agent'),
           claimed_until = now() + interval '10 minutes'
     where call_ref = p_call_ref
       and callback_status in ('Pending', 'Overdue')
       and (claimed_by is null or claimed_until is null or claimed_until <= now() or claimed_by = v_uid)
    returning * into v_row;

    if found then
      return jsonb_build_object(
        'ok', true, 'action', v_action, 'call_ref', v_row.call_ref,
        'claimed_by', v_row.claimed_by, 'claimed_by_name', v_row.claimed_by_name,
        'claimed_until', v_row.claimed_until, 'callback_status', v_row.callback_status
      );
    end if;

    select * into v_row from public.call_logs where call_ref = p_call_ref;
    if not found then
      return jsonb_build_object('ok', false, 'reason', 'not_found');
    end if;
    if v_row.callback_status not in ('Pending', 'Overdue') then
      return jsonb_build_object('ok', false, 'reason', 'not_active', 'callback_status', v_row.callback_status);
    end if;
    return jsonb_build_object(
      'ok', false, 'reason', 'locked', 'claimed_by', v_row.claimed_by,
      'claimed_by_name', v_row.claimed_by_name, 'claimed_until', v_row.claimed_until
    );
  elsif v_action = 'complete' then
    update public.call_logs
       set callback_status = 'Completed', claimed_by = null,
           claimed_by_name = null, claimed_until = null
     where call_ref = p_call_ref
       and callback_status in ('Pending', 'Overdue')
       and (
         claimed_by = v_uid
         or v_role in ('Call PIC', 'Supervisor', 'Admin')
       )
    returning * into v_row;
    if found then
      return jsonb_build_object('ok', true, 'action', v_action, 'call_ref', v_row.call_ref, 'callback_status', v_row.callback_status);
    end if;
    return jsonb_build_object('ok', false, 'reason', 'not_claim_owner_or_inactive');
  elsif v_action = 'snooze' then
    update public.call_logs
       set callback_scheduled_at = greatest(now(), coalesce(callback_scheduled_at, now())) + interval '30 minutes'
     where call_ref = p_call_ref
       and callback_status in ('Pending', 'Overdue')
       and (
         claimed_by is null
         or claimed_by = v_uid
         or claimed_until is null
         or claimed_until <= now()
         or v_role in ('Call PIC', 'Supervisor', 'Admin')
       )
    returning * into v_row;
    if found then
      return jsonb_build_object(
        'ok', true, 'action', v_action, 'call_ref', v_row.call_ref,
        'callback_status', v_row.callback_status,
        'callback_scheduled_at', v_row.callback_scheduled_at
      );
    end if;

    select * into v_row from public.call_logs where call_ref = p_call_ref;
    if not found then
      return jsonb_build_object('ok', false, 'reason', 'not_found');
    end if;
    if v_row.callback_status not in ('Pending', 'Overdue') then
      return jsonb_build_object('ok', false, 'reason', 'not_active', 'callback_status', v_row.callback_status);
    end if;
    return jsonb_build_object(
      'ok', false, 'reason', 'locked', 'claimed_by', v_row.claimed_by,
      'claimed_by_name', v_row.claimed_by_name, 'claimed_until', v_row.claimed_until
    );
  elsif v_action = 'release' then
    if v_role not in ('Call PIC', 'Supervisor', 'Admin') then
      raise exception 'Only Supervisor, Call PIC, or Admin can release callback locks' using errcode = '42501';
    end if;
    update public.call_logs
       set claimed_by = null,
           claimed_by_name = null, claimed_until = null
     where call_ref = p_call_ref
       and callback_status in ('Pending', 'Overdue')
       and claimed_by is not null
    returning * into v_row;
    if found then
      return jsonb_build_object('ok', true, 'action', v_action, 'call_ref', v_row.call_ref, 'callback_status', v_row.callback_status);
    end if;
    return jsonb_build_object('ok', false, 'reason', 'not_claimed_or_inactive');
  else
    raise exception 'Unsupported callback action' using errcode = '22023';
  end if;
end;
$$;

revoke all on function public.fn_manage_callback(text, text, text) from public, anon;
grant execute on function public.fn_manage_callback(text, text, text) to authenticated;
