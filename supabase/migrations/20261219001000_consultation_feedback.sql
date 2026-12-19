-- Contour Mini-LMS — post-consultation feedback ("Did this consultation solve
-- your problem?").
--
-- Privacy model in one paragraph:
--   * All feedback tables are RPC-only; authenticated clients have no direct
--     table privileges, so comments and identities cannot leak through
--     PostgREST filters.
--   * Students read and save only their own feedback inside a 14-day response
--     window, with edits allowed for 7 days after first submission.
--   * Tutors receive only grouped counts from get_my_feedback_summary(), which
--     suppresses results below five responses and small theme cells in SQL.
--   * Triage staff (feedback.triage) work follow-up cases. Student identity is
--     returned only when the student asked for follow-up, or through the
--     audited reveal_feedback_student() RPC.
--   * Analytics (feedback.analytics.read) are suppressed below five responses
--     per cohort and every tutor-level row below five responses.
--   * Invitations are created when a consultation becomes completed. A worker
--     can call enqueue_feedback_reminders() once per run for the single nudge.

-- ---------------------------------------------------------------------------
-- Notifications: optional internal link + email deep link support
-- ---------------------------------------------------------------------------

alter table public.notifications
  add column href text;

alter table public.notifications
  add constraint notifications_href_internal
  check (
    href is null
    or (
      char_length(href) between 1 and 300
      and href like '/%'
      and left(href, 2) <> '//'
    )
  );

comment on column public.notifications.href is
  'Optional internal workspace path for the action this notification points to.';

drop function public.notify_user(uuid, text, text, text, uuid);

create function public.notify_user(
  p_user_id uuid,
  p_kind text,
  p_title text,
  p_body text,
  p_consultation_id uuid default null,
  p_href text default null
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

  insert into public.notifications (
    user_id,
    kind,
    title,
    body,
    consultation_id,
    href
  )
  values (
    p_user_id,
    p_kind,
    p_title,
    p_body,
    p_consultation_id,
    p_href
  )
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
    jsonb_strip_nulls(
      jsonb_build_object(
        'kind', p_kind,
        'title', p_title,
        'body', p_body,
        'consultation_id', p_consultation_id,
        'href', p_href
      )
    )
  );
end;
$$;

revoke all on function public.notify_user(uuid, text, text, text, uuid, text)
  from public, anon, authenticated;

drop function public.notify_permission_holders(text, text, text, text, uuid, uuid);

create function public.notify_permission_holders(
  p_permission text,
  p_kind text,
  p_title text,
  p_body text,
  p_consultation_id uuid default null,
  p_exclude_user uuid default null,
  p_href text default null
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
      p_consultation_id,
      p_href
    );
  end loop;
end;
$$;

revoke all on function public.notify_permission_holders(
  text, text, text, text, uuid, uuid, text
) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Permissions and role bundles
-- ---------------------------------------------------------------------------

insert into public.permissions (code, description) values
  ('feedback.read.own', 'Read feedback they submitted.'),
  ('feedback.submit.own', 'Submit and edit feedback on their own completed consultations.'),
  ('feedback.read.tutor_summary', 'See grouped student feedback for their own delivered consultations.'),
  ('feedback.triage', 'Review and act on student feedback follow-up requests.'),
  ('feedback.analytics.read', 'View organisation-wide feedback analytics and exports.')
on conflict (code) do nothing;

insert into public.role_permissions (role_code, permission_code) values
  ('student', 'feedback.read.own'),
  ('student', 'feedback.submit.own'),
  ('tutor', 'feedback.read.tutor_summary'),
  ('coordinator', 'feedback.triage'),
  ('admin', 'feedback.triage'),
  ('admin', 'feedback.analytics.read')
on conflict (role_code, permission_code) do nothing;

-- ---------------------------------------------------------------------------
-- Types and tables
-- ---------------------------------------------------------------------------

create type public.feedback_outcome as enum ('solved', 'partly', 'not_solved');

create type public.feedback_follow_up_status as enum (
  'open',
  'contacted',
  'resolved',
  'closed'
);

create type public.feedback_resolution_code as enum (
  'rebooked',
  'answered_by_email',
  'referred',
  'no_response',
  'other'
);

create table public.consultation_feedback_invites (
  consultation_id uuid primary key
    references public.consultations (id) on delete cascade,
  student_id uuid not null
    references public.profiles (id) on delete cascade,
  available_at timestamptz not null,
  expires_at timestamptz not null,
  reminder_due_at timestamptz not null,
  reminded_at timestamptz,
  dismissed_at timestamptz,
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  constraint consultation_feedback_invites_window_valid
    check (expires_at > available_at),
  constraint consultation_feedback_invites_reminder_valid
    check (reminder_due_at >= available_at)
);

comment on table public.consultation_feedback_invites is
  'One feedback request per completed consultation. Drives the response window, nudge and response rate.';

create index consultation_feedback_invites_reminder_idx
  on public.consultation_feedback_invites (reminder_due_at)
  where submitted_at is null
    and dismissed_at is null
    and reminded_at is null;

create index consultation_feedback_invites_student_idx
  on public.consultation_feedback_invites (student_id, available_at desc);

create or replace function public.feedback_reason_codes_valid(
  p_outcome public.feedback_outcome,
  p_codes text[]
)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    p_codes is not null
    and pg_catalog.cardinality(p_codes) <= 4
    and pg_catalog.array_position(p_codes, null) is null
    and pg_catalog.cardinality(p_codes) = (
      select count(distinct code)::integer
      from pg_catalog.unnest(p_codes) as code
    )
    and case p_outcome
      when 'solved' then p_codes <@ array[
        'clear_explanation',
        'practical_steps',
        'answered_questions',
        'felt_heard'
      ]::text[]
      when 'partly' then p_codes <@ array[
        'not_everything_covered',
        'next_steps_unclear',
        'need_another_session',
        'still_stuck'
      ]::text[]
      when 'not_solved' then p_codes <@ array[
        'wrong_issue',
        'explanation_didnt_click',
        'ran_out_of_time',
        'didnt_feel_heard',
        'technical_issue'
      ]::text[]
      else false
    end,
    false
  );
$$;

revoke all on function public.feedback_reason_codes_valid(
  public.feedback_outcome, text[]
) from public, anon, authenticated;

create table public.consultation_feedback (
  id uuid primary key default gen_random_uuid(),
  consultation_id uuid not null unique
    references public.consultations (id) on delete cascade,
  student_id uuid not null
    references public.profiles (id) on delete cascade,
  tutor_id uuid
    references public.profiles (id) on delete set null,
  outcome public.feedback_outcome not null,
  reason_codes text[] not null default '{}'::text[],
  comment text,
  follow_up_requested boolean not null default false,
  flagged_at timestamptz,
  flagged_by uuid references auth.users (id) on delete set null,
  flag_reason text,
  voided_at timestamptz,
  voided_by uuid references auth.users (id) on delete set null,
  void_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint consultation_feedback_reason_codes_valid
    check (public.feedback_reason_codes_valid(outcome, reason_codes)),
  constraint consultation_feedback_comment_valid
    check (comment is null or char_length(btrim(comment)) between 1 and 1000),
  constraint consultation_feedback_flag_reason_valid
    check (
      flagged_at is null
      or char_length(btrim(coalesce(flag_reason, ''))) between 3 and 300
    ),
  constraint consultation_feedback_void_reason_valid
    check (
      voided_at is null
      or char_length(btrim(coalesce(void_reason, ''))) between 3 and 300
    )
);

comment on table public.consultation_feedback is
  'One student answer per completed consultation. Triage-only RPC access; tutor exposure is aggregate-only.';

comment on column public.consultation_feedback.tutor_id is
  'Tutor assigned when the consultation was completed; snapshot for reporting.';

create index consultation_feedback_student_idx
  on public.consultation_feedback (student_id, created_at desc);

create index consultation_feedback_tutor_idx
  on public.consultation_feedback (tutor_id, created_at desc)
  where voided_at is null;

create index consultation_feedback_case_idx
  on public.consultation_feedback (outcome, created_at desc)
  where voided_at is null;

create index consultation_feedback_flagged_idx
  on public.consultation_feedback (flagged_at desc)
  where flagged_at is not null and voided_at is null;

create trigger consultation_feedback_set_updated_at
  before update on public.consultation_feedback
  for each row execute function public.set_updated_at();

