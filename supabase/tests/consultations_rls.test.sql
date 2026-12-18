-- pgTAP tests for the role model, triggers, column privileges and RLS policies.
-- Run with `pnpm db:test` against the local Supabase stack.
--
-- Everything runs in one transaction and is rolled back at the end, so fixture
-- users and consultations never persist. Fixture IDs are chosen far away from
-- the local seed IDs so the suite also passes on a seeded database.

begin;

create extension if not exists pgtap with schema extensions;

select plan(93);

-- Test timestamp helpers around the default Australia/Melbourne policy.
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

create function pg_temp.next_dow(dow integer, days_ahead integer, local_hour integer)
returns timestamptz
language sql
stable
as $$
  with base as (
    select ((now() at time zone 'Australia/Melbourne')::date + days_ahead) as d
  ),
  target as (
    select d + (((dow - pg_catalog.date_part('isodow', d)::int) + 7) % 7) as d
    from base
  )
  select ((d + make_interval(hours => local_hour)) at time zone 'Australia/Melbourne')
  from target;
$$;

select set_config('test.slot2', pg_temp.slot(2, 10)::text, true);
select set_config('test.slot3', pg_temp.slot(3, 10)::text, true);
select set_config('test.slot4', pg_temp.slot(4, 10)::text, true);
select set_config('test.slot5', pg_temp.slot(5, 10)::text, true);
select set_config('test.slot6', pg_temp.slot(6, 10)::text, true);
select set_config('test.slot7', pg_temp.slot(7, 10)::text, true);
select set_config('test.slot_late', pg_temp.slot(4, 19)::text, true);
select set_config('test.slot_early', pg_temp.slot(4, 3)::text, true);
select set_config('test.slot_sunday', pg_temp.next_dow(7, 2, 10)::text, true);

-- ---------------------------------------------------------------------------
-- Fixtures (created as the database owner, which bypasses RLS)
-- ---------------------------------------------------------------------------

-- Student A carries role metadata asking to be an admin; the trigger must
-- ignore it and create a student profile.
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
    'rls-test-admin@example.test',
    '{}'::jsonb,
    '{}'::jsonb
  );

-- Trusted SQL promotes the third fixture user to admin.
update public.profiles
set role = 'admin'
where id = 'aaaaaaaa-0000-4000-8000-000000000003';

insert into public.consultations (
  id,
  student_id,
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
    'Student',
    'A',
    'Student A scheduled fixture',
    current_setting('test.slot2')::timestamptz,
    'scheduled'
  ),
  (
    'bbbbbbbb-0000-4000-8000-000000000002',
    'aaaaaaaa-0000-4000-8000-000000000001',
    'Student',
    'A',
    'Student A completed fixture',
    now() - interval '2 days',
    'completed'
  ),
  (
    'bbbbbbbb-0000-4000-8000-000000000003',
    'aaaaaaaa-0000-4000-8000-000000000002',
    'Student',
    'B',
    'Student B scheduled fixture',
    current_setting('test.slot3')::timestamptz,
    'scheduled'
  ),
  (
    'bbbbbbbb-0000-4000-8000-000000000004',
    'aaaaaaaa-0000-4000-8000-000000000002',
    'Student',
    'B',
    'Student B cancelled fixture',
    current_setting('test.slot4')::timestamptz,
    'cancelled'
  );

select throws_ok(
  $$update public.scheduling_settings
      set time_zone = 'Not/AZone'
    where id = true$$,
  '23514'::char(5),
  'Choose a valid time zone.',
  'scheduling_settings rejects invalid IANA timezone updates'
);

-- ---------------------------------------------------------------------------
-- Function privileges and the new-user trigger
-- ---------------------------------------------------------------------------

select ok(
  not has_function_privilege('authenticated', 'public.handle_new_user()', 'execute'),
  'authenticated cannot execute the new-user trigger function directly'
);

select ok(
  not has_function_privilege('authenticated', 'public.set_updated_at()', 'execute'),
  'authenticated cannot execute the updated_at trigger function directly'
);

select ok(
  has_function_privilege('authenticated', 'public.is_admin()', 'execute'),
  'authenticated can execute is_admin()'
);

select ok(
  not has_function_privilege('anon', 'public.is_admin()', 'execute'),
  'anon cannot execute is_admin()'
);

select ok(
  has_function_privilege('authenticated', 'public.consultation_status_counts()', 'execute'),
  'authenticated can execute consultation_status_counts()'
);

