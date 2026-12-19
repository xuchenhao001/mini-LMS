-- Contour Mini-LMS — rate limits for tutor/admin operations RPCs.
-- Extends the hard-coded action allowlist without changing existing quotas.

create or replace function public.consume_rate_limit(p_action text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_limit integer;
  v_window_start timestamptz;
  v_hits integer;
begin
  if v_user_id is null then
    return false;
  end if;

  case p_action
    when 'consultation_create' then
      v_limit := 30;
    when 'consultation_update' then
      v_limit := 120;
    when 'assistant_brief' then
      v_limit := 20;
    when 'assistant_feedback' then
      v_limit := 60;
    when 'leave_request' then
      v_limit := 30;
    when 'cover_request' then
      v_limit := 60;
    when 'consultation_outcome' then
      v_limit := 120;
    when 'assignment' then
      v_limit := 120;
    when 'availability_update' then
      v_limit := 60;
    when 'person_manage' then
      v_limit := 120;
    when 'settings_update' then
      v_limit := 60;
    when 'notes_write' then
      v_limit := 240;
    else
      return false;
  end case;

  v_window_start := pg_catalog.date_trunc('hour', pg_catalog.now());

  insert into public.rate_limit_windows as rl (user_id, action, window_start, hits)
  values (v_user_id, p_action, v_window_start, 1)
  on conflict (user_id, action, window_start)
  do update set hits = rl.hits + 1
  returning hits into v_hits;

  delete from public.rate_limit_windows
  where user_id = v_user_id
    and window_start < pg_catalog.now() - interval '2 hours';

  return v_hits <= v_limit;
end;
$$;

comment on function public.consume_rate_limit(text) is
  'Atomically counts one attempt for the caller in its hourly window. Allowed actions: consultation_create (30), consultation_update (120), assistant_brief (20), assistant_feedback (60), leave_request (30), cover_request (60), consultation_outcome (120), assignment (120), availability_update (60), person_manage (120), settings_update (60), notes_write (240).';

revoke all on function public.consume_rate_limit(text) from public, anon, authenticated;
grant execute on function public.consume_rate_limit(text) to authenticated;
