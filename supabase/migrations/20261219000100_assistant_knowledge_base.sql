-- Contour Mini-LMS — pre-booking assistant knowledge base.
--
-- Curated official sources and short original summaries used to ground the
-- assistant's feedback and links. Every URL belongs to the official publisher
-- (VCAA, UCAT ANZ, VTAC, ACARA, universities). Content is managed by
-- migrations only; signed-in users can read it, nobody can write it via the
-- API. Retrieval is deliberately simple: Postgres full-text search ranked with
-- a title/keyword boost over the English stemmed query.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.knowledge_docs (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique
    check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 80),
  title text not null
    check (char_length(btrim(title)) between 1 and 200),
  url text not null unique
    check (url ~ '^https://[^[:space:]]+$' and char_length(url) <= 500),
  source text not null
    check (char_length(btrim(source)) between 1 and 120),
  topic text not null
    check (char_length(btrim(topic)) between 1 and 80),
  keywords text[] not null default '{}'::text[]
    check (cardinality(keywords) <= 40 and array_position(keywords, null) is null),
  last_reviewed date not null default current_date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.knowledge_docs is
  'Curated official sources for the pre-booking assistant. Read-only for signed-in users; content is managed by migrations.';

create table public.knowledge_chunks (
  id uuid primary key default gen_random_uuid(),
  doc_id uuid not null references public.knowledge_docs (id) on delete cascade,
  chunk_index integer not null default 0
    check (chunk_index between 0 and 20),
  content text not null
    check (char_length(btrim(content)) between 30 and 2000),
  tsv tsvector generated always as (to_tsvector('english', content)) stored,
  unique (doc_id, chunk_index)
);

comment on table public.knowledge_chunks is
  'Searchable summaries attached to a knowledge document. The generated tsv column backs full-text retrieval.';

create index knowledge_chunks_tsv_idx on public.knowledge_chunks using gin (tsv);
create index knowledge_chunks_doc_id_idx on public.knowledge_chunks (doc_id);

create trigger knowledge_docs_set_updated_at
  before update on public.knowledge_docs
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Privileges and RLS: read-only catalogue for signed-in users
-- ---------------------------------------------------------------------------

alter table public.knowledge_docs enable row level security;
alter table public.knowledge_chunks enable row level security;

revoke all on table public.knowledge_docs, public.knowledge_chunks
  from public, anon, authenticated;

grant select on table public.knowledge_docs, public.knowledge_chunks
  to authenticated;

create policy "Signed-in users can read knowledge docs"
  on public.knowledge_docs
  for select
  to authenticated
  using (true);

create policy "Signed-in users can read knowledge chunks"
  on public.knowledge_chunks
  for select
  to authenticated
  using (true);

-- ---------------------------------------------------------------------------
-- Retrieval RPC
-- ---------------------------------------------------------------------------
-- Accepts the student's free-text brief, stems it with the English text
-- search configuration, and ranks matching chunks with an OR of the query
-- lexemes (so one unknown word does not hide every relevant chunk) plus a
-- boost when a lexeme appears in the document title or keywords. Security
-- invoker: the caller's SELECT policy and grants still apply.

