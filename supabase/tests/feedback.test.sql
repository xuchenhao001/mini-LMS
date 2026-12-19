-- pgTAP tests for post-consultation feedback: RPC-only tables, student
-- ownership and windows, tutor aggregate suppression, admin analytics, triage
-- transitions, identity reveals, flags, voids and the reminder worker RPC.
--
-- Runs in one rolled-back transaction with fixture IDs far from the seed.

begin;

create extension if not exists pgtap with schema extensions;

select plan(75);

-- ---------------------------------------------------------------------------
-- Fixtures and RBAC wiring
-- ---------------------------------------------------------------------------

insert into auth.users (id, email, raw_user_meta_data, raw_app_meta_data)
values
  ('dddddddd-0000-4000-8000-000000000001', 'feedback-a@example.test', '{}'::jsonb, '{}'::jsonb),
  ('dddddddd-0000-4000-8000-000000000002', 'feedback-b@example.test', '{}'::jsonb, '{}'::jsonb),
  ('dddddddd-0000-4000-8000-000000000003', 'feedback-tutor1@example.test', '{}'::jsonb, '{}'::jsonb),
  ('dddddddd-0000-4000-8000-000000000004', 'feedback-tutor2@example.test', '{}'::jsonb, '{}'::jsonb),
  ('dddddddd-0000-4000-8000-000000000005', 'feedback-coord@example.test', '{}'::jsonb, '{}'::jsonb),
  ('dddddddd-0000-4000-8000-000000000006', 'feedback-admin@example.test', '{}'::jsonb, '{}'::jsonb);

update public.profiles
set display_name = case id
  when 'dddddddd-0000-4000-8000-000000000001' then 'Feedback Student A'
  when 'dddddddd-0000-4000-8000-000000000002' then 'Feedback Student B'
  when 'dddddddd-0000-4000-8000-000000000003' then 'Feedback Tutor One'
  when 'dddddddd-0000-4000-8000-000000000004' then 'Feedback Tutor Two'
  when 'dddddddd-0000-4000-8000-000000000005' then 'Feedback Coordinator'
  when 'dddddddd-0000-4000-8000-000000000006' then 'Feedback Admin'
end
where id::text like 'dddddddd-0000-4000-8000-00000000000%';

insert into public.user_roles (user_id, role_code) values
  ('dddddddd-0000-4000-8000-000000000003', 'tutor'),
  ('dddddddd-0000-4000-8000-000000000004', 'tutor'),
  ('dddddddd-0000-4000-8000-000000000005', 'coordinator'),
  ('dddddddd-0000-4000-8000-000000000006', 'admin')
on conflict do nothing;

-- Staff accounts are not students for this suite.
delete from public.user_roles
where role_code = 'student'
  and user_id in (
    'dddddddd-0000-4000-8000-000000000003',
    'dddddddd-0000-4000-8000-000000000004',
    'dddddddd-0000-4000-8000-000000000005',
    'dddddddd-0000-4000-8000-000000000006'
  );

