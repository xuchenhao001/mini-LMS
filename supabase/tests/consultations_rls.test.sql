-- pgTAP tests for RBAC, tutor operations, triggers, privileges and RLS.
-- Runs in a single transaction and rolls back, so fixtures never persist.

begin;

create extension if not exists pgtap with schema extensions;

select no_plan();

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create function pg_temp.slot(days_ahead integer, local_hour integer)
returns timestamptz
language sql
stable
as $$
  with target as (
    select ((now() at time zone 'Australia/Melbourne')::date + days_ahead) as d
  )
  select (
    (
      d + case
        when pg_catalog.date_part('isodow', d) = 7 then 1
        else 0
      end
      + make_interval(hours => local_hour)
    ) at time zone 'Australia/Melbourne'
  )
  from target;
$$;

create function pg_temp.error_of(p_sql text)
returns text
language plpgsql
as $$
begin
  execute p_sql;
  return 'NO_ERROR';
exception when others then
  return sqlstate || ':' || sqlerrm;
end;
$$;

-- Remembers the latest error seen by pg_temp.capture_error().
create function pg_temp.capture_error(p_sql text)
returns text
language plpgsql
as $$
begin
  execute p_sql;
  return 'NO_ERROR';
exception when others then
  return sqlstate || ':' || sqlerrm;
end;
$$;

create function pg_temp.act_as(p_sub text)
returns void
language sql
as $$
  select set_config('request.jwt.claim.sub', p_sub, true),
         set_config(
           'request.jwt.claims',
           jsonb_build_object('sub', p_sub, 'role', 'authenticated')::text,
           true
         );
$$;

-- Internal-state inspection helpers owned by the test owner so authenticated
-- test blocks can verify tables that intentionally have no client privileges.
create function pg_temp.handoff_id(p_consultation uuid)
returns uuid
language sql
stable
security definer
as $$
  select id from public.consultation_handoffs
  where consultation_id = p_consultation and status = 'open'
  limit 1;
$$;

create function pg_temp.handoff_status(p_consultation uuid)
returns text
language sql
stable
security definer
as $$
  select status::text from public.consultation_handoffs
  where consultation_id = p_consultation
  order by created_at desc
  limit 1;
$$;

create function pg_temp.handoff_exists(
  p_consultation uuid,
  p_status text,
  p_reason text
)
returns boolean
language sql
stable
security definer
as $$
  select exists (
    select 1 from public.consultation_handoffs
    where consultation_id = p_consultation
      and status = p_status
      and (p_reason is null or reason = p_reason)
  );
$$;

create function pg_temp.leave_id(p_tutor uuid, p_status text)
returns uuid
language sql
stable
security definer
as $$
  select id from public.tutor_time_off
  where tutor_id = p_tutor and status = p_status
  order by created_at desc
  limit 1;
$$;

create function pg_temp.leave_status(p_tutor uuid)
returns text
language sql
stable
security definer
as $$
  select status::text from public.tutor_time_off
  where tutor_id = p_tutor and reviewed_at is not null
  order by reviewed_at desc
  limit 1;
$$;

create function pg_temp.audit_exists(p_action text, p_entity uuid default null)
returns boolean
language sql
stable
security definer
as $$
  select exists (
    select 1 from public.audit_events
    where action = p_action
      and (p_entity is null or entity_id = p_entity)
  );
$$;

create function pg_temp.outbox_count()
returns integer
language sql
stable
security definer
as $$
  select count(*)::int from public.notification_outbox;
$$;

create function pg_temp.assigned_tutor(p_consultation uuid)
returns uuid
language sql
stable
security definer
as $$
  select assigned_tutor_id from public.consultations where id = p_consultation;
$$;

select set_config('test.c1', pg_temp.slot(2, 8)::text, true);
select set_config('test.c3', pg_temp.slot(3, 9)::text, true);
select set_config('test.c4', pg_temp.slot(4, 10)::text, true);
select set_config('test.c5', pg_temp.slot(9, 9)::text, true);
select set_config('test.c6', pg_temp.slot(10, 10)::text, true);
select set_config('test.c7', pg_temp.slot(11, 11)::text, true);
select set_config('test.c8', pg_temp.slot(12, 12)::text, true);
select set_config('test.c9', pg_temp.slot(10, 10)::text, true);
select set_config('test.d14', pg_temp.slot(14, 14)::text, true);
select set_config('test.d15', pg_temp.slot(15, 15)::text, true);
select set_config('test.d16', pg_temp.slot(16, 16)::text, true);
select set_config('test.d17', pg_temp.slot(17, 17)::text, true);
select set_config('test.past', (now() - interval '2 days')::text, true);

-- ---------------------------------------------------------------------------
-- Fixtures (created as database owner, bypassing RLS)
-- ---------------------------------------------------------------------------

insert into auth.users (id, email, raw_user_meta_data, raw_app_meta_data)
values
  (
    'aaaaaaaa-0000-4000-8000-000000000001',
    'rls-test-student-a@example.test',
    '{"role":"admin"}'::jsonb,
    '{"role":"admin"}'::jsonb
  ),
  (
    'aaaaaaaa-0000-4000-8000-000000000002',
    'rls-test-student-b@example.test',
    '{}'::jsonb,
    '{}'::jsonb
  ),
  (
    'aaaaaaaa-0000-4000-8000-000000000003',
    'rls-test-tutor-a@example.test',
    '{"role":"admin"}'::jsonb,
    '{}'::jsonb
  ),
  (
    'aaaaaaaa-0000-4000-8000-000000000004',
    'rls-test-tutor-b@example.test',
    '{}'::jsonb,
    '{}'::jsonb
  ),
  (
    'aaaaaaaa-0000-4000-8000-000000000005',
    'rls-test-coordinator@example.test',
    '{}'::jsonb,
    '{}'::jsonb
  ),
  (
    'aaaaaaaa-0000-4000-8000-000000000006',
    'rls-test-admin@example.test',
    '{}'::jsonb,
    '{}'::jsonb
  );

update public.profiles as p
set display_name = v.display_name
from (
  values
    ('aaaaaaaa-0000-4000-8000-000000000001'::uuid, 'Student A'),
    ('aaaaaaaa-0000-4000-8000-000000000002'::uuid, 'Student B'),
    ('aaaaaaaa-0000-4000-8000-000000000003'::uuid, 'Tutor A'),
    ('aaaaaaaa-0000-4000-8000-000000000004'::uuid, 'Tutor B'),
    ('aaaaaaaa-0000-4000-8000-000000000005'::uuid, 'Coordinator'),
    ('aaaaaaaa-0000-4000-8000-000000000006'::uuid, 'Admin')
) as v(id, display_name)
where p.id = v.id;

-- Staff roles are added explicitly; the signup trigger must have only granted
-- student to each user, including tutor A who carried admin metadata.
delete from public.user_roles
where user_id in (
  'aaaaaaaa-0000-4000-8000-000000000003',
  'aaaaaaaa-0000-4000-8000-000000000004',
  'aaaaaaaa-0000-4000-8000-000000000005',
  'aaaaaaaa-0000-4000-8000-000000000006'
);

insert into public.user_roles (user_id, role_code) values
  ('aaaaaaaa-0000-4000-8000-000000000003', 'tutor'),
  ('aaaaaaaa-0000-4000-8000-000000000004', 'tutor'),
  ('aaaaaaaa-0000-4000-8000-000000000005', 'coordinator'),
  ('aaaaaaaa-0000-4000-8000-000000000006', 'admin');

-- Keep the fixture admin as the only admin so the last-admin guard can be
-- tested inside this rolled-back transaction (seed admins stay intact outside).
delete from public.user_roles
where role_code = 'admin'
  and user_id <> 'aaaaaaaa-0000-4000-8000-000000000006';