create table public.feedback_follow_ups (
  feedback_id uuid primary key
    references public.consultation_feedback (id) on delete cascade,
  status public.feedback_follow_up_status not null default 'open',
  assignee_id uuid references public.profiles (id) on delete set null,
  resolution_code public.feedback_resolution_code,
  resolution_note text,
  opened_at timestamptz not null default now(),
  first_contacted_at timestamptz,
  closed_at timestamptz,
  updated_at timestamptz not null default now(),
  constraint feedback_follow_ups_resolution_note_valid
    check (
      resolution_note is null
      or char_length(btrim(resolution_note)) between 1 and 1000
    ),
  constraint feedback_follow_ups_resolved_code_valid
    check (status <> 'resolved' or resolution_code is not null),
  constraint feedback_follow_ups_closed_at_valid
    check ((status in ('resolved', 'closed')) = (closed_at is not null))
);

comment on table public.feedback_follow_ups is
  'Triage case created only when a student explicitly asks for help (or is reopened after an edit).';

create index feedback_follow_ups_status_idx
  on public.feedback_follow_ups (status, opened_at);

create index feedback_follow_ups_assignee_idx
  on public.feedback_follow_ups (assignee_id, status);

create trigger feedback_follow_ups_set_updated_at
  before update on public.feedback_follow_ups
  for each row execute function public.set_updated_at();

create table public.feedback_follow_up_notes (
  id uuid primary key default gen_random_uuid(),
  feedback_id uuid not null
    references public.feedback_follow_ups (feedback_id) on delete cascade,
  author_id uuid references auth.users (id) on delete set null,
  body text not null,
  created_at timestamptz not null default now(),
  constraint feedback_follow_up_notes_body_valid
    check (char_length(btrim(body)) between 1 and 2000)
);

comment on table public.feedback_follow_up_notes is
  'Internal append-only notes on a feedback follow-up case. Never returned to students or tutors.';

create index feedback_follow_up_notes_case_idx
  on public.feedback_follow_up_notes (feedback_id, created_at);

-- RPC-only tables: no direct client grants or policies.
alter table public.consultation_feedback_invites enable row level security;
alter table public.consultation_feedback enable row level security;
alter table public.feedback_follow_ups enable row level security;
alter table public.feedback_follow_up_notes enable row level security;

revoke all on table public.consultation_feedback_invites from public, anon, authenticated;
revoke all on table public.consultation_feedback from public, anon, authenticated;
revoke all on table public.feedback_follow_ups from public, anon, authenticated;
revoke all on table public.feedback_follow_up_notes from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Invitation trigger: when a consultation becomes completed
-- ---------------------------------------------------------------------------

create or replace function public.create_consultation_feedback_invite()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_available_at timestamptz;
  v_inserted uuid;
begin
  if new.status <> 'completed'::public.consultation_status then
    return new;
  end if;

  if tg_op = 'UPDATE' and old.status = 'completed'::public.consultation_status then
    return new;
  end if;

  v_available_at := greatest(
    pg_catalog.now(),
    coalesce(new.ends_at, new.scheduled_at, pg_catalog.now())
  );

  insert into public.consultation_feedback_invites (
    consultation_id,
    student_id,
    available_at,
    expires_at,
    reminder_due_at
  )
  values (
    new.id,
    new.student_id,
    v_available_at,
    v_available_at + interval '14 days',
    v_available_at + interval '3 days'
  )
  on conflict (consultation_id) do nothing
  returning consultation_id into v_inserted;

  if v_inserted is not null then
    perform public.notify_user(
      new.student_id,
      'consultation.feedback_invite',
      'How did your consultation go?',
      'Tell us whether it solved your problem. It takes about 30 seconds.',
      new.id,
      '/feedback/' || new.id::text
    );
  end if;

  return new;
end;
$$;

revoke all on function public.create_consultation_feedback_invite()
  from public, anon, authenticated;

create trigger consultations_feedback_invite
  after insert or update of status on public.consultations
  for each row execute function public.create_consultation_feedback_invite();

-- Backfill recent completed consultations without notifying past students.
insert into public.consultation_feedback_invites (
  consultation_id,
  student_id,
  available_at,
  expires_at,
  reminder_due_at
)
select
  c.id,
  c.student_id,
  greatest(now(), coalesce(c.ends_at, c.scheduled_at, now())),
  greatest(now(), coalesce(c.ends_at, c.scheduled_at, now())) + interval '14 days',
  greatest(now(), coalesce(c.ends_at, c.scheduled_at, now())) + interval '3 days'
from public.consultations as c
where c.status = 'completed'::public.consultation_status
  and c.updated_at > now() - interval '14 days'
on conflict (consultation_id) do nothing;

-- ---------------------------------------------------------------------------
-- Internal notification helpers for follow-up requests
-- ---------------------------------------------------------------------------

create or replace function public.notify_feedback_follow_up_requested(
  p_feedback_id uuid,
  p_consultation_id uuid,
  p_tutor_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tutor_name text;
begin
  select coalesce(nullif(btrim(p.display_name), ''), 'their tutor')
  into v_tutor_name
  from public.profiles as p
  where p.id = p_tutor_id;

  perform public.notify_permission_holders(
    'feedback.triage',
    'feedback.follow_up_requested',
    'Student requested feedback follow-up',
    'A student asked for help after a consultation with '
      || coalesce(v_tutor_name, 'their tutor')
      || '. Open the feedback case to follow up.',
    p_consultation_id,
    null,
    '/admin/feedback/' || p_feedback_id::text
  );
end;
$$;

revoke all on function public.notify_feedback_follow_up_requested(uuid, uuid, uuid)
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Student RPCs
-- ---------------------------------------------------------------------------

create or replace function public.get_my_feedback_state()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null
     or not (
       public.has_permission('feedback.read.own')
       or public.has_permission('feedback.submit.own')
     ) then
    raise exception 'You do not have permission to view your feedback.' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'pending',
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'consultation_id', p.consultation_id,
            'available_at', p.available_at,
            'expires_at', p.expires_at,
            'scheduled_at', p.scheduled_at,
            'ends_at', p.ends_at,
            'time_zone', p.time_zone,
            'tutor_name', p.tutor_name
          )
          order by p.available_at desc
        )
        from (
          select
            i.consultation_id,
            i.available_at,
            i.expires_at,
            c.scheduled_at,
            c.ends_at,
            c.time_zone,
            coalesce(nullif(btrim(tp.display_name), ''), 'Tutor') as tutor_name
          from public.consultation_feedback_invites as i
          join public.consultations as c on c.id = i.consultation_id
          left join public.profiles as tp on tp.id = c.assigned_tutor_id
          where i.student_id = v_user_id
            and c.student_id = v_user_id
            and c.status = 'completed'::public.consultation_status
            and i.submitted_at is null
            and i.dismissed_at is null
            and i.available_at <= now()
            and i.expires_at > now()
          order by i.available_at desc
          limit 5
        ) as p
      ),
      '[]'::jsonb
    ),
    'feedback',
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'consultation_id', f.consultation_id,
            'outcome', f.outcome,
            'follow_up_requested', f.follow_up_requested,
            'follow_up_status', f.follow_up_status,
            'submitted_at', f.created_at,
            'updated_at', f.updated_at,
            'can_edit_until', f.created_at + interval '7 days',
            'editable', f.voided_at is null and now() < f.created_at + interval '7 days',
            'voided_at', f.voided_at
          )
          order by f.created_at desc
        )
        from (
          select
            cf.consultation_id,
            cf.outcome,
            cf.follow_up_requested,
            fu.status as follow_up_status,
            cf.created_at,
            cf.updated_at,
            cf.voided_at
          from public.consultation_feedback as cf
          left join public.feedback_follow_ups as fu on fu.feedback_id = cf.id
          where cf.student_id = v_user_id
          order by cf.created_at desc
          limit 100
        ) as f
      ),
      '[]'::jsonb
    )
  );
end;
$$;

revoke all on function public.get_my_feedback_state() from public, anon, authenticated;
grant execute on function public.get_my_feedback_state() to authenticated;