select ok(
  has_function_privilege('authenticated', 'public.student_consultation_status_counts()', 'execute'),
  'authenticated can execute student_consultation_status_counts()'
);

select ok(
  has_function_privilege('authenticated', 'public.list_student_consultations(integer, integer)', 'execute'),
  'authenticated can execute list_student_consultations()'
);

select ok(
  has_function_privilege('authenticated', 'public.consume_rate_limit(text)', 'execute'),
  'authenticated can execute consume_rate_limit()'
);

select ok(
  not has_function_privilege('authenticated', 'public.enforce_consultation_policy()', 'execute'),
  'authenticated cannot execute the booking-policy trigger function directly'
);

select ok(
  has_function_privilege('authenticated', 'public.get_scheduling_settings()', 'execute'),
  'authenticated can execute get_scheduling_settings()'
);

select ok(
  not has_function_privilege('anon', 'public.get_scheduling_settings()', 'execute'),
  'anon cannot execute get_scheduling_settings()'
);

select ok(
  has_function_privilege('authenticated', 'public.get_idempotent_booking(text)', 'execute'),
  'authenticated can execute get_idempotent_booking()'
);

select ok(
  has_function_privilege('authenticated', 'public.remember_booking_idempotency_key(text, uuid)', 'execute'),
  'authenticated can execute remember_booking_idempotency_key()'
);

select ok(
  not has_function_privilege('anon', 'public.consultation_status_counts()', 'execute'),
  'anon cannot execute consultation_status_counts()'
);

select ok(
  not has_function_privilege('anon', 'public.student_consultation_status_counts()', 'execute'),
  'anon cannot execute student_consultation_status_counts()'
);

select ok(
  not has_function_privilege('anon', 'public.list_student_consultations(integer, integer)', 'execute'),
  'anon cannot execute list_student_consultations()'
);

select ok(
  not has_function_privilege('anon', 'public.consume_rate_limit(text)', 'execute'),
  'anon cannot execute consume_rate_limit()'
);

select is(
  (select role::text from public.profiles where id = 'aaaaaaaa-0000-4000-8000-000000000001'),
  'student',
  'trigger forces the student role and ignores admin role metadata'
);

select is(
  (
    select count(*)::int
    from public.profiles
    where id in (
      'aaaaaaaa-0000-4000-8000-000000000001',
      'aaaaaaaa-0000-4000-8000-000000000002',
      'aaaaaaaa-0000-4000-8000-000000000003'
    )
  ),
  3,
  'trigger creates a profile for every new auth user'
);

-- ---------------------------------------------------------------------------
-- Student A
-- ---------------------------------------------------------------------------

set local role authenticated;
set local request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';

select results_eq(
  'select count(*)::bigint from public.consultations',
  array[2::bigint],
  'student A sees only their own two consultations'
);

select is_empty(
  $$select 1 from public.consultations where id = 'bbbbbbbb-0000-4000-8000-000000000003'::uuid$$,
  'student A cannot select student B consultation by id'
);

select results_eq(
  'select id from public.profiles',
  array['aaaaaaaa-0000-4000-8000-000000000001'::uuid],
  'student A reads only their own profile row'
);

select is(
  (select public.is_admin()),
  false,
  'is_admin() is false for a student'
);

select throws_ok(
  'select count(*) from public.rate_limit_windows',
  '42501'::char(5),
  null::text,
  'students cannot read the rate-limit table'
);

select throws_ok(
  $$insert into public.rate_limit_windows (user_id, action, window_start, hits)
    values ('aaaaaaaa-0000-4000-8000-000000000001'::uuid, 'consultation_create', now(), 0)$$,
  '42501'::char(5),
  null::text,
  'students cannot write the rate-limit table directly'
);

select is(
  (select format('%s,%s,%s,%s', total, scheduled, completed, cancelled)
     from public.consultation_status_counts()),
  '2,1,1,0',
  'consultation_status_counts() counts only student A own rows by status'
);

select is(
  (select format('%s,%s,%s,%s', total, scheduled, completed, cancelled)
     from public.student_consultation_status_counts()),
  '2,1,1,0',
  'student_consultation_status_counts() counts student A own rows for the dashboard'
);

select results_eq(
  $$select id from public.list_student_consultations(20, 0)$$,
  array[
    'bbbbbbbb-0000-4000-8000-000000000001'::uuid,
    'bbbbbbbb-0000-4000-8000-000000000002'::uuid
  ],
  'list_student_consultations() returns scheduled rows first, then history'
);

