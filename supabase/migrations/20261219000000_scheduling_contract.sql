-- Contour Mini-LMS — scheduling contract:
--   * organisation scheduling settings (single row, read via RPC);
--   * booking timezone and duration on consultations;
--   * database-enforced booking policy (lead time, horizon, opening hours,
--     timezone validity and per-student overlap prevention);
--   * idempotency key support for booking creation.

-- ---------------------------------------------------------------------------
-- Scheduling settings (single row, read-only to signed-in users)
-- ---------------------------------------------------------------------------

create table public.scheduling_settings (
  id boolean primary key default true check (id),
  time_zone text not null default 'Australia/Melbourne',
  open_time time without time zone not null default '08:00',
  close_time time without time zone not null default '20:00',
  open_weekdays smallint[] not null default '{1,2,3,4,5,6}',
  min_notice_minutes integer not null default 60
    check (min_notice_minutes between 0 and 10080),
  max_horizon_days integer not null default 180
    check (max_horizon_days between 1 and 365),
  default_duration_minutes smallint not null default 60
    check (default_duration_minutes between 15 and 480),
  min_duration_minutes smallint not null default 30
    check (min_duration_minutes between 15 and 480),
  max_duration_minutes smallint not null default 120
    check (max_duration_minutes between 15 and 480),
  slot_step_minutes smallint not null default 15
    check (slot_step_minutes between 5 and 60),
  constraint scheduling_settings_hours_valid check (open_time < close_time),
  constraint scheduling_settings_duration_valid check (
    default_duration_minutes between min_duration_minutes and max_duration_minutes
  ),
  constraint scheduling_settings_weekdays_valid check (
    open_weekdays <@ array[1, 2, 3, 4, 5, 6, 7]::smallint[]
    and cardinality(open_weekdays) > 0
  )
);

comment on table public.scheduling_settings is
  'Single-row booking policy. Read by get_scheduling_settings(); only trusted SQL (migrations/service role) can change it.';

insert into public.scheduling_settings (id) values (true)
on conflict (id) do nothing;

alter table public.scheduling_settings enable row level security;
revoke all on table public.scheduling_settings from public, anon, authenticated;

create or replace function public.validate_scheduling_settings()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (
    select 1
    from pg_catalog.pg_timezone_names
    where name = new.time_zone
  ) then
    raise exception 'Choose a valid time zone.'
      using errcode = '23514',
            constraint = 'scheduling_settings_time_zone_valid';
  end if;

  return new;
end;
$$;

revoke all on function public.validate_scheduling_settings() from public, anon, authenticated;

create trigger scheduling_settings_validate
  before insert or update on public.scheduling_settings
  for each row
  execute function public.validate_scheduling_settings();

create or replace function public.get_scheduling_settings()
returns public.scheduling_settings
language sql
stable
security definer
set search_path = ''
as $$
  select s
  from public.scheduling_settings as s
  where s.id = true;
$$;

comment on function public.get_scheduling_settings() is
  'Returns the single scheduling policy row to signed-in users.';

revoke all on function public.get_scheduling_settings() from public, anon, authenticated;
grant execute on function public.get_scheduling_settings() to authenticated;

-- ---------------------------------------------------------------------------
-- Consultation booking metadata
-- ---------------------------------------------------------------------------

alter table public.consultations
  add column time_zone text not null default 'Australia/Melbourne',
  add column duration_minutes smallint not null default 60;

alter table public.consultations
  add constraint consultations_time_zone_valid
    check (char_length(btrim(time_zone)) between 1 and 64),
  add constraint consultations_duration_valid
    check (duration_minutes between 15 and 480);

comment on column public.consultations.time_zone is
  'IANA timezone the booking was made in (wall-clock context), while scheduled_at stays the authoritative UTC instant.';
comment on column public.consultations.duration_minutes is
  'Consultation length in minutes.';

grant insert (time_zone, duration_minutes)
  on table public.consultations to authenticated;
grant update (time_zone, duration_minutes)
  on table public.consultations to authenticated;

-- ---------------------------------------------------------------------------
-- Booking policy enforcement
-- ---------------------------------------------------------------------------

drop trigger if exists consultations_enforce_future on public.consultations;
drop function if exists public.enforce_future_consultation();

create or replace function public.enforce_consultation_policy()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_settings public.scheduling_settings;
  v_local_start timestamp without time zone;
  v_local_end timestamp without time zone;
  v_local_date date;
  v_weekday smallint;
  v_minutes integer;