create or replace function public.get_my_feedback_page(p_consultation_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_row jsonb;
begin
  if v_user_id is null
     or not (
       public.has_permission('feedback.read.own')
       or public.has_permission('feedback.submit.own')
     ) then
    raise exception 'You do not have permission to view this feedback.' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'consultation',
    jsonb_build_object(
      'id', c.id,
      'scheduled_at', c.scheduled_at,
      'ends_at', c.ends_at,
      'time_zone', c.time_zone,
      'duration_minutes', c.duration_minutes,
      'reason', c.reason,
      'status', c.status,
      'tutor_name', coalesce(nullif(btrim(tp.display_name), ''), 'Tutor')
    ),
    'invite',
    (
      select jsonb_build_object(
        'available_at', i.available_at,
        'expires_at', i.expires_at,
        'submitted_at', i.submitted_at,
        'dismissed_at', i.dismissed_at,
        'state',
          case
            when i.submitted_at is not null then 'submitted'
            when now() < i.available_at then 'not_open'
            when now() >= i.expires_at then 'expired'
            else 'open'
          end
      )
      from public.consultation_feedback_invites as i
      where i.consultation_id = c.id
        and i.student_id = v_user_id
    ),
    'feedback',
    (
      select jsonb_build_object(
        'id', cf.id,
        'outcome', cf.outcome,
        'reason_codes', cf.reason_codes,
        'comment', cf.comment,
        'follow_up_requested', cf.follow_up_requested,
        'follow_up_status', fu.status,
        'created_at', cf.created_at,
        'updated_at', cf.updated_at,
        'can_edit_until', cf.created_at + interval '7 days',
        'editable', cf.voided_at is null and now() < cf.created_at + interval '7 days',
        'voided_at', cf.voided_at
      )
      from public.consultation_feedback as cf
      left join public.feedback_follow_ups as fu on fu.feedback_id = cf.id
      where cf.consultation_id = c.id
        and cf.student_id = v_user_id
    )
  )
  into v_row
  from public.consultations as c
  left join public.profiles as tp on tp.id = c.assigned_tutor_id
  where c.id = p_consultation_id
    and c.student_id = v_user_id;

  if v_row is null then
    raise exception 'Consultation not found.' using errcode = 'P0002';
  end if;

  return v_row;
end;
$$;

revoke all on function public.get_my_feedback_page(uuid) from public, anon, authenticated;
grant execute on function public.get_my_feedback_page(uuid) to authenticated;