create or replace function public.search_knowledge_chunks(
  p_query text,
  p_limit integer default 8
)
returns table (
  chunk_id uuid,
  doc_id uuid,
  slug text,
  title text,
  url text,
  source text,
  topic text,
  last_reviewed date,
  content text,
  rank real
)
language sql
stable
security invoker
set search_path = ''
as $$
  with query_terms as (
    select coalesce(array_agg(distinct term), '{}'::text[]) as lexemes
    from pg_catalog.unnest(
      pg_catalog.to_tsvector(
        'english',
        pg_catalog.left(coalesce(p_query, ''), 2000)
      )
    ) as t(term, positions)
  ),
  parsed_query as (
    select
      case
        when pg_catalog.cardinality(lexemes) = 0 then null
        else pg_catalog.to_tsquery(
          'english',
          (
            select pg_catalog.string_agg(
              pg_catalog.quote_literal(term),
              ' | '
            )
            from pg_catalog.unnest(lexemes) as l(term)
          )
        )
      end as tsq,
      lexemes
    from query_terms
  )
  select
    c.id as chunk_id,
    c.doc_id,
    d.slug,
    d.title,
    d.url,
    d.source,
    d.topic,
    d.last_reviewed,
    c.content,
    (
      pg_catalog.ts_rank_cd(c.tsv, q.tsq)
      + 0.5 * (
        select count(*)::real
        from pg_catalog.unnest(q.lexemes) as l(term)
        where pg_catalog.strpos(pg_catalog.lower(d.title), term) > 0
          or exists (
            select 1
            from pg_catalog.unnest(d.keywords) as k(keyword)
            where pg_catalog.to_tsvector('english', k.keyword)
              @@ pg_catalog.to_tsquery('english', term)
          )
      )
    )::real as rank
  from public.knowledge_chunks as c
  join public.knowledge_docs as d on d.id = c.doc_id
  cross join parsed_query as q
  where q.tsq is not null
    and c.tsv @@ q.tsq
  order by rank desc, d.slug asc, c.chunk_index asc, c.id asc
  limit least(greatest(coalesce(p_limit, 8), 1), 20);
$$;

comment on function public.search_knowledge_chunks(text, integer) is
  'Full-text search over curated assistant knowledge chunks. Returns at most 20 ranked chunks for a student brief.';

revoke all on function public.search_knowledge_chunks(text, integer)
  from public, anon, authenticated;
grant execute on function public.search_knowledge_chunks(text, integer)
  to authenticated;

-- ---------------------------------------------------------------------------
-- Curated content
-- ---------------------------------------------------------------------------
-- Original summaries written for this project; each row links to the official
-- publisher page. Review dates record when the source page was last checked.

insert into public.knowledge_docs
  (slug, title, url, source, topic, keywords, last_reviewed)
