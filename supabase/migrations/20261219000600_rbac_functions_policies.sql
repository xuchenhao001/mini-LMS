-- Contour Mini-LMS — RBAC functions, tutor operations RPCs, triggers and RLS.
-- Every staff mutation is an audited security-definer RPC; direct client
-- UPDATE/DELETE on consultations is removed. Row scoping always combines a
-- permission check with a relationship predicate.

set search_path = public, extensions, pg_catalog;

-- ---------------------------------------------------------------------------
-- RBAC core helpers
-- ---------------------------------------------------------------------------

create or replace function public.has_role(p_role text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_roles as ur
    where ur.user_id = (select auth.uid())
      and ur.role_code = p_role
  );
$$;

create or replace function public.has_permission(p_permission text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_roles as ur
    join public.role_permissions as rp on rp.role_code = ur.role_code
    where ur.user_id = (select auth.uid())
      and rp.permission_code = p_permission
  );
$$;

create or replace function public.get_my_access()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'roles',
    coalesce(
      (
        select jsonb_agg(ur.role_code order by ur.role_code)
        from public.user_roles as ur
        where ur.user_id = (select auth.uid())
      ),
      '[]'::jsonb
    ),
    'permissions',
    coalesce(
      (
        select jsonb_agg(distinct rp.permission_code order by rp.permission_code)
        from public.user_roles as ur
        join public.role_permissions as rp on rp.role_code = ur.role_code
        where ur.user_id = (select auth.uid())
      ),
      '[]'::jsonb
    )
  );
$$;

-- ---------------------------------------------------------------------------
-- Audit and notification helpers (internal)
-- ---------------------------------------------------------------------------

create or replace function public.write_audit_event(
  p_action text,
  p_entity_type text,
  p_entity_id uuid,
  p_metadata jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.audit_events (actor_id, action, entity_type, entity_id, metadata)
  values (
    (select auth.uid()),
    p_action,
    p_entity_type,
    p_entity_id,
    coalesce(p_metadata, '{}'::jsonb)
  );
end;
$$;

create or replace function public.notify_user(
  p_user_id uuid,
  p_kind text,
  p_title text,
  p_body text,
  p_consultation_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_notification_id uuid;
  v_email text;
begin
  if p_user_id is null then
    return;
  end if;

  select u.email into v_email
  from auth.users as u
  where u.id = p_user_id;

  insert into public.notifications (user_id, kind, title, body, consultation_id)
  values (p_user_id, p_kind, p_title, p_body, p_consultation_id)
  returning id into v_notification_id;

  insert into public.notification_outbox (
    notification_id,
    recipient_user_id,
    recipient_email,
    payload
  )
  values (
    v_notification_id,
    p_user_id,
    v_email,
    jsonb_build_object(
      'kind', p_kind,
      'title', p_title,
      'body', p_body,
      'consultation_id', p_consultation_id
    )
  );
end;
$$;

create or replace function public.notify_permission_holders(
  p_permission text,
  p_kind text,
  p_title text,
  p_body text,
  p_consultation_id uuid default null,
  p_exclude_user uuid default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user record;
begin
  for v_user in
    select distinct ur.user_id
    from public.user_roles as ur
    join public.role_permissions as rp on rp.role_code = ur.role_code
    where rp.permission_code = p_permission
      and (p_exclude_user is null or ur.user_id <> p_exclude_user)
  loop
    perform public.notify_user(
      v_user.user_id,
      p_kind,
      p_title,
      p_body,
      p_consultation_id
    );
  end loop;
end;
$$;

create or replace function public.mark_notifications_read()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  update public.notifications
  set read_at = pg_catalog.now()
  where user_id = (select auth.uid())
    and read_at is null;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------------
-- Tutor helpers
-- ---------------------------------------------------------------------------

create or replace function public.is_active_tutor(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.tutor_profiles as tp
    join public.user_roles as ur on ur.user_id = tp.user_id
    where tp.user_id = p_user_id
      and tp.is_active
      and ur.role_code = 'tutor'
  );
$$;

create or replace function public.tutor_covers_interval(
  p_tutor_id uuid,
  p_start timestamptz,
  p_end timestamptz
)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_tz text;
  v_local_start timestamp without time zone;
  v_local_end timestamp without time zone;
  v_weekday smallint;
begin
  select s.time_zone into v_tz
  from public.scheduling_settings as s
  where s.id = true;

  if v_tz is null then
    return false;
  end if;

  v_local_start := p_start at time zone v_tz;
  v_local_end := p_end at time zone v_tz;

  if v_local_end::date <> v_local_start::date then
    return false;
  end if;

  v_weekday := pg_catalog.date_part('isodow', v_local_start)::smallint;

  return exists (
    select 1
    from public.tutor_availability_rules as r
    where r.tutor_id = p_tutor_id
      and r.weekday = v_weekday
      and r.start_local <= v_local_start::time
      and r.end_local >= v_local_end::time
      and r.effective_from <= v_local_start::date
      and (r.effective_to is null or r.effective_to >= v_local_start::date)
  );
end;
$$;

create or replace function public.tutor_has_conflict(
  p_tutor_id uuid,
  p_start timestamptz,
  p_end timestamptz,
  p_exclude_consultation uuid default null
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.consultations as c
    where c.assigned_tutor_id = p_tutor_id
      and c.status = 'scheduled'::public.consultation_status
      and (p_exclude_consultation is null or c.id <> p_exclude_consultation)
      and pg_catalog.tstzrange(c.scheduled_at, c.ends_at, '[)')
        && pg_catalog.tstzrange(p_start, p_end, '[)')
  );
$$;

create or replace function public.flag_tutor_future_sessions(
  p_tutor_id uuid,
  p_note text
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session record;
  v_count integer := 0;
begin
  for v_session in
    select c.id
    from public.consultations as c
    where c.assigned_tutor_id = p_tutor_id
      and c.status = 'scheduled'::public.consultation_status
      and c.scheduled_at > pg_catalog.now()
      and not exists (
        select 1
        from public.consultation_handoffs as h
        where h.consultation_id = c.id
          and h.status = 'open'
      )
    for update
  loop
    insert into public.consultation_handoffs (consultation_id, requested_by, reason, note)
    values (v_session.id, (select auth.uid()), 'admin', p_note);

    perform public.write_audit_event(
      'consultation.cover_requested',
      'consultation',
      v_session.id,
      jsonb_build_object('reason', 'admin', 'note', p_note)
    );
    v_count := v_count + 1;
  end loop;

  if v_count > 0 then
    perform public.notify_permission_holders(
      'assignment.manage',
      'cover.requested',
      'Cover needed',
      'A tutor is unavailable and ' || v_count || ' scheduled consultation(s) need cover.',
      null,
      (select auth.uid())
    );
  end if;

  return v_count;
end;
$$;

create or replace function public.open_cover_requests_for_leave(
  p_tutor_id uuid,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_note text
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session record;
  v_count integer := 0;
begin
  for v_session in
    select c.id
    from public.consultations as c
    where c.assigned_tutor_id = p_tutor_id
      and c.status = 'scheduled'::public.consultation_status
      and c.scheduled_at > pg_catalog.now()
      and pg_catalog.tstzrange(c.scheduled_at, c.ends_at, '[)')
        && pg_catalog.tstzrange(p_starts_at, p_ends_at, '[)')
      and not exists (
        select 1
        from public.consultation_handoffs as h
        where h.consultation_id = c.id
          and h.status = 'open'
      )
    for update
  loop
    insert into public.consultation_handoffs (
      consultation_id,
      requested_by,
      reason,
      note
    )
    values (v_session.id, (select auth.uid()), 'tutor_leave', p_note);

    perform public.write_audit_event(
      'consultation.cover_requested',
      'consultation',
      v_session.id,
      jsonb_build_object('reason', 'tutor_leave')
    );
    v_count := v_count + 1;
  end loop;

  if v_count > 0 then
    perform public.notify_permission_holders(
      'assignment.manage',
      'cover.requested',
      'Cover needed',
      'Approved tutor leave affects ' || v_count || ' scheduled consultation(s).',
      null,
      (select auth.uid())
    );
  end if;

  return v_count;
end;
$$;

-- ---------------------------------------------------------------------------
-- Role administration RPCs
-- ---------------------------------------------------------------------------

create or replace function public.grant_role(
  p_user_id uuid,
  p_role_code text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inserted boolean;
begin
  if not public.has_permission('role.manage') then
    raise exception 'You do not have permission to manage roles.' using errcode = '42501';
  end if;

  if not exists (select 1 from public.roles where code = p_role_code) then
    raise exception 'Role not found.' using errcode = 'P0002';
  end if;

  if not exists (select 1 from public.profiles where id = p_user_id) then
    raise exception 'User not found.' using errcode = 'P0002';
  end if;

  insert into public.user_roles (user_id, role_code, granted_by)
  values (p_user_id, p_role_code, (select auth.uid()))
  on conflict (user_id, role_code) do nothing;

  v_inserted := found;

  if p_role_code = 'tutor' then
    insert into public.tutor_profiles (user_id)
    values (p_user_id)
    on conflict (user_id) do nothing;
  end if;

  if v_inserted then
    perform public.write_audit_event(
      'role.granted',
      'user',
      p_user_id,
      jsonb_build_object('role', p_role_code)
    );
  end if;
end;
$$;

create or replace function public.revoke_role(
  p_user_id uuid,
  p_role_code text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_removed boolean;
begin
  if not public.has_permission('role.manage') then
    raise exception 'You do not have permission to manage roles.' using errcode = '42501';
  end if;

  if p_role_code = 'admin'
     and exists (
       select 1 from public.user_roles
       where user_id = p_user_id and role_code = 'admin'
     )
     and (select count(*) from public.user_roles where role_code = 'admin') <= 1
  then
    raise exception 'Cannot remove the last admin.' using errcode = '23514';
  end if;

  delete from public.user_roles
  where user_id = p_user_id
    and role_code = p_role_code
  returning true into v_removed;

  if not coalesce(v_removed, false) then
    return;
  end if;

  if p_role_code = 'tutor' then
    update public.tutor_profiles
    set is_active = false
    where user_id = p_user_id;
    perform public.flag_tutor_future_sessions(p_user_id, 'Tutor role revoked');
  end if;

  perform public.write_audit_event(
    'role.revoked',
    'user',
    p_user_id,
    jsonb_build_object('role', p_role_code)
  );
end;
$$;

create or replace function public.admin_set_tutor_active(
  p_user_id uuid,
  p_active boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_permission('role.manage') then
    raise exception 'You do not have permission to manage tutors.' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.user_roles
    where user_id = p_user_id and role_code = 'tutor'
  ) then
    raise exception 'That user is not a tutor.' using errcode = '23514';
  end if;

  insert into public.tutor_profiles (user_id, is_active)
  values (p_user_id, p_active)
  on conflict (user_id) do update set is_active = excluded.is_active;

  if not p_active then
    perform public.flag_tutor_future_sessions(p_user_id, 'Tutor deactivated');
  end if;

  perform public.write_audit_event(
    case when p_active then 'tutor.activated' else 'tutor.deactivated' end,
    'user',
    p_user_id,
    '{}'::jsonb
  );
end;
$$;

create or replace function public.admin_set_display_name(
  p_user_id uuid,
  p_display_name text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := pg_catalog.btrim(coalesce(p_display_name, ''));
begin
  if not public.has_permission('role.manage') then
    raise exception 'You do not have permission to manage people.' using errcode = '42501';
  end if;

  if pg_catalog.char_length(v_name) < 1 or pg_catalog.char_length(v_name) > 120 then
    raise exception 'Enter a display name of 1 to 120 characters.' using errcode = '22023';
  end if;

  update public.profiles
  set display_name = v_name,
      updated_at = pg_catalog.now()
  where id = p_user_id;

  if not found then
    raise exception 'User not found.' using errcode = 'P0002';
  end if;

  perform public.write_audit_event(
    'person.display_name_updated',
    'user',
    p_user_id,
    jsonb_build_object('display_name', v_name)
  );
end;
$$;

create or replace function public.admin_list_people()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  if not public.has_permission('role.manage') then
    raise exception 'You do not have permission to manage people.' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'roles',
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'code', r.code,
            'label', r.label,
            'description', r.description
          )
          order by r.code
        )
        from public.roles as r
      ),
      '[]'::jsonb
    ),
    'people',
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', p.id,
            'email', u.email,
            'display_name', p.display_name,
            'roles', coalesce(
              (
                select jsonb_agg(ur.role_code order by ur.role_code)
                from public.user_roles as ur
                where ur.user_id = p.id
              ),
              '[]'::jsonb
            ),
            'tutor_active', tp.is_active
          )
          order by pg_catalog.lower(coalesce(u.email, '')), p.id
        )
        from public.profiles as p
        left join auth.users as u on u.id = p.id
        left join public.tutor_profiles as tp on tp.user_id = p.id
      ),
      '[]'::jsonb
    )
  ) into v_result;

  return v_result;
