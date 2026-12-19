-- Contour Mini-LMS — workspace collection foundations.
--
-- Replaces unbounded list RPCs with filtered, stable, server-paginated
-- contracts and adds the workflow data needed for safe reviews:
--   * People directory search/scope pagination + last-admin and tutor-impact fields.
--   * Leave review tab/count pagination, impact preview and decision notes.
--   * Admin consultation register search/filter/sort/counts.
--   * Paginated cover queue without per-row candidate fan-out.
--   * Filterable audit log.
--
-- Security stays explicit: every security-definer function checks the same
-- capability as before and bounds caller-supplied limits/offsets.

-- ---------------------------------------------------------------------------
-- Supporting columns and indexes
-- ---------------------------------------------------------------------------

alter table public.tutor_time_off
  add column if not exists decision_note text;

alter table public.tutor_time_off
  drop constraint if exists tutor_time_off_decision_note_valid;
alter table public.tutor_time_off
  add constraint tutor_time_off_decision_note_valid
  check (
    decision_note is null
    or pg_catalog.char_length(pg_catalog.btrim(decision_note)) between 1 and 500
  );

create index if not exists tutor_time_off_history_idx
  on public.tutor_time_off (status, starts_at, id);
create index if not exists tutor_time_off_reviewed_idx
  on public.tutor_time_off (reviewed_at desc nulls last, id desc);

create index if not exists consultations_status_schedule_idx
  on public.consultations (status, scheduled_at, id);
create index if not exists consultations_scheduled_id_idx
  on public.consultations (scheduled_at, id);

create index if not exists audit_events_action_created_idx
  on public.audit_events (action, created_at desc, id desc);
create index if not exists audit_events_entity_created_idx
  on public.audit_events (entity_type, created_at desc, id desc);

-- The admin register now reads post-filter counts from
-- list_admin_consultations(); the global RLS-scoped helper has no callers.
drop function if exists public.consultation_status_counts();

-- ---------------------------------------------------------------------------
-- People & roles
-- ---------------------------------------------------------------------------

drop function if exists public.admin_list_people();

