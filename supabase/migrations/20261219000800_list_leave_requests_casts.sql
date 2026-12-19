-- Contour Mini-LMS — fix auth.users email varchar to text casts in leave list RPC.

create or replace function public.list_leave_requests()
returns table (
  id uuid,
  tutor_id uuid,
  tutor_name text,
  tutor_email text,
  starts_at timestamptz,
  ends_at timestamptz,
  kind text,
  note text,
  status text,
  created_at timestamptz,
  reviewed_at timestamptz,
  reviewed_by_email text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.has_permission('leave.review') then
    raise exception 'You do not have permission to review leave.' using errcode = '42501';
  end if;

  return query
  select
    t.id,
    t.tutor_id,
    coalesce(nullif(p.display_name, ''), 'Tutor')::text,
    u.email::text,
    t.starts_at,
    t.ends_at,
    t.kind,
    t.note,
    t.status,
    t.created_at,
    t.reviewed_at,
    ru.email::text
  from public.tutor_time_off as t
  join public.profiles as p on p.id = t.tutor_id
  left join auth.users as u on u.id = t.tutor_id
  left join auth.users as ru on ru.id = t.reviewed_by
  order by
    case when t.status = 'requested' then 0 else 1 end,
    t.starts_at asc,
    t.created_at desc;
end;
$$;

revoke all on function public.list_leave_requests() from public, anon, authenticated;
grant execute on function public.list_leave_requests() to authenticated;