insert into public.tutor_profiles (user_id, is_active) values
  ('aaaaaaaa-0000-4000-8000-000000000003', true),
  ('aaaaaaaa-0000-4000-8000-000000000004', true);

insert into public.tutor_availability_rules (
  tutor_id,
  weekday,
  start_local,
  end_local
)
select tutor_id, weekday, time '08:00', time '20:00'
from (
  values
    ('aaaaaaaa-0000-4000-8000-000000000003'::uuid),
    ('aaaaaaaa-0000-4000-8000-000000000004'::uuid)
) as tutors(tutor_id)
cross join generate_series(1, 7) as weekday;

insert into public.consultations (
  id,
  student_id,
  assigned_tutor_id,
  first_name,
  last_name,
  reason,
  scheduled_at,
  status
)
values
  (
    'bbbbbbbb-0000-4000-8000-000000000001',
    'aaaaaaaa-0000-4000-8000-000000000001',
    'aaaaaaaa-0000-4000-8000-000000000003',
    'Student',
    'A',
    'Tutor A scheduled fixture one',
    current_setting('test.c1')::timestamptz,
    'scheduled'
  ),
  (
    'bbbbbbbb-0000-4000-8000-000000000002',
    'aaaaaaaa-0000-4000-8000-000000000001',
    'aaaaaaaa-0000-4000-8000-000000000003',
    'Student',
    'A',
    'Tutor A completed fixture',
    current_setting('test.past')::timestamptz,
    'completed'
  ),
  (
    'bbbbbbbb-0000-4000-8000-000000000003',
    'aaaaaaaa-0000-4000-8000-000000000002',
    'aaaaaaaa-0000-4000-8000-000000000004',
    'Student',
    'B',
    'Tutor B scheduled fixture',
    current_setting('test.c3')::timestamptz,
    'scheduled'
  ),
  (
    'bbbbbbbb-0000-4000-8000-000000000004',
    'aaaaaaaa-0000-4000-8000-000000000002',
    'aaaaaaaa-0000-4000-8000-000000000004',
    'Student',
    'B',
    'Tutor B cancelled fixture',
    current_setting('test.c4')::timestamptz,
    'cancelled'
  ),
  (
    'bbbbbbbb-0000-4000-8000-000000000005',
    'aaaaaaaa-0000-4000-8000-000000000001',
    'aaaaaaaa-0000-4000-8000-000000000003',
    'Student',
    'A',
    'Tutor A outcome fixture',
    current_setting('test.c5')::timestamptz,
    'scheduled'
  ),
  (
    'bbbbbbbb-0000-4000-8000-000000000006',
    'aaaaaaaa-0000-4000-8000-000000000001',
    'aaaaaaaa-0000-4000-8000-000000000003',
    'Student',
    'A',
    'Tutor A cover request fixture',
    current_setting('test.c6')::timestamptz,
    'scheduled'
  ),
  (
    'bbbbbbbb-0000-4000-8000-000000000007',
    'aaaaaaaa-0000-4000-8000-000000000002',
    'aaaaaaaa-0000-4000-8000-000000000003',
    'Student',
    'B',
    'Tutor A leave and reassignment fixture',
    current_setting('test.c7')::timestamptz,
    'scheduled'
  ),
  (
    'bbbbbbbb-0000-4000-8000-000000000008',
    'aaaaaaaa-0000-4000-8000-000000000001',
    'aaaaaaaa-0000-4000-8000-000000000003',
    'Student',
    'A',
    'Student cancellation fixture',
    current_setting('test.c8')::timestamptz,
    'scheduled'
  ),
  (
    'bbbbbbbb-0000-4000-8000-000000000009',
    'aaaaaaaa-0000-4000-8000-000000000002',
    'aaaaaaaa-0000-4000-8000-000000000004',
    'Student',
    'B',
    'Tutor B conflicting slot fixture',
    current_setting('test.c9')::timestamptz,
    'scheduled'
  );

-- A second pending request, used to verify decline reasons and history filters.
insert into public.tutor_time_off (id, tutor_id, starts_at, ends_at, kind, note, status)
values (
  'dddddddd-0000-4000-8000-000000000001',
  'aaaaaaaa-0000-4000-8000-000000000004',
  current_setting('test.d16')::timestamptz,
  current_setting('test.d16')::timestamptz + interval '2 hours',
  'planned',
  'Decline reason fixture',
  'requested'
);

-- ---------------------------------------------------------------------------
-- Static privilege and seed checks
-- ---------------------------------------------------------------------------

select ok(
  not has_function_privilege('authenticated', 'public.handle_new_user()', 'execute'),
  'authenticated cannot execute the signup trigger function directly'
);

select ok(
  not has_function_privilege('authenticated', 'public.enforce_consultation_policy()', 'execute'),
  'authenticated cannot execute the policy trigger function directly'
);

select ok(
  has_function_privilege('authenticated', 'public.get_my_access()', 'execute'),
  'authenticated can execute get_my_access()'
);
select ok(
  not has_function_privilege('anon', 'public.get_my_access()', 'execute'),
  'anon cannot execute get_my_access()'
);
select ok(
  not has_function_privilege('anon', 'public.get_tutor_schedule(timestamptz,timestamptz)', 'execute'),
  'anon cannot execute get_tutor_schedule()'
);
select ok(
  not has_function_privilege('anon', 'public.reschedule_consultation(uuid,timestamptz,text)', 'execute'),
  'anon cannot execute reschedule_consultation()'
);
select ok(
  not has_function_privilege('anon', 'public.mark_notifications_read()', 'execute'),
  'anon cannot execute mark_notifications_read()'
);

select ok(
  not has_table_privilege('authenticated', 'public.user_roles', 'select'),
  'authenticated has no direct access to user_roles'
);
select ok(
  not has_table_privilege('authenticated', 'public.audit_events', 'select'),
  'authenticated has no direct access to audit_events'
);
select ok(
  not has_table_privilege('authenticated', 'public.notification_outbox', 'select'),
  'authenticated has no direct access to notification_outbox'
);
select ok(
  not has_table_privilege('authenticated', 'public.tutor_time_off', 'select'),
  'authenticated has no direct access to tutor_time_off'
);
select ok(
  not has_table_privilege('authenticated', 'public.consultation_handoffs', 'select'),
  'authenticated has no direct access to consultation_handoffs'
);
select ok(
  not has_table_privilege('authenticated', 'public.consultations', 'update'),
  'authenticated has no direct UPDATE privilege on consultations'
);
select ok(
  not has_table_privilege('authenticated', 'public.consultations', 'delete'),
  'authenticated has no direct DELETE privilege on consultations'
);
select ok(
  not has_table_privilege('anon', 'public.consultations', 'select'),
  'anon has no privilege on consultations'
);

-- The trigger forced Student even though tutor A carried admin metadata.
select is(
  (
    select string_agg(role_code, ',' order by role_code)
    from public.user_roles
    where user_id = 'aaaaaaaa-0000-4000-8000-000000000001'
  ),
  'student',
  'signup trigger grants only Student and ignores role metadata'
);
select is(
  (
    select count(*)::int
    from public.tutor_profiles
    where user_id = 'aaaaaaaa-0000-4000-8000-000000000001'
  ),
  0,
  'signup does not create a tutor profile for a student'
);

-- ---------------------------------------------------------------------------
-- Student A: RBAC helpers, own-row visibility and direct-write denials
-- ---------------------------------------------------------------------------

set local role authenticated;
select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000001');

select is(
  (select public.get_my_access() -> 'roles'),
  '["student"]'::jsonb,
  'student get_my_access returns the student role'
);
select ok(
  (select public.get_my_access() -> 'permissions')
    @> '["consultation.book.own","consultation.read.own","consultation.manage.own"]'::jsonb,
  'student get_my_access returns student capabilities'
);
select ok(
  not (select public.get_my_access() -> 'permissions') ? 'role.manage',
  'student does not have role.manage'
);
select ok(public.has_permission('consultation.book.own'), 'student has consultation.book.own');
select ok(not public.has_permission('consultation.read.all'), 'student lacks consultation.read.all');
select ok(public.has_role('student'), 'student has the student role');
select ok(not public.has_role('admin'), 'student lacks the admin role');