begin
  select s.* into v_settings
  from public.scheduling_settings as s
  where s.id = true;

  if v_settings.id is null then
    raise exception 'Scheduling settings are not configured.'
      using errcode = '55000';
  end if;

  if not exists (
    select 1
    from pg_catalog.pg_timezone_names
    where name = new.time_zone
  ) then
    raise exception 'Choose a valid time zone.'
      using errcode = '23514',
            constraint = 'consultations_time_zone_iana';
  end if;

  if new.duration_minutes < v_settings.min_duration_minutes
     or new.duration_minutes > v_settings.max_duration_minutes then
    raise exception 'Choose a valid consultation duration.'
      using errcode = '23514',
            constraint = 'consultations_duration_policy';
  end if;

  -- Trusted writes without an end-user JWT (seed data, fixtures, service role)
  -- are only subject to structural validation above.
  if (select auth.uid()) is null then
    return new;
  end if;

  if new.scheduled_at <= pg_catalog.now() then
    raise exception 'Choose a date and time in the future.'
      using errcode = '23514',
            constraint = 'consultations_scheduled_at_future';
  end if;

  if new.scheduled_at < pg_catalog.now()
     + pg_catalog.make_interval(mins => v_settings.min_notice_minutes) then
    raise exception 'Choose a time at least % minutes from now.',
      v_settings.min_notice_minutes
      using errcode = '23514',
            constraint = 'consultations_min_notice';
  end if;

  if new.scheduled_at > pg_catalog.now()
     + pg_catalog.make_interval(days => v_settings.max_horizon_days) then
    raise exception 'Choose a date within the next % days.',
      v_settings.max_horizon_days
      using errcode = '23514',
            constraint = 'consultations_max_horizon';
  end if;

  v_local_start := new.scheduled_at at time zone v_settings.time_zone;
  v_local_date := v_local_start::date;
  v_weekday := pg_catalog.date_part('isodow', v_local_start)::smallint;
  v_local_end := v_local_start
    + pg_catalog.make_interval(mins => new.duration_minutes);

  if not (v_weekday = any (v_settings.open_weekdays)) then
    raise exception 'Choose a day when consultations are available.'
      using errcode = '23514',
            constraint = 'consultations_open_weekday';
  end if;

  if v_local_start::time < v_settings.open_time
     or v_local_end > (v_local_date + v_settings.close_time) then
    raise exception 'Choose a time during consultation hours.'
      using errcode = '23514',
            constraint = 'consultations_open_hours';
  end if;

  if new.status = 'scheduled'::public.consultation_status then
    select 1
    into v_minutes
    from public.consultations as c
    where c.student_id = new.student_id
      and c.id <> new.id
      and c.status = 'scheduled'::public.consultation_status
      and pg_catalog.tstzrange(
            c.scheduled_at,
            c.scheduled_at + pg_catalog.make_interval(mins => c.duration_minutes),
            '[)'
          ) && pg_catalog.tstzrange(
            new.scheduled_at,
            new.scheduled_at + pg_catalog.make_interval(mins => new.duration_minutes),
            '[)'
          )
    limit 1;

    if found then
      raise exception 'You already have a consultation at that time.'
        using errcode = '23P01',
              constraint = 'consultations_no_overlap';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_consultation_policy() from public, anon, authenticated;

create trigger consultations_enforce_policy
  before insert or update of scheduled_at, time_zone, duration_minutes
  on public.consultations
  for each row
  execute function public.enforce_consultation_policy();

-- ---------------------------------------------------------------------------
-- Booking idempotency
-- ---------------------------------------------------------------------------

create table public.booking_idempotency_keys (
  user_id uuid not null references auth.users (id) on delete cascade,
  key text not null check (char_length(key) between 1 and 200),
  consultation_id uuid not null references public.consultations (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, key)
);

comment on table public.booking_idempotency_keys is
  'Internal replay protection for POST /api/consultations. No direct client privileges; access via bounded RPCs.';

alter table public.booking_idempotency_keys enable row level security;
revoke all on table public.booking_idempotency_keys from public, anon, authenticated;

create or replace function public.get_idempotent_booking(p_key text)
returns setof public.consultations
language sql
stable
security definer
set search_path = ''
as $$
  select c.*
  from public.booking_idempotency_keys as k
  join public.consultations as c on c.id = k.consultation_id
  where k.user_id = (select auth.uid())
    and k.key = p_key;
$$;

revoke all on function public.get_idempotent_booking(text) from public, anon, authenticated;
grant execute on function public.get_idempotent_booking(text) to authenticated;

create or replace function public.remember_booking_idempotency_key(
  p_key text,
  p_consultation_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    return false;
  end if;

  if not exists (
    select 1
    from public.consultations as c
    where c.id = p_consultation_id
      and c.student_id = v_user_id
  ) then
    return false;
  end if;

  insert into public.booking_idempotency_keys (user_id, key, consultation_id)
  values (v_user_id, p_key, p_consultation_id)
  on conflict (user_id, key) do nothing;

  return found;
end;
$$;

revoke all on function public.remember_booking_idempotency_key(text, uuid)
  from public, anon, authenticated;
grant execute on function public.remember_booking_idempotency_key(text, uuid)
  to authenticated;