create or replace function public.save_consultation_feedback(
  p_consultation_id uuid,
  p_outcome public.feedback_outcome,
  p_reason_codes text[] default '{}'::text[],
  p_comment text default null,
  p_follow_up_requested boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_consultation public.consultations;
  v_invite public.consultation_feedback_invites;
  v_existing public.consultation_feedback;
  v_case public.feedback_follow_ups;
  v_feedback public.consultation_feedback;
  v_codes text[] := coalesce(p_reason_codes, '{}'::text[]);
  v_comment text := nullif(btrim(coalesce(p_comment, '')), '');
  v_follow_up boolean := coalesce(p_follow_up_requested, false);
  v_is_edit boolean := false;
begin
  if v_user_id is null or not public.has_permission('feedback.submit.own') then
    raise exception 'You do not have permission to submit feedback.' using errcode = '42501';
  end if;

  if not public.feedback_reason_codes_valid(p_outcome, v_codes) then
    raise exception 'Choose valid reasons for this answer.' using errcode = '22023';
  end if;

  if v_comment is not null and char_length(v_comment) > 1000 then
    raise exception 'Keep your comment to 1,000 characters or fewer.' using errcode = '22023';
  end if;

  select * into v_consultation
  from public.consultations as c
  where c.id = p_consultation_id
    and c.student_id = v_user_id
  for update;

  if not found then
    raise exception 'Consultation not found.' using errcode = 'P0002';
  end if;

  if v_consultation.status <> 'completed'::public.consultation_status then
    raise exception 'Feedback is only available for completed consultations.' using errcode = 'P0001';
  end if;

  select * into v_invite
  from public.consultation_feedback_invites as i
  where i.consultation_id = p_consultation_id
    and i.student_id = v_user_id
  for update;

  if not found then
    raise exception 'Feedback is not open for this consultation.' using errcode = 'P0001';
  end if;

  select * into v_existing
  from public.consultation_feedback as cf
  where cf.consultation_id = p_consultation_id
  for update;

  if v_existing.id is not null then
    v_is_edit := true;

    if v_existing.voided_at is not null then
      raise exception 'This feedback response was voided and cannot be edited.' using errcode = 'P0001';
    end if;

    if now() >= v_existing.created_at + interval '7 days' then
      raise exception 'Feedback can only be edited for 7 days after it was submitted.' using errcode = 'P0001';
    end if;

    select * into v_case
    from public.feedback_follow_ups as fu
    where fu.feedback_id = v_existing.id
    for update;

    -- An active follow-up stays requested even if the student edits the answer.
    if v_case.feedback_id is not null
       and v_case.status in ('contacted'::public.feedback_follow_up_status, 'resolved'::public.feedback_follow_up_status) then
      v_follow_up := true;
    end if;

    if v_follow_up and p_outcome = 'solved'::public.feedback_outcome
       and (v_case.feedback_id is null
            or v_case.status = 'closed'::public.feedback_follow_up_status) then
      raise exception 'Follow-up is only available when the problem is not solved.' using errcode = '22023';
    end if;

    update public.consultation_feedback
    set outcome = p_outcome,
        reason_codes = v_codes,
        comment = v_comment,
        follow_up_requested = v_follow_up
    where id = v_existing.id
    returning * into v_feedback;

    if v_follow_up then
      if v_case.feedback_id is null then
        insert into public.feedback_follow_ups (feedback_id)
        values (v_feedback.id);

        perform public.notify_feedback_follow_up_requested(
          v_feedback.id,
          p_consultation_id,
          v_feedback.tutor_id
        );
      elsif v_case.status = 'closed'::public.feedback_follow_up_status then
        update public.feedback_follow_ups
        set status = 'open'::public.feedback_follow_up_status,
            assignee_id = null,
            resolution_code = null,
            resolution_note = null,
            opened_at = now(),
            first_contacted_at = null,
            closed_at = null
        where feedback_id = v_feedback.id;

        perform public.notify_feedback_follow_up_requested(
          v_feedback.id,
          p_consultation_id,
          v_feedback.tutor_id
        );
      end if;
    elsif v_case.feedback_id is not null
          and v_case.status = 'open'::public.feedback_follow_up_status then
      update public.feedback_follow_ups
      set status = 'closed'::public.feedback_follow_up_status,
          closed_at = now(),
          resolution_note = coalesce(resolution_note, 'Withdrawn by the student.')
      where feedback_id = v_feedback.id;
    end if;

    perform public.write_audit_event(
      'feedback.updated',
      'consultation_feedback',
      v_feedback.id,
      jsonb_build_object(
        'consultation_id', p_consultation_id,
        'outcome', p_outcome,
        'follow_up_requested', v_follow_up
      )
    );
  else
    if v_invite.available_at > now() then
      raise exception 'Feedback opens after the consultation has finished.' using errcode = 'P0001';
    end if;

    if v_invite.expires_at <= now() then
      raise exception 'The feedback window for this consultation has closed.' using errcode = 'P0001';
    end if;

    if v_invite.submitted_at is not null then
      raise exception 'Feedback has already been recorded for this consultation.' using errcode = 'P0001';
    end if;

    if v_follow_up and p_outcome = 'solved'::public.feedback_outcome then
      raise exception 'Follow-up is only available when the problem is not solved.' using errcode = '22023';
    end if;

    insert into public.consultation_feedback (
      consultation_id,
      student_id,
      tutor_id,
      outcome,
      reason_codes,
      comment,
      follow_up_requested
    )
    values (
      p_consultation_id,
      v_user_id,
      v_consultation.assigned_tutor_id,
      p_outcome,
      v_codes,
      v_comment,
      v_follow_up
    )
    returning * into v_feedback;

    update public.consultation_feedback_invites
    set submitted_at = now(),
        dismissed_at = null
    where consultation_id = p_consultation_id;

    if v_follow_up then
      insert into public.feedback_follow_ups (feedback_id)
      values (v_feedback.id);

      perform public.notify_feedback_follow_up_requested(
        v_feedback.id,
        p_consultation_id,
        v_feedback.tutor_id
      );
    end if;

    perform public.write_audit_event(
      'feedback.submitted',
      'consultation_feedback',
      v_feedback.id,
      jsonb_build_object(
        'consultation_id', p_consultation_id,
        'outcome', p_outcome,
        'follow_up_requested', v_follow_up
      )
    );
  end if;

  return jsonb_build_object(
    'id', v_feedback.id,
    'consultation_id', v_feedback.consultation_id,
    'outcome', v_feedback.outcome,
    'reason_codes', v_feedback.reason_codes,
    'comment', v_feedback.comment,
    'follow_up_requested', v_feedback.follow_up_requested,
    'follow_up_status',
      (
        select fu.status
        from public.feedback_follow_ups as fu
        where fu.feedback_id = v_feedback.id
      ),
    'created_at', v_feedback.created_at,
    'updated_at', v_feedback.updated_at,
    'can_edit_until', v_feedback.created_at + interval '7 days',
    'edited', v_is_edit
  );
end;
$$;

revoke all on function public.save_consultation_feedback(
  uuid, public.feedback_outcome, text[], text, boolean
) from public, anon, authenticated;
grant execute on function public.save_consultation_feedback(
  uuid, public.feedback_outcome, text[], text, boolean
) to authenticated;

create or replace function public.dismiss_my_feedback_invite(p_consultation_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null or not public.has_permission('feedback.submit.own') then
    raise exception 'You do not have permission to dismiss this request.' using errcode = '42501';
  end if;

  update public.consultation_feedback_invites
  set dismissed_at = now()
  where consultation_id = p_consultation_id
    and student_id = v_user_id
    and submitted_at is null
    and dismissed_at is null
    and available_at <= now()
    and expires_at > now();

  if not found then
    return false;
  end if;

  perform public.write_audit_event(
    'feedback.invite_dismissed',
    'consultation',
    p_consultation_id,
    '{}'::jsonb
  );

  return true;
end;
$$;

revoke all on function public.dismiss_my_feedback_invite(uuid) from public, anon, authenticated;
grant execute on function public.dismiss_my_feedback_invite(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Tutor summary RPC — aggregate only, minimum cohort 5, theme cell 3
-- ---------------------------------------------------------------------------

create or replace function public.get_my_feedback_summary(p_days integer default 90)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_days integer := greatest(7, least(coalesce(p_days, 90), 3650));
  v_start timestamptz;
  v_prev_start timestamptz;
  v_completed integer := 0;
  v_responses integer := 0;
  v_solved integer := 0;
  v_partly integer := 0;
  v_not_solved integer := 0;
  v_prev_responses integer := 0;
  v_prev_solved integer := 0;
  v_prev_partly integer := 0;
  v_prev_not_solved integer := 0;
  v_helped jsonb := '[]'::jsonb;
  v_themes jsonb := '[]'::jsonb;
  v_previous jsonb := null;
begin
  if v_user_id is null or not public.has_permission('feedback.read.tutor_summary') then
    raise exception 'You do not have permission to view student feedback.' using errcode = '42501';
  end if;

  v_start := now() - make_interval(days => v_days);
  v_prev_start := v_start - make_interval(days => v_days);

  select count(*) into v_completed
  from public.consultations as c
  where c.assigned_tutor_id = v_user_id
    and c.status = 'completed'::public.consultation_status
    and c.scheduled_at >= v_start
    and c.scheduled_at < now();

  select
    count(*),
    count(*) filter (where cf.outcome = 'solved'::public.feedback_outcome),
    count(*) filter (where cf.outcome = 'partly'::public.feedback_outcome),
    count(*) filter (where cf.outcome = 'not_solved'::public.feedback_outcome)
  into v_responses, v_solved, v_partly, v_not_solved
  from public.consultation_feedback as cf
  join public.consultations as c on c.id = cf.consultation_id
  where cf.tutor_id = v_user_id
    and cf.voided_at is null
    and c.scheduled_at >= v_start
    and c.scheduled_at < now();

  if v_responses < 5 then
    return jsonb_build_object(
      'period_days', v_days,
      'minimum_responses', 5,
      'minimum_theme_mentions', 3,
      'suppressed', true,
      'completed_count', null,
      'response_count', null,
      'response_rate', null,
      'outcomes', null,
      'helped', '[]'::jsonb,
      'themes', '[]'::jsonb,
      'previous', null
    );
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object('code', t.code, 'count', t.mention_count)
      order by t.mention_count desc, t.code
    ),
    '[]'::jsonb
  )
  into v_helped
  from (
    select code, count(*)::integer as mention_count
    from public.consultation_feedback as cf
    join public.consultations as c on c.id = cf.consultation_id
    cross join lateral unnest(cf.reason_codes) as code
    where cf.tutor_id = v_user_id
      and cf.voided_at is null
      and cf.outcome = 'solved'::public.feedback_outcome
      and c.scheduled_at >= v_start
      and c.scheduled_at < now()
    group by code
    having count(*) >= 3
  ) as t;

  select coalesce(
    jsonb_agg(
      jsonb_build_object('code', t.code, 'count', t.mention_count)
      order by t.mention_count desc, t.code
    ),
    '[]'::jsonb
  )
  into v_themes
  from (
    select code, count(*)::integer as mention_count
    from public.consultation_feedback as cf
    join public.consultations as c on c.id = cf.consultation_id
    cross join lateral unnest(cf.reason_codes) as code
    where cf.tutor_id = v_user_id
      and cf.voided_at is null
      and cf.outcome in ('partly'::public.feedback_outcome, 'not_solved'::public.feedback_outcome)
      and c.scheduled_at >= v_start
      and c.scheduled_at < now()
    group by code
    having count(*) >= 3
  ) as t;

  select
    count(*),
    count(*) filter (where cf.outcome = 'solved'::public.feedback_outcome),
    count(*) filter (where cf.outcome = 'partly'::public.feedback_outcome),
    count(*) filter (where cf.outcome = 'not_solved'::public.feedback_outcome)
  into v_prev_responses, v_prev_solved, v_prev_partly, v_prev_not_solved
  from public.consultation_feedback as cf
  join public.consultations as c on c.id = cf.consultation_id
  where cf.tutor_id = v_user_id
    and cf.voided_at is null
    and c.scheduled_at >= v_prev_start
    and c.scheduled_at < v_start;

  if v_prev_responses >= 5 then
    v_previous := jsonb_build_object(
      'response_count', v_prev_responses,
      'outcomes', jsonb_build_object(
        'solved', v_prev_solved,
        'partly', v_prev_partly,
        'not_solved', v_prev_not_solved
      )
    );
  end if;

  return jsonb_build_object(
    'period_days', v_days,
    'minimum_responses', 5,
    'minimum_theme_mentions', 3,
    'suppressed', false,
    'completed_count', v_completed,
    'response_count', v_responses,
    'response_rate',
      case when v_completed > 0
        then round((v_responses::numeric / v_completed::numeric) * 100, 1)
        else null
      end,
    'outcomes', jsonb_build_object(
      'solved', v_solved,
      'partly', v_partly,
      'not_solved', v_not_solved
    ),
    'helped', v_helped,
    'themes', v_themes,
    'previous', v_previous
  );
end;
$$;

revoke all on function public.get_my_feedback_summary(integer)
  from public, anon, authenticated;
grant execute on function public.get_my_feedback_summary(integer) to authenticated;

-- ---------------------------------------------------------------------------
-- Admin analytics RPC — cohort suppression below 5 responses
-- ---------------------------------------------------------------------------

create or replace function public.get_feedback_analytics(
  p_days integer default 90,
  p_tutor_id uuid default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_days integer := greatest(7, least(coalesce(p_days, 90), 3650));
  v_start timestamptz;
  v_time_zone text;
  v_eligible integer := 0;
  v_responses integer := 0;
  v_solved integer := 0;
  v_partly integer := 0;
  v_not_solved integer := 0;
  v_suppressed boolean;
  v_helped jsonb := '[]'::jsonb;
  v_partly_reasons jsonb := '[]'::jsonb;
  v_barriers jsonb := '[]'::jsonb;
  v_trend jsonb := '[]'::jsonb;
  v_by_tutor jsonb := '[]'::jsonb;
  v_follow_ups jsonb;
  v_resolutions jsonb := '[]'::jsonb;
  v_tutor record;
  v_t_eligible integer;
  v_t_responses integer;
  v_t_solved integer;
  v_t_partly integer;
  v_t_not_solved integer;
  v_t_active integer;
begin
  if not public.has_permission('feedback.analytics.read') then
    raise exception 'You do not have permission to view feedback analytics.' using errcode = '42501';
  end if;

  v_start := now() - make_interval(days => v_days);

  select coalesce(ss.time_zone, 'UTC')
  into v_time_zone
  from public.scheduling_settings as ss
  where ss.id = true;

  v_time_zone := coalesce(v_time_zone, 'UTC');

  select count(*) into v_eligible
  from public.consultation_feedback_invites as i
  join public.consultations as c on c.id = i.consultation_id
  where i.available_at <= now()
    and c.status = 'completed'::public.consultation_status
    and c.scheduled_at >= v_start
    and c.scheduled_at < now()
    and (p_tutor_id is null or c.assigned_tutor_id = p_tutor_id);

  select
    count(*),
    count(*) filter (where cf.outcome = 'solved'::public.feedback_outcome),
    count(*) filter (where cf.outcome = 'partly'::public.feedback_outcome),
    count(*) filter (where cf.outcome = 'not_solved'::public.feedback_outcome)
  into v_responses, v_solved, v_partly, v_not_solved
  from public.consultation_feedback as cf
  join public.consultations as c on c.id = cf.consultation_id
  where cf.voided_at is null
    and c.scheduled_at >= v_start
    and c.scheduled_at < now()
    and (p_tutor_id is null or cf.tutor_id = p_tutor_id);

  v_suppressed := v_responses < 5;

  if not v_suppressed then
    select coalesce(
      jsonb_agg(
        jsonb_build_object('code', t.code, 'count', t.mention_count)
        order by t.mention_count desc, t.code
      ),
      '[]'::jsonb
    )
    into v_helped
    from (
      select code, count(*)::integer as mention_count
      from public.consultation_feedback as cf
      join public.consultations as c on c.id = cf.consultation_id
      cross join lateral unnest(cf.reason_codes) as code
      where cf.voided_at is null
        and cf.outcome = 'solved'::public.feedback_outcome
        and c.scheduled_at >= v_start
        and c.scheduled_at < now()
        and (p_tutor_id is null or cf.tutor_id = p_tutor_id)
      group by code
    ) as t;

    select coalesce(
      jsonb_agg(
        jsonb_build_object('code', t.code, 'count', t.mention_count)
        order by t.mention_count desc, t.code
      ),
      '[]'::jsonb
    )
    into v_partly_reasons
    from (
      select code, count(*)::integer as mention_count
      from public.consultation_feedback as cf
      join public.consultations as c on c.id = cf.consultation_id
      cross join lateral unnest(cf.reason_codes) as code
      where cf.voided_at is null
        and cf.outcome = 'partly'::public.feedback_outcome
        and c.scheduled_at >= v_start
        and c.scheduled_at < now()
        and (p_tutor_id is null or cf.tutor_id = p_tutor_id)
      group by code
    ) as t;

    select coalesce(
      jsonb_agg(
        jsonb_build_object('code', t.code, 'count', t.mention_count)
        order by t.mention_count desc, t.code
      ),
      '[]'::jsonb
    )
    into v_barriers
    from (
      select code, count(*)::integer as mention_count
      from public.consultation_feedback as cf
      join public.consultations as c on c.id = cf.consultation_id
      cross join lateral unnest(cf.reason_codes) as code
      where cf.voided_at is null
        and cf.outcome = 'not_solved'::public.feedback_outcome
        and c.scheduled_at >= v_start
        and c.scheduled_at < now()
        and (p_tutor_id is null or cf.tutor_id = p_tutor_id)
      group by code
    ) as t;

    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'week_start', t.week_start,
          'solved', t.solved,
          'partly', t.partly,
          'not_solved', t.not_solved
        )
        order by t.week_start
      ),
      '[]'::jsonb
    )
    into v_trend
    from (
      select
        date_trunc('week', (c.scheduled_at at time zone v_time_zone))::date as week_start,
        count(*) filter (where cf.outcome = 'solved'::public.feedback_outcome)::integer as solved,
        count(*) filter (where cf.outcome = 'partly'::public.feedback_outcome)::integer as partly,
        count(*) filter (where cf.outcome = 'not_solved'::public.feedback_outcome)::integer as not_solved
      from public.consultation_feedback as cf
      join public.consultations as c on c.id = cf.consultation_id
      where cf.voided_at is null
        and c.scheduled_at >= v_start
        and c.scheduled_at < now()
        and (p_tutor_id is null or cf.tutor_id = p_tutor_id)
      group by 1
    ) as t;
  end if;

  select jsonb_build_object(
    'open', count(*) filter (where fu.status = 'open'::public.feedback_follow_up_status),
    'contacted', count(*) filter (where fu.status = 'contacted'::public.feedback_follow_up_status),
    'resolved', count(*) filter (where fu.status = 'resolved'::public.feedback_follow_up_status),
    'closed', count(*) filter (where fu.status = 'closed'::public.feedback_follow_up_status),
    'oldest_active_at', min(fu.opened_at) filter (
      where fu.status in (
        'open'::public.feedback_follow_up_status,
        'contacted'::public.feedback_follow_up_status
      )
    )
  )
  into v_follow_ups
  from public.feedback_follow_ups as fu
  join public.consultation_feedback as cf on cf.id = fu.feedback_id
  join public.consultations as c on c.id = cf.consultation_id
  where cf.voided_at is null
    and c.scheduled_at >= v_start
    and c.scheduled_at < now()
    and (p_tutor_id is null or cf.tutor_id = p_tutor_id);

  select coalesce(
    jsonb_agg(
      jsonb_build_object('code', t.resolution_code, 'count', t.resolution_count)
      order by t.resolution_count desc, t.resolution_code
    ),
    '[]'::jsonb
  )
  into v_resolutions
  from (
    select fu.resolution_code, count(*)::integer as resolution_count
    from public.feedback_follow_ups as fu
    join public.consultation_feedback as cf on cf.id = fu.feedback_id
    join public.consultations as c on c.id = cf.consultation_id
    where cf.voided_at is null
      and fu.status = 'resolved'::public.feedback_follow_up_status
      and fu.resolution_code is not null
      and c.scheduled_at >= v_start
      and c.scheduled_at < now()
      and (p_tutor_id is null or cf.tutor_id = p_tutor_id)
    group by fu.resolution_code
  ) as t;

  for v_tutor in
    select distinct
      p.id as tutor_id,
      coalesce(nullif(btrim(p.display_name), ''), 'Tutor') as tutor_name
    from public.profiles as p
    where (p_tutor_id is null or p.id = p_tutor_id)
      and (
        exists (
          select 1
          from public.consultation_feedback as cf
          join public.consultations as c on c.id = cf.consultation_id
          where cf.tutor_id = p.id
            and cf.voided_at is null
            and c.scheduled_at >= v_start
            and c.scheduled_at < now()
        )
        or exists (
          select 1
          from public.consultation_feedback_invites as i
          join public.consultations as c on c.id = i.consultation_id
          where c.assigned_tutor_id = p.id
            and c.status = 'completed'::public.consultation_status
            and i.available_at <= now()
            and c.scheduled_at >= v_start
            and c.scheduled_at < now()
        )
      )
    order by 2, 1
  loop
    select count(*) into v_t_eligible
    from public.consultation_feedback_invites as i
    join public.consultations as c on c.id = i.consultation_id
    where i.available_at <= now()
      and c.status = 'completed'::public.consultation_status
      and c.assigned_tutor_id = v_tutor.tutor_id
      and c.scheduled_at >= v_start
      and c.scheduled_at < now();

    select
      count(*),
      count(*) filter (where cf.outcome = 'solved'::public.feedback_outcome),
      count(*) filter (where cf.outcome = 'partly'::public.feedback_outcome),
      count(*) filter (where cf.outcome = 'not_solved'::public.feedback_outcome)
    into v_t_responses, v_t_solved, v_t_partly, v_t_not_solved
    from public.consultation_feedback as cf
    join public.consultations as c on c.id = cf.consultation_id
    where cf.tutor_id = v_tutor.tutor_id
      and cf.voided_at is null
      and c.scheduled_at >= v_start
      and c.scheduled_at < now();

    select count(*) into v_t_active
    from public.feedback_follow_ups as fu
    join public.consultation_feedback as cf on cf.id = fu.feedback_id
    join public.consultations as c on c.id = cf.consultation_id
    where cf.tutor_id = v_tutor.tutor_id
      and cf.voided_at is null
      and fu.status in (
        'open'::public.feedback_follow_up_status,
        'contacted'::public.feedback_follow_up_status
      )
      and c.scheduled_at >= v_start
      and c.scheduled_at < now();

    v_by_tutor := v_by_tutor || jsonb_build_array(
      jsonb_build_object(
        'tutor_id', v_tutor.tutor_id,
        'tutor_name', v_tutor.tutor_name,
        'eligible_count', v_t_eligible,
        'response_count', v_t_responses,
        'suppressed', v_t_responses < 5,
        'outcomes',
          case when v_t_responses >= 5 then
            jsonb_build_object(
              'solved', v_t_solved,
              'partly', v_t_partly,
              'not_solved', v_t_not_solved
            )
          else null end,
        'active_follow_ups', v_t_active
      )
    );
  end loop;

  return jsonb_build_object(
    'period_days', v_days,
    'tutor_id', p_tutor_id,
    'time_zone', v_time_zone,
    'minimum_responses', 5,
    'eligible_count', v_eligible,
    'response_count', v_responses,
    'response_rate',
      case when v_eligible > 0
        then round((v_responses::numeric / v_eligible::numeric) * 100, 1)
        else null
      end,
    'suppressed', v_suppressed,
    'solved_rate',
      case when not v_suppressed
        then round((v_solved::numeric / v_responses::numeric) * 100, 1)
        else null
      end,
    'outcomes',
      case when not v_suppressed then
        jsonb_build_object(
          'solved', v_solved,
          'partly', v_partly,
          'not_solved', v_not_solved
        )
      else null end,
    'helped', v_helped,
    'partly_reasons', v_partly_reasons,
    'barriers', v_barriers,
    'trend', v_trend,
    'follow_ups', v_follow_ups,
    'resolutions', v_resolutions,
    'by_tutor', v_by_tutor,
    'generated_at', now()
  );