select results_eq(
  $$select id from public.list_student_consultations(1, 1)$$,
  array['bbbbbbbb-0000-4000-8000-000000000002'::uuid],
  'list_student_consultations() paginates with limit and offset'
);

select is(
  (select count(*)::int from public.list_student_consultations(100000, 0)),
  2,
  'list_student_consultations() clamps oversized page sizes'
);

select throws_ok(
  'select * from public.scheduling_settings',
  '42501'::char(5),
  null::text,
  'students cannot read the scheduling_settings table directly'
);

select is(
  (select time_zone from public.get_scheduling_settings()),
  'Australia/Melbourne',
  'get_scheduling_settings() exposes the configured policy to signed-in users'
);

select throws_ok(
  'select * from public.booking_idempotency_keys',
  '42501'::char(5),
  null::text,
  'students cannot read the idempotency table directly'
);

select throws_ok(
  $$insert into public.consultations (student_id, first_name, last_name, reason, scheduled_at)
    values (
      'aaaaaaaa-0000-4000-8000-000000000001'::uuid,
      'Student',
      'A',
      'Past booking',
      now() - interval '1 hour'
    )$$,
  '23514'::char(5),
  'Choose a date and time in the future.',
  'student A cannot book a consultation in the past even via direct PostgREST'
);

select throws_ok(
  $$insert into public.consultations (student_id, first_name, last_name, reason, scheduled_at)
    values (
      'aaaaaaaa-0000-4000-8000-000000000001'::uuid,
      'Student',
      'A',
      'Too soon',
      now() + interval '10 minutes'
    )$$,
  '23514'::char(5),
  'Choose a time at least 60 minutes from now.',
  'student A cannot book inside the minimum notice window'
);

select throws_ok(
  $$insert into public.consultations (student_id, first_name, last_name, reason, scheduled_at)
    values (
      'aaaaaaaa-0000-4000-8000-000000000001'::uuid,
      'Student',
      'A',
      'Too far',
      now() + interval '200 days'
    )$$,
  '23514'::char(5),
  'Choose a date within the next 180 days.',
  'student A cannot book beyond the horizon'
);

select throws_ok(
  $$insert into public.consultations (student_id, first_name, last_name, reason, scheduled_at)
    values (
      'aaaaaaaa-0000-4000-8000-000000000001'::uuid,
      'Student',
      'A',
      'Outside hours',
      current_setting('test.slot_early')::timestamptz
    )$$,
  '23514'::char(5),
  'Choose a time during consultation hours.',
  'student A cannot book outside consultation hours'
);

select throws_ok(
  $$insert into public.consultations (student_id, first_name, last_name, reason, scheduled_at)
    values (
      'aaaaaaaa-0000-4000-8000-000000000001'::uuid,
      'Student',
      'A',
      'Closed day',
      current_setting('test.slot_sunday')::timestamptz
    )$$,
  '23514'::char(5),
  'Choose a day when consultations are available.',
  'student A cannot book on a closed weekday'
);

select throws_ok(
  $$insert into public.consultations (student_id, first_name, last_name, reason, scheduled_at)
    values (
      'aaaaaaaa-0000-4000-8000-000000000001'::uuid,
      'Student',
      'A',
      'Overlapping booking',
      current_setting('test.slot2')::timestamptz
    )$$,
  '23P01'::char(5),
  'You already have a consultation at that time.',
  'student A cannot double-book an overlapping slot'
);

select throws_ok(
  $$insert into public.consultations (student_id, first_name, last_name, reason, scheduled_at, time_zone)
    values (
      'aaaaaaaa-0000-4000-8000-000000000001'::uuid,
      'Student',
      'A',
      'Bad timezone',
      current_setting('test.slot7')::timestamptz,
      'Not/AZone'
    )$$,
  '23514'::char(5),
  'Choose a valid time zone.',
  'student A cannot write an invalid IANA timezone'
);

select throws_ok(
  $$insert into public.consultations (student_id, first_name, last_name, reason, scheduled_at, duration_minutes)
    values (
      'aaaaaaaa-0000-4000-8000-000000000001'::uuid,
      'Student',
      'A',
      'Too long',
      current_setting('test.slot7')::timestamptz,
      240
    )$$,
  '23514'::char(5),
  'Choose a valid consultation duration.',
  'student A cannot book outside the policy duration bounds'
);