select is(
  (select count(*)::int from public.profiles),
  1,
  'student reads only their own profile row'
);
select is(
  (select count(*)::int from public.consultations),
  5,
  'student A sees only their own consultations'
);
select is_empty(
  $$select id from public.consultations where id = 'bbbbbbbb-0000-4000-8000-000000000003'$$,
  'student A cannot see student B consultation by id'
);
select results_eq(
  $$select id from public.consultations order by id$$,
  $$values
    ('bbbbbbbb-0000-4000-8000-000000000001'::uuid),
    ('bbbbbbbb-0000-4000-8000-000000000002'::uuid),
    ('bbbbbbbb-0000-4000-8000-000000000005'::uuid),
    ('bbbbbbbb-0000-4000-8000-000000000006'::uuid),
    ('bbbbbbbb-0000-4000-8000-000000000008'::uuid)$$,
  'student A row set contains only their five consultations'
);

select ok(
  pg_temp.error_of($$select * from public.roles$$) like '42501:%',
  'student cannot read roles directly'
);
select ok(
  pg_temp.error_of($$select * from public.audit_events$$) like '42501:%',
  'student cannot read audit_events directly'
);
select ok(
  pg_temp.error_of(
    $$update public.consultations set status = 'completed'
      where id = 'bbbbbbbb-0000-4000-8000-000000000001'$$
  ) like '42501:%',
  'student cannot directly UPDATE consultations'
);
select ok(
  pg_temp.error_of(
    $$delete from public.consultations
      where id = 'bbbbbbbb-0000-4000-8000-000000000001'$$
  ) like '42501:%',
  'student cannot delete a consultation'
);

-- Role management is denied to students.
select ok(
  pg_temp.error_of(
    $$select public.grant_role('aaaaaaaa-0000-4000-8000-000000000002', 'admin')$$
  ) like '42501:%',
  'student cannot grant roles'
);
select ok(
  pg_temp.error_of($$select public.admin_list_people()$$) like '42501:%',
  'student cannot list people'
);

-- Booking validation: tutor required, active, available, not self, overlap-safe.
select ok(
  pg_temp.error_of(
    $$insert into public.consultations
        (student_id, first_name, last_name, reason, scheduled_at, time_zone, duration_minutes)
      values (
        'aaaaaaaa-0000-4000-8000-000000000001', 'Student', 'A', 'No tutor',
        current_setting('test.d14')::timestamptz, 'Australia/Melbourne', 60
      )$$
  ) ~ '(42501|23514):',
  'student booking requires an assigned tutor'
);

reset role;
update public.tutor_profiles
set is_active = false
where user_id = 'aaaaaaaa-0000-4000-8000-000000000004';
set local role authenticated;
select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000001');
select ok(
  pg_temp.error_of(
    $$insert into public.consultations
        (student_id, assigned_tutor_id, first_name, last_name, reason, scheduled_at, time_zone, duration_minutes)
      values (
        'aaaaaaaa-0000-4000-8000-000000000001',
        'aaaaaaaa-0000-4000-8000-000000000004',
        'Student', 'A', 'Inactive tutor booking',
        current_setting('test.d16')::timestamptz, 'Australia/Melbourne', 60
      )$$
  ) like '%Choose an active tutor.%',
  'student cannot book an inactive tutor'
);
reset role;
update public.tutor_profiles
set is_active = true
where user_id = 'aaaaaaaa-0000-4000-8000-000000000004';
insert into public.tutor_time_off (tutor_id, starts_at, ends_at, kind, status)
values (
  'aaaaaaaa-0000-4000-8000-000000000003',
  current_setting('test.d17')::timestamptz,
  current_setting('test.d17')::timestamptz + interval '2 hours',
  'sick',
  'approved'
);
set local role authenticated;
select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000001');
select ok(
  pg_temp.error_of(
    $$insert into public.consultations
        (student_id, assigned_tutor_id, first_name, last_name, reason, scheduled_at, time_zone, duration_minutes)
      values (
        'aaaaaaaa-0000-4000-8000-000000000001',
        'aaaaaaaa-0000-4000-8000-000000000003',
        'Student', 'A', 'Tutor on leave booking',
        current_setting('test.d17')::timestamptz, 'Australia/Melbourne', 60
      )$$
  ) like '%That tutor is not available at that time.%',
  'student cannot book a tutor on approved leave'
);
reset role;
delete from public.tutor_time_off
where tutor_id = 'aaaaaaaa-0000-4000-8000-000000000003'
  and status = 'approved';
set local role authenticated;
select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000001');

select ok(
  pg_temp.error_of(
    $$insert into public.consultations
        (student_id, assigned_tutor_id, first_name, last_name, reason, scheduled_at, time_zone, duration_minutes)
      values (
        'aaaaaaaa-0000-4000-8000-000000000001',
        'aaaaaaaa-0000-4000-8000-000000000003',
        'Student', 'A', 'Student overlap booking',
        current_setting('test.c1')::timestamptz, 'Australia/Melbourne', 60
      )$$
  ) like '%You already have a consultation at that time.%',
  'student cannot double-book the same time'
);

select ok(
  pg_temp.error_of(
    $$insert into public.consultations
        (student_id, assigned_tutor_id, first_name, last_name, reason, scheduled_at, time_zone, duration_minutes)
      values (
        'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001',
        'Student', 'A', 'Self tutor booking',
        current_setting('test.d14')::timestamptz, 'Australia/Melbourne', 60
      )$$
  ) like '%Choose a different tutor.%',
  'a tutor-role user cannot assign themselves as their own tutor'
);

-- Student A books with tutor A in a valid slot.
select lives_ok(
  $$insert into public.consultations
      (student_id, assigned_tutor_id, first_name, last_name, reason, scheduled_at, time_zone, duration_minutes)
    values (
      'aaaaaaaa-0000-4000-8000-000000000001',
      'aaaaaaaa-0000-4000-8000-000000000003',
      'Student', 'A', 'Valid student booking',
      current_setting('test.d14')::timestamptz, 'Australia/Melbourne', 60
    )$$,
  'student books their own consultation with an available tutor'
);
select is(
  (
    select assigned_tutor_id
    from public.consultations
    where reason = 'Valid student booking'
  ),
  'aaaaaaaa-0000-4000-8000-000000000003'::uuid,
  'booking stores the selected tutor'
);
select is(
  (
    select ends_at - scheduled_at
    from public.consultations
    where reason = 'Valid student booking'
  ),
  interval '60 minutes',
  'database computes ends_at from the duration'
);

select ok(
  pg_temp.error_of(
    $$select public.record_consultation_outcome(
        'bbbbbbbb-0000-4000-8000-000000000001'::uuid,
        'completed'::public.consultation_status
      )$$
  ) like '42501:%',
  'student cannot record a consultation outcome'
);

-- Student A cannot touch student B rows through mutation RPCs.
select ok(
  pg_temp.error_of(
    $$select public.cancel_consultation('bbbbbbbb-0000-4000-8000-000000000003'::uuid)$$
  ) like 'P0002:%',
  'student A cannot cancel student B consultation'
);
select ok(
  pg_temp.error_of(
    $$select public.reschedule_consultation(
        'bbbbbbbb-0000-4000-8000-000000000003'::uuid,
        current_setting('test.d15')::timestamptz,
        'Australia/Melbourne'
      )$$
  ) like 'P0002:%',
  'student A cannot reschedule student B consultation'
);