end;
$$;

revoke all on function public.get_feedback_analytics(integer, uuid)
  from public, anon, authenticated;
grant execute on function public.get_feedback_analytics(integer, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Triage RPCs
-- ---------------------------------------------------------------------------

create or replace function public.list_feedback_responses(
  p_view text default 'all',
  p_limit integer default 20,
  p_offset integer default 0,
  p_days integer default 90,
  p_tutor_id uuid default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_view text := coalesce(nullif(btrim(p_view), ''), 'all');
  v_limit integer := greatest(1, least(coalesce(p_limit, 20), 50));
  v_offset integer := greatest(0, coalesce(p_offset, 0));
  v_days integer := greatest(7, least(coalesce(p_days, 90), 3650));
  v_start timestamptz;
  v_total integer := 0;
  v_items jsonb := '[]'::jsonb;
begin
  if not public.has_permission('feedback.triage') then
    raise exception 'You do not have permission to review feedback.' using errcode = '42501';
  end if;

  if v_view not in ('all', 'help_requested', 'not_solved', 'flagged', 'voided') then
    raise exception 'Choose a valid feedback view.' using errcode = '22023';
  end if;

  v_start := now() - make_interval(days => v_days);

  with scoped as (
    select
      cf.id,
      cf.consultation_id,
      cf.outcome,
      cf.reason_codes,
      cf.comment,
      cf.follow_up_requested,
      cf.flagged_at,
      cf.flag_reason,
      cf.voided_at,
      cf.void_reason,
      cf.created_at,
      cf.updated_at,
      cf.tutor_id,
      coalesce(nullif(btrim(tp.display_name), ''), 'Tutor') as tutor_name,
      coalesce(
        nullif(btrim(sp.display_name), ''),
        nullif(btrim(c.first_name || ' ' || c.last_name), ''),
        'Student'
      ) as student_name,
      su.email::text as student_email,
      c.scheduled_at,
      c.time_zone,
      fu.status as follow_up_status,
      fu.resolution_code,
      fu.opened_at,
      fu.assignee_id,
      coalesce(nullif(btrim(ap.display_name), ''), 'Unassigned') as assignee_name
    from public.consultation_feedback as cf
    join public.consultations as c on c.id = cf.consultation_id
    left join public.profiles as tp on tp.id = cf.tutor_id
    left join public.profiles as sp on sp.id = cf.student_id
    left join auth.users as su on su.id = cf.student_id
    left join public.feedback_follow_ups as fu on fu.feedback_id = cf.id
    left join public.profiles as ap on ap.id = fu.assignee_id
    where c.scheduled_at >= v_start
      and c.scheduled_at < now()
      and (p_tutor_id is null or cf.tutor_id = p_tutor_id)
      and (
        (v_view = 'voided' and cf.voided_at is not null)
        or (v_view <> 'voided' and cf.voided_at is null)
      )
      and (v_view <> 'help_requested' or cf.follow_up_requested)
      and (v_view <> 'not_solved' or cf.outcome = 'not_solved'::public.feedback_outcome)
      and (v_view <> 'flagged' or cf.flagged_at is not null)
  ),
  counted as (
    select count(*)::integer as total from scoped
  ),
  ranked as (
    select
      s.*,
      row_number() over (
        order by
          case
            when v_view = 'help_requested' then
              case s.follow_up_status
                when 'open'::public.feedback_follow_up_status then 0
                when 'contacted'::public.feedback_follow_up_status then 1
                when 'resolved'::public.feedback_follow_up_status then 2
                when 'closed'::public.feedback_follow_up_status then 3
                else 4
              end
            else 0
          end,
          case when v_view = 'help_requested' then s.opened_at end asc nulls last,
          s.created_at desc
      ) as position
    from scoped as s
  ),
  paged as (
    select *
    from ranked
    where position > v_offset
      and position <= v_offset + v_limit
  )
  select
    (select total from counted),
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'feedback_id', p.id,
            'consultation_id', p.consultation_id,
            'outcome', p.outcome,
            'reason_codes', p.reason_codes,
            'comment', p.comment,
            'follow_up_requested', p.follow_up_requested,
            'follow_up_status', p.follow_up_status,
            'resolution_code', p.resolution_code,
            'assignee_name', p.assignee_name,
            'flagged_at', p.flagged_at,
            'flag_reason', p.flag_reason,
            'voided_at', p.voided_at,
            'void_reason', p.void_reason,
            'created_at', p.created_at,
            'updated_at', p.updated_at,
            'tutor_id', p.tutor_id,
            'tutor_name', p.tutor_name,
            'student_name',
              case when p.follow_up_requested then p.student_name else null end,
            'student_email',
              case when p.follow_up_requested then p.student_email else null end,
            'student_hidden', not p.follow_up_requested,
            'scheduled_at', p.scheduled_at,
            'time_zone', p.time_zone,
            'opened_at', p.opened_at
          )
          order by p.position
        )
        from paged as p
      ),
      '[]'::jsonb
    )
  into v_total, v_items
  from counted;

  return jsonb_build_object(
    'view', v_view,
    'limit', v_limit,
    'offset', v_offset,
    'total', coalesce(v_total, 0),
    'items', coalesce(v_items, '[]'::jsonb)
  );