select results_eq(
  $$insert into public.consultations (student_id, first_name, last_name, reason, scheduled_at)
    values (
      'aaaaaaaa-0000-4000-8000-000000000001'::uuid,
      'Student',
      'A',
      'Late boundary booking',
      current_setting('test.slot_late')::timestamptz
    )
    returning status::text$$,
  array['scheduled'],
  'a consultation ending exactly at closing time is allowed'
);

select throws_ok(
  $$update public.consultations
      set scheduled_at = now() - interval '1 day'
    where id = 'bbbbbbbb-0000-4000-8000-000000000002'::uuid$$,
  '23514'::char(5),
  'Choose a date and time in the future.',
  'student A cannot reschedule a consultation into the past'
);

select is_empty(
  $$update public.consultations
      set status = 'cancelled'
    where id = 'bbbbbbbb-0000-4000-8000-000000000003'::uuid
    returning 1$$,
  'student A cannot update student B consultation'
);

select throws_ok(
  $$update public.consultations
      set first_name = 'Hacked'
    where id = 'bbbbbbbb-0000-4000-8000-000000000001'::uuid$$,
  '42501'::char(5),
  null::text,
  'student A cannot change first_name on their own consultation'
);

select throws_ok(
  $$update public.consultations
      set student_id = 'aaaaaaaa-0000-4000-8000-000000000002'::uuid
    where id = 'bbbbbbbb-0000-4000-8000-000000000001'::uuid$$,
  '42501'::char(5),
  null::text,
  'student A cannot reassign their own consultation to another student'
);

select throws_ok(
  $$insert into public.consultations (id, student_id, first_name, last_name, reason, scheduled_at)
    values (
      gen_random_uuid(),
      'aaaaaaaa-0000-4000-8000-000000000001'::uuid,
      'Student',
      'A',
      'Forged id',
      now() + interval '1 day'
    )$$,
  '42501'::char(5),
  null::text,
  'student A cannot supply a custom consultation id'
);

select throws_ok(
  $$insert into public.consultations (student_id, first_name, last_name, reason, scheduled_at, status)
    values (
      'aaaaaaaa-0000-4000-8000-000000000001'::uuid,
      'Student',
      'A',
      'Forged status',
      now() + interval '1 day',
      'completed'
    )$$,
  '42501'::char(5),
  null::text,
  'student A cannot set status directly when booking'
);

select throws_ok(
  $$insert into public.consultations (student_id, first_name, last_name, reason, scheduled_at)
    values (
      'aaaaaaaa-0000-4000-8000-000000000002'::uuid,
      'Student',
      'B',
      'Forged owner',
      current_setting('test.slot7')::timestamptz
    )$$,
  '42501'::char(5),
  null::text,
  'student A cannot create a booking for another student'
);

select throws_ok(
  $$delete from public.consultations where id = 'bbbbbbbb-0000-4000-8000-000000000002'::uuid$$,
  '42501'::char(5),
  null::text,
  'student A cannot delete a consultation'
);

select throws_ok(
  $$update public.profiles
      set role = 'admin'
    where id = 'aaaaaaaa-0000-4000-8000-000000000001'::uuid$$,
  '42501'::char(5),
  null::text,
  'student A cannot promote their own profile to admin'
);

select throws_ok(
  $$insert into public.profiles (id, role)
    values ('aaaaaaaa-0000-4000-8000-000000000001'::uuid, 'admin')$$,
  '42501'::char(5),
  null::text,
  'student A cannot insert a profile row'
);

select results_eq(
  $$insert into public.consultations (student_id, first_name, last_name, reason, scheduled_at)
    values (
      'aaaaaaaa-0000-4000-8000-000000000001'::uuid,
      'Mia',
      'Chen',
      'New booking fixture',
      current_setting('test.slot5')::timestamptz
    )
    returning status::text$$,
  array['scheduled'],
  'student A can book for themselves and the status defaults to scheduled'
);

select results_eq(
  $$update public.consultations
      set status = 'completed'
    where id = 'bbbbbbbb-0000-4000-8000-000000000001'::uuid
    returning status::text$$,
  array['completed'],
  'student A can mark their own consultation complete'
);

select results_eq(
  $$update public.consultations
      set status = 'scheduled',
          scheduled_at = current_setting('test.slot6')::timestamptz
    where id = 'bbbbbbbb-0000-4000-8000-000000000001'::uuid
    returning status::text$$,
  array['scheduled'],
  'student A can mark their own consultation incomplete and reschedule it'
);