-- Student A reschedules own row, then cancels own row through RPCs.
select lives_ok(
  $$select public.reschedule_consultation(
      'bbbbbbbb-0000-4000-8000-000000000008'::uuid,
      current_setting('test.d15')::timestamptz,
      'Australia/Melbourne'
    )$$,
  'student A can reschedule their own scheduled consultation'
);
select is(
  (
    select scheduled_at
    from public.consultations
    where id = 'bbbbbbbb-0000-4000-8000-000000000008'
  ),
  current_setting('test.d15')::timestamptz,
  'reschedule persists the new start time'
);
select lives_ok(
  $$select public.cancel_consultation('bbbbbbbb-0000-4000-8000-000000000008'::uuid)$$,
  'student A can cancel their own scheduled consultation'
);
select is(
  (
    select status::text
    from public.consultations
    where id = 'bbbbbbbb-0000-4000-8000-000000000008'
  ),
  'cancelled',
  'cancellation sets status to cancelled'
);
select ok(
  pg_temp.error_of(
    $$select public.cancel_consultation('bbbbbbbb-0000-4000-8000-000000000008'::uuid)$$
  ) like 'P0001:%',
  'cancelled consultations cannot be changed again'
);
select ok(
  pg_temp.error_of(
    $$select public.reschedule_consultation(
        'bbbbbbbb-0000-4000-8000-000000000002'::uuid,
        current_setting('test.d15')::timestamptz,
        'Australia/Melbourne'
      )$$
  ) like 'P0001:%',
  'completed consultations cannot be rescheduled'
);

-- Student A sees only their own notification: completing a consultation
-- creates one feedback invitation in their inbox, never the tutor's notices.
select is(
  (
    select count(*)::int
    from public.notifications
    where user_id = 'aaaaaaaa-0000-4000-8000-000000000001'
  ),
  1,
  'student sees only their own feedback invitation notification'
);

reset role;

-- Student B sees only their own rows, cannot read student A's, and cannot
-- change a cancelled consultation.
set local role authenticated;
select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000002');

select is(
  (select count(*)::int from public.consultations),
  4,
  'student B sees only their own consultations'
);
select is_empty(
  $$select id from public.consultations where id = 'bbbbbbbb-0000-4000-8000-000000000001'$$,
  'student B cannot see student A consultation by id'
);
select ok(
  pg_temp.error_of(
    $$insert into public.consultations
        (student_id, assigned_tutor_id, first_name, last_name, reason, scheduled_at, time_zone, duration_minutes)
      values (
        'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000003',
        'Student', 'B', 'Book for someone else',
        current_setting('test.d16')::timestamptz, 'Australia/Melbourne', 60
      )$$
  ) like '42501:%',
  'student B cannot create a booking for student A'
);
select ok(
  pg_temp.error_of(
    $$insert into public.consultations
        (student_id, assigned_tutor_id, first_name, last_name, reason, scheduled_at, time_zone, duration_minutes)
      values (
        'aaaaaaaa-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000003',
        'Student', 'B', 'Tutor overlap booking',
        current_setting('test.c1')::timestamptz, 'Australia/Melbourne', 60
      )$$
  ) like '%That tutor is already booked at that time.%',
  'student B cannot book a tutor already booked at that time'
);
select ok(
  pg_temp.error_of(
    $$select public.reschedule_consultation(
        'bbbbbbbb-0000-4000-8000-000000000004'::uuid,
        current_setting('test.d16')::timestamptz,
        'Australia/Melbourne'
      )$$
  ) like 'P0001:%',
  'student B cannot reschedule a cancelled consultation'
);

reset role;

-- ---------------------------------------------------------------------------
-- Tutor A: assigned visibility, schedule, outcome, notes, cover, availability
-- ---------------------------------------------------------------------------

set local role authenticated;
select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000003');

select is(
  (select count(*)::int from public.consultations),
  7,
  'tutor A sees only consultations assigned to them'
);
select is_empty(
  $$select id from public.consultations where id = 'bbbbbbbb-0000-4000-8000-000000000003'$$,
  'tutor A cannot see tutor B assigned consultations'
);
select ok(
  pg_temp.error_of(
    $$select public.admin_list_people()$$
  ) like '42501:%',
  'tutor cannot access admin people management'
);
select ok(
  pg_temp.error_of(
    $$select * from public.list_cover_queue()$$
  ) like '42501:%',
  'tutor cannot view the cover queue'
);
select ok(
  pg_temp.error_of(
    $$select * from public.get_team_schedule(now(), now() + interval '7 days')$$
  ) like '42501:%',
  'tutor cannot view the team schedule'
);
select ok(
  pg_temp.error_of(
    $$select public.get_leave_impact(
        'aaaaaaaa-0000-4000-8000-000000000003', now(), now() + interval '1 hour'
      )$$
  ) like '42501:%',
  'tutor cannot preview leave impact'
);
select ok(
  pg_temp.error_of($$select public.list_leave_requests()$$) like '42501:%',
  'tutor cannot list organisational leave requests'
);
select ok(
  pg_temp.error_of($$select public.list_admin_consultations()$$) like '42501:%',
  'tutor cannot read the admin consultation register'
);
select ok(
  pg_temp.error_of(
    $$select public.get_admin_consultation('bbbbbbbb-0000-4000-8000-000000000001')$$
  ) like '42501:%',
  'tutor cannot read an admin consultation detail'
);
select ok(
  pg_temp.error_of(
    $$select public.admin_get_person('aaaaaaaa-0000-4000-8000-000000000002')$$
  ) like '42501:%',
  'tutor cannot read admin person details'
);

select ok(
  (select jsonb_array_length(public.get_tutor_schedule(
    now(), now() + interval '60 days'
  ) -> 'consultations')) >= 6,
  'tutor schedule returns their assigned consultations'
);
select ok(
  pg_temp.error_of(
    $$select public.get_tutor_schedule(now(), now() + interval '63 days')$$
  ) like '22023:%',
  'tutor schedule rejects ranges over 62 days'
);
select ok(
  (select jsonb_array_length(public.get_my_availability() -> 'rules')) = 7,
  'tutor availability returns the seven seeded weekly windows'
);
select ok(
  (select public.get_my_availability() ->> 'active')::boolean,
  'active tutor availability reports active true'
);

-- Direct notes table is RLS-scoped; authoring happens through the RPC.
select lives_ok(
  $$select public.add_consultation_note(
      'bbbbbbbb-0000-4000-8000-000000000005'::uuid,
      'Worked through chain rule examples; follow up with SAC paper.'
    )$$,
  'assigned tutor can add a private note'
);
select is(
  (select count(*)::int from public.consultation_notes),
  1,
  'tutor can read their own authored note'
);
select ok(
  pg_temp.error_of(
    $$select public.add_consultation_note(
        'bbbbbbbb-0000-4000-8000-000000000003'::uuid,
        'Not assigned to this session.'
      )$$
  ) like 'P0002:%',
  'tutor cannot add notes to unassigned consultations'
);

-- Outcomes: own assigned scheduled row only.
select lives_ok(
  $$select public.record_consultation_outcome(
      'bbbbbbbb-0000-4000-8000-000000000005'::uuid,
      'no_show'::public.consultation_status
    )$$,
  'assigned tutor can record a no-show outcome'
);
select is(
  (
    select status::text
    from public.consultations
    where id = 'bbbbbbbb-0000-4000-8000-000000000005'
  ),
  'no_show',
  'tutor outcome persists the no_show status'
);
select ok(
  pg_temp.error_of(
    $$select public.record_consultation_outcome(
        'bbbbbbbb-0000-4000-8000-000000000005'::uuid,
        'completed'::public.consultation_status
      )$$
  ) like 'P0001:%',
  'recorded outcomes cannot be changed again'
);
select ok(
  pg_temp.error_of(
    $$select public.record_consultation_outcome(
        'bbbbbbbb-0000-4000-8000-000000000003'::uuid,
        'completed'::public.consultation_status
      )$$
  ) like '42501:%',
  'tutor cannot record outcomes for another tutor''s consultation'
);

