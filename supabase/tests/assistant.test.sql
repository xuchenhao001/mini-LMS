-- pgTAP tests for the pre-booking assistant: knowledge base, retrieval RPC,
-- assistant rate-limit actions and assistant feedback RLS.
-- Run with `pnpm db:test` against the local Supabase stack.
--
-- Everything runs in one transaction and is rolled back at the end. Fixture
-- IDs are chosen far away from the local seed IDs so the suite also passes on
-- a seeded database.

begin;

create extension if not exists pgtap with schema extensions;

select plan(32);

-- ---------------------------------------------------------------------------
-- Fixtures (created as the database owner, which bypasses RLS)
-- ---------------------------------------------------------------------------

insert into auth.users (id, email, raw_user_meta_data, raw_app_meta_data)
values
  (
    'cccccccc-0000-4000-8000-000000000001',
    'assistant-test-a@example.test',
    '{}'::jsonb,
    '{}'::jsonb
  ),
  (
    'cccccccc-0000-4000-8000-000000000002',
    'assistant-test-b@example.test',
    '{}'::jsonb,
    '{}'::jsonb
  );

-- Feedback owned by student B, to prove student A cannot read it.
insert into public.assistant_feedback (user_id, rating, mode, citation_slugs)
values (
  'cccccccc-0000-4000-8000-000000000002',
  1,
  'ai',
  array['ucat-test-format']
);

-- ---------------------------------------------------------------------------
-- Curated catalogue and privileges
-- ---------------------------------------------------------------------------

select cmp_ok(
  (select count(*)::int from public.knowledge_docs),
  '>=',
  20,
  'the curated assistant knowledge docs are seeded'
);

select is(
  (
    select count(*)::int
    from public.knowledge_docs
    where url !~ '^https://'
  ),
  0,
  'every knowledge doc uses an HTTPS URL'
);

select ok(
  has_table_privilege('authenticated', 'public.knowledge_docs', 'SELECT'),
  'authenticated users can read knowledge docs'
);

select ok(
  has_table_privilege('authenticated', 'public.knowledge_chunks', 'SELECT'),
  'authenticated users can read knowledge chunks'
);

select ok(
  not has_table_privilege('authenticated', 'public.knowledge_docs', 'INSERT')
  and not has_table_privilege('authenticated', 'public.knowledge_docs', 'UPDATE')
  and not has_table_privilege('authenticated', 'public.knowledge_docs', 'DELETE'),
  'authenticated users cannot write knowledge docs'
);

select ok(
  not has_table_privilege('authenticated', 'public.knowledge_chunks', 'INSERT')
  and not has_table_privilege('authenticated', 'public.knowledge_chunks', 'UPDATE')
  and not has_table_privilege('authenticated', 'public.knowledge_chunks', 'DELETE'),
  'authenticated users cannot write knowledge chunks'
);

select ok(
  not has_table_privilege('anon', 'public.knowledge_docs', 'SELECT'),
  'anon cannot read knowledge docs'
);

select ok(
  not has_table_privilege('anon', 'public.knowledge_chunks', 'SELECT'),
  'anon cannot read knowledge chunks'
);

select ok(
  has_function_privilege(
    'authenticated',
    'public.search_knowledge_chunks(text, integer)',
    'EXECUTE'
  ),
  'authenticated users can execute search_knowledge_chunks()'
);

select ok(
  not has_function_privilege(
    'anon',
    'public.search_knowledge_chunks(text, integer)',
    'EXECUTE'
  ),
  'anon cannot execute search_knowledge_chunks()'
);

select ok(
  has_table_privilege('authenticated', 'public.assistant_feedback', 'SELECT'),
  'authenticated users can read their own feedback rows'
);

select ok(
  has_column_privilege('authenticated', 'public.assistant_feedback', 'user_id', 'INSERT')
  and has_column_privilege('authenticated', 'public.assistant_feedback', 'rating', 'INSERT')
  and has_column_privilege('authenticated', 'public.assistant_feedback', 'mode', 'INSERT')
  and has_column_privilege('authenticated', 'public.assistant_feedback', 'citation_slugs', 'INSERT')
  and not has_column_privilege('authenticated', 'public.assistant_feedback', 'id', 'INSERT')
  and not has_column_privilege('authenticated', 'public.assistant_feedback', 'created_at', 'INSERT'),
  'authenticated users can insert only the feedback columns they own'
);

select ok(
  not has_table_privilege('authenticated', 'public.assistant_feedback', 'UPDATE')
  and not has_table_privilege('authenticated', 'public.assistant_feedback', 'DELETE'),
  'authenticated users cannot update or delete feedback'
);

select ok(
  not has_table_privilege('anon', 'public.assistant_feedback', 'SELECT')
  and not has_column_privilege('anon', 'public.assistant_feedback', 'rating', 'INSERT'),
  'anon cannot read or write assistant feedback'
);