create function public.admin_list_people(
  p_query text default null,
  p_scope text default 'all',
  p_limit integer default 25,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_query text := nullif(pg_catalog.lower(pg_catalog.btrim(coalesce(p_query, ''))), '');
  v_scope text := coalesce(nullif(pg_catalog.btrim(p_scope), ''), 'all');
  v_limit integer := greatest(1, least(coalesce(p_limit, 25), 100));
  v_offset integer := greatest(0, coalesce(p_offset, 0));
  v_admin_count integer;
  v_result jsonb;
begin
  if not public.has_permission('role.manage') then
    raise exception 'You do not have permission to manage people.' using errcode = '42501';
  end if;

  if v_scope not in ('all', 'staff', 'students') then
    raise exception 'Choose a valid people scope.' using errcode = '22023';
  end if;

  if v_query is not null and pg_catalog.char_length(v_query) > 120 then
    raise exception 'Keep the search to 120 characters or fewer.' using errcode = '22023';
  end if;

  select count(*)::integer into v_admin_count
  from public.user_roles
  where role_code = 'admin';

  with people as (
    select
      p.id,
      u.email::text as email,
      p.display_name,
      coalesce(
        (
          select array_agg(ur.role_code order by ur.role_code)
          from public.user_roles as ur
          where ur.user_id = p.id
        ),
        array[]::text[]
      ) as roles,
      tp.is_active as tutor_active,
      exists (
        select 1
        from public.user_roles as ur
        where ur.user_id = p.id
          and ur.role_code in ('tutor', 'coordinator', 'admin')
      ) as is_staff,
      exists (
        select 1
        from public.user_roles as ur
        where ur.user_id = p.id
          and ur.role_code = 'student'
      ) as is_student,
      (
        select count(*)::integer
        from public.consultations as c
        where c.assigned_tutor_id = p.id
          and c.status = 'scheduled'::public.consultation_status
          and c.scheduled_at > pg_catalog.now()
      ) as future_sessions_count
    from public.profiles as p
    left join auth.users as u on u.id = p.id
    left join public.tutor_profiles as tp on tp.user_id = p.id
  ),
  scoped as (
    select *
    from people
    where (v_scope = 'all'
        or (v_scope = 'staff' and is_staff)
        or (v_scope = 'students' and is_student))
      and (
        v_query is null
        or pg_catalog.strpos(
          pg_catalog.lower(coalesce(display_name, '') || ' ' || coalesce(email, '')),
          v_query
        ) > 0
      )
  ),
  counts as (
    select
      count(*)::integer as all_count,
      (count(*) filter (where is_staff))::integer as staff_count,
      (count(*) filter (where is_student))::integer as student_count
    from people
  ),
  paged as (
    select *
    from scoped
    order by pg_catalog.lower(coalesce(email, '')), id
    limit v_limit
    offset v_offset
  )
  select jsonb_build_object(
    'people',
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', p.id,
            'email', p.email,
            'display_name', p.display_name,
            'roles', to_jsonb(p.roles),
            'tutor_active', p.tutor_active,
            'is_last_admin', ('admin' = any(p.roles) and v_admin_count <= 1),
            'future_sessions_count', p.future_sessions_count
          )
          order by pg_catalog.lower(coalesce(p.email, '')), p.id
        )
        from paged as p
      ),
      '[]'::jsonb
    ),
    'total',
    (select count(*)::integer from scoped),
    'counts',
    (select jsonb_build_object(
      'all', all_count,
      'staff', staff_count,
      'students', student_count
    ) from counts),
    'limit', v_limit,
    'offset', v_offset,
    'roles',
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object('code', r.code, 'label', r.label, 'description', r.description)
          order by r.code
        )
        from public.roles as r
      ),
      '[]'::jsonb
    )
  ) into v_result;

  return v_result;
end;
$$;

