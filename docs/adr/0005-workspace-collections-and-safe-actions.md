# ADR 0005: Workspace collections and safe actions

Status: Accepted (2026-12-20). Executable detail lives in the collection RPC migration, pgTAP/integration tests, Playwright workspace and scale suites, and the collection UI primitives.

## Context

The workspace grew as a set of card lists fed by RPCs that returned every row. That worked for the demo seed but not for day-to-day operations:

- `admin_list_people()` returned every profile and role, and the page rendered every person as an editable card.
- `list_leave_requests()` returned every pending request and all history; the client split them, history was oldest-first, and the permanent "record leave" form dominated the page.
- The admin consultation register was paged but all-time and earliest-first, with no search, status, tutor or date filters. At 20+ consultations per day the newest records sat on the last page.
- The cover queue loaded every open request and then called `get_reassignment_candidates` once per item.
- Notifications stopped at 100 rows and derived unread state from the loaded rows.
- The landing hero copied the dashboard summary by hand, so its labels and totals drifted from the real product.
- Side-effectful actions (approving leave, deactivating a tutor, revoking roles, closing a consultation) had little or no consequence preview.

The shared failure was not styling. Pages modelled database tables instead of the operator's next task, and some invariants (last-admin protection, unread counts, cover impact) were partly computed in the client from complete result sets.

## Decisions

### Collections are server-owned and URL-addressable

- Operational lists use one bounded RPC contract returning `{ items, total, counts, limit, offset }` (or a keyset cursor for append-only feeds). The SQL clamps limits (25 default, 50 for audit, 100 max) and validates filters.
- The URL owns filters, date range, sort, page and selected detail ID. Server Components read the URL, call the RPC and pass only the current page. Refresh, back/forward and shared links reproduce the same view.
- Counts are computed before pagination and scoped to the active search/tutor/date range. Status counts ignore the status filter so status tabs remain stable. When a screen has no extra filters, tabs show whole-collection totals.
- Offset pagination is used for directories, leave, registers and cover queue. Notifications use a `(created_at, id)` cursor because the feed is append-only and unbounded. Virtualization is deliberately not used; 25–50 real rows keep the DOM, keyboard flow and URLs simple.
- Detail views are Sheets addressed by an opaque record ID in the URL. They fetch a focused detail RPC when the row may not be on the current page.
- Default views follow the job: People & roles opens on Staff (Students and All people are one click away), Leave requests opens on Pending, and All consultations opens on Today.

### Invariants live with the data

- `admin_list_people` and `admin_get_person` return server-computed `is_last_admin` and `future_sessions_count`. Last-admin protection remains enforced by `revoke_role`.
- The admin register RPC applies the brief-read permission before returning a reason, mirrors the existing team schedule rule.
- Notifications read an exact unread count from a head count, not from the rows on screen.
- Mutation responses return useful data (`review` with affected cover count, refreshed `person`) instead of a bare boolean. Conflicts ask the UI to refresh and explain what changed.
- Leave review stores a bounded `decision_note`. Declining requires a reason, which is included in the tutor notification and visible in their leave history.
- Cover replacement candidates load on demand for the opened request (one RPC per review, not one per visible row). The assignment RPC still re-checks every eligibility rule inside the transaction.

### Consequential actions show their blast radius first

- Approving leave previews the overlapping future sessions and the exact number of new cover requests before the commit button enables. Recording leave shows the same live preview as the range changes. The preview counts every overlapping session; only the returned list is capped at 100 rows.
- Deactivating a tutor names how many future scheduled sessions will be flagged for cover. Role grants/revokes and tutor activation explain access or operational consequences and are confirmed.
- Closing a consultation from the team schedule (completed, no-show or cancelled) requires an inline confirmation naming the student and the effect. Row actions use a single commit action in the dialog rather than repeating lime primaries across a queue.
- Each row or detail sheet has its own pending state; one mutation never locks unrelated rows.

### Shared summaries prevent product/marketing drift

- `lib/consultations/summary.ts` is the canonical source for status keys, labels, order, notes and the preview fixture. Scheduled, Completed, Cancelled, No show and Total bookings always appear together so totals reconcile visibly.
- `ConsultationSummaryTiles` renders both the student dashboard cards and the landing hero preview from that source. The preview is labelled as sample product UI, uses readable type and contains no fake interactive controls.
- `PaginationNav` accepts an href builder so filters survive page changes, and an optional plural label so "person" becomes "people" rather than "persons".

### Guardrails run at representative volume

- `pnpm db:seed-scale` applies a local-only fixture (`scripts/seed-scale.sql`) on top of `db:reset`: 600 accounts (12 tutors, coordinators, admin, 585 students), 45 days × 20 consultations/day, pending/upcoming/history leave, 60 open cover requests, 180 notifications (newest page all read, older rows unread) and 140 audit events.
- `e2e/scale-collections.spec.ts` runs only with `RUN_SCALE_E2E=1` and asserts bounded row counts, search reaching one person among 600, impact preview before approval, date/status/search filters over 900+ consultations, exact unread counts beyond the first notification page and one candidate request per opened cover item.
- The full database CI job resets, applies the scale fixture after the normal E2E run and executes that spec. Unit and component tests cover URL/date helpers, notification cursor parsing, canonical labels, reconciliation, decline-note validation, pagination plurals, confirmation states and the error/retry/race paths of the record-leave, approval, people and cover-dialog clients. pgTAP covers invalid parameters, page clamps, role invariants, decline reasons, impact counts beyond the 100-row preview cap and permission boundaries; integration tests cover PostgREST filter/paging/count/permission/invariant behavior and decline notifications against local Supabase; API route tests cover validation, rate limits, RPC mapping and error envelopes for the new/changed handlers.

## Consequences

- New list screens follow one pattern and do not fetch unbounded collections. They must choose default scope, count semantics and a detail surface deliberately.
- Schema changes stay additive where possible (`decision_note` is nullable). Obsolete RPCs and signatures (`admin_list_people()`, `consultation_status_counts()`, `list_leave_requests()`, `get_cover_queue()`, `list_audit_events(integer, integer)`, two-argument `review_tutor_leave`) are dropped and their TypeScript types regenerated; deployments should apply the migration before or atomically with the app code.
- The legacy 100-row notification and all-cards people/leave implementations are removed rather than kept as alternate paths.
- Bulk leave approval and client-side virtualization remain explicit non-goals until per-item impact review and audit are proven at larger volume.