-- ---------------------------------------------------------------------------
-- Signed-in retrieval, rate limits and feedback RLS
-- ---------------------------------------------------------------------------

set local role authenticated;
set local request.jwt.claim.sub = 'cccccccc-0000-4000-8000-000000000001';

select ok(
  exists (
    select 1
    from public.search_knowledge_chunks(
      'Maths Methods 1/2 calculus and SAC preparation',
      8
    ) as result
    where result.slug = 'vce-mathematical-methods'
  ),
  'a methods brief retrieves the VCE Mathematical Methods doc'
);

select ok(
  not exists (
    select 1
    from public.search_knowledge_chunks(
      'Maths Methods 1/2 calculus and SAC preparation',
      8
    ) as result
    where result.url !~ '^https://'
  ),
  'search results only contain HTTPS URLs'
);

select ok(
  exists (
    select 1
    from public.search_knowledge_chunks('UCAT timing verbal reasoning', 8) as result
    where result.slug = 'ucat-test-format'
  ),
  'a UCAT brief retrieves the UCAT test format doc'
);

select is(
  (select count(*)::int from public.search_knowledge_chunks('', 5)),
  0,
  'an empty query returns no chunks'
);

select ok(
  (
    select count(*)::int
    from public.search_knowledge_chunks('Maths Methods calculus', 2)
  ) <= 2,
  'search_knowledge_chunks() honours the requested limit'
);

select is(
  (
    select count(*)::int
    from (
      select public.consume_rate_limit('assistant_brief') as allowed
      from generate_series(1, 25)
    ) as attempts
    where allowed
  ),
  20,
  'assistant_brief allows 20 attempts per hourly window'
);

select is(
  (
    select count(*)::int
    from (
      select public.consume_rate_limit('assistant_feedback') as allowed
      from generate_series(1, 65)
    ) as attempts
    where allowed
  ),
  60,
  'assistant_feedback allows 60 attempts per hourly window'
);

select is(
  (select public.consume_rate_limit('assistant_unknown')),
  false,
  'unknown assistant rate-limit actions are rejected'
);

select lives_ok(
  $$
    insert into public.assistant_feedback (user_id, rating, mode, citation_slugs)
    values (
      'cccccccc-0000-4000-8000-000000000001',
      1,
      'ai',
      array['vce-mathematical-methods']
    )
  $$,
  'a signed-in user can record feedback for themselves'
);

select is(
  (select count(*)::int from public.assistant_feedback),
  1,
  'feedback RLS shows users only their own rows'
);

select throws_ok(
  $$
    insert into public.assistant_feedback (user_id, rating, mode, citation_slugs)
    values (
      'cccccccc-0000-4000-8000-000000000002',
      -1,
      'fallback',
      '{}'
    )
  $$,
  '42501'::char(5),
  null,
  'a signed-in user cannot record feedback for another user'
);

select throws_ok(
  $$update public.assistant_feedback set rating = -1$$,
  '42501'::char(5),
  null,
  'signed-in users cannot update feedback'
);

select throws_ok(
  $$delete from public.assistant_feedback$$,
  '42501'::char(5),
  null,
  'signed-in users cannot delete feedback'
);

-- ---------------------------------------------------------------------------
-- Constraints and anonymous access
-- ---------------------------------------------------------------------------

reset role;

select throws_ok(
  $$
    insert into public.assistant_feedback (user_id, rating, mode, citation_slugs)
    values ('cccccccc-0000-4000-8000-000000000001', 0, 'ai', '{}')
  $$,
  '23514'::char(5),
  null,
  'feedback rating must be 1 or -1'
);

select throws_ok(
  $$
    insert into public.assistant_feedback (user_id, rating, mode, citation_slugs)
    values ('cccccccc-0000-4000-8000-000000000001', 1, 'manual', '{}')
  $$,
  '23514'::char(5),
  null,
  'feedback mode must be ai or fallback'
);

select throws_ok(
  $$
    insert into public.assistant_feedback (user_id, rating, mode, citation_slugs)
    values (
      'cccccccc-0000-4000-8000-000000000001',
      1,
      'ai',
      array['vce-mathematical-methods', null]::text[]
    )
  $$,
  '23514'::char(5),
  null,
  'feedback citation slugs cannot contain null'
);

set local role anon;
set local request.jwt.claim.sub = '';

select throws_ok(
  $$select count(*) from public.knowledge_docs$$,
  '42501'::char(5),
  null,
  'anon cannot read knowledge docs through the API'
);

select throws_ok(
  $$select * from public.search_knowledge_chunks('calculus', 5)$$,
  '42501'::char(5),
  null,
  'anon cannot call search_knowledge_chunks()'
);

reset role;

select * from finish();

rollback;