end;
$$;

revoke all on function public.list_feedback_responses(text, integer, integer, integer, uuid)
  from public, anon, authenticated;
grant execute on function public.list_feedback_responses(text, integer, integer, integer, uuid)
  to authenticated;

create or replace function public.get_feedback_case(p_feedback_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  if not public.has_permission('feedback.triage') then
    raise exception 'You do not have permission to review this feedback.' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'feedback',
    jsonb_build_object(
      'id', cf.id,
      'consultation_id', cf.consultation_id,
      'outcome', cf.outcome,
      'reason_codes', cf.reason_codes,
      'comment', cf.comment,
      'follow_up_requested', cf.follow_up_requested,
      'flagged_at', cf.flagged_at,
      'flag_reason', cf.flag_reason,
      'voided_at', cf.voided_at,
      'void_reason', cf.void_reason,
      'created_at', cf.created_at,
      'updated_at', cf.updated_at,
      'can_edit_until', cf.created_at + interval '7 days'
    ),
    'consultation',
    jsonb_build_object(
      'id', c.id,
      'scheduled_at', c.scheduled_at,
      'ends_at', c.ends_at,
      'time_zone', c.time_zone,
      'duration_minutes', c.duration_minutes,
      'status', c.status,
      'brief',
        case
          when public.has_permission('consultation.read.brief') then c.reason
          else null
        end
    ),
    'tutor',
    jsonb_build_object(
      'id', cf.tutor_id,
      'display_name', coalesce(nullif(btrim(tp.display_name), ''), 'Tutor')
    ),
    'student',
      case when cf.follow_up_requested then
        jsonb_build_object(
          'hidden', false,
          'display_name', coalesce(
            nullif(btrim(sp.display_name), ''),
            nullif(btrim(c.first_name || ' ' || c.last_name), ''),
            'Student'
          ),
          'email', su.email::text
        )
      else
        jsonb_build_object('hidden', true, 'display_name', null, 'email', null)
      end,
    'follow_up',
      (
        select jsonb_build_object(
          'feedback_id', fu.feedback_id,
          'status', fu.status,
          'assignee_id', fu.assignee_id,
          'assignee_name',
            coalesce(nullif(btrim(ap.display_name), ''), 'Unassigned'),
          'resolution_code', fu.resolution_code,
          'resolution_note', fu.resolution_note,
          'opened_at', fu.opened_at,
          'first_contacted_at', fu.first_contacted_at,
          'closed_at', fu.closed_at,
          'updated_at', fu.updated_at
        )
        from public.feedback_follow_ups as fu
        left join public.profiles as ap on ap.id = fu.assignee_id
        where fu.feedback_id = cf.id
      ),
    'notes',
      coalesce(
        (
          select jsonb_agg(
            jsonb_build_object(
              'id', fn.id,
              'author_name', coalesce(nullif(btrim(np.display_name), ''), 'Admin'),
              'body', fn.body,
              'created_at', fn.created_at
            )
            order by fn.created_at asc
          )
          from public.feedback_follow_up_notes as fn
          left join public.profiles as np on np.id = fn.author_id
          where fn.feedback_id = cf.id
        ),
        '[]'::jsonb
      )
  )
  into v_result
  from public.consultation_feedback as cf
  join public.consultations as c on c.id = cf.consultation_id
  left join public.profiles as tp on tp.id = cf.tutor_id
  left join public.profiles as sp on sp.id = cf.student_id
  left join auth.users as su on su.id = cf.student_id
  where cf.id = p_feedback_id;

  if v_result is null then
    raise exception 'Feedback not found.' using errcode = 'P0002';
  end if;

  return v_result;