-- Cover request is idempotent for the same open handoff.
select lives_ok(
  $$select public.request_consultation_cover(
      'bbbbbbbb-0000-4000-8000-000000000006'::uuid,
      'Conference clash'
    )$$,
  'assigned tutor can request cover for an upcoming consultation'
);
select is(
  (
    select public.request_consultation_cover(
      'bbbbbbbb-0000-4000-8000-000000000006'::uuid,
      'Duplicate request'
    )
  ),
  pg_temp.handoff_id('bbbbbbbb-0000-4000-8000-000000000006'),
  'repeated cover request returns the existing open handoff'
);
select ok(
  pg_temp.error_of(
    $$select public.request_consultation_cover(
        'bbbbbbbb-0000-4000-8000-000000000003'::uuid, null
      )$$
  ) like 'P0002:%',
  'tutor cannot request cover for another tutor''s consultation'
);

-- Availability validation.
select lives_ok(
  $$select public.replace_my_availability(
      '[{"weekday":1,"start_local":"08:00","end_local":"20:00"},
        {"weekday":2,"start_local":"08:00","end_local":"20:00"},
        {"weekday":3,"start_local":"08:00","end_local":"20:00"},
        {"weekday":4,"start_local":"08:00","end_local":"20:00"},
        {"weekday":5,"start_local":"08:00","end_local":"20:00"},
        {"weekday":6,"start_local":"08:00","end_local":"20:00"},
        {"weekday":7,"start_local":"08:00","end_local":"20:00"}]'::jsonb
    )$$,
  'tutor can replace availability when upcoming sessions are covered'
);
select ok(
  pg_temp.error_of(
    $$select public.replace_my_availability(
        '[{"weekday":1,"start_local":"09:00","end_local":"12:00"},
          {"weekday":1,"start_local":"11:00","end_local":"14:00"}]'::jsonb
      )$$
  ) like '%cannot overlap%',
  'availability rejects overlapping windows'
);
select ok(
  pg_temp.error_of(
    $$select public.replace_my_availability('{}'::jsonb)$$
  ) like '22023:%',
  'availability rejects a non-array payload'
);
select ok(
  pg_temp.error_of(
    $$select public.replace_my_availability('[]'::jsonb)$$
  ) like '%does not cover all upcoming consultations%',
  'availability cannot drop cover for upcoming assigned consultations'
);

-- Requesting leave that overlaps a future assigned session.
select lives_ok(
  $$select public.request_tutor_leave(
      current_setting('test.c7')::timestamptz - interval '1 hour',
      current_setting('test.c7')::timestamptz + interval '2 hours',
      'planned',
      'Family event'
    )$$,
  'tutor can request leave'
);
select ok(
  pg_temp.error_of(
    $$select public.request_tutor_leave(
        current_setting('test.c7')::timestamptz - interval '30 minutes',
        current_setting('test.c7')::timestamptz + interval '3 hours',
        'planned',
        'Overlapping request'
      )$$
  ) like '23505:%',
  'overlapping leave requests are rejected'
);
select is(
  (select count(*)::int from public.list_my_time_off()),
  1,
  'tutor sees their own leave request'
);

reset role;

-- ---------------------------------------------------------------------------
-- Coordinator: team schedule, leave review, cover queue, reassignment
-- ---------------------------------------------------------------------------

set local role authenticated;
select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000005');

select is(
  (select count(*)::int from public.consultations),
  0,
  'coordinator has no direct consultations table access'
);
select is(
  (select count(*)::int from public.consultation_notes),
  0,
  'coordinator cannot read private session notes'
);

select ok(
  (select public.get_my_access() -> 'permissions') ? 'assignment.manage',
  'coordinator has assignment.manage'
);
select ok(
  not ((select public.get_my_access() -> 'permissions') ? 'role.manage'),
  'coordinator lacks role.manage'
);

select ok(
  (select jsonb_array_length(public.get_team_schedule(
    now(), now() + interval '60 days'
  ) -> 'consultations')) >= 9,
  'coordinator team schedule returns consultations across tutors'
);
select is(
  (
    select public.get_team_schedule(now(), now() + interval '60 days') -> 'consultations' -> 0 ->> 'reason'
  ),
  null,
  'coordinator team schedule omits consultation briefs by default'
);
select ok(
  (select count(*)::int from public.list_tutors()) >= 2,
  'coordinator can list tutors for operational filters'
);
select ok(
  (select (public.list_leave_requests() ->> 'total')::int) >= 1,
  'coordinator can list pending leave requests'
);

-- Approving leave opens cover requests for affected sessions.
select lives_ok(
  $$select public.review_tutor_leave(
      pg_temp.leave_id('aaaaaaaa-0000-4000-8000-000000000003', 'requested'),
      'approved'
    )$$,
  'coordinator can approve a pending leave request'
);
select is(
  pg_temp.leave_status('aaaaaaaa-0000-4000-8000-000000000003'),
  'approved',
  'approved leave records the decision'
);
select ok(
  pg_temp.handoff_exists(
    'bbbbbbbb-0000-4000-8000-000000000007', 'open', 'tutor_leave'
  ),
  'approving leave opens a cover request for every affected future session'
);
select is(
  (
    public.get_leave_impact(
      'aaaaaaaa-0000-4000-8000-000000000003',
      current_setting('test.c7')::timestamptz - interval '30 minutes',
      current_setting('test.c7')::timestamptz + interval '2 hours'
    ) ->> 'session_count'
  )::int,
  1,
  'impact preview counts overlapping future sessions'
);
select is(
  (
    public.get_leave_impact(
      'aaaaaaaa-0000-4000-8000-000000000003',
      current_setting('test.c7')::timestamptz - interval '30 minutes',
      current_setting('test.c7')::timestamptz + interval '2 hours'
    ) ->> 'affected_count'
  )::int,
  0,
  'impact preview excludes sessions that already have open cover'
);
select ok(
  pg_temp.error_of(
    $$select public.review_tutor_leave(
        pg_temp.leave_id('aaaaaaaa-0000-4000-8000-000000000003', 'approved'),
        'approved'
      )$$
  ) like 'P0001:%already been reviewed%',
  'a reviewed leave request cannot be reviewed again'
);

-- Cover queue and candidate eligibility.
select ok(
  (select jsonb_array_length(public.list_cover_queue() -> 'items')) >= 2,
  'cover queue lists open handoffs'
);
select ok(
  exists (
    select 1
    from jsonb_array_elements(public.list_cover_queue() -> 'items') as item
    where item ->> 'consultation_id' = 'bbbbbbbb-0000-4000-8000-000000000006'
  ),
  'cover queue includes the tutor-requested handoff'
);
select ok(
  exists (
    select 1 from public.get_reassignment_candidates(
      'bbbbbbbb-0000-4000-8000-000000000007'::uuid
    )
    where tutor_id = 'aaaaaaaa-0000-4000-8000-000000000004'
      and eligible = true
  ),
  'available replacement tutor is marked eligible'
);
select ok(
  exists (
    select 1 from public.get_reassignment_candidates(
      'bbbbbbbb-0000-4000-8000-000000000006'::uuid
    )
    where tutor_id = 'aaaaaaaa-0000-4000-8000-000000000004'
      and unavailable_reason = 'Already booked'
  ),
  'tutor with an overlapping booking is marked unavailable'
);
select ok(
  exists (
    select 1 from public.get_reassignment_candidates(
      'bbbbbbbb-0000-4000-8000-000000000006'::uuid
    )
    where tutor_id = 'aaaaaaaa-0000-4000-8000-000000000003'
      and unavailable_reason = 'Currently assigned'
  ),
  'current tutor is marked not eligible as a replacement'
);

