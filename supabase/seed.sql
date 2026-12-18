-- LOCAL DEVELOPMENT SEED ONLY.
-- Never run this file against a production or shared hosted database.
--
-- Demo accounts (all use the same local-only password):
--   Student 1 : mia.chen@example.com      / contour-demo-123
--   Student 2 : leo.williams@example.com  / contour-demo-123
--   Admin     : admin@contour.example     / contour-demo-123
--
-- These rows are written straight into Supabase Auth's local schema so they are
-- immediately confirmed and can sign in with email + password. Hosted projects
-- should create users through the dashboard/Auth API instead, then promote an
-- admin with:
--   update public.profiles set role = 'admin' where id = '<auth-user-uuid>';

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

-- The auth.users trigger creates every profile as a student. Promotion happens
-- only here, in trusted SQL, never through application code or user metadata.
update public.profiles
set role = 'admin'
where id = '33333333-3333-4333-8333-333333333333';

-- Sample consultations. Dates are relative to now() so the local demo always
-- has a useful spread of upcoming and past bookings. The app rejects new
-- bookings in the past; these rows are direct seed inserts.
insert into public.consultations (
  student_id,
  first_name,
  last_name,
  reason,
  scheduled_at,
  status,
  created_at,
  updated_at
)
values
  -- Mia Chen: two active consultations and one completed consultation.
  (
    '11111111-1111-4111-8111-111111111111',
    'Mia',
    'Chen',
    'Maths Methods 1/2 — help with calculus and SAC preparation.',
    date_trunc('hour', now()) + interval '2 days' + interval '16 hours 30 minutes',
    'scheduled',
    now() - interval '3 days',
    now() - interval '3 days'
  ),
  (
    '11111111-1111-4111-8111-111111111111',
    'Mia',
    'Chen',
    'Chemistry 1/2 — balancing redox equations and writing practical reports.',
    date_trunc('hour', now()) + interval '6 days' + interval '10 hours',
    'scheduled',
    now() - interval '1 day',
    now() - interval '1 day'
  ),
  (
    '11111111-1111-4111-8111-111111111111',
    'Mia',
    'Chen',
    'English Language — reviewing my argument analysis essay.',
    date_trunc('hour', now()) - interval '5 days' + interval '17 hours',
    'completed',
    now() - interval '12 days',
    now() - interval '5 days'
  ),

  -- Leo Williams: one active, one cancelled and one completed consultation.
  (
    '22222222-2222-4222-8222-222222222222',
    'Leo',
    'Williams',
    'UCAT preparation — decision-making timing strategies.',
    date_trunc('hour', now()) + interval '1 day' + interval '15 hours',
    'scheduled',
    now() - interval '2 days',
    now() - interval '2 days'
  ),
  (
    '22222222-2222-4222-8222-222222222222',
    'Leo',
    'Williams',
    'Specialist Maths 3/4 — complex numbers questions from the textbook.',
    date_trunc('hour', now()) + interval '4 days' + interval '11 hours',
    'cancelled',
    now() - interval '7 days',
    now() - interval '1 day'
  ),
  (
    '22222222-2222-4222-8222-222222222222',
    'Leo',
    'Williams',
    'Physics 3/4 — reviewing my practice exam and data analysis section.',
    date_trunc('hour', now()) - interval '8 days' + interval '16 hours',
    'completed',
    now() - interval '15 days',
    now() - interval '8 days'
  );
