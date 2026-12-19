-- Contour Mini-LMS — RBAC and tutor operations schema.
--
-- Breaking role-model upgrade (no legacy data preservation required):
--   * profiles.display_name for staff/student presentation;
--   * roles / permissions / role_permissions / user_roles (composable RBAC);
--   * audit_events, notifications and transactional notification_outbox;
--   * tutor profile activation, availability rules, time off and cover requests;
--   * consultation assignment (assigned_tutor_id), stored ends_at and private notes.

set search_path = public, extensions, pg_catalog;

create extension if not exists btree_gist with schema extensions;

-- ---------------------------------------------------------------------------
-- Profiles
-- ---------------------------------------------------------------------------

alter table public.profiles
  add column display_name text not null default ''
    check (char_length(btrim(display_name)) <= 120);

update public.profiles as p
set display_name = left(
  coalesce(
    nullif(split_part(coalesce(u.email, ''), '@', 1), ''),
    'User'
  ),
  120
)
from auth.users as u
where u.id = p.id
  and p.display_name = '';

-- ---------------------------------------------------------------------------
-- RBAC tables
-- ---------------------------------------------------------------------------

create table public.roles (
  code text primary key
    check (code ~ '^[a-z][a-z0-9_]{0,39}$'),
  label text not null
    check (char_length(btrim(label)) between 1 and 80),
  description text not null default '',
  created_at timestamptz not null default now()
);

comment on table public.roles is
  'Application role bundles (code-versioned via migrations). Assigned through user_roles.';

create table public.permissions (
  code text primary key
    check (code ~ '^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*){1,4}$'),
  description text not null
    check (char_length(btrim(description)) between 1 and 240),
  created_at timestamptz not null default now()
);

comment on table public.permissions is
  'Capability codes checked by RLS policies, RPCs and server guards. Codes describe actions, not UI.';

create table public.role_permissions (
  role_code text not null references public.roles (code) on delete cascade,
  permission_code text not null references public.permissions (code) on delete cascade,
  primary key (role_code, permission_code)
);

create table public.user_roles (
  user_id uuid not null references auth.users (id) on delete cascade,
  role_code text not null references public.roles (code) on delete restrict,
  granted_by uuid references auth.users (id) on delete set null,
  granted_at timestamptz not null default now(),
  primary key (user_id, role_code)
);

create index user_roles_role_idx on public.user_roles (role_code);
create index user_roles_granted_by_idx on public.user_roles (granted_by);

alter table public.roles enable row level security;
alter table public.permissions enable row level security;
alter table public.role_permissions enable row level security;
alter table public.user_roles enable row level security;

revoke all on table public.roles, public.permissions, public.role_permissions, public.user_roles
  from public, anon, authenticated;

-- Seed the four composable role bundles.
insert into public.roles (code, label, description) values
  ('student', 'Student', 'Books and manages their own consultations.'),
  ('tutor', 'Tutor', 'Delivers assigned consultations and manages their own schedule.'),
  ('coordinator', 'Coordinator', 'Runs day-to-day scheduling, leave review and cover assignments.'),
  ('admin', 'Admin', 'Manages people, roles, organisation settings and audit.');

insert into public.permissions (code, description) values
  ('consultation.book.own', 'Book a consultation for themselves.'),
  ('consultation.read.own', 'Read consultations they booked.'),
  ('consultation.manage.own', 'Reschedule or cancel their own active consultations.'),
  ('consultation.read.assigned', 'Read consultations assigned to them as a tutor.'),
  ('consultation.manage.assigned', 'Record the outcome of consultations assigned to them.'),
  ('schedule.read.own', 'View their own tutor schedule.'),
  ('availability.manage.own', 'Manage their own recurring tutoring availability.'),
  ('leave.request.own', 'Request, view and cancel their own time off.'),
  ('cover.request.own', 'Request cover for an assigned consultation.'),
  ('notes.manage.own', 'Author private session notes on assigned consultations.'),
  ('team_schedule.read', 'View the team schedule with operational fields.'),
  ('leave.review', 'Approve or decline tutor leave and record leave directly.'),
  ('assignment.manage', 'Assign or reassign consultations and resolve cover requests.'),
  ('cover.manage', 'View and work the cover queue.'),
  ('consultation.read.all', 'Read every consultation across the organisation.'),
  ('consultation.read.brief', 'Read full consultation briefs in operations views.'),
  ('notes.read.all', 'Read private session notes across the organisation.'),
  ('role.manage', 'Grant and revoke application roles and manage tutor activation.'),
  ('settings.manage', 'Update the organisation scheduling policy.'),
  ('audit.read', 'View the audit log.');