insert into public.consultations (
  id, student_id, first_name, last_name, reason, scheduled_at, status,
  time_zone, duration_minutes, assigned_tutor_id
)
values
  ('eeeeeeee-0000-4000-8000-000000000001', 'dddddddd-0000-4000-8000-000000000001', 'Feedback', 'Student A', 'Maths Methods — integration practice.', now() - interval '2 days', 'completed', 'Australia/Melbourne', 60, 'dddddddd-0000-4000-8000-000000000003'),
  ('eeeeeeee-0000-4000-8000-000000000002', 'dddddddd-0000-4000-8000-000000000001', 'Feedback', 'Student A', 'Chemistry — redox balancing.', now() - interval '3 days', 'completed', 'Australia/Melbourne', 60, 'dddddddd-0000-4000-8000-000000000003'),
  ('eeeeeeee-0000-4000-8000-000000000003', 'dddddddd-0000-4000-8000-000000000001', 'Feedback', 'Student A', 'Expired window consultation.', now() - interval '20 days', 'completed', 'Australia/Melbourne', 60, 'dddddddd-0000-4000-8000-000000000003'),
  ('eeeeeeee-0000-4000-8000-000000000004', 'dddddddd-0000-4000-8000-000000000001', 'Feedback', 'Student A', 'Too early consultation.', now() + interval '1 day', 'completed', 'Australia/Melbourne', 60, 'dddddddd-0000-4000-8000-000000000003'),
  ('eeeeeeee-0000-4000-8000-000000000005', 'dddddddd-0000-4000-8000-000000000001', 'Feedback', 'Student A', 'Still scheduled consultation.', now() + interval '2 days', 'scheduled', 'Australia/Melbourne', 60, 'dddddddd-0000-4000-8000-000000000003'),
  ('eeeeeeee-0000-4000-8000-000000000006', 'dddddddd-0000-4000-8000-000000000002', 'Feedback', 'Student B', 'Physics — circuits.', now() - interval '2 days', 'completed', 'Australia/Melbourne', 60, 'dddddddd-0000-4000-8000-000000000003'),
  ('eeeeeeee-0000-4000-8000-000000000007', 'dddddddd-0000-4000-8000-000000000001', 'Feedback', 'Student A', 'English — essay structure.', now() - interval '2 days', 'completed', 'Australia/Melbourne', 60, 'dddddddd-0000-4000-8000-000000000003'),
  ('eeeeeeee-0000-4000-8000-000000000008', 'dddddddd-0000-4000-8000-000000000001', 'Feedback', 'Student A', 'Methods — differentiation.', now() - interval '2 days', 'completed', 'Australia/Melbourne', 60, 'dddddddd-0000-4000-8000-000000000003'),
  ('eeeeeeee-0000-4000-8000-000000000009', 'dddddddd-0000-4000-8000-000000000001', 'Feedback', 'Student A', 'Methods — probability.', now() - interval '2 days', 'completed', 'Australia/Melbourne', 60, 'dddddddd-0000-4000-8000-000000000003'),
  ('eeeeeeee-0000-4000-8000-000000000010', 'dddddddd-0000-4000-8000-000000000001', 'Feedback', 'Student A', 'Methods — functions and graphs.', now() - interval '2 days', 'completed', 'Australia/Melbourne', 60, 'dddddddd-0000-4000-8000-000000000003'),
  ('eeeeeeee-0000-4000-8000-000000000020', 'dddddddd-0000-4000-8000-000000000002', 'Feedback', 'Student B', 'Tutor two consultation 1.', now() - interval '10 days', 'completed', 'Australia/Melbourne', 60, 'dddddddd-0000-4000-8000-000000000004'),
  ('eeeeeeee-0000-4000-8000-000000000021', 'dddddddd-0000-4000-8000-000000000002', 'Feedback', 'Student B', 'Tutor two consultation 2.', now() - interval '14 days', 'completed', 'Australia/Melbourne', 60, 'dddddddd-0000-4000-8000-000000000004'),
  ('eeeeeeee-0000-4000-8000-000000000022', 'dddddddd-0000-4000-8000-000000000002', 'Feedback', 'Student B', 'Tutor two consultation 3.', now() - interval '18 days', 'completed', 'Australia/Melbourne', 60, 'dddddddd-0000-4000-8000-000000000004'),
  ('eeeeeeee-0000-4000-8000-000000000023', 'dddddddd-0000-4000-8000-000000000002', 'Feedback', 'Student B', 'Tutor two consultation 4.', now() - interval '22 days', 'completed', 'Australia/Melbourne', 60, 'dddddddd-0000-4000-8000-000000000004'),
  ('eeeeeeee-0000-4000-8000-000000000024', 'dddddddd-0000-4000-8000-000000000002', 'Feedback', 'Student B', 'Tutor two consultation 5.', now() - interval '26 days', 'completed', 'Australia/Melbourne', 60, 'dddddddd-0000-4000-8000-000000000004'),
  ('eeeeeeee-0000-4000-8000-000000000025', 'dddddddd-0000-4000-8000-000000000002', 'Feedback', 'Student B', 'Tutor two consultation 6.', now() - interval '30 days', 'completed', 'Australia/Melbourne', 60, 'dddddddd-0000-4000-8000-000000000004'),
  ('eeeeeeee-0000-4000-8000-000000000026', 'dddddddd-0000-4000-8000-000000000002', 'Feedback', 'Student B', 'Tutor two consultation 7.', now() - interval '32 days', 'completed', 'Australia/Melbourne', 60, 'dddddddd-0000-4000-8000-000000000004');

-- Close c3's window and open c4's later so the window checks are deterministic.
update public.consultation_feedback_invites
set available_at = now() - interval '15 days',
    reminder_due_at = now() - interval '12 days',
    expires_at = now() - interval '1 day'
where consultation_id = 'eeeeeeee-0000-4000-8000-000000000003';

update public.consultation_feedback_invites
set available_at = now() + interval '1 day',
    reminder_due_at = now() + interval '4 days',
    expires_at = now() + interval '15 days'
where consultation_id = 'eeeeeeee-0000-4000-8000-000000000004';

-- ---------------------------------------------------------------------------
-- Schema, privileges and capability bundles
-- ---------------------------------------------------------------------------

select ok(
  not has_table_privilege('authenticated', 'public.consultation_feedback', 'SELECT')
  and not has_table_privilege('authenticated', 'public.consultation_feedback', 'INSERT')
  and not has_table_privilege('authenticated', 'public.consultation_feedback', 'UPDATE')
  and not has_table_privilege('authenticated', 'public.consultation_feedback', 'DELETE')
  and not has_table_privilege('authenticated', 'public.consultation_feedback_invites', 'SELECT')
  and not has_table_privilege('authenticated', 'public.feedback_follow_ups', 'SELECT')
  and not has_table_privilege('authenticated', 'public.feedback_follow_up_notes', 'SELECT'),
  'feedback tables are RPC-only: authenticated has no direct privileges'
);