end;
$$;

create or replace function public.list_audit_events(
  p_limit integer default 50,
  p_offset integer default 0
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
  v_result jsonb;
begin
  if not public.has_permission('audit.read') then
    raise exception 'You do not have permission to view the audit log.' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'events',
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', e.id,
            'actor_email', u.email,
            'action', e.action,
            'entity_type', e.entity_type,
            'entity_id', e.entity_id,
            'metadata', e.metadata,
            'created_at', e.created_at
          )
          order by e.created_at desc, e.id desc
        )
        from (
          select *
          from public.audit_events
          order by created_at desc, id desc
          limit v_limit
          offset v_offset
        ) as e
        left join auth.users as u on u.id = e.actor_id
      ),
      '[]'::jsonb
    ),
    'total',
    (select count(*) from public.audit_events)
  ) into v_result;

  return v_result;
end;
$$;

-- ---------------------------------------------------------------------------
-- Consultation triggers and policy enforcement
-- ---------------------------------------------------------------------------

create or replace function public.set_consultation_ends_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.ends_at := new.scheduled_at + (new.duration_minutes * interval '1 minute');

  if tg_op = 'INSERT' then
    if new.assigned_tutor_id is not null then
      new.assigned_at := coalesce(new.assigned_at, pg_catalog.now());
    else
      new.assigned_at := null;
    end if;
  elsif new.assigned_tutor_id is distinct from old.assigned_tutor_id then
    if new.assigned_tutor_id is not null then
      new.assigned_at := pg_catalog.now();
    else
      new.assigned_at := null;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists consultations_00_ends_at on public.consultations;
create trigger consultations_00_ends_at
  before insert or update of scheduled_at, duration_minutes, assigned_tutor_id
  on public.consultations
  for each row
  execute function public.set_consultation_ends_at();

drop trigger if exists consultations_enforce_policy on public.consultations;
drop function if exists public.enforce_consultation_policy();

create or replace function public.enforce_consultation_policy()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_settings public.scheduling_settings;
  v_local_start timestamp without time zone;
  v_local_end timestamp without time zone;
  v_local_date date;
  v_weekday smallint;
  v_overlap integer;