insert into public.role_permissions (role_code, permission_code) values
  ('student', 'consultation.book.own'),
  ('student', 'consultation.read.own'),
  ('student', 'consultation.manage.own'),
  ('tutor', 'consultation.read.assigned'),
  ('tutor', 'consultation.manage.assigned'),
  ('tutor', 'schedule.read.own'),
  ('tutor', 'availability.manage.own'),
  ('tutor', 'leave.request.own'),
  ('tutor', 'cover.request.own'),
  ('tutor', 'notes.manage.own'),
  ('coordinator', 'team_schedule.read'),
  ('coordinator', 'leave.review'),
  ('coordinator', 'assignment.manage'),
  ('coordinator', 'cover.manage'),
  ('admin', 'consultation.read.all'),
  ('admin', 'consultation.read.brief'),
  ('admin', 'notes.read.all'),
  ('admin', 'team_schedule.read'),
  ('admin', 'leave.review'),
  ('admin', 'assignment.manage'),
  ('admin', 'cover.manage'),
  ('admin', 'role.manage'),
  ('admin', 'settings.manage'),
  ('admin', 'audit.read');

-- Backfill existing users. Existing admins keep the student capability they had
-- implicitly through the personal booking policies.
insert into public.user_roles (user_id, role_code)
select p.id, 'student'
from public.profiles as p
on conflict (user_id, role_code) do nothing;

insert into public.user_roles (user_id, role_code)
select p.id, 'admin'
from public.profiles as p
where p.role = 'admin'::public.user_role
on conflict (user_id, role_code) do nothing;

-- ---------------------------------------------------------------------------
-- Audit and notifications
-- ---------------------------------------------------------------------------

