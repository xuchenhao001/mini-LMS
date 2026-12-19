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