values
  (
    'vce-study-designs',
    'VCE study designs',
    'https://www.vcaa.vic.edu.au/curriculum/vce-curriculum/vce-study-designs/vce-study-designs',
    'VCAA',
    'VCE curriculum',
    array['vce', 'study design', 'study designs', 'syllabus', 'curriculum', 'units', 'subjects', 'subject guide'],
    date '2026-12-19'
  ),
  (
    'vce-mathematical-methods',
    'VCE Mathematical Methods',
    'https://www.vcaa.vic.edu.au/curriculum/vce-curriculum/vce-study-designs/mathematical-methods/vce-mathematical-methods',
    'VCAA',
    'VCE Mathematics',
    array['maths', 'math', 'methods', 'mathematical methods', 'calculus', 'functions', 'algebra', 'probability', 'statistics', 'sac'],
    date '2026-12-19'
  ),
  (
    'vce-mathematical-methods-exams',
    'VCE Mathematical Methods examinations and reports',
    'https://www.vcaa.vic.edu.au/assessment/vce/examination-specifications-past-examinations-and-examination-reports/mathematical-methods',
    'VCAA',
    'VCE Mathematics',
    array['methods', 'maths', 'exam', 'exams', 'past exams', 'examination', 'reports', 'cas', 'formula sheet'],
    date '2026-12-19'
  ),
  (
    'vce-specialist-mathematics',
    'VCE Specialist Mathematics',
    'https://www.vcaa.vic.edu.au/curriculum/vce-curriculum/vce-study-designs/specialist-mathematics/vce-specialist-mathematics',
    'VCAA',
    'VCE Mathematics',
    array['specialist maths', 'specialist mathematics', 'spesh', 'vectors', 'complex numbers', 'proof', 'matrices', 'graph theory', 'trigonometry', 'sac'],
    date '2026-12-19'
  ),
  (
    'vce-general-mathematics',
    'VCE General Mathematics',
    'https://www.vcaa.vic.edu.au/curriculum/vce-curriculum/vce-study-designs/general-mathematics/vce-general-mathematics',
    'VCAA',
    'VCE Mathematics',
    array['general maths', 'general mathematics', 'further maths', 'further mathematics', 'data', 'matrices', 'networks', 'trigonometry', 'sac'],
    date '2026-12-19'
  ),
  (
    'vce-english-eal',
    'VCE English and EAL',
    'https://www.vcaa.vic.edu.au/curriculum/vce-curriculum/vce-study-designs/english-and-english-additional-language/english-and-english-additional-language-eal',
    'VCAA',
    'VCE English',
    array['english', 'eal', 'essay', 'text response', 'creative writing', 'crafting texts', 'argument', 'analysis', 'language', 'sac', 'text list'],
    date '2026-12-19'
  ),
  (
    'vce-chemistry',
    'VCE Chemistry',
    'https://www.vcaa.vic.edu.au/curriculum/vce-curriculum/vce-study-designs/chemistry/chemistry',
    'VCAA',
    'VCE Science',
    array['chemistry', 'organic', 'fuels', 'electrochemistry', 'stoichiometry', 'periodic table', 'chromatography', 'redox', 'sac'],
    date '2026-12-19'
  ),
  (
    'vce-biology',
    'VCE Biology',
    'https://www.vcaa.vic.edu.au/curriculum/vce-curriculum/vce-study-designs/biology/biology',
    'VCAA',
    'VCE Science',
    array['biology', 'cells', 'genetics', 'dna', 'evolution', 'homeostasis', 'immunity', 'sac', 'investigation'],
    date '2026-12-19'
  ),
  (
    'vce-physics',
    'VCE Physics',
    'https://www.vcaa.vic.edu.au/curriculum/vce-curriculum/vce-study-designs/physics/physics',
    'VCAA',
    'VCE Science',
    array['physics', 'motion', 'forces', 'energy', 'light', 'waves', 'electricity', 'fields', 'circuits', 'sac'],
    date '2026-12-19'
  ),
  (
    'vce-psychology',
    'VCE Psychology',
    'https://www.vcaa.vic.edu.au/curriculum/vce-curriculum/vce-study-designs/psychology/vce-psychology',
    'VCAA',
    'VCE Science',
    array['psychology', 'memory', 'learning', 'brain', 'nervous system', 'sleep', 'stress', 'mental wellbeing', 'research methods', 'sac'],
    date '2026-12-19'
  ),
  (
    'ucat-test-format',
    'UCAT ANZ test format',
    'https://www.ucat.edu.au/about-ucat-anz/test-format/',
    'UCAT ANZ Consortium',
    'UCAT',
    array['ucat', 'test format', 'verbal reasoning', 'decision making', 'quantitative reasoning', 'situational judgement', 'timing', 'score'],
    date '2026-12-19'
  ),
  (
    'ucat-preparation',
    'UCAT ANZ preparation resources',
    'https://www.ucat.edu.au/prepare/preparation-resources/',
    'UCAT ANZ Consortium',
    'UCAT',
    array['ucat', 'prepare', 'preparation', 'study plan', 'preparation plan', 'tutorials', 'practice'],
    date '2026-12-19'
  ),
  (
    'ucat-question-banks-practice',
    'UCAT ANZ question banks and practice tests',
    'https://www.ucat.edu.au/prepare/practice-tests/',
    'UCAT ANZ Consortium',
    'UCAT',
    array['ucat', 'question bank', 'question banks', 'practice test', 'practice tests', 'mock', 'timed', 'official'],
    date '2026-12-19'
  ),
  (
    'ucat-question-tutorials',
    'UCAT ANZ question tutorials',
    'https://www.ucat.edu.au/prepare/question-tutorials/',
    'UCAT ANZ Consortium',
    'UCAT',
    array['ucat', 'tutorials', 'question tutorials', 'strategies', 'verbal reasoning', 'decision making', 'quantitative reasoning', 'situational judgement'],
    date '2026-12-19'
  ),
  (
    'vtac-atar',
    'VTAC results and the ATAR',
    'https://vtac.edu.au/atar',
    'VTAC',
    'Admissions',
    array['atar', 'vtac', 'results', 'scaling', 'study scores', 'preferences', 'offers', 'year 12'],
    date '2026-12-19'
  ),
  (
    'vtac-equity-schemes',
    'VTAC equity schemes (SEAS) and scholarships',
    'https://vtac.edu.au/access/seas',
    'VTAC',
    'Admissions',
    array['seas', 'equity', 'scholarships', 'special consideration', 'vtac', 'access', 'financial hardship', 'disability'],
    date '2026-12-19'
  ),
  (
    'vtac-applying',
    'Applying for tertiary courses through VTAC',
    'https://vtac.edu.au/courses',
    'VTAC',
    'Admissions',
    array['vtac', 'apply', 'application', 'preferences', 'coursesearch', 'offers', 'dates', 'fees', 'change of preference'],
    date '2026-12-19'
  ),
  (
    'vce-command-terms',
    'VCAA glossary of command terms',
    'https://www.vcaa.vic.edu.au/assessment/vce/glossary-command-terms',
    'VCAA',
    'Study skills',
    array['command terms', 'exam questions', 'exam', 'essay', 'short answer', 'define', 'explain', 'analyse', 'evaluate', 'discuss', 'justify', 'compare'],
    date '2026-12-19'
  ),
  (
    'unimelb-academic-skills',
    'University of Melbourne Academic Skills',
    'https://students.unimelb.edu.au/academic-skills',
    'University of Melbourne',
    'Study skills',
    array['study skills', 'academic writing', 'referencing', 'exam preparation', 'time management', 'note taking', 'critical reading', 'university'],
    date '2026-12-19'
  ),
  (
    'monash-learn-hq',
    'Monash Learn HQ',
    'https://www.monash.edu/student-academic-success/learnhq',
    'Monash University',
    'Study skills',
    array['study skills', 'academic writing', 'time management', 'note taking', 'exam preparation', 'assessments', 'university'],
    date '2026-12-19'
  ),
  (
    'deakin-study-support',
    'Deakin study support',
    'https://www.deakin.edu.au/students/study-support',
    'Deakin University',
    'Study skills',
    array['study skills', 'academic writing', 'referencing', 'study support', 'time management', 'note taking', 'university'],
    date '2026-12-19'
  ),
  (
    'australian-curriculum',
    'Australian Curriculum (Foundation to Year 10)',
    'https://www.australiancurriculum.edu.au/',
    'ACARA',
    'School curriculum',
    array['year 7', 'year 8', 'year 9', 'year 10', 'year 11', 'year 12', 'high school', 'curriculum', 'acara', 'english', 'maths', 'science', 'humanities'],
    date '2026-12-19'
  );

