-- Contour Mini-LMS — ends_at is computed by trigger; give it a placeholder
-- default so generated API types treat it as optional on INSERT. The
-- consultations_00_ends_at trigger always overwrites it before row checks.

alter table public.consultations
  alter column ends_at set default now();
