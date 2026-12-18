-- Contour Mini-LMS — student dashboard status counts.
--
-- `consultation_status_counts()` is RLS-scoped, so for an admin it counts every
-- consultation in the system (used by the admin register). The student
-- dashboard must only count the signed-in user's own bookings regardless of
-- role, so it uses this own-rows-scoped aggregate instead.

create or replace function public.student_consultation_status_counts()
returns table (
  total bigint,
  scheduled bigint,
  completed bigint,
  cancelled bigint
)
language sql
stable
set search_path = ''
as $$
  select
    count(*)::bigint as total,
    (count(*) filter (where c.status = 'scheduled'::public.consultation_status))::bigint as scheduled,
    (count(*) filter (where c.status = 'completed'::public.consultation_status))::bigint as completed,
    (count(*) filter (where c.status = 'cancelled'::public.consultation_status))::bigint as cancelled
  from public.consultations as c
  where c.student_id = (select auth.uid());
$$;

revoke all on function public.student_consultation_status_counts() from public, anon, authenticated;
grant execute on function public.student_consultation_status_counts() to authenticated;