begin
  select s.* into v_settings
  from public.scheduling_settings as s
  where s.id = true;

  if v_settings.id is null then
    raise exception 'Scheduling settings are not configured.'
      using errcode = '55000';
  end if;

  if not exists (
    select 1
    from pg_catalog.pg_timezone_names
    where name = new.time_zone
  ) then
    raise exception 'Choose a valid time zone.'
      using errcode = '23514',
            constraint = 'consultations_time_zone_iana';
  end if;

  if new.duration_minutes < v_settings.min_duration_minutes
     or new.duration_minutes > v_settings.max_duration_minutes then
    raise exception 'Choose a valid consultation duration.'
      using errcode = '23514',
            constraint = 'consultations_duration_policy';
  end if;

  -- Trusted writes without an end-user JWT (seed data, fixtures, service role)
  -- are only subject to structural validation above.
  if (select auth.uid()) is null then
    return new;
  end if;

  if new.scheduled_at <= pg_catalog.now() then
    raise exception 'Choose a date and time in the future.'
      using errcode = '23514',
            constraint = 'consultations_scheduled_at_future';
  end if;

  if new.scheduled_at < pg_catalog.now()
     + pg_catalog.make_interval(mins => v_settings.min_notice_minutes) then
    raise exception 'Choose a time at least % minutes from now.',
      v_settings.min_notice_minutes
      using errcode = '23514',
            constraint = 'consultations_min_notice';
  end if;

  if new.scheduled_at > pg_catalog.now()
     + pg_catalog.make_interval(days => v_settings.max_horizon_days) then
    raise exception 'Choose a date within the next % days.',
      v_settings.max_horizon_days
      using errcode = '23514',
            constraint = 'consultations_max_horizon';
  end if;

  v_local_start := new.scheduled_at at time zone v_settings.time_zone;
  v_local_date := v_local_start::date;
  v_weekday := pg_catalog.date_part('isodow', v_local_start)::smallint;
  v_local_end := v_local_start
    + pg_catalog.make_interval(mins => new.duration_minutes);

  if not (v_weekday = any (v_settings.open_weekdays)) then
    raise exception 'Choose a day when consultations are available.'
      using errcode = '23514',
            constraint = 'consultations_open_weekday';
  end if;

  if v_local_start::time < v_settings.open_time
     or v_local_end > (v_local_date + v_settings.close_time) then
    raise exception 'Choose a time during consultation hours.'
      using errcode = '23514',
            constraint = 'consultations_open_hours';
  end if;

  if new.status = 'scheduled'::public.consultation_status then
    if tg_op = 'INSERT' and new.assigned_tutor_id is null then
      raise exception 'Choose a tutor for your consultation.'
        using errcode = '23514',
              constraint = 'consultations_tutor_required';
    end if;

    select 1
    into v_overlap
    from public.consultations as c
    where c.student_id = new.student_id
      and c.id <> new.id
      and c.status = 'scheduled'::public.consultation_status
      and pg_catalog.tstzrange(c.scheduled_at, c.ends_at, '[)')
        && pg_catalog.tstzrange(new.scheduled_at, new.ends_at, '[)')
    limit 1;

    if found then
      raise exception 'You already have a consultation at that time.'
        using errcode = '23P01',
              constraint = 'consultations_no_student_overlap';
    end if;

    if new.assigned_tutor_id is not null then
      if new.assigned_tutor_id = new.student_id then
        raise exception 'Choose a different tutor.'
          using errcode = '23514',
                constraint = 'consultations_tutor_not_self';
      end if;

      if not public.is_active_tutor(new.assigned_tutor_id) then
        raise exception 'Choose an active tutor.'
          using errcode = '23514',
                constraint = 'consultations_tutor_active';
      end if;

      if exists (
        select 1
        from public.tutor_time_off as t
        where t.tutor_id = new.assigned_tutor_id
          and t.status = 'approved'
          and pg_catalog.tstzrange(t.starts_at, t.ends_at, '[)')
            && pg_catalog.tstzrange(new.scheduled_at, new.ends_at, '[)')
      ) then
        raise exception 'That tutor is not available at that time.'
          using errcode = '23514',
                constraint = 'consultations_tutor_leave';
      end if;

      if not public.tutor_covers_interval(
        new.assigned_tutor_id,
        new.scheduled_at,
        new.ends_at
      ) then
        raise exception 'That tutor is not available at that time.'
          using errcode = '23514',
                constraint = 'consultations_tutor_availability';
      end if;

      if public.tutor_has_conflict(
        new.assigned_tutor_id,
        new.scheduled_at,
        new.ends_at,
        new.id
      ) then
        raise exception 'That tutor is already booked at that time.'
          using errcode = '23P01',
                constraint = 'consultations_no_tutor_overlap';
      end if;
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_consultation_policy() from public, anon, authenticated;

create trigger consultations_enforce_policy
  before insert or update of scheduled_at, time_zone, duration_minutes, assigned_tutor_id
  on public.consultations
  for each row
  execute function public.enforce_consultation_policy();

-- Race-safe overlap protection for students and assigned tutors.
alter table public.consultations
  add constraint consultations_no_student_overlap
  exclude using gist (
    student_id with =,
    tstzrange(scheduled_at, ends_at, '[)') with &&
  )
  where (status = 'scheduled'::public.consultation_status);

alter table public.consultations
  add constraint consultations_no_tutor_overlap
  exclude using gist (
    assigned_tutor_id with =,
    tstzrange(scheduled_at, ends_at, '[)') with &&
  )
  where (
    status = 'scheduled'::public.consultation_status
    and assigned_tutor_id is not null
  );

-- ---------------------------------------------------------------------------
-- Consultation mutation RPCs
-- ---------------------------------------------------------------------------

create or replace function public.reschedule_consultation(
  p_consultation_id uuid,
  p_scheduled_at timestamptz,
  p_time_zone text
)
returns public.consultations
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.consultations;
begin
  if not public.has_permission('consultation.manage.own') then
    raise exception 'You do not have permission to change this consultation.' using errcode = '42501';
  end if;

  select * into v_row
  from public.consultations
  where id = p_consultation_id
  for update;

  if not found or v_row.student_id <> (select auth.uid()) then
    raise exception 'Consultation not found.' using errcode = 'P0002';
  end if;

  if v_row.status <> 'scheduled'::public.consultation_status then
    raise exception 'This consultation can no longer be changed.' using errcode = 'P0001';
  end if;

  update public.consultations
  set scheduled_at = p_scheduled_at,
      time_zone = p_time_zone
  where id = p_consultation_id
  returning * into v_row;

  perform public.write_audit_event(
    'consultation.rescheduled',
    'consultation',
    p_consultation_id,
    jsonb_build_object(
      'scheduled_at', p_scheduled_at,
      'time_zone', p_time_zone
    )
  );

  return v_row;
end;
$$;

create or replace function public.cancel_consultation(
  p_consultation_id uuid
)
returns public.consultations
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.consultations;
begin
  if not public.has_permission('consultation.manage.own') then
    raise exception 'You do not have permission to cancel this consultation.' using errcode = '42501';
  end if;

  select * into v_row
  from public.consultations
  where id = p_consultation_id
  for update;

  if not found or v_row.student_id <> (select auth.uid()) then
    raise exception 'Consultation not found.' using errcode = 'P0002';
  end if;

  if v_row.status <> 'scheduled'::public.consultation_status then
    raise exception 'This consultation can no longer be changed.' using errcode = 'P0001';
  end if;

  update public.consultations
  set status = 'cancelled'::public.consultation_status
  where id = p_consultation_id
  returning * into v_row;

  update public.consultation_handoffs
  set status = 'withdrawn',
      resolved_by = (select auth.uid()),
      resolved_at = pg_catalog.now()
  where consultation_id = p_consultation_id
    and status = 'open';

  perform public.write_audit_event(
    'consultation.cancelled',
    'consultation',
    p_consultation_id,
    jsonb_build_object('by', 'student')
  );

  if v_row.assigned_tutor_id is not null then
    perform public.notify_user(
      v_row.assigned_tutor_id,
      'consultation.cancelled',
      'Consultation cancelled',
      'A student cancelled a consultation assigned to you.',
      p_consultation_id
    );
  end if;

  return v_row;
end;
$$;

create or replace function public.record_consultation_outcome(
  p_consultation_id uuid,
  p_status public.consultation_status
)
returns public.consultations
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.consultations;
  v_is_tutor boolean;
  v_is_admin boolean;
  v_from_status public.consultation_status;
begin
  if p_status not in (
    'completed'::public.consultation_status,
    'no_show'::public.consultation_status,
    'cancelled'::public.consultation_status
  ) then
    raise exception 'Choose completed, no_show or cancelled.' using errcode = '22023';
  end if;

  select * into v_row
  from public.consultations
  where id = p_consultation_id
  for update;

  if not found then
    raise exception 'Consultation not found.' using errcode = 'P0002';
  end if;

  v_is_tutor := public.has_permission('consultation.manage.assigned')
    and v_row.assigned_tutor_id = (select auth.uid());
  v_is_admin := public.has_permission('consultation.read.all');

  if not (v_is_tutor or v_is_admin) then
    raise exception 'You do not have permission to record this outcome.' using errcode = '42501';
  end if;

  if v_row.status <> 'scheduled'::public.consultation_status then
    raise exception 'This consultation''s outcome has already been recorded.' using errcode = 'P0001';
  end if;

  v_from_status := v_row.status;

  update public.consultations
  set status = p_status
  where id = p_consultation_id
  returning * into v_row;

  update public.consultation_handoffs
  set status = 'withdrawn',
      resolved_by = (select auth.uid()),
      resolved_at = pg_catalog.now()
  where consultation_id = p_consultation_id
    and status = 'open';

  perform public.write_audit_event(
    'consultation.outcome_recorded',
    'consultation',
    p_consultation_id,
    jsonb_build_object(
      'from_status', v_from_status,
      'to_status', p_status
    )
  );

  perform public.notify_user(
    v_row.student_id,
    'consultation.outcome',
    'Consultation updated',
    'Your consultation was marked as ' || pg_catalog.replace(p_status::text, '_', ' ') || '.',
    p_consultation_id
  );

  if v_row.assigned_tutor_id is not null
     and v_row.assigned_tutor_id <> (select auth.uid()) then
    perform public.notify_user(
      v_row.assigned_tutor_id,
      'consultation.outcome',
      'Consultation outcome recorded',
      'An administrator recorded the outcome for one of your assigned consultations.',
      p_consultation_id
    );
  end if;

  return v_row;
end;
$$;

create or replace function public.reassign_consultation(
  p_consultation_id uuid,
  p_to_tutor_id uuid,
  p_reason text default null
)
returns public.consultations
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.consultations;
  v_old_tutor_id uuid;
  v_reason text := nullif(pg_catalog.btrim(coalesce(p_reason, '')), '');