-- Reassignment rejects overlapping target tutor and succeeds when free.
select ok(
  pg_temp.error_of(
    $$select public.reassign_consultation(
        'bbbbbbbb-0000-4000-8000-000000000006'::uuid,
        'aaaaaaaa-0000-4000-8000-000000000004'::uuid,
        'Should conflict'
      )$$
  ) like '%already booked%',
  'reassignment rejects a tutor already booked at that time'
);
select ok(
  pg_temp.error_of(
    $$select public.reassign_consultation(
        'bbbbbbbb-0000-4000-8000-000000000007'::uuid,
        'aaaaaaaa-0000-4000-8000-000000000004'::uuid,
        'Tutor A leave'
      )$$
  ) = 'NO_ERROR',
  'coordinator reassigns an affected session to an eligible replacement'
);
select is(
  pg_temp.assigned_tutor('bbbbbbbb-0000-4000-8000-000000000007'),
  'aaaaaaaa-0000-4000-8000-000000000004'::uuid,
  'reassignment updates the consultation owner tutor'
);
select is(
  pg_temp.handoff_status('bbbbbbbb-0000-4000-8000-000000000007'),
  'filled',
  'reassignment fills the open handoff request'
);
select ok(
  pg_temp.audit_exists('consultation.reassigned', 'bbbbbbbb-0000-4000-8000-000000000007'),
  'reassignment writes an audit event'
);
select ok(
  pg_temp.error_of(
    $$select public.grant_role('aaaaaaaa-0000-4000-8000-000000000002', 'tutor')$$
  ) like '42501:%',
  'coordinator cannot grant roles'
);

-- Coordinator can record approved leave directly for a tutor.
select lives_ok(
  $$select public.admin_create_tutor_leave(
      'aaaaaaaa-0000-4000-8000-000000000004',
      current_setting('test.c3')::timestamptz - interval '30 minutes',
      current_setting('test.c3')::timestamptz + interval '2 hours',
      'sick',
      'Same-day illness'
    )$$,
  'coordinator can record approved sick leave directly'
);
select ok(
  pg_temp.handoff_exists(
    'bbbbbbbb-0000-4000-8000-000000000003', 'open', 'tutor_leave'
  ),
  'direct sick leave flags the affected future session for cover'
);

-- Leave list and impact edge cases.
select ok(
  pg_temp.error_of($$select public.get_leave_impact(
      'aaaaaaaa-0000-4000-8000-000000000004',
      current_setting('test.d16')::timestamptz,
      current_setting('test.d16')::timestamptz
    )$$) like '22023:%',
  'impact preview rejects a range whose end is not after its start'
);
select is(
  pg_temp.error_of($$select public.get_leave_impact(
      'aaaaaaaa-0000-4000-8000-000000000099',
      now(),
      now() + interval '1 hour'
    )$$),
  'P0002:Tutor not found.',
  'impact preview rejects an unknown tutor'
);
select ok(
  pg_temp.error_of($$select public.list_leave_requests(p_tab => 'bogus')$$) like '22023:%',
  'leave list rejects an invalid tab'
);
select ok(
  pg_temp.error_of($$select public.list_leave_requests(p_status => 'bogus')$$) like '22023:%',
  'leave list rejects an invalid status'
);
select ok(
  pg_temp.error_of($$select public.list_leave_requests(p_kind => 'bogus')$$) like '22023:%',
  'leave list rejects an invalid leave type'
);
select ok(
  pg_temp.error_of($$select public.list_leave_requests(
      p_from => now(),
      p_to => now() - interval '1 day'
    )$$) like '22023:%',
  'leave list rejects a reversed date window'
);
select is(
  (public.list_leave_requests(p_limit => 500) ->> 'limit')::int,
  100,
  'leave list clamps oversized pages'
);
select is(
  jsonb_array_length(
    public.list_leave_requests(p_tab => 'pending', p_limit => 1) -> 'items'
  ),
  1,
  'leave list bounds the returned page'
);
select is(
  jsonb_array_length(
    public.list_leave_requests(p_tab => 'pending', p_offset => 100) -> 'items'
  ),
  0,
  'leave list returns no items past the requested offset'
);

-- Declining requires a bounded reason, stores it and exposes it in history.
select ok(
  pg_temp.error_of($$select public.review_tutor_leave(
      'dddddddd-0000-4000-8000-000000000001',
      'declined'
    )$$) like '22023:%Add a reason%',
  'declining leave requires a reason'
);
select ok(
  pg_temp.error_of($$select public.review_tutor_leave(
      'dddddddd-0000-4000-8000-000000000001',
      'declined',
      repeat('x', 501)
    )$$) like '22023:%500 characters%',
  'decline reasons are limited to 500 characters'
);
select ok(
  pg_temp.error_of($$select public.review_tutor_leave(
      'dddddddd-0000-4000-8000-000000000001',
      'maybe'
    )$$) like '22023:%approved or declined%',
  'leave review rejects an unknown decision'
);
select is(
  pg_temp.error_of($$select public.review_tutor_leave(
      'dddddddd-0000-4000-8000-000000000001',
      'declined',
      '  Too few tutors available.  '
    )$$),
  'NO_ERROR',
  'coordinator can decline leave with a reason'
);
select ok(
  exists (
    select 1
    from jsonb_array_elements(
      public.list_leave_requests(p_tab => 'history', p_status => 'declined') -> 'items'
    ) as item
    where item ->> 'id' = 'dddddddd-0000-4000-8000-000000000001'
      and item ->> 'decision_note' = 'Too few tutors available.'
  ),
  'declined leave appears in filtered history with its trimmed reason'
);

-- Coordinator cannot see audit log or manage settings.
select ok(
  pg_temp.error_of($$select public.list_audit_events(50, 0)$$) like '42501:%',
  'coordinator cannot read the audit log'
);
select ok(
  pg_temp.error_of(
    $$select public.update_scheduling_settings(
        'Australia/Melbourne', '08:00', '20:00', array[1,2,3,4,5,6]::smallint[],
        60, 180, 60, 30, 120, 15
      )$$
  ) like '42501:%',
  'coordinator cannot update scheduling settings'
);

reset role;

-- ---------------------------------------------------------------------------
-- Tutor B: now sees the reassigned session, cannot see tutor A's rows
-- ---------------------------------------------------------------------------

set local role authenticated;
select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000004');

select ok(
  exists (
    select 1 from public.consultations
    where id = 'bbbbbbbb-0000-4000-8000-000000000007'
  ),
  'replacement tutor now sees the reassigned consultation'
);
select is_empty(
  $$select id from public.consultations where id = 'bbbbbbbb-0000-4000-8000-000000000001'$$,
  'tutor B cannot see tutor A consultations'
);
select is(
  (select count(*)::int from public.consultation_notes),
  0,
  'tutor B cannot read tutor A private notes'
);

reset role;

-- ---------------------------------------------------------------------------
-- Admin: read-all, people, roles, audit, settings, notifications
-- ---------------------------------------------------------------------------

set local role authenticated;
select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000006');