select ok(
  has_function_privilege('authenticated', 'public.save_consultation_feedback(uuid, public.feedback_outcome, text[], text, boolean)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.get_my_feedback_state()', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.get_my_feedback_page(uuid)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.dismiss_my_feedback_invite(uuid)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.get_my_feedback_summary(integer)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.get_feedback_analytics(integer, uuid)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.list_feedback_responses(text, integer, integer, integer, uuid)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.get_feedback_case(uuid)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.update_feedback_follow_up(uuid, text, public.feedback_resolution_code, text)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.enqueue_feedback_reminders()', 'EXECUTE') = false,
  'authenticated can call the feedback API functions but not the reminder worker RPC'
);

select ok(
  has_function_privilege('service_role', 'public.enqueue_feedback_reminders()', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.notify_feedback_follow_up_requested(uuid, uuid, uuid)', 'EXECUTE'),
  'the reminder RPC is reserved for service_role and the follow-up notifier is internal'
);

select ok(
  exists (
    select 1 from public.role_permissions
    where role_code = 'tutor' and permission_code = 'feedback.read.tutor_summary'
  )
  and exists (
    select 1 from public.role_permissions
    where role_code = 'coordinator' and permission_code = 'feedback.triage'
  )
  and not exists (
    select 1 from public.role_permissions
    where role_code = 'coordinator' and permission_code = 'feedback.analytics.read'
  )
  and exists (
    select 1 from public.role_permissions
    where role_code = 'admin' and permission_code = 'feedback.triage'
  )
  and exists (
    select 1 from public.role_permissions
    where role_code = 'admin' and permission_code = 'feedback.analytics.read'
  ),
  'role bundles grant tutor summaries, coordinator triage and admin analytics'
);

-- ---------------------------------------------------------------------------
-- Student submission, editing and window rules
-- ---------------------------------------------------------------------------

set local role authenticated;
set local request.jwt.claim.sub = 'dddddddd-0000-4000-8000-000000000001';

select lives_ok(
  $$
    select public.save_consultation_feedback(
      'eeeeeeee-0000-4000-8000-000000000001',
      'not_solved',
      array['ran_out_of_time'],
      '  We did not finish the last topic.  ',
      true
    )
  $$,
  'a student can submit Not yet feedback with an opt-in follow-up on their completed consultation'
);

select is(
  (
    select public.get_my_feedback_page('eeeeeeee-0000-4000-8000-000000000001')
      -> 'feedback' ->> 'follow_up_status'
  ),
  'open',
  'opting in creates an open follow-up case and the student can see its status'
);

select is(
  (
    select public.get_my_feedback_page('eeeeeeee-0000-4000-8000-000000000001')
      -> 'feedback' ->> 'comment'
  ),
  'We did not finish the last topic.',
  'the saved comment is trimmed and returned to its owner'
);

select lives_ok(
  $$
    select public.save_consultation_feedback(
      'eeeeeeee-0000-4000-8000-000000000001',
      'partly',
      array['next_steps_unclear'],
      null,
      false
    )
  $$,
  'a student can edit their answer inside seven days and withdraw an untouched follow-up'
);

select is(
  (
    select public.get_my_feedback_page('eeeeeeee-0000-4000-8000-000000000001')
      -> 'feedback' ->> 'follow_up_status'
  ),
  'closed',
  'withdrawing the follow-up closes the still-open case'
);

select throws_ok(
  $$
    select public.save_consultation_feedback(
      'eeeeeeee-0000-4000-8000-000000000001',
      'solved',
      '{}'::text[],
      null,
      true
    )
  $$,
  '22023',
  'Follow-up is only available when the problem is not solved.',
  'a solved answer cannot request follow-up after the case has been closed'
);

select lives_ok(
  $$
    select public.save_consultation_feedback(
      'eeeeeeee-0000-4000-8000-000000000002',
      'solved',
      array['clear_explanation'],
      null,
      false
    )
  $$,
  'a student can submit a Yes answer without a comment or follow-up'
);

select is(
  (
    select public.get_my_feedback_page('eeeeeeee-0000-4000-8000-000000000002')
      -> 'feedback' ->> 'follow_up_status'
  ),
  null,
  'a Yes answer without follow-up has no follow-up case'
);

select throws_ok(
  $$
    select public.save_consultation_feedback(
      'eeeeeeee-0000-4000-8000-000000000007',
      'partly',
      array['clear_explanation'],
      null,
      false
    )
  $$,
  '22023',
  'Choose valid reasons for this answer.',
  'reasons must match the chosen answer'
);

select throws_ok(
  $$
    select public.save_consultation_feedback(
      'eeeeeeee-0000-4000-8000-000000000007',
      'solved',
      '{}'::text[],
      null,
      true
    )
  $$,
  '22023',
  'Follow-up is only available when the problem is not solved.',
  'a new submitted Yes answer cannot request follow-up'
);

select throws_ok(
  $$
    select public.save_consultation_feedback(
      'eeeeeeee-0000-4000-8000-000000000005',
      'solved',
      '{}'::text[],
      null,
      false
    )
  $$,
  'P0001',
  'Feedback is only available for completed consultations.',
  'scheduled consultations cannot receive feedback'
);

select throws_ok(
  $$
    select public.save_consultation_feedback(
      'eeeeeeee-0000-4000-8000-000000000003',
      'solved',
      '{}'::text[],
      null,
      false
    )
  $$,
  'P0001',
  'The feedback window for this consultation has closed.',
  'an expired feedback window is rejected'
);

select throws_ok(
  $$
    select public.save_consultation_feedback(
      'eeeeeeee-0000-4000-8000-000000000004',
      'solved',
      '{}'::text[],
      null,
      false
    )
  $$,
  'P0001',
  'Feedback opens after the consultation has finished.',
  'feedback before the consultation ends is rejected'
);

select lives_ok(
  $$
    select public.save_consultation_feedback(
      'eeeeeeee-0000-4000-8000-000000000007',
      'not_solved',
      array['ran_out_of_time'],
      'Ran out of time again.',
      true
    )
  $$,
  'a Not yet answer with opt-in follow-up opens a case for triage'
);

select throws_ok(
  $$
    select public.get_my_feedback_page('eeeeeeee-0000-4000-8000-000000000006')
  $$,
  'P0002',
  'Consultation not found.',
  'a student cannot read the feedback page for another student''s consultation'
);

select throws_ok(
  $$
    select public.save_consultation_feedback(
      'eeeeeeee-0000-4000-8000-000000000006',
      'solved',
      '{}'::text[],
      null,
      false
    )
  $$,
  'P0002',
  'Consultation not found.',
  'a student cannot submit feedback for another student''s consultation'
);

select throws_ok(
  $$ select public.get_feedback_case('e1000001-0000-4000-8000-000000000001') $$,
  '42501',
  'You do not have permission to review this feedback.',
  'students cannot open the triage case view'
);

select throws_ok(
  $$ select public.get_feedback_analytics(90, null) $$,
  '42501',
  'You do not have permission to view feedback analytics.',
  'students cannot read feedback analytics'
);

select throws_ok(
  $$ select public.get_my_feedback_summary(90) $$,
  '42501',
  'You do not have permission to view student feedback.',
  'students cannot read the tutor summary'
);

select is(
  public.dismiss_my_feedback_invite('eeeeeeee-0000-4000-8000-000000000008'),
  true,
  'a student can dismiss their own pending feedback prompt'
);

select is(
  public.dismiss_my_feedback_invite('eeeeeeee-0000-4000-8000-000000000008'),
  false,
  'dismissing a prompt twice is a harmless no-op'
);

-- Expire the edit window on c2 after its first save.
reset role;
update public.consultation_feedback
set created_at = now() - interval '8 days',
    updated_at = now() - interval '8 days'
where consultation_id = 'eeeeeeee-0000-4000-8000-000000000002';

set local role authenticated;
set local request.jwt.claim.sub = 'dddddddd-0000-4000-8000-000000000001';

select throws_ok(
  $$
    select public.save_consultation_feedback(
      'eeeeeeee-0000-4000-8000-000000000002',
      'partly',
      array['still_stuck'],
      null,
      false
    )
  $$,
  'P0001',
  'Feedback can only be edited for 7 days after it was submitted.',
  'editing is rejected after the seven-day edit window'
);

select ok(
  not exists (
    select 1
    from jsonb_array_elements(public.get_my_feedback_state() -> 'pending') as p
    where p ->> 'consultation_id' in (
      'eeeeeeee-0000-4000-8000-000000000001',
      'eeeeeeee-0000-4000-8000-000000000003',
      'eeeeeeee-0000-4000-8000-000000000004',
      'eeeeeeee-0000-4000-8000-000000000008'
    )
  )
  and (
    select count(*)::int
    from jsonb_array_elements(public.get_my_feedback_state() -> 'pending') as p
    where p ->> 'consultation_id' in (
      'eeeeeeee-0000-4000-8000-000000000009',
      'eeeeeeee-0000-4000-8000-000000000010'
    )
  ) = 2,
  'pending prompts exclude submitted, expired, future and dismissed invitations'
);

select lives_ok(
  $$
    select public.save_consultation_feedback(
      'eeeeeeee-0000-4000-8000-000000000009',
      'not_solved',
      array['ran_out_of_time'],
      null,
      true
    )
  $$,
  'a student can submit an opt-in follow-up on c9'
);

reset role;
update public.feedback_follow_ups as fu
set status = 'contacted',
    assignee_id = 'dddddddd-0000-4000-8000-000000000005',
    first_contacted_at = now()
from public.consultation_feedback as cf
where cf.id = fu.feedback_id
  and cf.consultation_id = 'eeeeeeee-0000-4000-8000-000000000009';

set local role authenticated;
set local request.jwt.claim.sub = 'dddddddd-0000-4000-8000-000000000001';

select lives_ok(
  $$
    select public.save_consultation_feedback(
      'eeeeeeee-0000-4000-8000-000000000009',
      'solved',
      '{}'::text[],
      null,
      false
    )
  $$,
  'a student can change their answer to Yes while an admin is already handling the follow-up'
);

select ok(
  (
    select public.get_my_feedback_page('eeeeeeee-0000-4000-8000-000000000009')
      -> 'feedback' ->> 'outcome' = 'solved'
    and public.get_my_feedback_page('eeeeeeee-0000-4000-8000-000000000009')
      -> 'feedback' ->> 'follow_up_requested' = 'true'
    and public.get_my_feedback_page('eeeeeeee-0000-4000-8000-000000000009')
      -> 'feedback' ->> 'follow_up_status' = 'contacted'
  ),
  'editing keeps a contacted follow-up open even when the answer becomes Yes'
);

reset role;
delete from public.consultation_feedback
where consultation_id = 'eeeeeeee-0000-4000-8000-000000000009';

set local role authenticated;
set local request.jwt.claim.sub = 'dddddddd-0000-4000-8000-000000000001';

select lives_ok(
  $$
    select public.save_consultation_feedback(
      'eeeeeeee-0000-4000-8000-000000000010',
      'partly',
      array['next_steps_unclear'],
      null,
      true
    )
  $$,
  'a student can open a follow-up request on c10'
);

select lives_ok(
  $$
    select public.save_consultation_feedback(
      'eeeeeeee-0000-4000-8000-000000000010',
      'partly',
      array['next_steps_unclear'],
      null,
      false
    )
  $$,
  'withdrawing before contact closes the c10 follow-up'
);

select is(
  public.get_my_feedback_page('eeeeeeee-0000-4000-8000-000000000010')
    -> 'feedback' ->> 'follow_up_status',
  'closed',
  'the withdrawn c10 follow-up is closed'
);

select lives_ok(
  $$
    select public.save_consultation_feedback(
      'eeeeeeee-0000-4000-8000-000000000010',
      'not_solved',
      array['ran_out_of_time'],
      null,
      true
    )
  $$,
  'opting in again inside the edit window reopens the follow-up'
);

select is(
  public.get_my_feedback_page('eeeeeeee-0000-4000-8000-000000000010')
    -> 'feedback' ->> 'follow_up_status',
  'open',
  'the reopened c10 follow-up is open again for triage'
);

reset role;
delete from public.consultation_feedback
where consultation_id = 'eeeeeeee-0000-4000-8000-000000000010';
update public.consultation_feedback_invites
set submitted_at = null, dismissed_at = null
where consultation_id = 'eeeeeeee-0000-4000-8000-000000000009';

set local role authenticated;
set local request.jwt.claim.sub = 'dddddddd-0000-4000-8000-000000000001';

-- ---------------------------------------------------------------------------
-- Tutor summary: aggregate only, minimum 5 responses, theme cell 3
-- ---------------------------------------------------------------------------

reset role;

insert into public.consultation_feedback (
  consultation_id, student_id, tutor_id, outcome, reason_codes, comment,
  follow_up_requested, created_at, updated_at
)
values
  ('eeeeeeee-0000-4000-8000-000000000020', 'dddddddd-0000-4000-8000-000000000002', 'dddddddd-0000-4000-8000-000000000004', 'solved', array['clear_explanation', 'practical_steps'], 'Secret student comment', false, now() - interval '9 days', now() - interval '9 days'),
  ('eeeeeeee-0000-4000-8000-000000000021', 'dddddddd-0000-4000-8000-000000000002', 'dddddddd-0000-4000-8000-000000000004', 'solved', array['clear_explanation', 'practical_steps'], null, false, now() - interval '13 days', now() - interval '13 days'),
  ('eeeeeeee-0000-4000-8000-000000000022', 'dddddddd-0000-4000-8000-000000000002', 'dddddddd-0000-4000-8000-000000000004', 'solved', array['clear_explanation', 'practical_steps'], null, false, now() - interval '17 days', now() - interval '17 days'),
  ('eeeeeeee-0000-4000-8000-000000000023', 'dddddddd-0000-4000-8000-000000000002', 'dddddddd-0000-4000-8000-000000000004', 'partly', array['next_steps_unclear', 'still_stuck'], null, false, now() - interval '21 days', now() - interval '21 days'),
  ('eeeeeeee-0000-4000-8000-000000000024', 'dddddddd-0000-4000-8000-000000000002', 'dddddddd-0000-4000-8000-000000000004', 'not_solved', array['ran_out_of_time'], null, false, now() - interval '25 days', now() - interval '25 days'),
  ('eeeeeeee-0000-4000-8000-000000000025', 'dddddddd-0000-4000-8000-000000000002', 'dddddddd-0000-4000-8000-000000000004', 'partly', array['next_steps_unclear', 'still_stuck'], null, false, now() - interval '29 days', now() - interval '29 days'),
  ('eeeeeeee-0000-4000-8000-000000000026', 'dddddddd-0000-4000-8000-000000000002', 'dddddddd-0000-4000-8000-000000000004', 'partly', array['next_steps_unclear', 'still_stuck'], null, false, now() - interval '31 days', now() - interval '31 days');

set local role authenticated;
set local request.jwt.claim.sub = 'dddddddd-0000-4000-8000-000000000004';

select is(
  public.get_my_feedback_summary(90) ->> 'suppressed',
  'false',
  'tutor two sees a summary once at least five responses exist'
);

select is(
  (public.get_my_feedback_summary(90) ->> 'response_count')::int,
  7,
  'tutor summary reports the response count without row details'
);

select is(
  (public.get_my_feedback_summary(90) -> 'outcomes' ->> 'solved')::int,
  3,
  'tutor summary reports the outcome distribution'
);

select ok(
  public.get_my_feedback_summary(90) -> 'helped'
    @> '[{"code": "clear_explanation", "count": 3}]'::jsonb
  and public.get_my_feedback_summary(90) -> 'themes'
    @> '[{"code": "next_steps_unclear", "count": 3}]'::jsonb,
  'tutor summary includes themes mentioned at least three times'
);

select ok(
  not (public.get_my_feedback_summary(90) ? 'comments')
  and not (public.get_my_feedback_summary(90) ? 'students')
  and position('Secret student comment' in public.get_my_feedback_summary(90)::text) = 0
  and position('Feedback Student' in public.get_my_feedback_summary(90)::text) = 0,
  'tutor summary never exposes comments, student names or response rows'
);

select ok(
  not (
    public.get_my_feedback_summary(90) -> 'themes'
      @> '[{"code": "ran_out_of_time"}]'::jsonb
  ),
  'themes outside the response set are not leaked'
);

set local request.jwt.claim.sub = 'dddddddd-0000-4000-8000-000000000003';

select is(
  public.get_my_feedback_summary(90) ->> 'suppressed',
  'true',
  'tutor one is below five responses so the summary is suppressed'
);

select ok(
  public.get_my_feedback_summary(90) -> 'response_count' = 'null'::jsonb
  and public.get_my_feedback_summary(90) -> 'completed_count' = 'null'::jsonb
  and public.get_my_feedback_summary(90) -> 'outcomes' = 'null'::jsonb,
  'a suppressed tutor summary hides counts and outcomes too'
);

select throws_ok(
  $$ select public.get_feedback_analytics(90, null) $$,
  '42501',
  'You do not have permission to view feedback analytics.',
  'tutors cannot read feedback analytics'
);

select throws_ok(
  $$ select public.list_feedback_responses('all') $$,
  '42501',
  'You do not have permission to review feedback.',
  'tutors cannot open the triage feedback list'
);

-- ---------------------------------------------------------------------------
-- Admin analytics and small-cohort suppression
-- ---------------------------------------------------------------------------

set local request.jwt.claim.sub = 'dddddddd-0000-4000-8000-000000000006';

select is(
  public.get_feedback_analytics(90, null) ->> 'suppressed',
  'false',
  'admin analytics shows outcomes once the cohort has five responses'
);

select ok(
  (public.get_feedback_analytics(90, 'dddddddd-0000-4000-8000-000000000004') -> 'outcomes' ->> 'solved')::int = 3
  and (public.get_feedback_analytics(90, 'dddddddd-0000-4000-8000-000000000004') -> 'outcomes' ->> 'partly')::int = 3
  and (public.get_feedback_analytics(90, 'dddddddd-0000-4000-8000-000000000004') -> 'outcomes' ->> 'not_solved')::int = 1,
  'admin analytics counts all valid responses for a tutor cohort'
);

select is(
  (
    select count(*)::int
    from jsonb_array_elements(public.get_feedback_analytics(90, null) -> 'by_tutor') as t
    where t ->> 'tutor_id' = 'dddddddd-0000-4000-8000-000000000004'
      and (t -> 'outcomes' ->> 'solved')::int = 3
      and t ->> 'suppressed' = 'false'
  ),
  1,
  'tutor rows with five or more responses include outcomes'
);

select is(
  (
    select t ->> 'suppressed'
    from jsonb_array_elements(public.get_feedback_analytics(90, null) -> 'by_tutor') as t
    where t ->> 'tutor_id' = 'dddddddd-0000-4000-8000-000000000003'
  ),
  'true',
  'tutor rows with fewer than five responses are suppressed'
);

select ok(
  public.get_feedback_analytics(90, 'dddddddd-0000-4000-8000-000000000003') ->> 'suppressed' = 'true'
  and public.get_feedback_analytics(90, 'dddddddd-0000-4000-8000-000000000003') -> 'outcomes' = 'null'::jsonb,
  'filtering analytics to a small tutor suppresses the overall outcomes'
);

select ok(
  position('Student' in public.get_feedback_analytics(90, null)::text) = 0
  and position('comment' in lower(public.get_feedback_analytics(90, null)::text)) = 0,
  'analytics payloads contain no student names or comments'
);

-- ---------------------------------------------------------------------------
-- Triage: opt-in queue, identity masking, reveal, flags, follow-up and void
-- ---------------------------------------------------------------------------

set local request.jwt.claim.sub = 'dddddddd-0000-4000-8000-000000000005';

select is(
  (public.list_feedback_responses(
    p_view => 'help_requested',
    p_tutor_id => 'dddddddd-0000-4000-8000-000000000003'
  ) ->> 'total')::int,
  1,
  'the help-requested queue contains only the open opt-in case for this tutor'
);

select is(
  (
    select public.list_feedback_responses(
      p_view => 'help_requested',
      p_tutor_id => 'dddddddd-0000-4000-8000-000000000003'
    ) -> 'items' -> 0 ->> 'student_email'
  ),
  'feedback-a@example.test',
  'a student who requested follow-up is identifiable in the action queue'
);

select ok(
  (
    select (item ->> 'student_hidden') = 'true'
      and item ->> 'student_name' is null
      and item ->> 'student_email' is null
    from jsonb_array_elements(public.list_feedback_responses(p_view => 'all', p_limit => 50) -> 'items') as item
    where item ->> 'consultation_id' = 'eeeeeeee-0000-4000-8000-000000000002'
  ),
  'responses without a follow-up request keep the student hidden in the list'
);

select is(
  (
    select public.get_feedback_case((item ->> 'feedback_id')::uuid)
      -> 'student' ->> 'hidden'
    from jsonb_array_elements(public.list_feedback_responses(p_view => 'all', p_limit => 50) -> 'items') as item
    where item ->> 'consultation_id' = 'eeeeeeee-0000-4000-8000-000000000002'
  ),
  'true',
  'the case detail also masks the student until revealed'
);

select is(
  (
    select public.reveal_feedback_student((item ->> 'feedback_id')::uuid, 'Reviewing a flagged comment')
      ->> 'email'
    from jsonb_array_elements(public.list_feedback_responses(p_view => 'all', p_limit => 50) -> 'items') as item
    where item ->> 'consultation_id' = 'eeeeeeee-0000-4000-8000-000000000002'
  ),
  'feedback-a@example.test',
  'triage staff can reveal the student with a reason'
);

select lives_ok(
  $$
    select public.set_feedback_flag(
      (
        select (item ->> 'feedback_id')::uuid
        from jsonb_array_elements(public.list_feedback_responses(p_view => 'all', p_limit => 50) -> 'items') as item
        where item ->> 'consultation_id' = 'eeeeeeee-0000-4000-8000-000000000002'
      ),
      true,
      'Safeguarding review needed'
    )
  $$,
  'triage staff can flag a response for review'
);

select is(
  (
    select public.list_feedback_responses(
      p_view => 'flagged',
      p_tutor_id => 'dddddddd-0000-4000-8000-000000000003'
    ) ->> 'total'
  )::int,
  1,
  'flagged responses appear in the flagged view'
);

select is(
  (
    select item ->> 'flag_reason'
    from jsonb_array_elements(
      public.list_feedback_responses(
        p_view => 'flagged',
        p_tutor_id => 'dddddddd-0000-4000-8000-000000000003'
      ) -> 'items'
    ) as item
  ),
  'Safeguarding review needed',
  'the flag reason is preserved for triage'
);

select lives_ok(
  $$
    select public.update_feedback_follow_up(
      (
        select (item ->> 'feedback_id')::uuid
        from jsonb_array_elements(public.list_feedback_responses(p_view => 'help_requested', p_tutor_id => 'dddddddd-0000-4000-8000-000000000003') -> 'items') as item
        limit 1
      ),
      'claim'
    )
  $$,
  'triage staff can claim an open follow-up'
);

select is(
  (
    select public.update_feedback_follow_up(
      (public.list_feedback_responses(p_view => 'help_requested', p_tutor_id => 'dddddddd-0000-4000-8000-000000000003') -> 'items' -> 0 ->> 'feedback_id')::uuid,
      'contacted',
      null,
      'Emailed the student to arrange a follow-up.'
    ) ->> 'status'
  ),
  'contacted',
  'marking contacted updates the follow-up status'
);

select is(
  (
    select public.update_feedback_follow_up(
      (public.list_feedback_responses(p_view => 'help_requested', p_tutor_id => 'dddddddd-0000-4000-8000-000000000003') -> 'items' -> 0 ->> 'feedback_id')::uuid,
      'resolve',
      'rebooked',
      'Rebooked a follow-up session.'
    ) ->> 'resolution_code'
  ),
  'rebooked',
  'resolving requires and records a resolution code'
);

select lives_ok(
  $$
    select public.add_feedback_follow_up_note(
      (public.list_feedback_responses(p_view => 'help_requested', p_tutor_id => 'dddddddd-0000-4000-8000-000000000003') -> 'items' -> 0 ->> 'feedback_id')::uuid,
      'Student confirmed the new time by email.'
    )
  $$,
  'triage staff can add an internal note to a follow-up case'
);

select is(
  jsonb_array_length(
    public.get_feedback_case(
      (public.list_feedback_responses(p_view => 'help_requested', p_tutor_id => 'dddddddd-0000-4000-8000-000000000003') -> 'items' -> 0 ->> 'feedback_id')::uuid
    ) -> 'notes'
  ),
  1,
  'internal notes are returned in the case detail'
);

select throws_ok(
  $$
    select public.update_feedback_follow_up(
      (
        select (item ->> 'feedback_id')::uuid
        from jsonb_array_elements(public.list_feedback_responses(p_view => 'all', p_limit => 50) -> 'items') as item
        where item ->> 'consultation_id' = 'eeeeeeee-0000-4000-8000-000000000001'
      ),
      'claim'
    )
  $$,
  'P0001',
  'Only open or contacted follow-ups can be claimed.',
  'a follow-up closed by the student cannot be claimed'
);

select throws_ok(
  $$ select public.get_feedback_analytics(90, null) $$,
  '42501',
  'You do not have permission to view feedback analytics.',
  'coordinators have triage access but not analytics'
);

select throws_ok(
  $$
    select public.save_consultation_feedback(
      'eeeeeeee-0000-4000-8000-000000000008',
      'solved',
      '{}'::text[],
      null,
      false
    )
  $$,
  '42501',
  'You do not have permission to submit feedback.',
  'staff without the student capability cannot submit consultation feedback'
);

select lives_ok(
  $$
    select public.void_consultation_feedback(
      (
        select (item ->> 'feedback_id')::uuid
        from jsonb_array_elements(public.list_feedback_responses(p_view => 'all', p_limit => 50) -> 'items') as item
        where item ->> 'consultation_id' = 'eeeeeeee-0000-4000-8000-000000000002'
      ),
      'Duplicate test response'
    )
  $$,
  'triage staff can void an invalid response with a reason'
);

select is(
  (public.list_feedback_responses(
    p_view => 'voided',
    p_tutor_id => 'dddddddd-0000-4000-8000-000000000003'
  ) ->> 'total')::int,
  1,
  'voided responses move to the voided view'
);

reset role;

select is(
  (select count(*)::int from public.audit_events where action = 'feedback.identity_revealed'),
  1,
  'revealing a student writes an audit event'
);

select ok(
  (select count(*)::int from public.audit_events where action = 'feedback.follow_up_resolve') = 1
  and (select count(*)::int from public.audit_events where action = 'feedback.voided') = 1
  and (select count(*)::int from public.audit_events where action = 'feedback.flagged') = 1,
  'triage transitions and moderation actions are audited'
);

-- ---------------------------------------------------------------------------
-- Reminder pass (service-role worker path) and one-shot idempotency
-- ---------------------------------------------------------------------------

update public.consultation_feedback_invites
set available_at = now() - interval '4 days',
    reminder_due_at = now() - interval '1 day',
    expires_at = now() + interval '10 days',
    reminded_at = null,
    dismissed_at = null,
    submitted_at = null
where consultation_id = 'eeeeeeee-0000-4000-8000-000000000006';

-- A dismissed invitation is due too, but must never be nudged.
update public.consultation_feedback_invites
set available_at = now() - interval '4 days',
    reminder_due_at = now() - interval '1 day',
    expires_at = now() + interval '10 days',
    reminded_at = null
where consultation_id = 'eeeeeeee-0000-4000-8000-000000000008';

select is(
  public.enqueue_feedback_reminders(),
  1,
  'the reminder pass enqueues one nudge for a due, unanswered, undismissed invite'
);

select is(
  public.enqueue_feedback_reminders(),
  0,
  'running the reminder pass again is idempotent'
);

select ok(
  exists (
    select 1
    from public.notifications as n
    where n.user_id = 'dddddddd-0000-4000-8000-000000000002'
      and n.kind = 'consultation.feedback_reminder'
      and n.href = '/feedback/eeeeeeee-0000-4000-8000-000000000006'
  ),
  'the reminder creates an in-app notification with a link to the feedback page'
);

select ok(
  not exists (
    select 1
    from public.notifications as n
    where n.user_id = 'dddddddd-0000-4000-8000-000000000001'
      and n.kind = 'consultation.feedback_reminder'
      and n.consultation_id = 'eeeeeeee-0000-4000-8000-000000000008'
  ),
  'dismissed invitations are excluded from reminders'
);

select * from finish();

rollback;
