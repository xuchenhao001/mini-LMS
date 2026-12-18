-- Contour Mini-LMS — initial schema, role model, triggers and RLS policies.
--
-- Security model in one paragraph:
--   * Auth is Supabase Auth (auth.users). Every authenticated user receives a
--     row in public.profiles through a trigger, always with role = 'student'.
--   * Roles live in the database (`profiles.role`), not in user-editable
--     metadata. Clients can read only their own profile and cannot write it.
--     Admins are promoted through trusted SQL (seed or dashboard SQL editor).
--   * All consultation access goes through PostgREST as the `authenticated`
--     database role. Row Level Security and column-level grants are the
--     authority; application code is a second layer of checks, not the only one.
--   * Admins have a SELECT-only policy across consultations. There is no admin
--     INSERT/UPDATE/DELETE policy, so the admin view is read-only by design.

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------

create type public.user_role as enum ('student', 'admin');

create type public.consultation_status as enum (
  'scheduled',
  'completed',
  'cancelled'
);

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  role public.user_role not null default 'student',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.profiles is
  'One row per Supabase Auth user. Role is the source of truth for authorization.';

create table public.consultations (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles (id) on delete cascade,
  first_name text not null,
  last_name text not null,
  reason text not null,
  scheduled_at timestamptz not null,
  status public.consultation_status not null default 'scheduled',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint consultations_first_name_valid
    check (char_length(btrim(first_name)) between 1 and 80),
  constraint consultations_last_name_valid
    check (char_length(btrim(last_name)) between 1 and 80),
  constraint consultations_reason_valid
    check (char_length(btrim(reason)) between 1 and 1000)
);

comment on table public.consultations is
  'Student consultation bookings. Status is scheduled, completed or cancelled; cancelled rows are kept as history and are immutable to students.';

create index consultations_student_schedule_idx
  on public.consultations (student_id, scheduled_at);

create index consultations_schedule_idx
  on public.consultations (scheduled_at);

-- ---------------------------------------------------------------------------
-- Functions and triggers
-- ---------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = pg_catalog.now();
  return new;
end;
$$;

revoke all on function public.set_updated_at() from public, anon, authenticated;

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row
  execute function public.set_updated_at();

create trigger consultations_set_updated_at
  before update on public.consultations
  for each row
  execute function public.set_updated_at();

-- Creates a student profile for every new Auth user. The role is hard-coded:
-- any role value supplied in raw_user_meta_data or raw_app_meta_data is ignored.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, role)
  values (new.id, 'student'::public.user_role)
  on conflict (id) do nothing;

  return new;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;

-- Backfill profiles for Auth users that already existed before this migration
-- ran (for example when applying the migration to a project with sign-ups).
insert into public.profiles (id)
select id from auth.users
on conflict (id) do nothing;

create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function public.handle_new_user();

-- Role check used by RLS policies. SECURITY DEFINER lets it read profiles
-- without recursing through profiles' own RLS policies. It only answers a
-- boolean question about the current caller and cannot mutate data.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles as p
    where p.id = (select auth.uid())
      and p.role = 'admin'::public.user_role
  );
$$;

revoke all on function public.is_admin() from public, anon, authenticated;
grant execute on function public.is_admin() to authenticated;

-- ---------------------------------------------------------------------------
-- Privileges (least privilege; RLS below is a second, independent gate)
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.consultations enable row level security;

revoke all on table public.profiles from public, anon, authenticated;
revoke all on table public.consultations from public, anon, authenticated;

-- Profiles: read-only to signed-in users, and RLS narrows reads to their own row.
grant select on table public.profiles to authenticated;

-- Consultations:
--   * SELECT all columns (RLS scopes which rows are visible).
--   * INSERT only the booking form fields plus the owner. id, status, created_at
--     and updated_at are left to column defaults and cannot be forged.
--   * UPDATE only scheduled_at and status. Names, reason, owner and timestamps
--     cannot be changed by clients.
--   * No DELETE privilege and no DELETE policy: cancellations are status changes.
grant select on table public.consultations to authenticated;
grant insert (student_id, first_name, last_name, reason, scheduled_at)
  on table public.consultations to authenticated;
grant update (scheduled_at, status)
  on table public.consultations to authenticated;

-- ---------------------------------------------------------------------------
-- Row Level Security policies
-- ---------------------------------------------------------------------------

-- Profiles: a signed-in user can read only their own role row.
create policy "Users can read their own profile"
  on public.profiles
  for select
  to authenticated
  using (id = (select auth.uid()));

-- Consultations: students read their own rows.
create policy "Students can read their own consultations"
  on public.consultations
  for select
  to authenticated
  using (student_id = (select auth.uid()));

-- Admins read every consultation (read-only view).
create policy "Admins can read all consultations"
  on public.consultations
  for select
  to authenticated
  using (public.is_admin());

-- Students book only for themselves. Status is forced to 'scheduled' (also
-- protected by column grants/defaults); cancelled or completed rows cannot be
-- created directly.
create policy "Students can create their own consultations"
  on public.consultations
  for insert
  to authenticated
  with check (
    student_id = (select auth.uid())
    and status = 'scheduled'::public.consultation_status
  );

-- Students can reschedule, complete/incomplete or cancel their own active
-- consultations. A cancelled row is terminal: it no longer satisfies USING,
-- so it cannot be updated again. There is deliberately no admin write policy.
create policy "Students can update their own active consultations"
  on public.consultations
  for update
  to authenticated
  using (
    student_id = (select auth.uid())
    and status <> 'cancelled'::public.consultation_status
  )
  with check (student_id = (select auth.uid()));