select ok(
  (select count(*)::int from public.consultations) >= 10,
  'admin with consultation.read.all sees every consultation including fixtures'
);
select is(
  (select count(*)::int from public.consultation_notes),
  1,
  'admin with notes.read.all can read private session notes'
);
select ok(
  (
    select public.get_team_schedule(now(), now() + interval '60 days')
      -> 'consultations' -> 0 ->> 'reason'
  ) is not null and char_length(
    (select public.get_team_schedule(now(), now() + interval '60 days')
      -> 'consultations' -> 0 ->> 'reason')
  ) > 0,
  'admin team schedule includes consultation briefs'
);
select ok(
  (select public.list_audit_events(50, 0) ->> 'total')::int >= 1,
  'admin can read the audit log metadata'
);
select ok(
  jsonb_array_length(public.list_audit_events(50, 0) -> 'events') >= 1,
  'admin audit events array is populated'
);
select is(
  (public.list_audit_events(p_limit => 500) ->> 'limit')::int,
  100,
  'audit list clamps oversized pages'
);
select is(
  jsonb_array_length(public.list_audit_events(p_offset => 10000) -> 'events'),
  0,
  'audit offset past the end returns no events'
);
select ok(
  pg_temp.error_of(
    $$select public.list_audit_events(
        p_from => now(),
        p_to => now() - interval '1 hour'
      )$$
  ) like '22023:%',
  'audit list rejects a reversed date window'
);
select ok(
  pg_temp.error_of(
    $$select public.list_audit_events(p_query => repeat('x', 121))$$
  ) like '22023:%',
  'audit search rejects queries over 120 characters'
);
select ok(
  (public.list_cover_queue(p_limit => 500) ->> 'limit')::int = 100
    and jsonb_array_length(public.list_cover_queue(p_limit => 1) -> 'items') = 1
    and jsonb_array_length(public.list_cover_queue(p_offset => 1000) -> 'items') = 0,
  'cover queue clamps limits and returns an empty page past the end'
);

-- People and roles.
select ok(
  (select public.admin_list_people() -> 'people') @> '[{"email":"rls-test-admin@example.test"}]'::jsonb,
  'admin can list people with roles'
);
select is(
  (public.admin_list_people(p_scope => 'all', p_limit => 100) ->> 'total')::int,
  jsonb_array_length(
    public.admin_list_people(p_scope => 'all', p_limit => 100) -> 'people'
  ),
  'people directory total matches all profiles when they fit in one page'
);
select is(
  (public.admin_list_people(p_scope => 'staff', p_limit => 100) ->> 'total')::int,
  (
    select count(*)::int
    from jsonb_array_elements(
      public.admin_list_people(p_scope => 'all', p_limit => 100) -> 'people'
    ) as person
    where person -> 'roles' ?| array['tutor', 'coordinator', 'admin']
  ),
  'staff scope counts every account holding a staff role'
);
select is(
  (public.admin_list_people(p_scope => 'students', p_limit => 100) ->> 'total')::int,
  (
    select count(*)::int
    from jsonb_array_elements(
      public.admin_list_people(p_scope => 'all', p_limit => 100) -> 'people'
    ) as person
    where person -> 'roles' ? 'student'
  ),
  'student scope counts every account holding the student role'
);
select is(
  jsonb_array_length(public.admin_list_people(p_limit => 1) -> 'people'),
  1,
  'people directory returns only the requested page'
);
select is(
  public.admin_list_people(p_limit => 1) -> 'people' -> 0 ->> 'email',
  (
    select person ->> 'email'
    from jsonb_array_elements(
      public.admin_list_people(p_scope => 'all', p_limit => 100) -> 'people'
    ) as person
    order by pg_catalog.lower(person ->> 'email'), person ->> 'id'
    limit 1
  ),
  'people directory sorts by email and starts with the first address'
);
select is(
  jsonb_array_length(public.admin_list_people(p_limit => 500) -> 'people'),
  (public.admin_list_people(p_limit => 500) ->> 'total')::int,
  'people directory oversized limit returns every matching row once'
);
select is(
  (public.admin_list_people(p_limit => 500) ->> 'limit')::int,
  100,
  'people directory clamps oversized pages to 100'
);
select is(
  jsonb_array_length(public.admin_list_people(p_offset => 50) -> 'people'),
  0,
  'people offset past the end returns no rows'
);
select ok(
  (public.admin_list_people(p_offset => 50) ->> 'total')::int
    = (public.admin_list_people() ->> 'total')::int
    and jsonb_array_length(public.admin_list_people(p_limit => 2) -> 'people') = 2,
  'people total stays accurate beyond the page while pages stay bounded'
);
select ok(
  pg_temp.error_of(
    $$select public.admin_list_people(p_scope => 'bogus')$$
  ) like '22023:%',
  'people directory rejects an invalid scope'
);
select ok(
  pg_temp.error_of(
    $$select public.admin_list_people(p_query => repeat('x', 121))$$
  ) like '22023:%',
  'people search rejects queries over 120 characters'
);
select is(
  (
    select count(*)::int
    from jsonb_array_elements(public.admin_list_people() -> 'people') as person
    where (person ->> 'is_last_admin')::boolean
  ),
  1,
  'exactly one person is flagged as the last admin'
);
select is(
  public.admin_get_person('aaaaaaaa-0000-4000-8000-000000000006') ->> 'is_last_admin',
  'true',
  'admin detail marks the sole admin as the last admin'
);
select ok(
  (
    public.admin_get_person('aaaaaaaa-0000-4000-8000-000000000003')
      ->> 'future_sessions_count'
  )::int >= 1,
  'admin detail reports future scheduled sessions for a tutor'
);
select is(
  pg_temp.error_of(
    $$select public.admin_get_person('aaaaaaaa-0000-4000-8000-000000000099')$$
  ),
  'P0002:User not found.',
  'admin detail returns not found for an unknown person'
);
select lives_ok(
  $$select public.admin_set_display_name(
      'aaaaaaaa-0000-4000-8000-000000000002',
      'Student B Renamed'
    )$$,
  'admin can update a display name'
);
select ok(
  (public.admin_list_people() -> 'people') @> '[{"id":"aaaaaaaa-0000-4000-8000-000000000002","display_name":"Student B Renamed"}]'::jsonb,
  'display name change persists'
);
select ok(
  pg_temp.error_of(
    $$select public.revoke_role(
        'aaaaaaaa-0000-4000-8000-000000000006', 'admin'
      )$$
  ) like '%last admin%',
  'the last admin cannot be revoked'
);
select lives_ok(
  $$select public.grant_role(
      'aaaaaaaa-0000-4000-8000-000000000002', 'coordinator'
    )$$,
  'admin can grant an additional role to a student'
);
select ok(
  (public.admin_list_people() -> 'people') @> '[{"id":"aaaaaaaa-0000-4000-8000-000000000002","roles":["coordinator","student"]}]'::jsonb,
  'student now holds an additive coordinator role'
);
select lives_ok(
  $$select public.revoke_role(
      'aaaaaaaa-0000-4000-8000-000000000002', 'coordinator'
    )$$,
  'admin can revoke an additive role'
);
select ok(
  (public.admin_list_people() -> 'people') @> '[{"id":"aaaaaaaa-0000-4000-8000-000000000002","roles":["student"]}]'::jsonb
  and not ((public.admin_list_people() -> 'people') @> '[{"id":"aaaaaaaa-0000-4000-8000-000000000002","roles":["coordinator","student"]}]'::jsonb),
  'revoked role is removed without touching the student role'
);
select lives_ok(
  $$select public.admin_set_tutor_active(
      'aaaaaaaa-0000-4000-8000-000000000003', false
    )$$,
  'admin can deactivate a tutor'
);
select ok(
  pg_temp.audit_exists('tutor.deactivated', 'aaaaaaaa-0000-4000-8000-000000000003'),
  'tutor deactivation is audited'
);
select ok(
  pg_temp.handoff_exists(
    'bbbbbbbb-0000-4000-8000-000000000001', 'open', 'admin'
  ),
  'tutor deactivation flags future scheduled consultations for cover'
);
select ok(
  exists (
    select 1
    from jsonb_array_elements(public.list_cover_queue() -> 'items') as item
    where item ->> 'consultation_id' = 'bbbbbbbb-0000-4000-8000-000000000001'
  ),
  'flagged sessions appear in the operational cover queue'
);
select lives_ok(
  $$select public.admin_set_tutor_active(
      'aaaaaaaa-0000-4000-8000-000000000003', true
    )$$,
  'admin can reactivate a tutor'
);

