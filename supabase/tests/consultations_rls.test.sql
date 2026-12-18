-- pgTAP tests for the role model, triggers, column privileges and RLS policies.
-- Run with `pnpm db:test` against the local Supabase stack.
--
-- Everything runs in one transaction and is rolled back at the end, so fixture
-- users and consultations never persist. Fixture IDs are chosen far away from
-- the local seed IDs so the suite also passes on a seeded database.

begin;

create extension if not exists pgtap with schema extensions;

select plan(70);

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
    now() + interval '2 days',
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
    now() + interval '3 days',
    'scheduled'
  ),
  (
    'bbbbbbbb-0000-4000-8000-000000000004',
    'aaaaaaaa-0000-4000-8000-000000000002',
    'Student',
    'B',
    'Student B cancelled fixture',
    now() + interval '4 days',
    'cancelled'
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
  not has_function_privilege('authenticated', 'public.enforce_future_consultation()', 'execute'),
  'authenticated cannot execute the future-time trigger function directly'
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
      now() + interval '1 day'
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
      now() + interval '3 days'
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
          scheduled_at = now() + interval '5 days'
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
      set scheduled_at = now() + interval '9 days'
    where id = 'bbbbbbbb-0000-4000-8000-000000000001'::uuid
    returning 1$$,
  'a cancelled consultation cannot be rescheduled'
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
      now() + interval '1 day'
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
