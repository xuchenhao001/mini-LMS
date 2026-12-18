-- Contour Mini-LMS — rate limits for the pre-booking assistant.
--
-- Adds two actions to the hard-coded allowlist in consume_rate_limit():
--   * assistant_brief    — 20 brief checks per user per hourly window;
--   * assistant_feedback — 60 feedback submissions per user per hourly window.
-- Existing consultation quotas are unchanged.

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
    else
      return false;
  end case;

  v_window_start := pg_catalog.date_trunc('hour', pg_catalog.now());

  insert into public.rate_limit_windows as rl (user_id, action, window_start, hits)
  values (v_user_id, p_action, v_window_start, 1)
  on conflict (user_id, action, window_start)
  do update set hits = rl.hits + 1
  returning hits into v_hits;

  -- Opportunistic cleanup of expired windows for this user.
  delete from public.rate_limit_windows
  where user_id = v_user_id
    and window_start < pg_catalog.now() - interval '2 hours';

  return v_hits <= v_limit;
end;
$$;

comment on function public.consume_rate_limit(text) is
  'Atomically counts one attempt for the caller in its hourly window. Allowed actions: consultation_create (30), consultation_update (120), assistant_brief (20), assistant_feedback (60).';

revoke all on function public.consume_rate_limit(text) from public, anon, authenticated;
grant execute on function public.consume_rate_limit(text) to authenticated;