-- Scheduling settings stay validated.
select ok(
  pg_temp.error_of(
    $$select public.update_scheduling_settings(
        'Not/AZone', '08:00', '20:00', array[1,2,3,4,5,6]::smallint[],
        60, 180, 60, 30, 120, 15
      )$$
  ) like '%valid time zone%',
  'settings RPC rejects an invalid timezone'
);
select is(
  (
    select (
      public.update_scheduling_settings(
        'Australia/Melbourne', '08:00', '20:00', array[1,2,3,4,5,6]::smallint[],
        60, 180, 60, 30, 120, 15
      )
    ).time_zone
  ),
  'Australia/Melbourne',
  'admin can update scheduling settings'
);
select ok(
  pg_temp.audit_exists('settings.updated'),
  'settings update is audited'
);

-- Status counts and collection edge cases include no_show.
select is(
  (select (public.list_admin_consultations() -> 'counts' ->> 'no_show')::int),
  1,
  'admin consultation counts include the no_show outcome'
);
select ok(
  pg_temp.error_of(
    $$select public.list_admin_consultations(p_status => 'bogus')$$
  ) like '22023:%',
  'admin register rejects an invalid status filter'
);
select ok(
  pg_temp.error_of(
    $$select public.list_admin_consultations(p_sort => 'sideways')$$
  ) like '22023:%',
  'admin register rejects an invalid sort order'
);
select ok(
  pg_temp.error_of(
    $$select public.list_admin_consultations(
        p_from => now(),
        p_to => now() - interval '1 hour'
      )$$
  ) like '22023:%',
  'admin register rejects a reversed date window'
);
select ok(
  pg_temp.error_of(
    $$select public.list_admin_consultations(p_query => repeat('x', 121))$$
  ) like '22023:%',
  'admin register search rejects queries over 120 characters'
);
select is(
  (public.list_admin_consultations(p_limit => 500) ->> 'limit')::int,
  100,
  'admin register clamps oversized pages'
);
select is(
  jsonb_array_length(public.list_admin_consultations(p_limit => 2) -> 'items'),
  2,
  'admin register bounds the returned page'
);
select ok(
  jsonb_array_length(public.list_admin_consultations(p_offset => 100) -> 'items') = 0
    and (public.list_admin_consultations(p_offset => 100) ->> 'total')::int >= 10,
  'admin register offset past the end keeps the total and returns no rows'
);
select ok(
  (
    public.list_admin_consultations(p_sort => 'desc', p_limit => 2)
      -> 'items' -> 0 ->> 'scheduled_at'
  )::timestamptz >= (
    public.list_admin_consultations(p_sort => 'desc', p_limit => 2)
      -> 'items' -> 1 ->> 'scheduled_at'
  )::timestamptz,
  'admin register sorts latest first when requested'
);
select is(
  public.list_admin_consultations(
    p_query => 'Tutor A completed fixture'
  ) -> 'items' -> 0 ->> 'reason',
  'Tutor A completed fixture',
  'admin register search matches consultation briefs'
);
select is(
  jsonb_array_length(
    public.list_admin_consultations(p_query => 'no-such-brief-phrase') -> 'items'
  ),
  0,
  'admin register search returns an empty page when nothing matches'
);
select is(
  pg_temp.error_of(
    $$select public.get_admin_consultation('aaaaaaaa-0000-4000-8000-000000000099')$$
  ),
  'P0002:Consultation not found.',
  'admin consultation detail returns not found for an unknown id'
);
select ok(
  not exists (
    select 1
    from jsonb_array_elements(
      public.list_audit_events(p_action => 'settings.updated', p_limit => 100) -> 'events'
    ) as event
    where event ->> 'action' <> 'settings.updated'
  )
    and jsonb_array_length(
      public.list_audit_events(p_action => 'settings.updated') -> 'events'
    ) >= 1,
  'audit action filter returns only matching events'
);
select ok(
  (
    public.list_audit_events() -> 'actions'
  ) ? 'settings.updated',
  'audit response exposes action facets for filters'
);

-- Notifications are own-row only and mark-read is scoped to the caller.
select lives_ok(
  $$select public.mark_notifications_read()$$,
  'mark_notifications_read succeeds for the caller'
);
select is(
  (
    select count(*)::int from public.notifications
    where user_id = 'aaaaaaaa-0000-4000-8000-000000000006'
      and read_at is null
  ),
  0,
  'mark_notifications_read clears only the caller''s unread notifications'
);
select ok(
  pg_temp.outbox_count() > 0,
  'transactional notification outbox rows were written'
);

reset role;

-- ---------------------------------------------------------------------------
-- Notification visibility and read state for a recipient
-- ---------------------------------------------------------------------------

set local role authenticated;
select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000004');

select ok(
  (select count(*)::int from public.notifications) > 0,
  'tutor B sees notifications addressed to them'
);
select is(
  (
    select count(*)::int from public.notifications
    where user_id <> 'aaaaaaaa-0000-4000-8000-000000000004'
  ),
  0,
  'tutor B cannot see notifications addressed to other users'
);
select ok(
  pg_temp.error_of(
    $$insert into public.notifications (user_id, kind, title, body)
      values ('aaaaaaaa-0000-4000-8000-000000000004', 'x', 'x', 'x')$$
  ) like '42501:%',
  'clients cannot insert notifications directly'
);

reset role;

-- ---------------------------------------------------------------------------
-- Impact preview overflow: counts cover every session, list is capped
-- ---------------------------------------------------------------------------

reset role;
select set_config('request.jwt.claim.sub', '', true),
       set_config('request.jwt.claims', '{}', true);

insert into public.consultations (
  student_id,
  assigned_tutor_id,
  first_name,
  last_name,
  reason,
  scheduled_at,
  status
)
select
  'aaaaaaaa-0000-4000-8000-000000000002',
  'aaaaaaaa-0000-4000-8000-000000000004',
  'Overflow',
  'Student',
  'Impact overflow fixture ' || n,
  now() + interval '30 days' + (n * interval '2 hours'),
  'scheduled'
from generate_series(1, 105) as n;

set local role authenticated;
select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000005');

select is(
  (
    public.get_leave_impact(
      'aaaaaaaa-0000-4000-8000-000000000004',
      now() + interval '30 days' - interval '1 hour',
      now() + interval '30 days' + interval '212 hours'
    ) ->> 'session_count'
  )::int,
  105,
  'impact preview counts every overlapping session beyond the list cap'
);
select is(
  jsonb_array_length(
    public.get_leave_impact(
      'aaaaaaaa-0000-4000-8000-000000000004',
      now() + interval '30 days' - interval '1 hour',
      now() + interval '30 days' + interval '212 hours'
    ) -> 'sessions'
  ),
  100,
  'impact preview returns at most 100 sessions'
);
select is(
  (
    public.get_leave_impact(
      'aaaaaaaa-0000-4000-8000-000000000004',
      now() + interval '30 days' - interval '1 hour',
      now() + interval '30 days' + interval '212 hours'
    ) ->> 'affected_count'
  )::int,
  105,
  'impact preview counts all sessions needing new cover beyond the list cap'
);

reset role;

-- ---------------------------------------------------------------------------
-- Anonymous role
-- ---------------------------------------------------------------------------

set local role anon;
select set_config('request.jwt.claim.sub', '', true);
select set_config('request.jwt.claims', '{"role":"anon"}', true);

select ok(
  pg_temp.error_of($$select public.has_permission('consultation.read.own')$$) like '42501:%',
  'anon cannot execute has_permission()'
);
select ok(
  pg_temp.error_of($$select public.get_my_access()$$) like '42501:%',
  'anon cannot execute get_my_access()'
);
select ok(
  pg_temp.error_of(
    $$select public.list_bookable_tutors()$$
  ) like '42501:%',
  'anon cannot list bookable tutors'
);
select ok(
  pg_temp.error_of($$select * from public.consultations$$) like '42501:%',
  'anon cannot read consultations'
);

reset role;

select * from finish();

rollback;
