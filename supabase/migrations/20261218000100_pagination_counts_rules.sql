-- Contour Mini-LMS — follow-up migration:
--   * server-side aggregate counts for dashboards (accurate beyond the 1,000-row
--     PostgREST page cap);
--   * ordered, paginated student consultation listing;
--   * database-enforced future-time rule for authenticated writes;
--   * per-user fixed-window API rate limiting;
--   * index supporting the booking-form prefill query.

-- ---------------------------------------------------------------------------
-- Aggregate counts (RLS-scoped: invoker function, so students count their own
-- rows and admins count every row)
-- ---------------------------------------------------------------------------

create or replace function public.consultation_status_counts()
returns table (
  total bigint,
  scheduled bigint,
  completed bigint,
  cancelled bigint
)
language sql
stable
set search_path = ''
as $$
  select
    count(*)::bigint as total,
    (count(*) filter (where c.status = 'scheduled'::public.consultation_status))::bigint as scheduled,
    (count(*) filter (where c.status = 'completed'::public.consultation_status))::bigint as completed,
    (count(*) filter (where c.status = 'cancelled'::public.consultation_status))::bigint as cancelled
  from public.consultations as c;
$$;

revoke all on function public.consultation_status_counts() from public, anon, authenticated;
grant execute on function public.consultation_status_counts() to authenticated;

-- ---------------------------------------------------------------------------
-- Student dashboard page: the caller's own consultations, ordered with active
-- scheduled bookings first (soonest first) and completed/cancelled history
-- after (most recent first), with a stable id tiebreaker.
-- ---------------------------------------------------------------------------

create or replace function public.list_student_consultations(
  p_limit integer default 20,
  p_offset integer default 0
)
returns setof public.consultations
language sql
stable
set search_path = ''
as $$
  select c.*
  from public.consultations as c
  where c.student_id = (select auth.uid())
  order by
    (c.status = 'scheduled'::public.consultation_status) desc,
    case
      when c.status = 'scheduled'::public.consultation_status then c.scheduled_at
    end asc nulls last,
    case
      when c.status <> 'scheduled'::public.consultation_status then c.scheduled_at
    end desc nulls last,
    c.id asc
  limit greatest(0, least(coalesce(p_limit, 20), 100))
  offset greatest(0, coalesce(p_offset, 0));
$$;

revoke all on function public.list_student_consultations(integer, integer) from public, anon, authenticated;
grant execute on function public.list_student_consultations(integer, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- Future-time rule in the database
-- ---------------------------------------------------------------------------

-- Enforces "bookings and reschedules must be in the future" for end-user API
-- requests (a JWT subject is present). Trusted owner/service writes such as
-- local seed data or fixtures have no auth.uid() and are not constrained.
create or replace function public.enforce_future_consultation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null
     and new.scheduled_at <= pg_catalog.now() then
    raise exception 'Choose a date and time in the future.'
      using errcode = '23514',
            constraint = 'consultations_scheduled_at_future';
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_future_consultation() from public, anon, authenticated;

create trigger consultations_enforce_future
  before insert or update of scheduled_at on public.consultations
  for each row
  execute function public.enforce_future_consultation();

-- ---------------------------------------------------------------------------
-- API rate limiting (per signed-in user, fixed hourly window)
-- ---------------------------------------------------------------------------

create table public.rate_limit_windows (
  user_id uuid not null references auth.users (id) on delete cascade,
  action text not null,
  window_start timestamptz not null,
  hits integer not null default 0,
  primary key (user_id, action, window_start)
);

comment on table public.rate_limit_windows is
  'Per-user fixed-window API counters. Internal only: no client privileges or RLS policies; access is exclusively through consume_rate_limit().';

alter table public.rate_limit_windows enable row level security;
revoke all on table public.rate_limit_windows from public, anon, authenticated;

-- Atomically records one attempt for the caller and returns true while the
-- hourly allowance is not exhausted. Returns false for unknown actions.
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

revoke all on function public.consume_rate_limit(text) from public, anon, authenticated;
grant execute on function public.consume_rate_limit(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Supporting index for the booking-form name prefill query
-- (student_id filter, ORDER BY created_at DESC LIMIT 1)
-- ---------------------------------------------------------------------------

create index consultations_student_created_idx
  on public.consultations (student_id, created_at desc);
