-- LOCAL SCALE FIXTURE ONLY.
-- Apply after `pnpm db:reset` with `pnpm db:seed-scale`.
-- Adds ~600 accounts (12 tutors, coordinators, admins, students), ~900
-- consultations across 45 days (20/day), leave requests, cover requests,
-- notifications and audit events for pagination and performance checks.
-- Runs in one transaction so a failure never leaves a partial fixture.

begin;

do $$
declare
  v_ids uuid[];
begin
  select array_agg(id) into v_ids
  from auth.users
  where email like 'scale-user-%@example.test';

  delete from public.notifications
  where kind = 'scale.fixture'
    and user_id = (select id from auth.users where email = 'admin@contour.example');
  delete from public.audit_events
  where metadata ->> 'scale_fixture' = 'true';

  if v_ids is not null then
    delete from public.consultations
    where student_id = any(v_ids) or assigned_tutor_id = any(v_ids);
    delete from public.tutor_time_off where tutor_id = any(v_ids);
    delete from public.notifications where user_id = any(v_ids);
    delete from auth.users where id = any(v_ids);
  end if;
end;
$$;

create or replace function pg_temp.seed_scale_user(
  p_id uuid,
  p_email text,
  p_hash text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, recovery_sent_at, last_sign_in_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, email_change, email_change_token_new, recovery_token
  )
  values (
    '00000000-0000-0000-0000-000000000000', p_id, 'authenticated',
    'authenticated', p_email, p_hash, now(), now(), now(),
    jsonb_build_object('provider', 'email', 'providers', array['email']),
    '{}'::jsonb, now(), now(), '', '', '', ''
  );

  insert into auth.identities (
    id, user_id, identity_data, provider, provider_id,
    last_sign_in_at, created_at, updated_at
  )
  values (
    p_id, p_id,
    jsonb_build_object(
      'sub', p_id::text, 'email', p_email,
      'email_verified', true, 'phone_verified', false
    ),
    'email', p_id::text, now(), now(), now()
  );
end;
$$;

do $$
declare
  v_hash text := extensions.crypt('contour-demo-123', extensions.gen_salt('bf'));
  v_i integer;
  v_id uuid;
  v_email text;
  v_name text;
  v_role text;
begin
  for v_i in 1..600 loop
    v_id := ('c0000000-0000-4000-8000-' || lpad(v_i::text, 12, '0'))::uuid;
    v_email := 'scale-user-' || lpad(v_i::text, 3, '0') || '@example.test';
    perform pg_temp.seed_scale_user(v_id, v_email, v_hash);

    if v_i <= 12 then
      v_name := 'Scale Tutor ' || lpad(v_i::text, 2, '0');
      v_role := 'tutor';
    elsif v_i <= 14 then
      v_name := 'Scale Coordinator ' || lpad((v_i - 12)::text, 2, '0');
      v_role := 'coordinator';
    elsif v_i = 15 then
      v_name := 'Scale Admin';
      v_role := 'admin';
    else
      v_name := 'Scale Student ' || lpad((v_i - 15)::text, 3, '0');
      v_role := 'student';
    end if;

    update public.profiles set display_name = v_name where id = v_id;

    if v_role <> 'student' then
      delete from public.user_roles
      where user_id = v_id and role_code = 'student';
      insert into public.user_roles (user_id, role_code)
      values (v_id, v_role)
      on conflict (user_id, role_code) do nothing;
    end if;

    if v_role = 'tutor' then
      insert into public.tutor_profiles (user_id, is_active)
      values (v_id, true)
      on conflict (user_id) do update set is_active = excluded.is_active;
    end if;
  end loop;
end;
$$;

insert into public.tutor_availability_rules (
  tutor_id, weekday, start_local, end_local
)
select u.id, weekday, time '08:00', time '20:00'
from auth.users as u
join public.user_roles as ur on ur.user_id = u.id and ur.role_code = 'tutor'
cross join generate_series(1, 7) as weekday
where u.email like 'scale-user-%@example.test';

-- 45 local days (30 past, today, 14 future) × 20 consultations per day.
with params as (
  select (now() at time zone 'Australia/Melbourne')::date as today
),
slots as (
  select
    day_offset,
    slot,
    (
      (p.today + day_offset)
      + (time '08:00' + (slot * interval '30 minutes'))
    ) at time zone 'Australia/Melbourne' as scheduled_at
  from params as p
  cross join generate_series(-30, 14) as day_offset
  cross join generate_series(0, 19) as slot
),
numbered as (
  select
    day_offset,
    slot,
    scheduled_at,
    row_number() over (order by day_offset, slot) as sequence,
    ((day_offset + 30) * 20 + slot) as idx
  from slots
)
insert into public.consultations (
  student_id,
  first_name,
  last_name,
  reason,
  scheduled_at,
  status,
  created_at,
  updated_at,
  assigned_tutor_id
)
select
  (
    'c0000000-0000-4000-8000-'
    || lpad((16 + (idx % 585))::text, 12, '0')
  )::uuid,
  'Scale',
  'Student ' || lpad((idx % 585 + 1)::text, 3, '0'),
  'Scale fixture consultation: '
    || (array[
      'Maths Methods',
      'Chemistry',
      'Physics',
      'English Language',
      'UCAT preparation',
      'Specialist Maths'
    ])[1 + (idx % 6)]
    || ' — practice and exam review.',
  scheduled_at,
  case
    when scheduled_at < now() then
      case
        when slot % 11 = 0 then 'cancelled'::public.consultation_status
        when slot % 13 = 0 then 'no_show'::public.consultation_status
        else 'completed'::public.consultation_status
      end
    else 'scheduled'::public.consultation_status
  end,
  now() - interval '3 days',
  now() - interval '2 days',
  (
    'c0000000-0000-4000-8000-'
    || lpad((1 + ((day_offset + 30) + slot) % 12)::text, 12, '0')
  )::uuid