select results_eq(
  $$update public.consultations
      set status = 'cancelled'
    where id = 'bbbbbbbb-0000-4000-8000-000000000001'::uuid
    returning status::text$$,
  array['cancelled'],
  'student A can cancel their own consultation'
);

select is_empty(
  $$update public.consultations
      set status = 'scheduled'
    where id = 'bbbbbbbb-0000-4000-8000-000000000001'::uuid
    returning 1$$,
  'a cancelled consultation cannot be reopened'
);

select is_empty(
  $$update public.consultations
      set scheduled_at = current_setting('test.slot7')::timestamptz
    where id = 'bbbbbbbb-0000-4000-8000-000000000001'::uuid
    returning 1$$,
  'a cancelled consultation cannot be rescheduled'
);

with inserted as (
  insert into public.consultations (student_id, first_name, last_name, reason, scheduled_at)
  values (
    'aaaaaaaa-0000-4000-8000-000000000001'::uuid,
    'Student',
    'A',
    'Idempotency fixture',
    current_setting('test.slot7')::timestamptz
  )
  returning id
)
select is(
  public.remember_booking_idempotency_key('test-idem-key-1', id),
  true,
  'student A can remember an idempotency key for their own booking'
)
from inserted;

select is(
  (select count(*)::int from public.get_idempotent_booking('test-idem-key-1')),
  1,
  'get_idempotent_booking() replays the stored booking for the caller'
);

select results_eq(
  $$update public.consultations
      set status = 'scheduled'
    where id = 'bbbbbbbb-0000-4000-8000-000000000002'::uuid
    returning status::text$$,
  array['scheduled'],
  'a status-only toggle on a past-dated consultation is allowed'
);

select is(
  (
    select status::text
    from public.consultations
    where id = 'bbbbbbbb-0000-4000-8000-000000000002'::uuid
  ),
  'scheduled',
  'the past-dated consultation was reopened by the status-only toggle'
);

update public.consultations
set status = 'completed'
where id = 'bbbbbbbb-0000-4000-8000-000000000002'::uuid;

-- ---------------------------------------------------------------------------
-- Student B
-- ---------------------------------------------------------------------------

set local request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000002';

select results_eq(
  'select count(*)::bigint from public.consultations',
  array[2::bigint],
  'student B sees only their own two consultations, including after A wrote data'
);

select is_empty(
  $$update public.consultations
      set status = 'completed'
    where id = 'bbbbbbbb-0000-4000-8000-000000000002'::uuid
    returning 1$$,
  'student B cannot update student A consultation'
);

select is(
  (select format('%s,%s,%s,%s', total, scheduled, completed, cancelled)
     from public.consultation_status_counts()),
  '2,1,0,1',
  'consultation_status_counts() for student B excludes student A rows'
);

select is(
  public.remember_booking_idempotency_key(
    'stolen-key',
    'bbbbbbbb-0000-4000-8000-000000000001'::uuid
  ),
  false,
  'student B cannot store an idempotency key for another student booking'
);

select is_empty(
  $$select 1 from public.get_idempotent_booking('test-idem-key-1')$$,
  'student B cannot replay student A idempotency key'
);

select results_eq(
  $$select id from public.list_student_consultations(20, 0)$$,
  array[
    'bbbbbbbb-0000-4000-8000-000000000003'::uuid,
    'bbbbbbbb-0000-4000-8000-000000000004'::uuid
  ],
  'list_student_consultations() for student B returns only their own rows in dashboard order'
);

-- Rate limiting: per-user hourly fixed windows, tracked independently by action.
select is(
  (select public.consume_rate_limit('consultation_update')),
  true,
  'the first update attempt within the hourly window is allowed'
);

select is(
  (
    select count(*)::int
    from (
      select public.consume_rate_limit('consultation_create') as allowed
      from generate_series(1, 35)
    ) as attempts
    where allowed
  ),
  30,
  'the create quota allows 30 attempts per hourly window and blocks the rest'
);

select is(
  (select public.consume_rate_limit('unknown_action')),
  false,
  'unknown rate-limit actions are rejected'
);

select is(
  (select public.consume_rate_limit('consultation_update')),
  true,
  'the update quota is tracked independently from the create quota'
);

-- ---------------------------------------------------------------------------
-- Admin
-- ---------------------------------------------------------------------------

set local request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000003';

select is(
  (select public.is_admin()),
  true,
  'is_admin() is true for an admin'
);