create or replace function public.admin_get_person(p_user_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_admin_count integer;
  v_person jsonb;
begin
  if not public.has_permission('role.manage') then
    raise exception 'You do not have permission to manage people.' using errcode = '42501';
  end if;

  select count(*)::integer into v_admin_count
  from public.user_roles
  where role_code = 'admin';

  select jsonb_build_object(
    'id', p.id,
    'email', u.email::text,
    'display_name', p.display_name,
    'roles',
    coalesce(
      (
        select jsonb_agg(ur.role_code order by ur.role_code)
        from public.user_roles as ur
        where ur.user_id = p.id
      ),
      '[]'::jsonb
    ),
    'tutor_active', tp.is_active,
    'is_last_admin',
    exists (
      select 1
      from public.user_roles as ur
      where ur.user_id = p.id and ur.role_code = 'admin'
    ) and v_admin_count <= 1,
    'future_sessions_count',
    (
      select count(*)::integer
      from public.consultations as c
      where c.assigned_tutor_id = p.id
        and c.status = 'scheduled'::public.consultation_status
        and c.scheduled_at > pg_catalog.now()
    )
  ) into v_person
  from public.profiles as p
  left join auth.users as u on u.id = p.id
  left join public.tutor_profiles as tp on tp.user_id = p.id
  where p.id = p_user_id;

  if v_person is null then
    raise exception 'User not found.' using errcode = 'P0002';
  end if;

  return v_person;
end;
$$;

-- ---------------------------------------------------------------------------
-- Leave review
-- ---------------------------------------------------------------------------

create or replace function public.get_leave_impact(
  p_tutor_id uuid,
  p_starts_at timestamptz,
  p_ends_at timestamptz
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  if not public.has_permission('leave.review') then
    raise exception 'You do not have permission to review leave.' using errcode = '42501';
  end if;

  if p_starts_at is null or p_ends_at is null or p_ends_at <= p_starts_at then
    raise exception 'Leave must end after it starts.' using errcode = '22023';
  end if;

  if not exists (select 1 from public.profiles where id = p_tutor_id) then
    raise exception 'Tutor not found.' using errcode = 'P0002';
  end if;

  with overlapping as (
    select
      c.id,
      c.first_name || ' ' || c.last_name as student_name,
      c.scheduled_at,
      c.ends_at,
      c.duration_minutes,
      c.time_zone,
      exists (
        select 1
        from public.consultation_handoffs as h
        where h.consultation_id = c.id
          and h.status = 'open'
      ) as has_open_cover
    from public.consultations as c
    where c.assigned_tutor_id = p_tutor_id
      and c.status = 'scheduled'::public.consultation_status
      and c.scheduled_at > pg_catalog.now()
      and pg_catalog.tstzrange(c.scheduled_at, c.ends_at, '[)')
        && pg_catalog.tstzrange(p_starts_at, p_ends_at, '[)')
  )
  select jsonb_build_object(
    'session_count', (select count(*)::integer from overlapping),
    'affected_count', (select count(*)::integer from overlapping where not has_open_cover),
    'sessions',
    coalesce(
      (
        select jsonb_agg(to_jsonb(o) order by o.scheduled_at, o.id)
        from (
          select *
          from overlapping
          order by scheduled_at, id
          limit 100
        ) as o
      ),
      '[]'::jsonb
    )
  ) into v_result;

  return v_result;
end;
$$;

drop function if exists public.list_leave_requests();

create function public.list_leave_requests(
  p_tab text default 'pending',
  p_tutor_id uuid default null,
  p_status text default null,
  p_kind text default null,
  p_from timestamptz default null,
  p_to timestamptz default null,
  p_limit integer default 25,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_tab text := coalesce(nullif(pg_catalog.btrim(p_tab), ''), 'pending');
  v_status text := nullif(pg_catalog.btrim(coalesce(p_status, '')), '');
  v_kind text := nullif(pg_catalog.btrim(coalesce(p_kind, '')), '');
  v_limit integer := greatest(1, least(coalesce(p_limit, 25), 100));
  v_offset integer := greatest(0, coalesce(p_offset, 0));
  v_result jsonb;
begin
  if not public.has_permission('leave.review') then
    raise exception 'You do not have permission to review leave.' using errcode = '42501';
  end if;

  if v_tab not in ('pending', 'upcoming', 'history') then
    raise exception 'Choose a valid leave view.' using errcode = '22023';
  end if;

  if v_status is not null and v_status not in ('requested', 'approved', 'declined', 'cancelled') then
    raise exception 'Choose a valid leave status.' using errcode = '22023';
  end if;

  if v_kind is not null and v_kind not in ('planned', 'sick', 'other') then
    raise exception 'Choose a valid leave type.' using errcode = '22023';
  end if;

  if p_from is not null and p_to is not null and p_to <= p_from then
    raise exception 'The end of the range must be after the start.' using errcode = '22023';
  end if;

  with base as (
    select
      t.id,
      t.tutor_id,
      coalesce(nullif(p.display_name, ''), 'Tutor')::text as tutor_name,
      u.email::text as tutor_email,
      t.starts_at,
      t.ends_at,
      t.kind,
      t.note,
      t.status,
      t.decision_note,
      t.created_at,
      t.updated_at,
      t.reviewed_at,
      ru.email::text as reviewed_by_email,
      case
        when t.status = 'requested' then (
          select count(*)::integer
          from public.consultations as c
          where c.assigned_tutor_id = t.tutor_id
            and c.status = 'scheduled'::public.consultation_status
            and c.scheduled_at > pg_catalog.now()
            and pg_catalog.tstzrange(c.scheduled_at, c.ends_at, '[)')
              && pg_catalog.tstzrange(t.starts_at, t.ends_at, '[)')
            and not exists (
              select 1
              from public.consultation_handoffs as h
              where h.consultation_id = c.id
                and h.status = 'open'
            )
        )
        else 0
      end as affected_count
    from public.tutor_time_off as t
    join public.profiles as p on p.id = t.tutor_id
    left join auth.users as u on u.id = t.tutor_id
    left join auth.users as ru on ru.id = t.reviewed_by
  ),
  scoped as (
    select *
    from base
    where (p_tutor_id is null or tutor_id = p_tutor_id)
      and (v_status is null or status = v_status)
      and (v_kind is null or kind = v_kind)
      and (p_from is null or starts_at >= p_from)
      and (p_to is null or starts_at < p_to)
      and case v_tab
        when 'pending' then status = 'requested'
        when 'upcoming' then status = 'approved' and ends_at > pg_catalog.now()
        else status <> 'requested'
          and not (status = 'approved' and ends_at > pg_catalog.now())
      end
  ),
  counts as (
    select
      (count(*) filter (where status = 'requested'))::integer as pending_count,
      (count(*) filter (where status = 'approved' and ends_at > pg_catalog.now()))::integer as upcoming_count,
      (count(*) filter (
        where status <> 'requested'
          and not (status = 'approved' and ends_at > pg_catalog.now())
      ))::integer as history_count
    from base
  ),
  paged as (
    select *
    from scoped
    order by
      case
        when v_tab in ('pending', 'upcoming') then
          case when starts_at <= pg_catalog.now() then 0 else 1 end
        else 0
      end,
      case
        when v_tab in ('pending', 'upcoming') then starts_at
      end asc nulls last,
      case
        when v_tab = 'pending' then created_at
      end asc nulls last,
      case
        when v_tab = 'history' then coalesce(reviewed_at, updated_at)
      end desc nulls last,
      case
        when v_tab = 'history' then starts_at
      end desc nulls last,
      id asc
    limit v_limit
    offset v_offset
  )
  select jsonb_build_object(
    'tab', v_tab,
    'items',
    coalesce(
      (
        select jsonb_agg(to_jsonb(p) order by
          case
            when v_tab in ('pending', 'upcoming') then
              case when p.starts_at <= pg_catalog.now() then 0 else 1 end
            else 0
          end,
          case when v_tab in ('pending', 'upcoming') then p.starts_at end asc nulls last,
          case when v_tab = 'pending' then p.created_at end asc nulls last,
          case when v_tab = 'history' then coalesce(p.reviewed_at, p.updated_at) end desc nulls last,
          case when v_tab = 'history' then p.starts_at end desc nulls last,
          p.id asc
        )
        from paged as p
      ),
      '[]'::jsonb
    ),
    'total', (select count(*)::integer from scoped),
    'counts',
    (select jsonb_build_object(
      'pending', pending_count,
      'upcoming', upcoming_count,
      'history', history_count
    ) from counts),
    'limit', v_limit,
    'offset', v_offset
  ) into v_result;

  return v_result;
end;
$$;

-- The old reviewed list did not include a decision note. Rebuild the tutor
-- view with the note and a bounded page so every leave list is bounded.
drop function if exists public.list_my_time_off();

create function public.list_my_time_off(
  p_limit integer default 50,
  p_offset integer default 0
)
returns table (
  id uuid,
  starts_at timestamptz,
  ends_at timestamptz,
  kind text,
  note text,
  status text,
  decision_note text,
  reviewed_at timestamptz,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_limit integer := greatest(1, least(coalesce(p_limit, 50), 100));
  v_offset integer := greatest(0, coalesce(p_offset, 0));
begin
  if not public.has_permission('leave.request.own') then
    raise exception 'You do not have permission to view leave.' using errcode = '42501';
  end if;

  return query
  select
    t.id, t.starts_at, t.ends_at, t.kind, t.note, t.status,
    t.decision_note, t.reviewed_at, t.created_at
  from public.tutor_time_off as t
  where t.tutor_id = (select auth.uid())
  order by
    case
      when t.status = 'requested' then 0
      when t.status = 'approved' and t.ends_at > pg_catalog.now() then 1
      else 2
    end,
    case
      when t.status = 'requested'
        or (t.status = 'approved' and t.ends_at > pg_catalog.now())
      then t.starts_at
    end asc nulls last,
    t.starts_at desc,
    t.id desc
  limit v_limit
  offset v_offset;
end;
$$;

drop function if exists public.review_tutor_leave(uuid, text);

create function public.review_tutor_leave(
  p_leave_id uuid,
  p_decision text,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_leave public.tutor_time_off;
  v_affected integer := 0;
  v_note text := nullif(pg_catalog.btrim(coalesce(p_note, '')), '');
begin
  if not public.has_permission('leave.review') then
    raise exception 'You do not have permission to review leave.' using errcode = '42501';
  end if;

  if p_decision not in ('approved', 'declined') then
    raise exception 'Choose approved or declined.' using errcode = '22023';
  end if;

  if v_note is not null and pg_catalog.char_length(v_note) > 500 then
    raise exception 'Keep the note to 500 characters or fewer.' using errcode = '22023';
  end if;

  if p_decision = 'declined' and v_note is null then
    raise exception 'Add a reason for declining leave.' using errcode = '22023';
  end if;

  select * into v_leave
  from public.tutor_time_off
  where id = p_leave_id
  for update;

  if not found then
    raise exception 'Leave request not found.' using errcode = 'P0002';
  end if;

  if v_leave.status <> 'requested' then
    raise exception 'This leave request has already been reviewed.' using errcode = 'P0001';
  end if;

  if p_decision = 'approved' then
    update public.tutor_time_off
    set status = 'approved',
        decision_note = v_note,
        reviewed_by = (select auth.uid()),
        reviewed_at = pg_catalog.now()
    where id = p_leave_id;

    v_affected := public.open_cover_requests_for_leave(
      v_leave.tutor_id,
      v_leave.starts_at,
      v_leave.ends_at,
      'Tutor leave (' || v_leave.kind || ')'
    );

    perform public.write_audit_event(
      'leave.approved',
      'leave',
      p_leave_id,
      jsonb_build_object(
        'affected_sessions', v_affected,
        'decision_note', v_note
      )
    );

    perform public.notify_user(
      v_leave.tutor_id,
      'leave.approved',
      'Leave approved',
      case
        when v_affected > 0 then 'Your leave was approved. ' || v_affected || ' scheduled consultation(s) need cover.'
        else 'Your leave was approved.'
      end
    );
  else
    update public.tutor_time_off
    set status = 'declined',
        decision_note = v_note,
        reviewed_by = (select auth.uid()),
        reviewed_at = pg_catalog.now()
    where id = p_leave_id;

    perform public.write_audit_event(
      'leave.declined',
      'leave',
      p_leave_id,
      jsonb_build_object('reason', v_note)
    );

    perform public.notify_user(
      v_leave.tutor_id,
      'leave.declined',
      'Leave declined',
      'Your leave request was declined: ' || v_note
    );
  end if;

  return jsonb_build_object(
    'status', p_decision,
    'decision_note', v_note,
    'affected_sessions', v_affected
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Admin consultation register
-- ---------------------------------------------------------------------------

create or replace function public.list_admin_consultations(
  p_query text default null,
  p_status text default null,
  p_from timestamptz default null,
  p_to timestamptz default null,
  p_tutor_id uuid default null,
  p_sort text default 'asc',
  p_limit integer default 25,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_query text := nullif(pg_catalog.lower(pg_catalog.btrim(coalesce(p_query, ''))), '');
  v_status text := nullif(pg_catalog.btrim(coalesce(p_status, '')), '');
  v_sort text := coalesce(nullif(pg_catalog.btrim(p_sort), ''), 'asc');
  v_limit integer := greatest(1, least(coalesce(p_limit, 25), 100));
  v_offset integer := greatest(0, coalesce(p_offset, 0));
  v_can_read_brief boolean := public.has_permission('consultation.read.brief');
  v_result jsonb;
begin
  if not public.has_permission('consultation.read.all') then
    raise exception 'You do not have permission to view all consultations.' using errcode = '42501';
  end if;

  if v_status is not null and v_status not in ('scheduled', 'completed', 'cancelled', 'no_show') then
    raise exception 'Choose a valid consultation status.' using errcode = '22023';
  end if;

  if v_sort not in ('asc', 'desc') then
    raise exception 'Choose a valid sort order.' using errcode = '22023';
  end if;

  if v_query is not null and pg_catalog.char_length(v_query) > 120 then
    raise exception 'Keep the search to 120 characters or fewer.' using errcode = '22023';
  end if;

  if p_from is not null and p_to is not null and p_to <= p_from then
    raise exception 'The end of the range must be after the start.' using errcode = '22023';
  end if;

  with scoped as (
    select
      c.id,
      c.student_id,
      c.first_name,
      c.last_name,
      c.assigned_tutor_id,
      coalesce(nullif(tp.display_name, ''), 'Unassigned')::text as tutor_name,
      c.scheduled_at,
      c.ends_at,
      c.duration_minutes,
      c.time_zone,
      c.status,
      case when v_can_read_brief then c.reason else null end as reason,
      c.created_at
    from public.consultations as c
    left join public.profiles as tp on tp.id = c.assigned_tutor_id
    where (p_from is null or c.scheduled_at >= p_from)
      and (p_to is null or c.scheduled_at < p_to)
      and (p_tutor_id is null or c.assigned_tutor_id = p_tutor_id)
      and (
        v_query is null
        or pg_catalog.strpos(
          pg_catalog.lower(
            c.first_name || ' ' || c.last_name || ' ' || coalesce(tp.display_name, '')
            || ' ' || case when v_can_read_brief then coalesce(c.reason, '') else '' end
          ),
          v_query
        ) > 0
      )
  ),
  counts as (
    select
      count(*)::integer as all_count,
      (count(*) filter (where status = 'scheduled'))::integer as scheduled_count,
      (count(*) filter (where status = 'completed'))::integer as completed_count,
      (count(*) filter (where status = 'cancelled'))::integer as cancelled_count,
      (count(*) filter (where status = 'no_show'))::integer as no_show_count
    from scoped
  ),
  filtered as (
    select *
    from scoped
    where v_status is null or status::text = v_status
  ),
  ranked as (
    select
      f.*,
      row_number() over (
        order by
          case when v_sort = 'desc' then f.scheduled_at end desc nulls last,
          case when v_sort = 'asc' then f.scheduled_at end asc nulls last,
          case when v_sort = 'desc' then f.id end desc nulls last,
          f.id asc
      ) as position
    from filtered as f
  ),
  paged as (
    select *
    from ranked
    where position > v_offset
      and position <= v_offset + v_limit
  )
  select jsonb_build_object(
    'items',
    coalesce(
      (
        select jsonb_agg((to_jsonb(p) - 'position') order by p.position)
        from paged as p
      ),
      '[]'::jsonb
    ),
    'total', (select count(*)::integer from filtered),
    'counts',
    (select jsonb_build_object(
      'all', all_count,
      'scheduled', scheduled_count,
      'completed', completed_count,
      'cancelled', cancelled_count,
      'no_show', no_show_count
    ) from counts),
    'limit', v_limit,
    'offset', v_offset
  ) into v_result;

  return v_result;
end;
$$;

create or replace function public.get_admin_consultation(p_consultation_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_can_read_brief boolean := public.has_permission('consultation.read.brief');
  v_result jsonb;
begin
  if not public.has_permission('consultation.read.all') then
    raise exception 'You do not have permission to view all consultations.' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'id', c.id,
    'student_id', c.student_id,
    'first_name', c.first_name,
    'last_name', c.last_name,
    'assigned_tutor_id', c.assigned_tutor_id,
    'tutor_name', coalesce(nullif(tp.display_name, ''), 'Unassigned'),
    'scheduled_at', c.scheduled_at,
    'ends_at', c.ends_at,
    'duration_minutes', c.duration_minutes,
    'time_zone', c.time_zone,
    'status', c.status,
    'reason', case when v_can_read_brief then c.reason else null end,
    'created_at', c.created_at
  ) into v_result
  from public.consultations as c
  left join public.profiles as tp on tp.id = c.assigned_tutor_id
  where c.id = p_consultation_id;

  if v_result is null then
    raise exception 'Consultation not found.' using errcode = 'P0002';
  end if;

  return v_result;
end;
$$;

-- ---------------------------------------------------------------------------
-- Cover queue
-- ---------------------------------------------------------------------------

drop function if exists public.get_cover_queue();

create function public.list_cover_queue(
  p_limit integer default 25,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_limit integer := greatest(1, least(coalesce(p_limit, 25), 100));
  v_offset integer := greatest(0, coalesce(p_offset, 0));
  v_result jsonb;
begin
  if not (
    public.has_permission('cover.manage')
    or public.has_permission('assignment.manage')
  ) then
    raise exception 'You do not have permission to view the cover queue.' using errcode = '42501';
  end if;

  with queue as (
    select
      h.id as handoff_id,
      c.id as consultation_id,
      c.first_name || ' ' || c.last_name as student_name,
      c.scheduled_at,
      c.ends_at,
      c.duration_minutes,
      c.time_zone,
      c.assigned_tutor_id,
      coalesce(nullif(p.display_name, ''), 'Unassigned')::text as assigned_tutor_name,
      h.reason::text as reason,
      h.note,
      h.created_at as handoff_created_at
    from public.consultation_handoffs as h
    join public.consultations as c on c.id = h.consultation_id
    left join public.profiles as p on p.id = c.assigned_tutor_id
    where h.status = 'open'
      and c.status = 'scheduled'::public.consultation_status
  ),
  counted as (
    select count(*)::integer as total from queue
  ),
  paged as (
    select *
    from queue
    order by scheduled_at asc, handoff_created_at asc, handoff_id asc
    limit v_limit
    offset v_offset
  )
  select jsonb_build_object(
    'items',
    coalesce(
      (
        select jsonb_agg(to_jsonb(p) order by p.scheduled_at, p.handoff_created_at, p.handoff_id)
        from paged as p
      ),
      '[]'::jsonb
    ),
    'total', (select total from counted),
    'limit', v_limit,
    'offset', v_offset
  ) into v_result;

  return v_result;
end;
$$;

-- ---------------------------------------------------------------------------
-- Audit log
-- ---------------------------------------------------------------------------

drop function if exists public.list_audit_events(integer, integer);

create function public.list_audit_events(
  p_limit integer default 50,
  p_offset integer default 0,
  p_query text default null,
  p_action text default null,
  p_entity_type text default null,
  p_from timestamptz default null,
  p_to timestamptz default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_limit integer := greatest(1, least(coalesce(p_limit, 50), 100));
  v_offset integer := greatest(0, coalesce(p_offset, 0));
  v_query text := nullif(pg_catalog.lower(pg_catalog.btrim(coalesce(p_query, ''))), '');
  v_action text := nullif(pg_catalog.btrim(coalesce(p_action, '')), '');
  v_entity_type text := nullif(pg_catalog.btrim(coalesce(p_entity_type, '')), '');
  v_result jsonb;
begin
  if not public.has_permission('audit.read') then
    raise exception 'You do not have permission to view the audit log.' using errcode = '42501';
  end if;

  if v_query is not null and pg_catalog.char_length(v_query) > 120 then
    raise exception 'Keep the search to 120 characters or fewer.' using errcode = '22023';
  end if;

  if p_from is not null and p_to is not null and p_to <= p_from then
    raise exception 'The end of the range must be after the start.' using errcode = '22023';
  end if;

  with base as (
    select
      e.id,
      e.actor_id,
      u.email::text as actor_email,
      e.action,
      e.entity_type,
      e.entity_id,
      e.metadata,
      e.created_at
    from public.audit_events as e
    left join auth.users as u on u.id = e.actor_id
  ),
  scoped as (
    select *
    from base
    where (p_from is null or created_at >= p_from)
      and (p_to is null or created_at < p_to)
      and (v_action is null or action = v_action)
      and (v_entity_type is null or entity_type = v_entity_type)
      and (
        v_query is null
        or pg_catalog.strpos(
          pg_catalog.lower(
            action || ' ' || entity_type || ' '
            || coalesce(entity_id::text, '') || ' '
            || coalesce(actor_email, '') || ' '
            || coalesce(metadata::text, '')
          ),
          v_query
        ) > 0
      )
  ),
  counted as (
    select count(*)::integer as total from scoped
  ),
  paged as (
    select *
    from scoped
    order by created_at desc, id desc
    limit v_limit
    offset v_offset
  )
  select jsonb_build_object(
    'events',
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', p.id,
            'actor_email', p.actor_email,
            'action', p.action,
            'entity_type', p.entity_type,
            'entity_id', p.entity_id,
            'metadata', p.metadata,
            'created_at', p.created_at
          )
          order by p.created_at desc, p.id desc
        )
        from paged as p
      ),
      '[]'::jsonb
    ),
    'total', (select total from counted),
    'actions',
    coalesce(
      (
        select jsonb_agg(action order by action)
        from (select distinct action from public.audit_events) as a
      ),
      '[]'::jsonb
    ),
    'entity_types',
    coalesce(
      (
        select jsonb_agg(entity_type order by entity_type)
        from (select distinct entity_type from public.audit_events) as e
      ),
      '[]'::jsonb
    ),
    'limit', v_limit,
    'offset', v_offset
  ) into v_result;

  return v_result;
end;
$$;

-- ---------------------------------------------------------------------------
-- Function grants
-- ---------------------------------------------------------------------------

revoke all on function public.admin_list_people(text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.admin_list_people(text, text, integer, integer) to authenticated;

revoke all on function public.admin_get_person(uuid) from public, anon, authenticated;
grant execute on function public.admin_get_person(uuid) to authenticated;

revoke all on function public.get_leave_impact(uuid, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.get_leave_impact(uuid, timestamptz, timestamptz) to authenticated;

revoke all on function public.list_leave_requests(text, uuid, text, text, timestamptz, timestamptz, integer, integer) from public, anon, authenticated;
grant execute on function public.list_leave_requests(text, uuid, text, text, timestamptz, timestamptz, integer, integer) to authenticated;

revoke all on function public.list_my_time_off(integer, integer) from public, anon, authenticated;
grant execute on function public.list_my_time_off(integer, integer) to authenticated;

revoke all on function public.review_tutor_leave(uuid, text, text) from public, anon, authenticated;
grant execute on function public.review_tutor_leave(uuid, text, text) to authenticated;

revoke all on function public.list_admin_consultations(text, text, timestamptz, timestamptz, uuid, text, integer, integer) from public, anon, authenticated;
grant execute on function public.list_admin_consultations(text, text, timestamptz, timestamptz, uuid, text, integer, integer) to authenticated;

revoke all on function public.get_admin_consultation(uuid) from public, anon, authenticated;
grant execute on function public.get_admin_consultation(uuid) to authenticated;

revoke all on function public.list_cover_queue(integer, integer) from public, anon, authenticated;
grant execute on function public.list_cover_queue(integer, integer) to authenticated;

revoke all on function public.list_audit_events(integer, integer, text, text, text, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.list_audit_events(integer, integer, text, text, text, timestamptz, timestamptz) to authenticated;