begin
  if not public.has_permission('assignment.manage') then
    raise exception 'You do not have permission to assign consultations.' using errcode = '42501';
  end if;

  select * into v_row
  from public.consultations
  where id = p_consultation_id
  for update;

  if not found then
    raise exception 'Consultation not found.' using errcode = 'P0002';
  end if;

  if v_row.status <> 'scheduled'::public.consultation_status then
    raise exception 'Only scheduled consultations can be reassigned.' using errcode = 'P0001';
  end if;

  if p_to_tutor_id is null then
    raise exception 'Choose a tutor.' using errcode = '22023';
  end if;

  if p_to_tutor_id = v_row.assigned_tutor_id then
    raise exception 'This consultation is already assigned to that tutor.' using errcode = 'P0001';
  end if;

  if not public.is_active_tutor(p_to_tutor_id) then
    raise exception 'Choose an active tutor.' using errcode = '23514';
  end if;

  if exists (
    select 1
    from public.tutor_time_off as t
    where t.tutor_id = p_to_tutor_id
      and t.status = 'approved'
      and pg_catalog.tstzrange(t.starts_at, t.ends_at, '[)')
        && pg_catalog.tstzrange(v_row.scheduled_at, v_row.ends_at, '[)')
  ) then
    raise exception 'The selected tutor is on leave for that time.' using errcode = '23514';
  end if;

  if not public.tutor_covers_interval(
    p_to_tutor_id,
    v_row.scheduled_at,
    v_row.ends_at
  ) then
    raise exception 'The selected tutor is not available at that time.' using errcode = '23514';
  end if;

  if public.tutor_has_conflict(
    p_to_tutor_id,
    v_row.scheduled_at,
    v_row.ends_at,
    v_row.id
  ) then
    raise exception 'That tutor is already booked at that time.' using errcode = '23P01';
  end if;

  v_old_tutor_id := v_row.assigned_tutor_id;

  update public.consultations
  set assigned_tutor_id = p_to_tutor_id
  where id = p_consultation_id
  returning * into v_row;

  update public.consultation_handoffs
  set status = 'filled',
      resolved_by = (select auth.uid()),
      resolved_at = pg_catalog.now(),
      resolved_to_tutor_id = p_to_tutor_id
  where consultation_id = p_consultation_id
    and status = 'open';

  perform public.write_audit_event(
    'consultation.reassigned',
    'consultation',
    p_consultation_id,
    jsonb_build_object(
      'from_tutor_id', v_old_tutor_id,
      'to_tutor_id', p_to_tutor_id,
      'reason', v_reason
    )
  );

  if v_old_tutor_id is not null then
    perform public.notify_user(
      v_old_tutor_id,
      'consultation.reassigned_away',
      'Consultation reassigned',
      'A consultation assigned to you has been reassigned to another tutor.',
      p_consultation_id
    );
  end if;

  perform public.notify_user(
    p_to_tutor_id,
    'consultation.assigned',
    'New consultation assigned',
    'A consultation has been assigned to you. Check your schedule for details.',
    p_consultation_id
  );

  perform public.notify_user(
    v_row.student_id,
    'consultation.tutor_changed',
    'Your tutor has changed',
    'A new tutor has been assigned to your consultation. You can view the updated details in your dashboard.',
    p_consultation_id
  );

  return v_row;
end;
$$;

create or replace function public.request_consultation_cover(
  p_consultation_id uuid,
  p_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.consultations;
  v_note text := nullif(pg_catalog.btrim(coalesce(p_note, '')), '');
  v_handoff_id uuid;
begin
  if not public.has_permission('cover.request.own') then
    raise exception 'You do not have permission to request cover.' using errcode = '42501';
  end if;

  if v_note is not null and pg_catalog.char_length(v_note) > 500 then
    raise exception 'Keep the note to 500 characters or fewer.' using errcode = '22023';
  end if;

  select * into v_row
  from public.consultations
  where id = p_consultation_id
  for update;

  if not found or v_row.assigned_tutor_id <> (select auth.uid()) then
    raise exception 'Consultation not found.' using errcode = 'P0002';
  end if;

  if v_row.status <> 'scheduled'::public.consultation_status
     or v_row.scheduled_at <= pg_catalog.now() then
    raise exception 'Only upcoming scheduled consultations can be handed off.' using errcode = 'P0001';
  end if;

  select h.id into v_handoff_id
  from public.consultation_handoffs as h
  where h.consultation_id = p_consultation_id
    and h.status = 'open';

  if v_handoff_id is not null then
    return v_handoff_id;
  end if;

  insert into public.consultation_handoffs (
    consultation_id,
    requested_by,
    reason,
    note
  )
  values (
    p_consultation_id,
    (select auth.uid()),
    'tutor_request',
    v_note
  )
  returning id into v_handoff_id;

  perform public.write_audit_event(
    'consultation.cover_requested',
    'consultation',
    p_consultation_id,
    jsonb_build_object('reason', 'tutor_request')
  );

  perform public.notify_permission_holders(
    'assignment.manage',
    'cover.requested',
    'Cover needed',
    'A tutor requested cover for an upcoming consultation.',
    p_consultation_id,
    (select auth.uid())
  );

  return v_handoff_id;
end;
$$;

create or replace function public.add_consultation_note(
  p_consultation_id uuid,
  p_body text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_body text := pg_catalog.btrim(coalesce(p_body, ''));
  v_id uuid;
begin
  if not public.has_permission('notes.manage.own') then
    raise exception 'You do not have permission to add notes.' using errcode = '42501';
  end if;

  if pg_catalog.char_length(v_body) < 1 or pg_catalog.char_length(v_body) > 4000 then
    raise exception 'Write a note of 1 to 4000 characters.' using errcode = '23514';
  end if;

  if not exists (
    select 1
    from public.consultations as c
    where c.id = p_consultation_id
      and c.assigned_tutor_id = (select auth.uid())
  ) then
    raise exception 'Consultation not found.' using errcode = 'P0002';
  end if;

  insert into public.consultation_notes (consultation_id, author_id, body)
  values (p_consultation_id, (select auth.uid()), v_body)
  returning id into v_id;

  perform public.write_audit_event(
    'note.added',
    'consultation',
    p_consultation_id,
    jsonb_build_object('note_id', v_id)
  );

  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Tutor availability and schedule RPCs
-- ---------------------------------------------------------------------------

create or replace function public.get_my_availability()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  if not public.has_permission('schedule.read.own') then
    raise exception 'You do not have permission to view availability.' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'active', coalesce(
      (select tp.is_active from public.tutor_profiles as tp where tp.user_id = (select auth.uid())),
      false
    ),
    'rules', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'weekday', r.weekday,
            'start_local', pg_catalog.to_char(r.start_local, 'HH24:MI'),
            'end_local', pg_catalog.to_char(r.end_local, 'HH24:MI')
          )
          order by r.weekday, r.start_local
        )
        from public.tutor_availability_rules as r
        where r.tutor_id = (select auth.uid())
      ),
      '[]'::jsonb
    )
  ) into v_result;

  return v_result;
end;
$$;