create table public.audit_events (
  id bigint generated always as identity primary key,
  actor_id uuid references auth.users (id) on delete set null,
  action text not null
    check (char_length(btrim(action)) between 1 and 80),
  entity_type text not null
    check (char_length(btrim(entity_type)) between 1 and 60),
  entity_id uuid,
  metadata jsonb not null default '{}'::jsonb
    check (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz not null default now()
);

create index audit_events_entity_idx
  on public.audit_events (entity_type, entity_id, created_at desc);
create index audit_events_actor_idx
  on public.audit_events (actor_id, created_at desc);
create index audit_events_created_idx
  on public.audit_events (created_at desc, id desc);

comment on table public.audit_events is
  'Append-only audit trail written by security-definer RPCs. No client privileges.';

alter table public.audit_events enable row level security;
revoke all on table public.audit_events from public, anon, authenticated;

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null
    check (char_length(btrim(kind)) between 1 and 80),
  title text not null
    check (char_length(btrim(title)) between 1 and 160),
  body text not null
    check (char_length(btrim(body)) between 1 and 1000),
  consultation_id uuid references public.consultations (id) on delete set null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index notifications_user_created_idx
  on public.notifications (user_id, created_at desc);
create index notifications_user_unread_idx
  on public.notifications (user_id)
  where read_at is null;

alter table public.notifications enable row level security;
revoke all on table public.notifications from public, anon, authenticated;
grant select on table public.notifications to authenticated;

create policy "Users can read their own notifications"
  on public.notifications
  for select
  to authenticated
  using (user_id = (select auth.uid()));

create table public.notification_outbox (
  id bigint generated always as identity primary key,
  notification_id uuid references public.notifications (id) on delete set null,
  recipient_user_id uuid not null references auth.users (id) on delete cascade,
  recipient_email text,
  channel text not null default 'email'
    check (channel in ('email')),
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending'
    check (status in ('pending', 'sent', 'failed')),
  attempts integer not null default 0
    check (attempts >= 0),
  next_attempt_at timestamptz not null default now(),
  last_error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);

create index notification_outbox_pending_idx
  on public.notification_outbox (status, next_attempt_at)
  where status = 'pending';

comment on table public.notification_outbox is
  'Transactional outbox for notification delivery. Written in the same DB transaction as the event; no client privileges.';

alter table public.notification_outbox enable row level security;
revoke all on table public.notification_outbox from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Tutor profiles, availability, leave and cover
-- ---------------------------------------------------------------------------

create table public.tutor_profiles (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.tutor_profiles is
  'Delivery status for users holding the tutor role. Deactivation blocks new assignments; history is kept.';

alter table public.tutor_profiles enable row level security;
revoke all on table public.tutor_profiles from public, anon, authenticated;

create trigger tutor_profiles_set_updated_at
  before update on public.tutor_profiles
  for each row execute function public.set_updated_at();

create table public.tutor_availability_rules (
  id uuid primary key default gen_random_uuid(),
  tutor_id uuid not null references public.profiles (id) on delete cascade,
  weekday smallint not null
    check (weekday between 1 and 7),
  start_local time without time zone not null,
  end_local time without time zone not null,
  effective_from date not null default current_date,
  effective_to date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tutor_availability_window_valid check (start_local < end_local),
  constraint tutor_availability_effective_valid check (
    effective_to is null or effective_to >= effective_from
  )
);

create index tutor_availability_tutor_idx
  on public.tutor_availability_rules (tutor_id, weekday, start_local);

alter table public.tutor_availability_rules enable row level security;
revoke all on table public.tutor_availability_rules from public, anon, authenticated;

create trigger tutor_availability_rules_set_updated_at
  before update on public.tutor_availability_rules
  for each row execute function public.set_updated_at();

create table public.tutor_time_off (
  id uuid primary key default gen_random_uuid(),
  tutor_id uuid not null references public.profiles (id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  kind text not null default 'planned'
    check (kind in ('planned', 'sick', 'other')),
  note text
    check (note is null or char_length(btrim(note)) <= 500),
  status text not null default 'requested'
    check (status in ('requested', 'approved', 'declined', 'cancelled')),
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tutor_time_off_range_valid check (ends_at > starts_at)
);

create index tutor_time_off_tutor_idx
  on public.tutor_time_off (tutor_id, starts_at, ends_at);
create index tutor_time_off_status_idx
  on public.tutor_time_off (status, starts_at)
  where status in ('requested', 'approved');

alter table public.tutor_time_off enable row level security;
revoke all on table public.tutor_time_off from public, anon, authenticated;

create trigger tutor_time_off_set_updated_at
  before update on public.tutor_time_off
  for each row execute function public.set_updated_at();

create table public.consultation_handoffs (
  id uuid primary key default gen_random_uuid(),
  consultation_id uuid not null references public.consultations (id) on delete cascade,
  requested_by uuid references auth.users (id) on delete set null,
  reason text not null default 'tutor_request'
    check (reason in ('tutor_leave', 'tutor_request', 'admin')),
  note text
    check (note is null or char_length(btrim(note)) <= 500),
  status text not null default 'open'
    check (status in ('open', 'filled', 'withdrawn')),
  resolved_by uuid references auth.users (id) on delete set null,
  resolved_at timestamptz,
  resolved_to_tutor_id uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create unique index consultation_handoffs_one_open_idx
  on public.consultation_handoffs (consultation_id)
  where status = 'open';
create index consultation_handoffs_status_idx
  on public.consultation_handoffs (status, created_at);

alter table public.consultation_handoffs enable row level security;
revoke all on table public.consultation_handoffs from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Consultation assignment, ends_at, notes and indexes
-- ---------------------------------------------------------------------------

alter table public.consultations
  add column assigned_tutor_id uuid references public.profiles (id) on delete restrict,
  add column assigned_at timestamptz,
  add column ends_at timestamptz;

update public.consultations
set ends_at = scheduled_at + (duration_minutes * interval '1 minute')
where ends_at is null;

alter table public.consultations
  alter column ends_at set not null;

create index consultations_assigned_tutor_schedule_idx
  on public.consultations (assigned_tutor_id, scheduled_at);

create table public.consultation_notes (
  id uuid primary key default gen_random_uuid(),
  consultation_id uuid not null references public.consultations (id) on delete cascade,
  author_id uuid not null references auth.users (id) on delete cascade,
  body text not null
    check (char_length(btrim(body)) between 1 and 4000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index consultation_notes_consultation_idx
  on public.consultation_notes (consultation_id, created_at);
create index consultation_notes_author_idx
  on public.consultation_notes (author_id, created_at desc);

alter table public.consultation_notes enable row level security;
revoke all on table public.consultation_notes from public, anon, authenticated;
grant select on table public.consultation_notes to authenticated;

create trigger consultation_notes_set_updated_at
  before update on public.consultation_notes
  for each row execute function public.set_updated_at();