from numbered;

-- Open cover requests across future scheduled sessions (newest 60 by time,
-- spread across tutors and students so the queue paginates and groups).
insert into public.consultation_handoffs (
  consultation_id, requested_by, reason, note
)
select
  picked.id,
  (select id from auth.users where email = 'scale-user-001@example.test'),
  'tutor_request',
  'Scale fixture cover request.'
from (
  select c.id
  from public.consultations as c
  where c.status = 'scheduled'::public.consultation_status
    and c.scheduled_at > now()
    and c.assigned_tutor_id in (
      select id from auth.users where email like 'scale-user-%@example.test'
    )
  order by c.scheduled_at asc, c.id asc
  limit 60
) as picked;

-- Pending leave requests: some already started, some upcoming.
insert into public.tutor_time_off (
  tutor_id, starts_at, ends_at, kind, note, status, created_at
)
select
  ('c0000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid,
  case
    when i % 4 = 0 then now() - interval '1 hour'
    else date_trunc('day', now()) + (i || ' days')::interval + interval '9 hours'
  end,
  case
    when i % 4 = 0 then now() + interval '3 hours'
    else date_trunc('day', now()) + (i || ' days')::interval + interval '17 hours'
  end,
  case when i % 3 = 0 then 'sick' when i % 3 = 1 then 'planned' else 'other' end,
  'Scale fixture pending leave request.',
  'requested',
  now() - (i || ' hours')::interval
from generate_series(1, 12) as i;

-- Upcoming approved leave.
insert into public.tutor_time_off (
  tutor_id, starts_at, ends_at, kind, note, status,
  reviewed_by, reviewed_at, decision_note, created_at
)
select
  ('c0000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid,
  date_trunc('day', now()) + ((i + 6) || ' days')::interval + interval '9 hours',
  date_trunc('day', now()) + ((i + 6) || ' days')::interval + interval '17 hours',
  'planned',
  'Scale fixture approved upcoming leave.',
  'approved',
  (select id from auth.users where email = 'admin@contour.example'),
  now() - interval '1 day',
  'Approved in the scale fixture.',
  now() - interval '2 days'
from generate_series(1, 8) as i;

-- Reviewed history (past approved, declined and cancelled), spaced apart so
-- the same tutor never overlaps inside the fixture.
insert into public.tutor_time_off (
  tutor_id, starts_at, ends_at, kind, note, status,
  reviewed_by, reviewed_at, decision_note, created_at
)
select
  ('c0000000-0000-4000-8000-' || lpad((1 + (i % 12))::text, 12, '0'))::uuid,
  date_trunc('day', now()) + ((-2 - i * 2) || ' days')::interval + interval '9 hours',
  date_trunc('day', now()) + ((-2 - i * 2) || ' days')::interval + interval '13 hours',
  case when i % 3 = 0 then 'sick' when i % 3 = 1 then 'planned' else 'other' end,
  'Scale fixture reviewed leave request.',
  case when i % 4 = 0 then 'cancelled' when i % 4 = 1 then 'declined' else 'approved' end,
  (select id from auth.users where email = 'admin@contour.example'),
  now() - (i || ' hours')::interval,
  case when i % 4 = 1 then 'Declined in the scale fixture: too many sessions already booked.' else null end,
  now() - ((i + 2) || ' days')::interval
from generate_series(1, 60) as i;

-- Notifications for the seeded admin: newest 60 are read, the older 120 stay
-- unread, so "Mark all read" must use an exact total rather than the first page.
insert into public.notifications (
  user_id, kind, title, body, href, read_at, created_at
)
select
  (select id from auth.users where email = 'admin@contour.example'),
  'scale.fixture',
  'Scale notification ' || lpad(i::text, 3, '0'),
  'Fixture notification for pagination, cursor and unread-count checks.',
  null,
  case when i <= 60 then now() - interval '1 minute' else null end,
  now() - (i || ' minutes')::interval
from generate_series(1, 180) as i;

-- Audit events for filters and pagination.
insert into public.audit_events (
  actor_id, action, entity_type, entity_id, metadata, created_at
)
select
  (select id from auth.users where email = 'admin@contour.example'),
  (array[
    'role.granted',
    'leave.approved',
    'consultation.outcome_recorded',
    'settings.updated'
  ])[1 + (i % 4)],
  (array['user', 'leave', 'consultation', 'settings'])[1 + (i % 4)],
  gen_random_uuid(),
  jsonb_build_object('scale_fixture', true, 'sequence', i),
  now() - (i || ' hours')::interval
from generate_series(1, 140) as i;

select
  (select count(*) from auth.users where email like 'scale-user-%@example.test') as scale_users,
  (select count(*) from public.consultations) as consultations,
  (select count(*) from public.consultation_handoffs where status = 'open') as open_cover_requests,
  (select count(*) from public.tutor_time_off) as leave_requests,
  (select count(*) from public.notifications) as notifications,
  (select count(*) from public.audit_events) as audit_events;

commit;