create or replace function public.replace_my_availability(p_rules jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rule jsonb;
  v_start time without time zone;
  v_end time without time zone;
  v_dow smallint;
  v_tz text;
  v_consult record;
  v_local_start timestamp without time zone;
  v_local_end timestamp without time zone;
  v_index integer;
  v_inner integer;
  v_rule_count integer;
begin
  if not public.has_permission('availability.manage.own') then
    raise exception 'You do not have permission to update availability.' using errcode = '42501';
  end if;

  if not public.is_active_tutor((select auth.uid())) then
    raise exception 'Your tutor profile is inactive.' using errcode = '23514';
  end if;

  if p_rules is null or jsonb_typeof(p_rules) <> 'array' then
    raise exception 'Send availability rules as a JSON array.' using errcode = '22023';
  end if;

  if jsonb_array_length(p_rules) > 28 then
    raise exception 'Add 28 or fewer availability windows.' using errcode = '22023';
  end if;

  -- Validate shape, time format and ordering.
  for v_rule in select value from jsonb_array_elements(p_rules) loop
    if jsonb_typeof(v_rule) <> 'object'
       or (v_rule ->> 'weekday') is null
       or (v_rule ->> 'start_local') is null
       or (v_rule ->> 'end_local') is null then
      raise exception 'Each availability window needs weekday, start_local and end_local.' using errcode = '22023';
    end if;

    if (v_rule ->> 'weekday') !~ '^[1-7]$' then
      raise exception 'Choose a weekday from 1 (Monday) to 7 (Sunday).' using errcode = '22023';
    end if;
    v_dow := (v_rule ->> 'weekday')::smallint;

    if (v_rule ->> 'start_local') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
       or (v_rule ->> 'end_local') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
      raise exception 'Use HH:MM times for availability.' using errcode = '22023';
    end if;

    v_start := (v_rule ->> 'start_local')::time;
    v_end := (v_rule ->> 'end_local')::time;
    if v_start >= v_end then
      raise exception 'Each availability window must end after it starts.' using errcode = '23514';
    end if;
  end loop;

  -- Reject overlapping or duplicate windows on the same weekday.
  v_rule_count := jsonb_array_length(p_rules);
  for v_index in 0 .. v_rule_count - 1 loop
    for v_inner in v_index + 1 .. v_rule_count - 1 loop
      if (p_rules -> v_index ->> 'weekday') = (p_rules -> v_inner ->> 'weekday')
         and (p_rules -> v_index ->> 'start_local') < (p_rules -> v_inner ->> 'end_local')
         and (p_rules -> v_inner ->> 'start_local') < (p_rules -> v_index ->> 'end_local') then
        raise exception 'Availability windows cannot overlap.' using errcode = '23514';
      end if;
    end loop;
  end loop;

  select s.time_zone into v_tz
  from public.scheduling_settings as s
  where s.id = true;

  for v_consult in
    select c.scheduled_at, c.ends_at
    from public.consultations as c
    where c.assigned_tutor_id = (select auth.uid())
      and c.status = 'scheduled'::public.consultation_status
      and c.scheduled_at > pg_catalog.now()
  loop
    v_local_start := v_consult.scheduled_at at time zone v_tz;
    v_local_end := v_consult.ends_at at time zone v_tz;
    v_dow := pg_catalog.date_part('isodow', v_local_start)::smallint;

    if not exists (
      select 1
      from jsonb_array_elements(p_rules) as r
      where (r ->> 'weekday')::int = v_dow
        and (r ->> 'start_local')::time <= v_local_start::time
        and (r ->> 'end_local')::time >= v_local_end::time
    ) then
      raise exception 'Your new availability does not cover all upcoming consultations. Reschedule or request cover first.'
        using errcode = '23514';
    end if;
  end loop;

  delete from public.tutor_availability_rules
  where tutor_id = (select auth.uid());

  insert into public.tutor_availability_rules (
    tutor_id,
    weekday,
    start_local,
    end_local
  )
  select
    (select auth.uid()),
    (r ->> 'weekday')::smallint,
    (r ->> 'start_local')::time,
    (r ->> 'end_local')::time
  from jsonb_array_elements(p_rules) as r;

  perform public.write_audit_event(
    'availability.updated',
    'user',
    (select auth.uid()),
    jsonb_build_object('rule_count', jsonb_array_length(p_rules))
  );
end;
$$;

create or replace function public.get_tutor_schedule(
  p_from timestamptz,
  p_to timestamptz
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
  if not public.has_permission('schedule.read.own') then
    raise exception 'You do not have permission to view this schedule.' using errcode = '42501';
  end if;

  if p_from is null or p_to is null or p_to <= p_from or p_to - p_from > interval '62 days' then
    raise exception 'Choose a schedule range of 62 days or fewer.' using errcode = '22023';
  end if;

  select jsonb_build_object(
    'consultations',
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', c.id,
            'student_name', c.first_name || ' ' || c.last_name,
            'reason', c.reason,
            'scheduled_at', c.scheduled_at,
            'ends_at', c.ends_at,
            'duration_minutes', c.duration_minutes,
            'time_zone', c.time_zone,
            'status', c.status,
            'has_open_handoff', exists (
              select 1
              from public.consultation_handoffs as h
              where h.consultation_id = c.id
                and h.status = 'open'
            ),
            'notes', coalesce(
              (
                select jsonb_agg(
                  jsonb_build_object(
                    'id', n.id,
                    'body', n.body,
                    'created_at', n.created_at
                  )
                  order by n.created_at asc
                )
                from public.consultation_notes as n
                where n.consultation_id = c.id
                  and n.author_id = (select auth.uid())
              ),
              '[]'::jsonb
            )
          )
          order by c.scheduled_at
        )
        from public.consultations as c
        where c.assigned_tutor_id = (select auth.uid())
          and c.scheduled_at < p_to
          and c.ends_at > p_from
      ),
      '[]'::jsonb
    ),
    'availability',
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'weekday', r.weekday,
            'start_local', pg_catalog.to_char(r.start_local, 'HH24:MI'),
            'end_local', pg_catalog.to_char(r.end_local, 'HH24:MI')
          )
          order by r.weekday, r.start_local
        )
        from public.tutor_availability_rules as r
        where r.tutor_id = (select auth.uid())
      ),
      '[]'::jsonb
    ),
    'time_off',
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', t.id,
            'starts_at', t.starts_at,
            'ends_at', t.ends_at,
            'kind', t.kind,
            'status', t.status,
            'note', t.note
          )
          order by t.starts_at
        )
        from public.tutor_time_off as t
        where t.tutor_id = (select auth.uid())
          and t.status in ('requested', 'approved')
          and t.starts_at < p_to
          and t.ends_at > p_from
      ),
      '[]'::jsonb
    )
  ) into v_result;

  return v_result;
end;
$$;

create or replace function public.list_tutors()
returns table (
  user_id uuid,
  display_name text,
  is_active boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (
    public.has_permission('team_schedule.read')
    or public.has_permission('consultation.read.all')
  ) then
    raise exception 'You do not have permission to list tutors.' using errcode = '42501';
  end if;

  return query
  select
    p.id as user_id,
    coalesce(nullif(p.display_name, ''), 'Tutor') as display_name,
    coalesce(tp.is_active, false) as is_active
  from public.user_roles as ur
  join public.profiles as p on p.id = ur.user_id
  left join public.tutor_profiles as tp on tp.user_id = p.id
  where ur.role_code = 'tutor'
  order by coalesce(nullif(p.display_name, ''), 'Tutor'), p.id;
end;
$$;

create or replace function public.get_team_schedule(
  p_from timestamptz,
  p_to timestamptz,
  p_tutor_id uuid default null
)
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
  if not public.has_permission('team_schedule.read') then
    raise exception 'You do not have permission to view the team schedule.' using errcode = '42501';
  end if;

  if p_from is null or p_to is null or p_to <= p_from or p_to - p_from > interval '62 days' then
    raise exception 'Choose a schedule range of 62 days or fewer.' using errcode = '22023';
  end if;

  select jsonb_build_object(
    'consultations',
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', c.id,
            'assigned_tutor_id', c.assigned_tutor_id,
            'tutor_name', coalesce(nullif(tp_profile.display_name, ''), 'Unassigned'),
            'student_name', c.first_name || ' ' || c.last_name,
            'reason', case when v_can_read_brief then c.reason else null end,
            'scheduled_at', c.scheduled_at,
            'ends_at', c.ends_at,
            'duration_minutes', c.duration_minutes,
            'time_zone', c.time_zone,
            'status', c.status,
            'has_open_handoff', exists (
              select 1
              from public.consultation_handoffs as h
              where h.consultation_id = c.id
                and h.status = 'open'
            )
          )
          order by c.scheduled_at
        )
        from public.consultations as c
        left join public.profiles as tp_profile on tp_profile.id = c.assigned_tutor_id
        where c.scheduled_at < p_to
          and c.ends_at > p_from
          and (p_tutor_id is null or c.assigned_tutor_id = p_tutor_id)
      ),
      '[]'::jsonb
    ),
    'tutors',
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', p.id,
            'display_name', coalesce(nullif(p.display_name, ''), 'Tutor'),
            'is_active', coalesce(tp.is_active, false)
          )
          order by coalesce(nullif(p.display_name, ''), 'Tutor'), p.id
        )
        from public.user_roles as ur
        join public.profiles as p on p.id = ur.user_id
        left join public.tutor_profiles as tp on tp.user_id = p.id
        where ur.role_code = 'tutor'
      ),
      '[]'::jsonb
    ),
    'time_off',
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', t.id,
            'tutor_id', t.tutor_id,
            'tutor_name', coalesce(nullif(p.display_name, ''), 'Tutor'),
            'starts_at', t.starts_at,
            'ends_at', t.ends_at,
            'kind', t.kind,
            'status', t.status
          )
          order by t.starts_at
        )
        from public.tutor_time_off as t
        join public.profiles as p on p.id = t.tutor_id
        where t.status in ('requested', 'approved')
          and t.starts_at < p_to
          and t.ends_at > p_from
          and (p_tutor_id is null or t.tutor_id = p_tutor_id)
      ),
      '[]'::jsonb
    )
  ) into v_result;

  return v_result;
end;
$$;