select results_eq(
  $$select count(*)::bigint
    from public.consultations
    where id in (
      'bbbbbbbb-0000-4000-8000-000000000001',
      'bbbbbbbb-0000-4000-8000-000000000002',
      'bbbbbbbb-0000-4000-8000-000000000003',
      'bbbbbbbb-0000-4000-8000-000000000004'
    )$$,
  array[4::bigint],
  'admin sees every consultation across both students'
);

select is(
  (select format('%s,%s,%s,%s', total, scheduled, completed, cancelled)
     from public.consultation_status_counts()),
  (
    select format(
      '%s,%s,%s,%s',
      count(*),
      count(*) filter (where status = 'scheduled'),
      count(*) filter (where status = 'completed'),
      count(*) filter (where status = 'cancelled')
    )
    from public.consultations
  ),
  'consultation_status_counts() for an admin matches every visible consultation across all students'
);

select is_empty(
  $$select 1 from public.list_student_consultations(20, 0)$$,
  'list_student_consultations() is scoped to auth.uid() even for an admin'
);

select is(
  (select format('%s,%s,%s,%s', total, scheduled, completed, cancelled)
     from public.student_consultation_status_counts()),
  '0,0,0,0',
  'student_consultation_status_counts() for an admin counts only the admin own rows, never system-wide totals'
);

select results_eq(
  'select id from public.profiles',
  array['aaaaaaaa-0000-4000-8000-000000000003'::uuid],
  'admin reads only their own profile row (no blanket profile policy)'
);

select is_empty(
  $$update public.consultations
      set status = 'cancelled'
    where id = 'bbbbbbbb-0000-4000-8000-000000000003'::uuid
    returning 1$$,
  'admin cannot update another student consultation'
);

select throws_ok(
  $$delete from public.consultations where id = 'bbbbbbbb-0000-4000-8000-000000000003'::uuid$$,
  '42501'::char(5),
  null::text,
  'admin cannot delete a consultation'
);

select throws_ok(
  $$insert into public.consultations (student_id, first_name, last_name, reason, scheduled_at)
    values (
      'aaaaaaaa-0000-4000-8000-000000000001'::uuid,
      'Admin',
      'User',
      'Forged booking',
      current_setting('test.slot4')::timestamptz
    )$$,
  '42501'::char(5),
  null::text,
  'admin cannot create a booking for a student'
);

-- ---------------------------------------------------------------------------
-- Anonymous role
-- ---------------------------------------------------------------------------

reset role;
set local role anon;
set local request.jwt.claim.sub = '';

select throws_ok(
  'select count(*) from public.consultations',
  '42501'::char(5),
  null::text,
  'anon cannot read consultations'
);

select throws_ok(
  'select id from public.profiles',
  '42501'::char(5),
  null::text,
  'anon cannot read profiles'
);

select throws_ok(
  'select public.is_admin()',
  '42501'::char(5),
  null::text,
  'anon cannot execute is_admin()'
);

select throws_ok(
  'select count(*) from public.rate_limit_windows',
  '42501'::char(5),
  null::text,
  'anon cannot read the rate-limit table'
);

select throws_ok(
  'select * from public.consultation_status_counts()',
  '42501'::char(5),
  null::text,
  'anon cannot execute consultation_status_counts()'
);

select throws_ok(
  'select * from public.student_consultation_status_counts()',
  '42501'::char(5),
  null::text,
  'anon cannot execute student_consultation_status_counts()'
);

select throws_ok(
  'select * from public.list_student_consultations(20, 0)',
  '42501'::char(5),
  null::text,
  'anon cannot execute list_student_consultations()'
);

select throws_ok(
  'select * from public.scheduling_settings',
  '42501'::char(5),
  null::text,
  'anon cannot read scheduling_settings'
);

select throws_ok(
  'select * from public.booking_idempotency_keys',
  '42501'::char(5),
  null::text,
  'anon cannot read booking_idempotency_keys'
);

select throws_ok(
  'select * from public.get_scheduling_settings()',
  '42501'::char(5),
  null::text,
  'anon cannot execute get_scheduling_settings()'
);

-- ---------------------------------------------------------------------------
-- Postconditions checked as the database owner
-- ---------------------------------------------------------------------------

reset role;

select is(
  (
    select status::text
    from public.consultations
    where id = 'bbbbbbbb-0000-4000-8000-000000000003'::uuid
  ),
  'scheduled',
  'student B booking is unchanged after the blocked admin update'
);

select * from finish();

rollback;