end;
$$;

revoke all on function public.get_feedback_case(uuid) from public, anon, authenticated;
grant execute on function public.get_feedback_case(uuid) to authenticated;

create or replace function public.reveal_feedback_student(
  p_feedback_id uuid,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_result jsonb;
begin
  if not public.has_permission('feedback.triage') then
    raise exception 'You do not have permission to reveal student identity.' using errcode = '42501';
  end if;

  if v_reason is null or char_length(v_reason) < 3 or char_length(v_reason) > 300 then
    raise exception 'Give a short reason for revealing the student.' using errcode = '22023';
  end if;

  select jsonb_build_object(
    'feedback_id', cf.id,
    'display_name', coalesce(
      nullif(btrim(sp.display_name), ''),
      nullif(btrim(c.first_name || ' ' || c.last_name), ''),
      'Student'
    ),
    'email', su.email::text
  )
  into v_result
  from public.consultation_feedback as cf
  join public.consultations as c on c.id = cf.consultation_id
  left join public.profiles as sp on sp.id = cf.student_id
  left join auth.users as su on su.id = cf.student_id
  where cf.id = p_feedback_id;

  if v_result is null then
    raise exception 'Feedback not found.' using errcode = 'P0002';
  end if;

  perform public.write_audit_event(
    'feedback.identity_revealed',
    'consultation_feedback',
    p_feedback_id,
    jsonb_build_object('reason', v_reason)
  );

  return v_result;
end;
$$;

revoke all on function public.reveal_feedback_student(uuid, text)
  from public, anon, authenticated;
grant execute on function public.reveal_feedback_student(uuid, text) to authenticated;

create or replace function public.set_feedback_flag(
  p_feedback_id uuid,
  p_flagged boolean,
  p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_feedback public.consultation_feedback;
begin
  if not public.has_permission('feedback.triage') then
    raise exception 'You do not have permission to flag feedback.' using errcode = '42501';
  end if;

  select * into v_feedback
  from public.consultation_feedback as cf
  where cf.id = p_feedback_id
  for update;

  if not found then
    raise exception 'Feedback not found.' using errcode = 'P0002';
  end if;

  if v_feedback.voided_at is not null then
    raise exception 'Voided feedback cannot be flagged.' using errcode = 'P0001';
  end if;

  if p_flagged then
    if v_reason is null or char_length(v_reason) < 3 or char_length(v_reason) > 300 then
      raise exception 'Give a short reason for flagging this feedback.' using errcode = '22023';
    end if;

    update public.consultation_feedback
    set flagged_at = now(),
        flagged_by = auth.uid(),
        flag_reason = v_reason
    where id = p_feedback_id;

    perform public.write_audit_event(
      'feedback.flagged',
      'consultation_feedback',
      p_feedback_id,
      jsonb_build_object('reason', v_reason)
    );
  else
    update public.consultation_feedback
    set flagged_at = null,
        flagged_by = null,
        flag_reason = null
    where id = p_feedback_id;

    perform public.write_audit_event(
      'feedback.unflagged',
      'consultation_feedback',
      p_feedback_id,
      '{}'::jsonb
    );
  end if;
end;
$$;

revoke all on function public.set_feedback_flag(uuid, boolean, text)
  from public, anon, authenticated;
grant execute on function public.set_feedback_flag(uuid, boolean, text) to authenticated;

create or replace function public.void_consultation_feedback(
  p_feedback_id uuid,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_feedback public.consultation_feedback;
begin
  if not public.has_permission('feedback.triage') then
    raise exception 'You do not have permission to void feedback.' using errcode = '42501';
  end if;

  if v_reason is null or char_length(v_reason) < 3 or char_length(v_reason) > 300 then
    raise exception 'Give a short reason for voiding this feedback.' using errcode = '22023';
  end if;

  select * into v_feedback
  from public.consultation_feedback as cf
  where cf.id = p_feedback_id
  for update;

  if not found then
    raise exception 'Feedback not found.' using errcode = 'P0002';
  end if;

  if v_feedback.voided_at is not null then
    raise exception 'Feedback is already voided.' using errcode = 'P0001';
  end if;

  update public.consultation_feedback
  set voided_at = now(),
      voided_by = auth.uid(),
      void_reason = v_reason
  where id = p_feedback_id;

  update public.feedback_follow_ups
  set status = 'closed'::public.feedback_follow_up_status,
      closed_at = now(),
      resolution_note = coalesce(resolution_note, 'Feedback response was voided.')
  where feedback_id = p_feedback_id
    and status in (
      'open'::public.feedback_follow_up_status,
      'contacted'::public.feedback_follow_up_status
    );

  perform public.write_audit_event(
    'feedback.voided',
    'consultation_feedback',
    p_feedback_id,
    jsonb_build_object('reason', v_reason)
  );
end;
$$;

revoke all on function public.void_consultation_feedback(uuid, text)
  from public, anon, authenticated;
grant execute on function public.void_consultation_feedback(uuid, text) to authenticated;

create or replace function public.update_feedback_follow_up(
  p_feedback_id uuid,
  p_action text,
  p_resolution_code public.feedback_resolution_code default null,
  p_resolution_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_action text := nullif(btrim(coalesce(p_action, '')), '');
  v_note text := nullif(btrim(coalesce(p_resolution_note, '')), '');
  v_feedback public.consultation_feedback;
  v_case public.feedback_follow_ups;
  v_status public.feedback_follow_up_status;
begin
  if not public.has_permission('feedback.triage') then
    raise exception 'You do not have permission to update feedback follow-ups.' using errcode = '42501';
  end if;

  if v_action not in ('claim', 'contacted', 'resolve', 'close') then
    raise exception 'Choose a valid follow-up action.' using errcode = '22023';
  end if;

  if v_note is not null and char_length(v_note) > 1000 then
    raise exception 'Keep the resolution note to 1,000 characters or fewer.' using errcode = '22023';
  end if;

  select * into v_feedback
  from public.consultation_feedback as cf
  where cf.id = p_feedback_id
  for update;

  if not found then
    raise exception 'Feedback not found.' using errcode = 'P0002';
  end if;

  if v_feedback.voided_at is not null then
    raise exception 'Voided feedback cannot be updated.' using errcode = 'P0001';
  end if;

  select * into v_case
  from public.feedback_follow_ups as fu
  where fu.feedback_id = p_feedback_id
  for update;

  if not found then
    raise exception 'This feedback does not have an open follow-up request.' using errcode = 'P0001';
  end if;

  if v_action = 'claim' then
    if v_case.status not in (
      'open'::public.feedback_follow_up_status,
      'contacted'::public.feedback_follow_up_status
    ) then
      raise exception 'Only open or contacted follow-ups can be claimed.' using errcode = 'P0001';
    end if;

    update public.feedback_follow_ups
    set assignee_id = auth.uid()
    where feedback_id = p_feedback_id
    returning * into v_case;

  elsif v_action = 'contacted' then
    if v_case.status not in (
      'open'::public.feedback_follow_up_status,
      'contacted'::public.feedback_follow_up_status
    ) then
      raise exception 'Closed follow-ups cannot be marked contacted.' using errcode = 'P0001';
    end if;

    update public.feedback_follow_ups
    set status = 'contacted'::public.feedback_follow_up_status,
        assignee_id = coalesce(assignee_id, auth.uid()),
        first_contacted_at = coalesce(first_contacted_at, now()),
        resolution_note = coalesce(v_note, resolution_note)
    where feedback_id = p_feedback_id
    returning * into v_case;

  elsif v_action = 'resolve' then
    if v_case.status = 'closed'::public.feedback_follow_up_status then
      raise exception 'Closed follow-ups cannot be resolved.' using errcode = 'P0001';
    end if;

    if p_resolution_code is null then
      raise exception 'Choose how this follow-up was resolved.' using errcode = '22023';
    end if;

    update public.feedback_follow_ups
    set status = 'resolved'::public.feedback_follow_up_status,
        assignee_id = coalesce(assignee_id, auth.uid()),
        first_contacted_at = coalesce(first_contacted_at, now()),
        closed_at = now(),
        resolution_code = p_resolution_code,
        resolution_note = coalesce(v_note, resolution_note)
    where feedback_id = p_feedback_id
    returning * into v_case;

  else
    if v_case.status = 'closed'::public.feedback_follow_up_status then
      raise exception 'This follow-up is already closed.' using errcode = 'P0001';
    end if;

    if p_resolution_code is null and v_note is null then
      raise exception 'Add a note or choose a resolution before closing.' using errcode = '22023';
    end if;

    update public.feedback_follow_ups
    set status = 'closed'::public.feedback_follow_up_status,
        assignee_id = coalesce(assignee_id, auth.uid()),
        first_contacted_at = coalesce(first_contacted_at, now()),
        closed_at = now(),
        resolution_code = p_resolution_code,
        resolution_note = coalesce(v_note, resolution_note)
    where feedback_id = p_feedback_id
    returning * into v_case;
  end if;

  v_status := v_case.status;

  perform public.write_audit_event(
    'feedback.follow_up_' || v_action,
    'consultation_feedback',
    p_feedback_id,
    jsonb_build_object(
      'status', v_status,
      'resolution_code', v_case.resolution_code
    )
  );

  return jsonb_build_object(
    'feedback_id', v_case.feedback_id,
    'status', v_case.status,
    'assignee_id', v_case.assignee_id,
    'resolution_code', v_case.resolution_code,
    'resolution_note', v_case.resolution_note,
    'opened_at', v_case.opened_at,
    'first_contacted_at', v_case.first_contacted_at,
    'closed_at', v_case.closed_at,
    'updated_at', v_case.updated_at
  );
end;
$$;

revoke all on function public.update_feedback_follow_up(
  uuid, text, public.feedback_resolution_code, text
) from public, anon, authenticated;
grant execute on function public.update_feedback_follow_up(
  uuid, text, public.feedback_resolution_code, text
) to authenticated;

create or replace function public.add_feedback_follow_up_note(
  p_feedback_id uuid,
  p_body text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_body text := nullif(btrim(coalesce(p_body, '')), '');
  v_note public.feedback_follow_up_notes;
  v_feedback public.consultation_feedback;
begin
  if not public.has_permission('feedback.triage') then
    raise exception 'You do not have permission to add follow-up notes.' using errcode = '42501';
  end if;

  if v_body is null or char_length(v_body) > 2000 then
    raise exception 'Write a note of 2,000 characters or fewer.' using errcode = '22023';
  end if;

  select * into v_feedback
  from public.consultation_feedback as cf
  where cf.id = p_feedback_id;

  if not found then
    raise exception 'Feedback not found.' using errcode = 'P0002';
  end if;

  if v_feedback.voided_at is not null then
    raise exception 'Voided feedback cannot receive notes.' using errcode = 'P0001';
  end if;

  if not exists (
    select 1
    from public.feedback_follow_ups as fu
    where fu.feedback_id = p_feedback_id
  ) then
    raise exception 'This feedback does not have a follow-up case.' using errcode = 'P0001';
  end if;

  insert into public.feedback_follow_up_notes (feedback_id, author_id, body)
  values (p_feedback_id, auth.uid(), v_body)
  returning * into v_note;

  perform public.write_audit_event(
    'feedback.follow_up_note_added',
    'consultation_feedback',
    p_feedback_id,
    '{}'::jsonb
  );

  return jsonb_build_object(
    'id', v_note.id,
    'body', v_note.body,
    'created_at', v_note.created_at
  );
end;
$$;

revoke all on function public.add_feedback_follow_up_note(uuid, text)
  from public, anon, authenticated;
grant execute on function public.add_feedback_follow_up_note(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Reminder pass for the outbox worker (service role only)
-- ---------------------------------------------------------------------------

create or replace function public.enqueue_feedback_reminders()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row record;
  v_count integer := 0;
begin
  for v_row in
    select i.consultation_id, i.student_id
    from public.consultation_feedback_invites as i
    join public.consultations as c on c.id = i.consultation_id
    where i.submitted_at is null
      and i.dismissed_at is null
      and i.reminded_at is null
      and i.available_at <= now()
      and i.reminder_due_at <= now()
      and i.expires_at > now()
      and c.status = 'completed'::public.consultation_status
    order by i.reminder_due_at
    limit 200
    for update of i skip locked
  loop
    update public.consultation_feedback_invites
    set reminded_at = now()
    where consultation_id = v_row.consultation_id;

    perform public.notify_user(
      v_row.student_id,
      'consultation.feedback_reminder',
      'Still time to tell us how it went',
      'Did your consultation solve your problem? Share your answer while the feedback window is open.',
      v_row.consultation_id,
      '/feedback/' || v_row.consultation_id::text
    );

    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

revoke all on function public.enqueue_feedback_reminders()
  from public, anon, authenticated;
grant execute on function public.enqueue_feedback_reminders() to service_role;

-- ---------------------------------------------------------------------------
-- Rate limits for feedback save and triage actions
-- ---------------------------------------------------------------------------

create or replace function public.consume_rate_limit(p_action text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_limit integer;
  v_window_start timestamptz;
  v_hits integer;
begin
  if v_user_id is null then
    return false;
  end if;

  case p_action
    when 'consultation_create' then
      v_limit := 30;
    when 'consultation_update' then
      v_limit := 120;
    when 'assistant_brief' then
      v_limit := 20;
    when 'assistant_feedback' then
      v_limit := 60;
    when 'leave_request' then
      v_limit := 30;
    when 'cover_request' then
      v_limit := 60;
    when 'consultation_outcome' then
      v_limit := 120;
    when 'assignment' then
      v_limit := 120;
    when 'availability_update' then
      v_limit := 60;
    when 'person_manage' then
      v_limit := 120;
    when 'settings_update' then
      v_limit := 60;
    when 'notes_write' then
      v_limit := 240;
    when 'feedback_save' then
      v_limit := 30;
    when 'feedback_triage' then
      v_limit := 240;
    else
      return false;
  end case;

  v_window_start := pg_catalog.date_trunc('hour', pg_catalog.now());

  insert into public.rate_limit_windows as rl (user_id, action, window_start, hits)
  values (v_user_id, p_action, v_window_start, 1)
  on conflict (user_id, action, window_start)
  do update set hits = rl.hits + 1
  returning hits into v_hits;

  delete from public.rate_limit_windows
  where user_id = v_user_id
    and window_start < pg_catalog.now() - interval '2 hours';

  return v_hits <= v_limit;
end;
$$;

comment on function public.consume_rate_limit(text) is
  'Atomically counts one attempt for the caller in its hourly window. Allowed actions: consultation_create (30), consultation_update (120), assistant_brief (20), assistant_feedback (60), leave_request (30), cover_request (60), consultation_outcome (120), assignment (120), availability_update (60), person_manage (120), settings_update (60), notes_write (240), feedback_save (30), feedback_triage (240).';

revoke all on function public.consume_rate_limit(text) from public, anon, authenticated;
grant execute on function public.consume_rate_limit(text) to authenticated;