create or replace function public.list_bookable_tutors()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  if not public.has_permission('consultation.book.own') then
    raise exception 'You do not have permission to book consultations.' using errcode = '42501';
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', p.id,
        'display_name', coalesce(nullif(p.display_name, ''), 'Tutor'),
        'rules', coalesce(
          (
            select jsonb_agg(
              jsonb_build_object(
                'weekday', r.weekday,
                'start_local', pg_catalog.to_char(r.start_local, 'HH24:MI'),
                'end_local', pg_catalog.to_char(r.end_local, 'HH24:MI')
              )
              order by r.weekday, r.start_local
            )
            from public.tutor_availability_rules as r
            where r.tutor_id = p.id
          ),
          '[]'::jsonb
        ),
        'time_off', coalesce(
          (
            select jsonb_agg(
              jsonb_build_object('starts_at', t.starts_at, 'ends_at', t.ends_at)
              order by t.starts_at
            )
            from public.tutor_time_off as t
            where t.tutor_id = p.id
              and t.status = 'approved'
              and t.ends_at > pg_catalog.now()
          ),
          '[]'::jsonb
        ),
        'busy', coalesce(
          (
            select jsonb_agg(
              jsonb_build_object('starts_at', c.scheduled_at, 'ends_at', c.ends_at)
              order by c.scheduled_at
            )
            from public.consultations as c
            where c.assigned_tutor_id = p.id
              and c.status = 'scheduled'::public.consultation_status
              and c.ends_at > pg_catalog.now()
          ),
          '[]'::jsonb
        )
      )
      order by coalesce(nullif(p.display_name, ''), 'Tutor'), p.id
    ),
    '[]'::jsonb
  ) into v_result
  from public.tutor_profiles as tp
  join public.profiles as p on p.id = tp.user_id
  join public.user_roles as ur on ur.user_id = tp.user_id
  where tp.is_active
    and ur.role_code = 'tutor';

  return v_result;
end;
$$;

