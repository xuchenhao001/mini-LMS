-- LOCAL DEVELOPMENT SEED ONLY.
-- Never run this file against a production or shared hosted database.
--
-- Demo accounts (all use the same local-only password):
--   Student 1   : mia.chen@example.com          / contour-demo-123
--   Student 2   : leo.williams@example.com      / contour-demo-123
--   Tutor 1     : priya.nair@contour.example    / contour-demo-123
--   Tutor 2     : sam.taylor@contour.example    / contour-demo-123
--   Coordinator : coordinator@contour.example   / contour-demo-123
--   Admin       : admin@contour.example         / contour-demo-123
--
-- Signup always creates a Student role. Staff roles are granted only through
-- trusted SQL or the admin People & roles screen (role.manage RPCs).

create or replace function pg_temp.seed_auth_user(
  p_id uuid,
  p_email text,
  p_password text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into auth.users (
    instance_id,
    id,
    aud,
    role,
    email,
    encrypted_password,
    email_confirmed_at,
    recovery_sent_at,
    last_sign_in_at,
    raw_app_meta_data,
    raw_user_meta_data,
    created_at,
    updated_at,
    confirmation_token,
    email_change,
    email_change_token_new,
    recovery_token
  )
  values (
    '00000000-0000-0000-0000-000000000000',
    p_id,
    'authenticated',
    'authenticated',
    p_email,
    extensions.crypt(p_password, extensions.gen_salt('bf')),
    now(),
    now(),
    now(),
    jsonb_build_object('provider', 'email', 'providers', array['email']),
    '{}'::jsonb,
    now(),
    now(),
    '',
    '',
    '',
    ''
  );

  insert into auth.identities (
    id,
    user_id,
    identity_data,
    provider,
    provider_id,
    last_sign_in_at,
    created_at,
    updated_at
  )
  values (
    p_id,
    p_id,
    jsonb_build_object(
      'sub', p_id::text,
      'email', p_email,
      'email_verified', true,
      'phone_verified', false
    ),
    'email',
    p_id::text,
    now(),
    now(),
    now()
  );
end;
$$;

select pg_temp.seed_auth_user(
  '11111111-1111-4111-8111-111111111111',
  'mia.chen@example.com',
  'contour-demo-123'
);

select pg_temp.seed_auth_user(
  '22222222-2222-4222-8222-222222222222',
  'leo.williams@example.com',
  'contour-demo-123'
);

select pg_temp.seed_auth_user(
  '33333333-3333-4333-8333-333333333333',
  'admin@contour.example',
  'contour-demo-123'
);

select pg_temp.seed_auth_user(
  '44444444-4444-4444-8444-444444444444',
  'coordinator@contour.example',
  'contour-demo-123'
);

select pg_temp.seed_auth_user(
  '55555555-5555-4555-8555-555555555555',
  'priya.nair@contour.example',
  'contour-demo-123'
);

select pg_temp.seed_auth_user(
  '66666666-6666-4666-8666-666666666666',
  'sam.taylor@contour.example',
  'contour-demo-123'
);

-- The auth trigger has created a profile and the Student role for every user.
update public.profiles
set display_name = case id
  when '11111111-1111-4111-8111-111111111111' then 'Mia Chen'
  when '22222222-2222-4222-8222-222222222222' then 'Leo Williams'
  when '33333333-3333-4333-8333-333333333333' then 'Alex Morgan'
  when '44444444-4444-4444-8444-444444444444' then 'Jordan Lee'
  when '55555555-5555-4555-8555-555555555555' then 'Priya Nair'
  when '66666666-6666-4666-8666-666666666666' then 'Sam Taylor'
  else display_name
end;

-- Staff role bundles. Admin also keeps Student so the personal booking flow
-- remains usable for demonstration.
insert into public.user_roles (user_id, role_code) values
  ('33333333-3333-4333-8333-333333333333', 'admin'),
  ('44444444-4444-4444-8444-444444444444', 'coordinator'),
  ('55555555-5555-4555-8555-555555555555', 'tutor'),
  ('66666666-6666-4666-8666-666666666666', 'tutor')
on conflict (user_id, role_code) do nothing;

-- The signup trigger granted every account Student; keep that only for the
-- admin demo account (who also uses the personal booking flow). Tutors and the
-- coordinator are staff-only unless an admin grants Student explicitly.
delete from public.user_roles
where role_code = 'student'
  and user_id in (
    '44444444-4444-4444-8444-444444444444',
    '55555555-5555-4555-8555-555555555555',
    '66666666-6666-4666-8666-666666666666'
  );

insert into public.tutor_profiles (user_id, is_active) values
  ('55555555-5555-4555-8555-555555555555', true),
  ('66666666-6666-4666-8666-666666666666', true)
on conflict (user_id) do update set is_active = excluded.is_active;

-- Demo weekly availability (organisation timezone).
insert into public.tutor_availability_rules (
  tutor_id,
  weekday,
  start_local,
  end_local
)
select tutor_id, weekday, time '08:00', time '20:00'
from (
  values
    ('55555555-5555-4555-8555-555555555555'::uuid),
    ('66666666-6666-4666-8666-666666666666'::uuid)
) as tutors(tutor_id)
cross join generate_series(1, 7) as weekday;

-- Sample consultations assigned to tutors. Dates are relative to now() so the
-- local demo always has a useful spread of upcoming and past bookings.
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
values
  -- Mia Chen: two active consultations and one completed consultation.
  -- Times are built from local organisation midnight so demo rows always land
  -- inside opening hours and tutor availability regardless of UTC clock time.
  (
    '11111111-1111-4111-8111-111111111111',
    'Mia',
    'Chen',
    'Maths Methods 1/2 — help with calculus and SAC preparation.',
    (date_trunc('day', now() at time zone 'Australia/Melbourne') + interval '2 days' + interval '16 hours 30 minutes') at time zone 'Australia/Melbourne',
    'scheduled',
    now() - interval '3 days',
    now() - interval '3 days',
    '55555555-5555-4555-8555-555555555555'
  ),
  (
    '11111111-1111-4111-8111-111111111111',
    'Mia',
    'Chen',
    'Chemistry 1/2 — balancing redox equations and writing practical reports.',
    (date_trunc('day', now() at time zone 'Australia/Melbourne') + interval '6 days' + interval '10 hours') at time zone 'Australia/Melbourne',
    'scheduled',
    now() - interval '1 day',
    now() - interval '1 day',
    '55555555-5555-4555-8555-555555555555'
  ),
  (
    '11111111-1111-4111-8111-111111111111',
    'Mia',
    'Chen',
    'English Language — reviewing my argument analysis essay.',
    (date_trunc('day', now() at time zone 'Australia/Melbourne') - interval '5 days' + interval '17 hours') at time zone 'Australia/Melbourne',
    'completed',
    now() - interval '12 days',
    now() - interval '5 days',
    '55555555-5555-4555-8555-555555555555'
  ),

  -- Leo Williams: one active, one cancelled and one completed consultation.
  (
    '22222222-2222-4222-8222-222222222222',
    'Leo',
    'Williams',
    'UCAT preparation — decision-making timing strategies.',
    (date_trunc('day', now() at time zone 'Australia/Melbourne') + interval '1 day' + interval '15 hours') at time zone 'Australia/Melbourne',
    'scheduled',
    now() - interval '2 days',
    now() - interval '2 days',
    '66666666-6666-4666-8666-666666666666'
  ),
  (
    '22222222-2222-4222-8222-222222222222',
    'Leo',
    'Williams',
    'Specialist Maths 3/4 — complex numbers questions from the textbook.',
    (date_trunc('day', now() at time zone 'Australia/Melbourne') + interval '4 days' + interval '11 hours') at time zone 'Australia/Melbourne',
    'cancelled',
    now() - interval '7 days',
    now() - interval '1 day',
    '66666666-6666-4666-8666-666666666666'
  ),
  (
    '22222222-2222-4222-8222-222222222222',
    'Leo',
    'Williams',
    'Physics 3/4 — reviewing my practice exam and data analysis section.',
    (date_trunc('day', now() at time zone 'Australia/Melbourne') - interval '8 days' + interval '16 hours') at time zone 'Australia/Melbourne',
    'completed',
    now() - interval '15 days',
    now() - interval '8 days',
    '66666666-6666-4666-8666-666666666666'
  );

-- Demo feedback history: nine additional completed consultations so both tutors
-- clear the five-response privacy threshold and the admin overview has data.
insert into public.consultations (
  id,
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
values
  (
    'f0000001-0000-4000-8000-000000000001',
    '11111111-1111-4111-8111-111111111111',
    'Mia',
    'Chen',
    'Maths Methods 3/4 — differentiation practice and chain rule questions.',
    (date_trunc('day', now() at time zone 'Australia/Melbourne') - interval '16 days' + interval '16 hours') at time zone 'Australia/Melbourne',
    'completed',
    now() - interval '20 days',
    now() - interval '16 days',
    '55555555-5555-4555-8555-555555555555'
  ),
  (
    'f0000002-0000-4000-8000-000000000002',
    '11111111-1111-4111-8111-111111111111',
    'Mia',
    'Chen',
    'Chemistry 3/4 — stoichiometry and limiting reagents.',
    (date_trunc('day', now() at time zone 'Australia/Melbourne') - interval '27 days' + interval '17 hours') at time zone 'Australia/Melbourne',
    'completed',
    now() - interval '30 days',
    now() - interval '27 days',
    '55555555-5555-4555-8555-555555555555'
  ),
  (
    'f0000003-0000-4000-8000-000000000003',
    '11111111-1111-4111-8111-111111111111',
    'Mia',
    'Chen',
    'English Language — improving analytical vocabulary in essays.',
    (date_trunc('day', now() at time zone 'Australia/Melbourne') - interval '41 days' + interval '16 hours') at time zone 'Australia/Melbourne',
    'completed',
    now() - interval '44 days',
    now() - interval '41 days',
    '55555555-5555-4555-8555-555555555555'
  ),
  (
    'f0000004-0000-4000-8000-000000000004',
    '11111111-1111-4111-8111-111111111111',
    'Mia',
    'Chen',
    'Specialist Maths 3/4 — vectors and kinematics exam questions.',
    (date_trunc('day', now() at time zone 'Australia/Melbourne') - interval '56 days' + interval '18 hours') at time zone 'Australia/Melbourne',
    'completed',
    now() - interval '59 days',
    now() - interval '56 days',
    '55555555-5555-4555-8555-555555555555'
  ),
  (
    'f0000005-0000-4000-8000-000000000005',
    '11111111-1111-4111-8111-111111111111',
    'Mia',
    'Chen',
    'Maths Methods 3/4 — integration by recognition.',
    (date_trunc('day', now() at time zone 'Australia/Melbourne') - interval '2 days' + interval '17 hours') at time zone 'Australia/Melbourne',
    'completed',
    now() - interval '4 days',
    now() - interval '2 days',
    '55555555-5555-4555-8555-555555555555'
  ),
  (
    'f0000006-0000-4000-8000-000000000006',
    '22222222-2222-4222-8222-222222222222',
    'Leo',
    'Williams',
    'UCAT — verbal reasoning inference questions.',
    (date_trunc('day', now() at time zone 'Australia/Melbourne') - interval '20 days' + interval '15 hours') at time zone 'Australia/Melbourne',
    'completed',
    now() - interval '23 days',
    now() - interval '20 days',
    '66666666-6666-4666-8666-666666666666'
  ),
  (
    'f0000007-0000-4000-8000-000000000007',
    '22222222-2222-4222-8222-222222222222',
    'Leo',
    'Williams',
    'Specialist Maths 3/4 — differential equations practice.',
    (date_trunc('day', now() at time zone 'Australia/Melbourne') - interval '33 days' + interval '16 hours') at time zone 'Australia/Melbourne',
    'completed',
    now() - interval '36 days',
    now() - interval '33 days',
    '66666666-6666-4666-8666-666666666666'
  ),
  (
    'f0000008-0000-4000-8000-000000000008',
    '22222222-2222-4222-8222-222222222222',
    'Leo',
    'Williams',
    'Physics 3/4 — electric circuits and problem-solving pace.',
    (date_trunc('day', now() at time zone 'Australia/Melbourne') - interval '48 days' + interval '17 hours') at time zone 'Australia/Melbourne',
    'completed',
    now() - interval '51 days',
    now() - interval '48 days',
    '66666666-6666-4666-8666-666666666666'
  ),
  (
    'f0000009-0000-4000-8000-000000000009',
    '22222222-2222-4222-8222-222222222222',
    'Leo',
    'Williams',
    'UCAT — abstract reasoning pattern strategies.',
    (date_trunc('day', now() at time zone 'Australia/Melbourne') - interval '64 days' + interval '15 hours') at time zone 'Australia/Melbourne',
    'completed',
    now() - interval '67 days',
    now() - interval '64 days',
    '66666666-6666-4666-8666-666666666666'
  );

insert into public.consultation_feedback (
  id,
  consultation_id,
  student_id,
  tutor_id,
  outcome,
  reason_codes,
  comment,
  follow_up_requested,
  created_at,
  updated_at
)
values
  (
    'e1000001-0000-4000-8000-000000000001',
    'f0000001-0000-4000-8000-000000000001',
    '11111111-1111-4111-8111-111111111111',
    '55555555-5555-4555-8555-555555555555',
    'solved',
    array['clear_explanation', 'practical_steps'],
    'The worked examples made the method click, and I knew what to practise next.',
    false,
    now() - interval '15 days',
    now() - interval '15 days'
  ),
  (
    'e1000002-0000-4000-8000-000000000002',
    'f0000002-0000-4000-8000-000000000002',
    '11111111-1111-4111-8111-111111111111',
    '55555555-5555-4555-8555-555555555555',
    'solved',
    array['answered_questions'],
    null,
    false,
    now() - interval '26 days',
    now() - interval '26 days'
  ),
  (
    'e1000003-0000-4000-8000-000000000003',
    'f0000003-0000-4000-8000-000000000003',
    '11111111-1111-4111-8111-111111111111',
    '55555555-5555-4555-8555-555555555555',
    'solved',
    array['felt_heard', 'practical_steps'],
    'I felt heard and left with three concrete phrases to use in my next essay.',
    false,
    now() - interval '40 days',
    now() - interval '40 days'
  ),
  (
    'e1000004-0000-4000-8000-000000000004',
    'f0000004-0000-4000-8000-000000000004',
    '11111111-1111-4111-8111-111111111111',
    '55555555-5555-4555-8555-555555555555',
    'partly',
    array['next_steps_unclear'],
    'I understood the first part but was not sure what to try next.',
    true,
    now() - interval '55 days',
    now() - interval '55 days'
  ),
  (
    'e1000005-0000-4000-8000-000000000005',
    'f0000005-0000-4000-8000-000000000005',
    '11111111-1111-4111-8111-111111111111',
    '55555555-5555-4555-8555-555555555555',
    'not_solved',
    array['ran_out_of_time'],
    'We ran out of time before finishing the last topic.',
    true,
    now() - interval '1 day',
    now() - interval '1 day'
  ),
  (
    'e1000006-0000-4000-8000-000000000006',
    'f0000006-0000-4000-8000-000000000006',
    '22222222-2222-4222-8222-222222222222',
    '66666666-6666-4666-8666-666666666666',
    'solved',
    array['clear_explanation'],
    'Clear walkthrough of how to eliminate wrong answer options.',
    false,
    now() - interval '19 days',
    now() - interval '19 days'
  ),
  (
    'e1000007-0000-4000-8000-000000000007',
    'f0000007-0000-4000-8000-000000000007',
    '22222222-2222-4222-8222-222222222222',
    '66666666-6666-4666-8666-666666666666',
    'solved',
    array['practical_steps'],
    null,
    false,
    now() - interval '32 days',
    now() - interval '32 days'
  ),
  (
    'e1000008-0000-4000-8000-000000000008',
    'f0000008-0000-4000-8000-000000000008',
    '22222222-2222-4222-8222-222222222222',
    '66666666-6666-4666-8666-666666666666',
    'partly',
    array['still_stuck'],
    'I can do the first few steps but still get stuck when there are two loops.',
    false,
    now() - interval '47 days',
    now() - interval '47 days'
  ),
  (
    'e1000009-0000-4000-8000-000000000009',
    'f0000009-0000-4000-8000-000000000009',
    '22222222-2222-4222-8222-222222222222',
    '66666666-6666-4666-8666-666666666666',
    'not_solved',
    array['explanation_didnt_click'],
    'I need another example before the pattern strategy makes sense.',
    false,
    now() - interval '63 days',
    now() - interval '63 days'
  );

-- Mark the demo feedback invitations as already answered.
update public.consultation_feedback_invites as i
set submitted_at = f.created_at
from public.consultation_feedback as f
where f.consultation_id = i.consultation_id;

-- Give Leo's existing completed Physics consultation a fifth Sam response.
insert into public.consultation_feedback (
  consultation_id,
  student_id,
  tutor_id,
  outcome,
  reason_codes,
  comment,
  follow_up_requested,
  created_at,
  updated_at
)
select
  c.id,
  c.student_id,
  c.assigned_tutor_id,
  'solved',
  array['answered_questions'],
  'The practice exam review helped me spot my weak topics.',
  false,
  now() - interval '7 days',
  now() - interval '7 days'
from public.consultations as c
where c.student_id = '22222222-2222-4222-8222-222222222222'
  and c.assigned_tutor_id = '66666666-6666-4666-8666-666666666666'
  and c.status = 'completed'
  and c.reason like 'Physics 3/4%'
  and c.reason like '%practice exam%';

update public.consultation_feedback_invites as i
set submitted_at = now() - interval '7 days'
from public.consultations as c
where c.id = i.consultation_id
  and c.student_id = '22222222-2222-4222-8222-222222222222'
  and c.assigned_tutor_id = '66666666-6666-4666-8666-666666666666'
  and c.status = 'completed'
  and c.reason like 'Physics 3/4%'
  and c.reason like '%practice exam%';

-- Remove demo invite notifications for responses that are already submitted,
-- leaving only the genuinely pending Mia prompt in her inbox.
delete from public.notification_outbox
where notification_id in (
  select n.id
  from public.notifications as n
  where n.kind = 'consultation.feedback_invite'
    and (
      n.consultation_id in (
        select f.consultation_id
        from public.consultation_feedback as f
        where f.id::text like 'e100000%'
           or f.comment = 'The practice exam review helped me spot my weak topics.'
      )
    )
);

delete from public.notifications as n
where n.kind = 'consultation.feedback_invite'
  and (
    n.consultation_id in (
      select f.consultation_id
      from public.consultation_feedback as f
      where f.id::text like 'e100000%'
         or f.comment = 'The practice exam review helped me spot my weak topics.'
    )
  );

-- One resolved follow-up and one open follow-up for the demo queue.
insert into public.feedback_follow_ups (
  feedback_id,
  status,
  assignee_id,
  resolution_code,
  resolution_note,
  opened_at,
  first_contacted_at,
  closed_at,
  updated_at
)
values
  (
    'e1000004-0000-4000-8000-000000000004',
    'resolved',
    '44444444-4444-4444-8444-444444444444',
    'rebooked',
    'Rebooked a follow-up session to finish the topic.',
    now() - interval '55 days',
    now() - interval '55 days' + interval '3 hours',
    now() - interval '54 days',
    now() - interval '54 days'
  ),
  (
    'e1000005-0000-4000-8000-000000000005',
    'open',
    null,
    null,
    null,
    now() - interval '1 day',
    null,
    null,
    now() - interval '1 day'
  );

select public.notify_permission_holders(
  'feedback.triage',
  'feedback.follow_up_requested',
  'Student requested feedback follow-up',
  'A student asked for help after a consultation with Priya Nair. Open the feedback case to follow up.',
  'f0000005-0000-4000-8000-000000000005',
  null,
  '/admin/feedback/e1000005-0000-4000-8000-000000000005'
);