insert into public.knowledge_chunks (doc_id, chunk_index, content)
select d.id, v.chunk_index, v.content
from (
  values
    (
      'vce-study-designs',
      0,
      $c$VCAA publishes a study design for every VCE study. A study design sets out the accreditation period, the areas of study and outcomes for Units 1 to 4, the key knowledge and key skills, and how the study is assessed (school-assessed coursework and external examinations). Students and tutors can use it to check exactly what a subject covers in a given unit and which version of the study design applies.$c$
    ),
    (
      'vce-study-designs',
      1,
      $c$When you book help for a VCE subject, useful details include the study name, the unit (1, 2, 3 or 4), the area of study or topic, and the kind of task you are preparing for, such as a SAC, a practice exam or a specific question set. If your school uses a particular text list or timetable, mention that too so your tutor can prepare the right material.$c$
    ),
    (
      'vce-mathematical-methods',
      0,
      $c$VCE Mathematical Methods Units 1 and 2 cover four areas of study: functions, relations and graphs; algebra, number and structure; calculus; and data analysis, probability and statistics. Unit 1 focuses on algebraic functions, while Unit 2 introduces transcendental functions and the calculus of simple algebraic functions, alongside probability and statistics. The study design is accredited from 2023.$c$
    ),
    (
      'vce-mathematical-methods',
      1,
      $c$Units 3 and 4 build on the same areas of study and are assessed through School-assessed Coursework (SACs) and two end-of-year written examinations. Common consultation topics include differentiation and the chain rule, integration, exponential and logarithmic functions, circular functions, probability distributions and statistics. Check the current study design for the exact content and the examination specifications for formats and technology rules.$c$
    ),
    (
      'vce-mathematical-methods-exams',
      0,
      $c$VCAA publishes the examination specifications, sample materials, formula sheets and past examinations with assessment reports for VCE Mathematical Methods. Past exams and examination reports are useful preparation because the reports explain where students commonly lost marks. From 2027, CAS calculators must be placed in the relevant restricted mode for technology-allowed examinations; check the current VCAA page for details.$c$
    ),
    (
      'vce-specialist-mathematics',
      0,
      $c$VCE Specialist Mathematics is accredited from 2023 and extends ideas from Mathematical Methods. Across Units 1 to 4, areas of study include algebra, number and structure (including proof, number and complex numbers), functions, relations and graphs, discrete mathematics (sequences and series, graph theory and logic), space and measurement (trigonometry and vectors), and data analysis, probability and statistics.$c$
    ),
    (
      'vce-specialist-mathematics',
      1,
      $c$Units 3 and 4 combine School-assessed Coursework with external examinations. Common consultation topics include vectors, complex numbers, logic and proof, differential equations, kinematics and statistical inference. Check the VCAA study design and examination specifications for the exact scope of each unit.$c$
    ),
    (
      'vce-general-mathematics',
      0,
      $c$VCE General Mathematics is accredited from 2023. Units 1 and 2 cover data analysis, probability and statistics; algebra, number and structure; functions, relations and graphs; discrete mathematics (including matrices and graphs and networks); and space and measurement including trigonometry. Units 3 and 4 build on these areas with data analysis, matrices, graphs and networks, and modelling tasks.$c$
    ),
    (
      'vce-general-mathematics',
      1,
      $c$Assessment combines School-assessed Coursework with external examinations. When asking for help, mention which unit and topic you are working on, such as bivariate data, matrices, networks or trigonometry, and whether you are preparing for a SAC or an exam.$c$
    ),
    (
      'vce-english-eal',
      0,
      $c$An English sequence is the only compulsory study in the VCE: students must satisfactorily complete at least three units of English, including Units 3 and 4 from any English study. The VCE English and English as an Additional Language (EAL) study design covers Units 1 and 2 from 2023 and Units 3 and 4 from 2024, with a text list published for each year.$c$
    ),
    (
      'vce-english-eal',
      1,
      $c$Units 1 and 2 include Reading and exploring texts, Crafting texts and Exploring argument. Units 3 and 4 include Reading and responding to texts, Creating texts, and analysing argument and persuasive language. Students often ask for help with analytical essays on set texts, creative responses, argument analysis and essay structure.$c$
    ),
    (
      'vce-english-eal',
      2,
      $c$For an English consultation, name the set text or mentor text if relevant, the task type (for example, a text response essay, a creative piece or an argument analysis) and the part you find difficult, such as forming an interpretation, finding evidence or structuring a paragraph.$c$
    ),
    (
      'vce-chemistry',
      0,
      $c$The VCE Chemistry study design covers Units 1 and 2 from 2023 and Units 3 and 4 from 2024. Unit 1 explores how the diversity of materials can be explained, including atomic structure, bonding, carbon compounds and separating mixtures. Unit 2 focuses on how chemicals are measured and analysed. Unit 3 looks at supplying and using energy, including fuels and electrochemical cells, and Unit 4 examines how carbon-based compounds are designed for purpose, including organic families and synthesis pathways.$c$
    ),
    (
      'vce-chemistry',
      1,
      $c$Key science skills are integrated into every outcome, with practical work and scientific investigations. Assessment combines School-assessed Coursework with external examinations. For a chemistry consultation, mention the unit, the topic (for example, redox, stoichiometry or organic reactions) and whether you need help with theory, calculations or practical write-ups.$c$
    ),
    (
      'vce-biology',
      0,
      $c$VCE Biology uses a study design accredited from 2022 covering Units 1 to 4. Each outcome combines key knowledge with key science skills. Scientific investigation moves through phases such as curiosity and observation, developing an investigation question, design, data generation and collection, data analysis and evaluation, and communicating findings. Assessment combines School-assessed Coursework with external examinations.$c$
    ),
    (
      'vce-biology',
      1,
      $c$Across the units, common topics include cells and body systems, genetics and inheritance, biodiversity and evolution, and practical investigations. For a biology consultation, name the unit, the topic, and whether you want to review a concept, prepare for a SAC or get feedback on an investigation report.$c$
    ),
    (
      'vce-physics',
      0,
      $c$The VCE Physics study design covers Units 1 and 2 from 2023 and Units 3 and 4 from 2024. Topics across the units include motion, forces and energy, light and matter, fields, electricity and magnetism. Scientific investigation skills are integrated into learning, including practical work and an investigation that students can design or adapt. Assessment combines School-assessed Coursework with external examinations.$c$
    ),
    (
      'vce-physics',
      1,
      $c$For a physics consultation, mention the unit and the concept or skill you want to work on, such as solving motion problems, understanding electric circuits or writing up an investigation.$c$
    ),
    (
      'vce-psychology',
      0,
      $c$VCE Psychology is accredited from 2023 and covers Units 1 to 4, combining key knowledge with scientific investigation skills. Topics across the units include the brain and nervous system, memory and learning, sleep, stress, mental wellbeing and research methods. Assessment combines School-assessed Coursework with external examinations.$c$
    ),
    (
      'vce-psychology',
      1,
      $c$For a psychology consultation, name the unit and topic (for example, memory models, classical conditioning, sleep or stress), and say whether you want to check your understanding, prepare for a SAC or practise research-methods questions.$c$
    ),
    (
      'ucat-test-format',
      0,
      $c$The UCAT ANZ is a computer-based, multiple-choice admissions test for medicine, dentistry and clinical sciences courses. It has four separately timed subtests: Verbal Reasoning, Decision Making, Quantitative Reasoning and Situational Judgement. Each subtest begins with a timed instruction section, the test takes just under two hours, and each subtest is scored from 300 to 900. The Situational Judgement score is reported separately from the cognitive subtests. The test is delivered in test centres.$c$
    ),
    (
      'ucat-test-format',
      1,
      $c$Test details can change between years, so always check the official test-format page for current timings and question counts. If timing is your concern, say which subtest you are practising (for example, Decision Making or Quantitative Reasoning) and what is slowing you down, such as calculator use, reading speed or pacing.$c$
    ),
    (
      'ucat-preparation',
      0,
      $c$The UCAT ANZ Consortium recommends starting with its official preparation plan and free preparation materials: the Tour Tutorial, Question Tutorials, Question Banks and timed Practice Tests, in that order. The consortium states that it does not work with commercial coaching companies or endorse their materials, and recommends candidates use the official practice materials.$c$
    ),
    (
      'ucat-preparation',
      1,
      $c$A good UCAT consultation brief can name the subtest you are targeting, your test date if booked, the preparation material you are using and the specific difficulty, such as running out of time on Quantitative Reasoning or misreading Verbal Reasoning passages.$c$
    ),
    (
      'ucat-question-banks-practice',
      0,
      $c$The UCAT ANZ website provides official question banks and practice tests that are representative of the live test. Question banks help you become familiar with question types, while practice tests are best used closer to your test date under timed conditions. The website recommends working on a desktop or laptop so the screen matches the real test experience.$c$
    ),
    (
      'ucat-question-banks-practice',
      1,
      $c$Practice tests include a review screen that explains answers, but results are not saved. Question banks do not keep your progress, so note which questions you have attempted. Use them alongside the Question Tutorials before moving on to full timed practice.$c$
    ),
    (
      'ucat-question-tutorials',
      0,
      $c$The official UCAT ANZ question tutorials include general advice and an overview of each subtest, with tips and strategies for each question type. The consortium recommends working through the tutorials before answering questions in the Question Banks. Tutorials are designed to be viewed on a desktop.$c$
    ),
    (
      'vtac-atar',
      0,
      $c$The Australian Tertiary Admission Rank (ATAR) is a rank between 0 and 99.95 in intervals of 0.05, not a score out of 100. It shows a student's achievement relative to other students and is used for tertiary selection. VTAC provides the ATAR for Victorian Year 12 students, along with scaled study scores, and publishes reports on scaling and aggregate-to-ATAR conversion.$c$
    ),
    (
      'vtac-atar',
      1,
      $c$VTAC recommends listing course preferences in the order you most want to study, because institutions can use factors other than the ATAR, such as prerequisites, subject adjustments and equity adjustments. A VTAC application allows eight course preferences. Course ATAR profiles published by institutions show the highest, median and lowest ATARs and selection ranks from previous offers.$c$
    ),
    (
      'vtac-equity-schemes',
      0,
      $c$The Special Entry Access Scheme (SEAS) is part of VTAC's equity schemes and scholarships application. It lets institutions consider circumstances that have affected your study, such as personal information and location, financial hardship, disability or medical condition, and difficult family or life circumstances. Personal information and location is considered automatically; you can apply for the other categories that are relevant to you.$c$
    ),
    (
      'vtac-equity-schemes',
      1,
      $c$You need to submit and pay for your VTAC course application before the equity schemes and scholarships application becomes available in your VTAC account. Most categories require supporting evidence, such as an impact statement or a statement of support, by the published deadline. Each institution applies special consideration differently, and applying cannot disadvantage you. Always check the current VTAC dates and evidence requirements.$c$
    ),
    (
      'vtac-applying',
      0,
      $c$VTAC is the shared admissions service for Victorian tertiary courses. Applicants create a VTAC account, research courses in CourseSearch, enter their course preferences and pay the application fee by the relevant deadline. Offers are released in rounds, and applicants can change preferences during published windows. Key dates and fees change each year, so check the VTAC dates page.$c$
    ),
    (
      'vtac-applying',
      1,
      $c$If you are unsure which course or pathway fits your goals, a consultation can help you compare options, understand prerequisites and plan a preference list. Bring your current preferences, the courses you are considering and any questions about deadlines or documents.$c$
    ),
    (
      'vce-command-terms',
      0,
      $c$VCAA publishes a glossary of command terms used across the Victorian Curriculum F–10, VCE study designs and VCE examinations. Terms such as explain, analyse, evaluate, discuss, compare and justify describe the kind of thinking and response a question expects. Checking the glossary helps students understand what an exam or SAC question is asking and plan an answer that matches the task.$c$
    ),
    (
      'vce-command-terms',
      1,
      $c$If your difficulty is knowing what a question expects, include the exact command term and the question in your consultation brief so your tutor can show you how to unpack it.$c$
    ),
    (
      'unimelb-academic-skills',
      0,
      $c$The University of Melbourne's Academic Skills service supports enrolled students with academic writing, critical reading, referencing, note-taking, exam preparation and time management through appointments, workshops and online resources. School students can use the publicly available guidance to plan study habits, essay structure and revision.$c$
    ),
    (
      'monash-learn-hq',
      0,
      $c$Monash University's Learn HQ is a student academic support hub with online resources, tutorials and workshops on study skills, time management, academic writing, critical thinking and approaching assessments. Its study guides are a useful public reference for planning revision and assignments.$c$
    ),
    (
      'deakin-study-support',
      0,
      $c$Deakin University's Study Support service offers referencing help, academic skills guides, writing mentors and study support appointments for Deakin students. Its public guides cover topics such as essay writing, note-taking and preparing for assessments, which can help students plan what to ask for in a consultation.$c$
    ),
    (
      'australian-curriculum',
      0,
      $c$The Australian Curriculum sets the content and achievement standards for students from Foundation to Year 10 in learning areas including English, Mathematics, Science, Humanities and Social Sciences, the Arts, Technologies, Health and Physical Education and Languages. ACARA publishes the curriculum on the official website; states and territories adapt it for their schools.$c$
    ),
    (
      'australian-curriculum',
      1,
      $c$For a Year 7 to 10 student, a useful consultation brief mentions the year level, the subject or learning area, the topic or skill and a recent task or test. For VCE students, it is better to name the specific study and unit, for example Mathematical Methods Unit 3.$c$
    )
) as v(slug, chunk_index, content)
join public.knowledge_docs as d on d.slug = v.slug;