create or replace function public.get_cover_queue()
returns table (
  handoff_id uuid,
  consultation_id uuid,
  student_name text,
  scheduled_at timestamptz,
  ends_at timestamptz,
  duration_minutes smallint,
  time_zone text,
  assigned_tutor_id uuid,
  assigned_tutor_name text,
  reason text,
  note text,
  handoff_created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (
    public.has_permission('cover.manage')
    or public.has_permission('assignment.manage')
  ) then
    raise exception 'You do not have permission to view the cover queue.' using errcode = '42501';
  end if;

  return query
  select
    h.id,
    c.id,
    c.first_name || ' ' || c.last_name,
    c.scheduled_at,
    c.ends_at,
    c.duration_minutes,
    c.time_zone,
    c.assigned_tutor_id,
    coalesce(nullif(p.display_name, ''), 'Unassigned'),
    h.reason,
    h.note,
    h.created_at
  from public.consultation_handoffs as h
  join public.consultations as c on c.id = h.consultation_id
  left join public.profiles as p on p.id = c.assigned_tutor_id
  where h.status = 'open'
    and c.status = 'scheduled'::public.consultation_status
  order by c.scheduled_at asc, h.created_at asc;
end;
$$;

create or replace function public.get_reassignment_candidates(
  p_consultation_id uuid
)
returns table (
  tutor_id uuid,
  display_name text,
  eligible boolean,
  unavailable_reason text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_row public.consultations;
  v_candidate record;
  v_eligible boolean;
  v_reason text;
begin
  if not public.has_permission('assignment.manage') then
    raise exception 'You do not have permission to assign consultations.' using errcode = '42501';
  end if;

  select * into v_row
  from public.consultations
  where id = p_consultation_id;

  if not found then
    raise exception 'Consultation not found.' using errcode = 'P0002';
  end if;

  for v_candidate in
    select p.id, coalesce(nullif(p.display_name, ''), 'Tutor') as display_name
    from public.user_roles as ur
    join public.profiles as p on p.id = ur.user_id
    where ur.role_code = 'tutor'
    order by coalesce(nullif(p.display_name, ''), 'Tutor'), p.id
  loop
    v_eligible := false;
    v_reason := null;

    if v_candidate.id = v_row.assigned_tutor_id then
      v_reason := 'Currently assigned';
    elsif not public.is_active_tutor(v_candidate.id) then
      v_reason := 'Inactive';
    elsif exists (
      select 1
      from public.tutor_time_off as t
      where t.tutor_id = v_candidate.id
        and t.status = 'approved'
        and pg_catalog.tstzrange(t.starts_at, t.ends_at, '[)')
          && pg_catalog.tstzrange(v_row.scheduled_at, v_row.ends_at, '[)')
    ) then
      v_reason := 'On approved leave';
    elsif not public.tutor_covers_interval(
      v_candidate.id,
      v_row.scheduled_at,
      v_row.ends_at
    ) then
      v_reason := 'Outside availability';
    elsif public.tutor_has_conflict(
      v_candidate.id,
      v_row.scheduled_at,
      v_row.ends_at,
      v_row.id
    ) then
      v_reason := 'Already booked';
    else
      v_eligible := true;
    end if;

    tutor_id := v_candidate.id;
    display_name := v_candidate.display_name;
    eligible := v_eligible;
    unavailable_reason := v_reason;
    return next;
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Leave and cover RPCs
-- ---------------------------------------------------------------------------

create or replace function public.request_tutor_leave(
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_kind text default 'planned',
  p_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_kind text := coalesce(nullif(pg_catalog.btrim(p_kind), ''), 'planned');
  v_note text := nullif(pg_catalog.btrim(coalesce(p_note, '')), '');
  v_id uuid;
begin
  if not public.has_permission('leave.request.own') then
    raise exception 'You do not have permission to request leave.' using errcode = '42501';
  end if;

  if v_kind not in ('planned', 'sick', 'other') then
    raise exception 'Choose planned, sick or other leave.' using errcode = '22023';
  end if;

  if p_starts_at is null or p_ends_at is null or p_ends_at <= p_starts_at then
    raise exception 'Leave must end after it starts.' using errcode = '23514';
  end if;

  if p_ends_at <= pg_catalog.now() then
    raise exception 'Leave must end in the future.' using errcode = '23514';
  end if;

  if p_ends_at - p_starts_at > interval '366 days' then
    raise exception 'Leave requests can cover at most 366 days.' using errcode = '23514';
  end if;

  if v_note is not null and pg_catalog.char_length(v_note) > 500 then
    raise exception 'Keep the note to 500 characters or fewer.' using errcode = '22023';
  end if;

  if exists (
    select 1
    from public.tutor_time_off as t
    where t.tutor_id = (select auth.uid())
      and t.status in ('requested', 'approved')
      and t.starts_at < p_ends_at
      and t.ends_at > p_starts_at
  ) then
    raise exception 'You already have leave overlapping those dates.' using errcode = '23505';
  end if;

  insert into public.tutor_time_off (
    tutor_id,
    starts_at,
    ends_at,
    kind,
    note,
    status
  )
  values (
    (select auth.uid()),
    p_starts_at,
    p_ends_at,
    v_kind,
    v_note,
    'requested'
  )
  returning id into v_id;

  perform public.write_audit_event(
    'leave.requested',
    'leave',
    v_id,
    jsonb_build_object('kind', v_kind, 'starts_at', p_starts_at, 'ends_at', p_ends_at)
  );

  perform public.notify_permission_holders(
    'leave.review',
    'leave.requested',
    'Leave request',
    'A tutor requested leave and needs review.',
    null,
    (select auth.uid())
  );

  return v_id;
end;
$$;

create or replace function public.cancel_tutor_leave(p_leave_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_leave public.tutor_time_off;
begin
  if not public.has_permission('leave.request.own') then
    raise exception 'You do not have permission to cancel leave.' using errcode = '42501';
  end if;

  select * into v_leave
  from public.tutor_time_off
  where id = p_leave_id
  for update;

  if not found or v_leave.tutor_id <> (select auth.uid()) then
    raise exception 'Leave request not found.' using errcode = 'P0002';
  end if;

  if v_leave.status not in ('requested', 'approved') then
    raise exception 'This leave request can no longer be cancelled.' using errcode = 'P0001';
  end if;

  if v_leave.ends_at <= pg_catalog.now() then
    raise exception 'Past leave cannot be cancelled.' using errcode = 'P0001';
  end if;

  update public.tutor_time_off
  set status = 'cancelled'
  where id = p_leave_id;

  update public.consultation_handoffs as h
  set status = 'withdrawn',
      resolved_by = (select auth.uid()),
      resolved_at = pg_catalog.now()
  where h.status = 'open'
    and h.reason = 'tutor_leave'
    and h.consultation_id in (
      select c.id
      from public.consultations as c
      where c.assigned_tutor_id = (select auth.uid())
        and c.status = 'scheduled'::public.consultation_status
        and c.scheduled_at > pg_catalog.now()
        and pg_catalog.tstzrange(c.scheduled_at, c.ends_at, '[)')
          && pg_catalog.tstzrange(v_leave.starts_at, v_leave.ends_at, '[)')
    );

  perform public.write_audit_event(
    'leave.cancelled',
    'leave',
    p_leave_id,
    '{}'::jsonb
  );
end;
$$;

create or replace function public.review_tutor_leave(
  p_leave_id uuid,
  p_decision text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_leave public.tutor_time_off;
  v_affected integer := 0;
begin
  if not public.has_permission('leave.review') then
    raise exception 'You do not have permission to review leave.' using errcode = '42501';
  end if;

  if p_decision not in ('approved', 'declined') then
    raise exception 'Choose approved or declined.' using errcode = '22023';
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
      jsonb_build_object('affected_sessions', v_affected)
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
        reviewed_by = (select auth.uid()),
        reviewed_at = pg_catalog.now()
    where id = p_leave_id;

    perform public.write_audit_event(
      'leave.declined',
      'leave',
      p_leave_id,
      '{}'::jsonb
    );

    perform public.notify_user(
      v_leave.tutor_id,
      'leave.declined',
      'Leave declined',
      'Your leave request was declined.'
    );
  end if;
end;
$$;

create or replace function public.admin_create_tutor_leave(
  p_tutor_id uuid,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_kind text default 'sick',
  p_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_kind text := coalesce(nullif(pg_catalog.btrim(p_kind), ''), 'sick');
  v_note text := nullif(pg_catalog.btrim(coalesce(p_note, '')), '');
  v_id uuid;
  v_affected integer := 0;
begin
  if not public.has_permission('leave.review') then
    raise exception 'You do not have permission to record leave.' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.user_roles
    where user_id = p_tutor_id and role_code = 'tutor'
  ) then
    raise exception 'That user is not a tutor.' using errcode = '23514';
  end if;

  if v_kind not in ('planned', 'sick', 'other') then
    raise exception 'Choose planned, sick or other leave.' using errcode = '22023';
  end if;

  if p_starts_at is null or p_ends_at is null or p_ends_at <= p_starts_at then
    raise exception 'Leave must end after it starts.' using errcode = '23514';
  end if;

  if p_ends_at <= pg_catalog.now() then
    raise exception 'Leave must end in the future.' using errcode = '23514';
  end if;

  if p_ends_at - p_starts_at > interval '366 days' then
    raise exception 'Leave can cover at most 366 days.' using errcode = '23514';
  end if;

  if v_note is not null and pg_catalog.char_length(v_note) > 500 then
    raise exception 'Keep the note to 500 characters or fewer.' using errcode = '22023';
  end if;

  insert into public.tutor_time_off (
    tutor_id,
    starts_at,
    ends_at,
    kind,
    note,
    status,
    reviewed_by,
    reviewed_at
  )
  values (
    p_tutor_id,
    p_starts_at,
    p_ends_at,
    v_kind,
    v_note,
    'approved',
    (select auth.uid()),
    pg_catalog.now()
  )
  returning id into v_id;

  v_affected := public.open_cover_requests_for_leave(
    p_tutor_id,
    p_starts_at,
    p_ends_at,
    'Tutor leave (' || v_kind || ')'
  );

  perform public.write_audit_event(
    'leave.recorded_by_admin',
    'leave',
    v_id,
    jsonb_build_object(
      'tutor_id', p_tutor_id,
      'kind', v_kind,
      'affected_sessions', v_affected
    )
  );

  perform public.notify_user(
    p_tutor_id,
    'leave.recorded',
    'Leave recorded',
    'An administrator recorded leave for you'
      || case when v_affected > 0 then '; ' || v_affected || ' scheduled consultation(s) need cover.' else '.' end
  );

  return v_id;
end;
$$;

create or replace function public.list_my_time_off()
returns table (
  id uuid,
  starts_at timestamptz,
  ends_at timestamptz,
  kind text,
  note text,
  status text,
  reviewed_at timestamptz,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.has_permission('leave.request.own') then
    raise exception 'You do not have permission to view leave.' using errcode = '42501';
  end if;

  return query
  select t.id, t.starts_at, t.ends_at, t.kind, t.note, t.status, t.reviewed_at, t.created_at
  from public.tutor_time_off as t
  where t.tutor_id = (select auth.uid())
  order by t.starts_at desc, t.created_at desc;
end;
$$;

create or replace function public.list_leave_requests()
returns table (
  id uuid,
  tutor_id uuid,
  tutor_name text,
  tutor_email text,
  starts_at timestamptz,
  ends_at timestamptz,
  kind text,
  note text,
  status text,
  created_at timestamptz,
  reviewed_at timestamptz,
  reviewed_by_email text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.has_permission('leave.review') then
    raise exception 'You do not have permission to review leave.' using errcode = '42501';
  end if;

  return query
  select
    t.id,
    t.tutor_id,
    coalesce(nullif(p.display_name, ''), 'Tutor'),
    u.email,
    t.starts_at,
    t.ends_at,
    t.kind,
    t.note,
    t.status,
    t.created_at,
    t.reviewed_at,
    ru.email
  from public.tutor_time_off as t
  join public.profiles as p on p.id = t.tutor_id
  left join auth.users as u on u.id = t.tutor_id
  left join auth.users as ru on ru.id = t.reviewed_by
  order by
    case when t.status = 'requested' then 0 else 1 end,
    t.starts_at asc,
    t.created_at desc;
end;
$$;

-- ---------------------------------------------------------------------------
-- Scheduling settings RPC (admin)
-- ---------------------------------------------------------------------------

create or replace function public.update_scheduling_settings(
  p_time_zone text,
  p_open_time text,
  p_close_time text,
  p_open_weekdays smallint[],
  p_min_notice_minutes integer,
  p_max_horizon_days integer,
  p_default_duration_minutes integer,
  p_min_duration_minutes integer,
  p_max_duration_minutes integer,
  p_slot_step_minutes integer
)
returns public.scheduling_settings
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.scheduling_settings;
begin
  if not public.has_permission('settings.manage') then
    raise exception 'You do not have permission to update scheduling settings.' using errcode = '42501';
  end if;

  if coalesce(p_open_time, '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
     or coalesce(p_close_time, '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
    raise exception 'Use HH:MM times.' using errcode = '22023';
  end if;

  update public.scheduling_settings
  set time_zone = p_time_zone,
      open_time = p_open_time::time,
      close_time = p_close_time::time,
      open_weekdays = p_open_weekdays,
      min_notice_minutes = p_min_notice_minutes,
      max_horizon_days = p_max_horizon_days,
      default_duration_minutes = p_default_duration_minutes::smallint,
      min_duration_minutes = p_min_duration_minutes::smallint,
      max_duration_minutes = p_max_duration_minutes::smallint,
      slot_step_minutes = p_slot_step_minutes::smallint
  where id = true
  returning * into v_row;

  perform public.write_audit_event(
    'settings.updated',
    'scheduling_settings',
    null,
    jsonb_build_object(
      'time_zone', v_row.time_zone,
      'open_time', v_row.open_time,
      'close_time', v_row.close_time,
      'open_weekdays', v_row.open_weekdays,
      'min_notice_minutes', v_row.min_notice_minutes,
      'max_horizon_days', v_row.max_horizon_days,
      'default_duration_minutes', v_row.default_duration_minutes,
      'min_duration_minutes', v_row.min_duration_minutes,
      'max_duration_minutes', v_row.max_duration_minutes,
      'slot_step_minutes', v_row.slot_step_minutes
    )
  );

  return v_row;
end;
$$;

-- ---------------------------------------------------------------------------
-- Replace legacy role model and policies
-- ---------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_display_name text;
begin
  v_display_name := left(
    coalesce(
      nullif(pg_catalog.btrim(new.raw_user_meta_data ->> 'display_name'), ''),
      nullif(pg_catalog.split_part(coalesce(new.email, ''), '@', 1), ''),
      'User'
    ),
    120
  );

  insert into public.profiles (id, display_name)
  values (new.id, v_display_name)
  on conflict (id) do nothing;

  insert into public.user_roles (user_id, role_code)
  values (new.id, 'student')
  on conflict (user_id, role_code) do nothing;

  return new;
end;
$$;

drop policy if exists "Students can read their own consultations" on public.consultations;
drop policy if exists "Admins can read all consultations" on public.consultations;
drop policy if exists "Students can create their own consultations" on public.consultations;
drop policy if exists "Students can update their own active consultations" on public.consultations;

drop function if exists public.is_admin();

alter table public.profiles drop column role;
drop type if exists public.user_role;

revoke all on table public.consultations from public, anon, authenticated;
grant select on table public.consultations to authenticated;
grant insert (student_id, first_name, last_name, reason, scheduled_at, time_zone, duration_minutes, assigned_tutor_id)
  on table public.consultations to authenticated;

create policy "Students can read their own consultations"
  on public.consultations
  for select
  to authenticated
  using (
    student_id = (select auth.uid())
    and (select public.has_permission('consultation.read.own'))
  );

create policy "Tutors can read assigned consultations"
  on public.consultations
  for select
  to authenticated
  using (
    assigned_tutor_id = (select auth.uid())
    and (select public.has_permission('consultation.read.assigned'))
  );

create policy "Admins can read all consultations"
  on public.consultations
  for select
  to authenticated
  using ((select public.has_permission('consultation.read.all')));

create policy "Students can book their own consultations"
  on public.consultations
  for insert
  to authenticated
  with check (
    student_id = (select auth.uid())
    and status = 'scheduled'::public.consultation_status
    and assigned_tutor_id is not null
    and (select public.has_permission('consultation.book.own'))
  );

create policy "Authors can read their own session notes"
  on public.consultation_notes
  for select
  to authenticated
  using (
    author_id = (select auth.uid())
    and (select public.has_permission('notes.manage.own'))
  );

create policy "Authorised staff can read all session notes"
  on public.consultation_notes
  for select
  to authenticated
  using ((select public.has_permission('notes.read.all')));

-- Status counts include no_show.
drop function if exists public.consultation_status_counts();
create function public.consultation_status_counts()
returns table (
  total bigint,
  scheduled bigint,
  completed bigint,
  cancelled bigint,
  no_show bigint
)
language sql
stable
set search_path = ''
as $$
  select
    count(*)::bigint as total,
    (count(*) filter (where c.status = 'scheduled'::public.consultation_status))::bigint as scheduled,
    (count(*) filter (where c.status = 'completed'::public.consultation_status))::bigint as completed,
    (count(*) filter (where c.status = 'cancelled'::public.consultation_status))::bigint as cancelled,
    (count(*) filter (where c.status = 'no_show'::public.consultation_status))::bigint as no_show
  from public.consultations as c;
$$;

drop function if exists public.student_consultation_status_counts();
create function public.student_consultation_status_counts()
returns table (
  total bigint,
  scheduled bigint,
  completed bigint,
  cancelled bigint,
  no_show bigint
)
language sql
stable
set search_path = ''
as $$
  select
    count(*)::bigint as total,
    (count(*) filter (where c.status = 'scheduled'::public.consultation_status))::bigint as scheduled,
    (count(*) filter (where c.status = 'completed'::public.consultation_status))::bigint as completed,
    (count(*) filter (where c.status = 'cancelled'::public.consultation_status))::bigint as cancelled,
    (count(*) filter (where c.status = 'no_show'::public.consultation_status))::bigint as no_show
  from public.consultations as c
  where c.student_id = (select auth.uid());
$$;

-- ---------------------------------------------------------------------------
-- Function privileges
-- ---------------------------------------------------------------------------

revoke all on function public.has_role(text) from public, anon, authenticated;
grant execute on function public.has_role(text) to authenticated;
revoke all on function public.has_permission(text) from public, anon, authenticated;
grant execute on function public.has_permission(text) to authenticated;
revoke all on function public.get_my_access() from public, anon, authenticated;
grant execute on function public.get_my_access() to authenticated;
revoke all on function public.mark_notifications_read() from public, anon, authenticated;
grant execute on function public.mark_notifications_read() to authenticated;

revoke all on function public.write_audit_event(text, text, uuid, jsonb) from public, anon, authenticated;
revoke all on function public.notify_user(uuid, text, text, text, uuid) from public, anon, authenticated;
revoke all on function public.notify_permission_holders(text, text, text, text, uuid, uuid) from public, anon, authenticated;
revoke all on function public.is_active_tutor(uuid) from public, anon, authenticated;
revoke all on function public.tutor_covers_interval(uuid, timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.tutor_has_conflict(uuid, timestamptz, timestamptz, uuid) from public, anon, authenticated;
revoke all on function public.flag_tutor_future_sessions(uuid, text) from public, anon, authenticated;
revoke all on function public.open_cover_requests_for_leave(uuid, timestamptz, timestamptz, text) from public, anon, authenticated;
revoke all on function public.set_consultation_ends_at() from public, anon, authenticated;
revoke all on function public.handle_new_user() from public, anon, authenticated;

revoke all on function public.grant_role(uuid, text) from public, anon, authenticated;
grant execute on function public.grant_role(uuid, text) to authenticated;
revoke all on function public.revoke_role(uuid, text) from public, anon, authenticated;
grant execute on function public.revoke_role(uuid, text) to authenticated;
revoke all on function public.admin_set_tutor_active(uuid, boolean) from public, anon, authenticated;
grant execute on function public.admin_set_tutor_active(uuid, boolean) to authenticated;
revoke all on function public.admin_set_display_name(uuid, text) from public, anon, authenticated;
grant execute on function public.admin_set_display_name(uuid, text) to authenticated;
revoke all on function public.admin_list_people() from public, anon, authenticated;
grant execute on function public.admin_list_people() to authenticated;
revoke all on function public.list_audit_events(integer, integer) from public, anon, authenticated;
grant execute on function public.list_audit_events(integer, integer) to authenticated;

revoke all on function public.reschedule_consultation(uuid, timestamptz, text) from public, anon, authenticated;
grant execute on function public.reschedule_consultation(uuid, timestamptz, text) to authenticated;
revoke all on function public.cancel_consultation(uuid) from public, anon, authenticated;
grant execute on function public.cancel_consultation(uuid) to authenticated;
revoke all on function public.record_consultation_outcome(uuid, public.consultation_status) from public, anon, authenticated;
grant execute on function public.record_consultation_outcome(uuid, public.consultation_status) to authenticated;
revoke all on function public.reassign_consultation(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.reassign_consultation(uuid, uuid, text) to authenticated;
revoke all on function public.request_consultation_cover(uuid, text) from public, anon, authenticated;
grant execute on function public.request_consultation_cover(uuid, text) to authenticated;
revoke all on function public.add_consultation_note(uuid, text) from public, anon, authenticated;
grant execute on function public.add_consultation_note(uuid, text) to authenticated;

revoke all on function public.get_my_availability() from public, anon, authenticated;
grant execute on function public.get_my_availability() to authenticated;
revoke all on function public.replace_my_availability(jsonb) from public, anon, authenticated;
grant execute on function public.replace_my_availability(jsonb) to authenticated;
revoke all on function public.get_tutor_schedule(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.get_tutor_schedule(timestamptz, timestamptz) to authenticated;
revoke all on function public.list_tutors() from public, anon, authenticated;
grant execute on function public.list_tutors() to authenticated;
revoke all on function public.get_team_schedule(timestamptz, timestamptz, uuid) from public, anon, authenticated;
grant execute on function public.get_team_schedule(timestamptz, timestamptz, uuid) to authenticated;
revoke all on function public.list_bookable_tutors() from public, anon, authenticated;
grant execute on function public.list_bookable_tutors() to authenticated;
revoke all on function public.get_cover_queue() from public, anon, authenticated;
grant execute on function public.get_cover_queue() to authenticated;
revoke all on function public.get_reassignment_candidates(uuid) from public, anon, authenticated;
grant execute on function public.get_reassignment_candidates(uuid) to authenticated;

revoke all on function public.request_tutor_leave(timestamptz, timestamptz, text, text) from public, anon, authenticated;
grant execute on function public.request_tutor_leave(timestamptz, timestamptz, text, text) to authenticated;
revoke all on function public.cancel_tutor_leave(uuid) from public, anon, authenticated;
grant execute on function public.cancel_tutor_leave(uuid) to authenticated;
revoke all on function public.review_tutor_leave(uuid, text) from public, anon, authenticated;
grant execute on function public.review_tutor_leave(uuid, text) to authenticated;
revoke all on function public.admin_create_tutor_leave(uuid, timestamptz, timestamptz, text, text) from public, anon, authenticated;
grant execute on function public.admin_create_tutor_leave(uuid, timestamptz, timestamptz, text, text) to authenticated;
revoke all on function public.list_my_time_off() from public, anon, authenticated;
grant execute on function public.list_my_time_off() to authenticated;
revoke all on function public.list_leave_requests() from public, anon, authenticated;
grant execute on function public.list_leave_requests() to authenticated;

revoke all on function public.update_scheduling_settings(text, text, text, smallint[], integer, integer, integer, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.update_scheduling_settings(text, text, text, smallint[], integer, integer, integer, integer, integer, integer) to authenticated;

revoke all on function public.consultation_status_counts() from public, anon, authenticated;
grant execute on function public.consultation_status_counts() to authenticated;
revoke all on function public.student_consultation_status_counts() from public, anon, authenticated;
grant execute on function public.student_consultation_status_counts() to authenticated;
