-- Contour Mini-LMS — add the no_show consultation outcome.
-- Kept in its own migration so the new enum value is committed before later
-- migrations reference it in functions and policies.

alter type public.consultation_status add value if not exists 'no_show';
