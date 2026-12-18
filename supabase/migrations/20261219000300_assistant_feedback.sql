-- Contour Mini-LMS — assistant feedback (thumbs up / down).
--
-- One row per feedback click. Users can read and add only their own rows;
-- there is no update, delete or cross-user read. No student brief text is
-- stored here — only the rating, the response mode and the cited doc slugs.

create table public.assistant_feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  rating smallint not null check (rating in (-1, 1)),
  mode text not null check (mode in ('ai', 'fallback')),
  citation_slugs text[] not null default '{}'::text[]
    check (
      cardinality(citation_slugs) <= 10
      and array_position(citation_slugs, null) is null
    ),
  created_at timestamptz not null default now()
);

comment on table public.assistant_feedback is
  'Thumbs up/down on pre-booking assistant results. Own-row RLS; no brief text is stored.';
comment on column public.assistant_feedback.rating is
  '1 = helpful, -1 = not helpful.';
comment on column public.assistant_feedback.citation_slugs is
  'knowledge_docs.slug values attached to the checked brief, for triage only.';

create index assistant_feedback_user_created_idx
  on public.assistant_feedback (user_id, created_at desc);

alter table public.assistant_feedback enable row level security;

revoke all on table public.assistant_feedback from public, anon, authenticated;
grant select on table public.assistant_feedback to authenticated;
grant insert (user_id, rating, mode, citation_slugs)
  on table public.assistant_feedback to authenticated;

create policy "Users can read their own assistant feedback"
  on public.assistant_feedback
  for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy "Users can record their own assistant feedback"
  on public.assistant_feedback
  for insert
  to authenticated
  with check (user_id = (select auth.uid()));
