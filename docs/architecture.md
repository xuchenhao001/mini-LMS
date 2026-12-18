# Architecture rationale

Executable contracts carry the detail: SQL migrations and pgTAP tests own the schema, RLS, triggers, and RPCs; generated types own the TypeScript database shape; Zod schemas, route tests, and `docs/openapi.yaml` own the API contract; Vitest and Playwright own application behaviour and accessibility. This file keeps only the reasoning that is not encoded by those checks.

## Stack and boundaries

- **Supabase Auth, not a separate auth library.** Auth and PostgREST share the same verified JWT, so RLS works with `auth.uid()` without a custom JWT bridge.
- **SQL migrations + generated TypeScript types, no ORM.** One data path keeps PostgREST/RLS semantics as the single authorization model. Generated types are checked for drift in CI.
- **REST Route Handlers for consultation operations; Server Actions only for auth.** The consultation API stays callable with curl/fetch with explicit status codes; auth actions match the Supabase SSR cookie flow. Client mutations refresh Server Components rather than self-fetching initial page data.
- **Request-scoped rendering.** The app is consistently dynamic around cookies and per-user Supabase queries; Cache Components are disabled to avoid partial-prerender shells around authenticated UI.
- **Roles live in `profiles`.** New users are forced to `student` by a database trigger; promotion is trusted SQL only. RLS, column grants, and a read-only admin policy make “admin is read-only” a database fact, not a UI convention.
- **Cancellation is terminal; rows are not deleted.** History must remain in the admin register. “Incomplete” is a return to `scheduled`, not a separate status.
- **Assistant uses curated Postgres full-text search plus optional server-side streaming.** Official links come from the curated knowledge base and are resolved server-side; the model never supplies URLs. A deterministic checklist and sources always return, so missing keys, provider failures, and invalid output degrade without blocking booking. Feedback stores only rating, mode, and cited slugs, never brief text.
