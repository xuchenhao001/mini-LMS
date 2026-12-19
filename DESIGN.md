# Design intent

The concrete palette, type scale, spacing, states, and accessibility rules live in `app/globals.css`, the components under `components/`, and the design/accessibility tests. This file records only the judgment behind them.

- **Warm paper, confident ink.** Cream grounds and deep navy text carry most of the interface. Colour is purposeful, not atmospheric.
- **One primary commitment per view.** Lime marks the next action or a completed state. Do not put two competing lime actions in one viewport.
- **Three levels of expression.** Public pages may be editorial and expressive. Auth pages are brand-led and reassuring. The signed-in workspace stays calm and utilitarian, without marketing-scale headlines or decorative grids.
- **Show the product.** Landing-page product previews use real interface markup, not stock photography, abstract art, or invented proof.
- **Clarity over cleverness.** Labels, statuses, and errors say what happened and what to do next. Prefer sentence case, plain verbs, and existing domain terms (`consultation`, `Scheduled`, `Completed`, `Cancelled`, `No show`, `Tutor`, `Coordinator`, `Team schedule`, `Cover queue`, `All consultations`) over synonyms or exclamation marks.
- **Calm in the workspace, expressive in the brand moment.** Decorative shapes, highlight blocks, and entrance motion belong to public/auth surfaces. Workspace data stays quiet.
- **Accessible and consistent by default.** Reuse existing tokens and primitives before inventing anything. Keyboard use, visible focus, contrast, reduced motion, touch targets, and timezone-safe dates are part of done.
- **Local brand assets only.** Use the official local Contour logo artwork; do not hot-link, redraw, recolour, or combine it with extra labels. Product imagery is real interface markup; no emoji as icons.

## Workspace UI contract

The full rationale and alternatives are recorded in `docs/adr/0004-workspace-ui-contract.md`. The rules the code is held to:

- **Width belongs to the page.** The shell stays fluid; standard pages use `max-w-5xl`, and only pages that need it opt into `data-workspace="wide"` (`max-w-7xl`). The footer follows the same width. The schedule pages are the first wide pages.
- **Breakpoints are real.** At `lg` the sidebar leaves about `672px` of content. Summaries use two columns there and move to four or five columns only at `xl`. Verify `320`, `390`, `768`, `820`, `1024`, `1280`, and `1440`.
- **A week is one panel.** At `xl+` the week view is a single divided seven-column calendar; below `xl` the same data stacks as day rows with a date rail. Empty days never force tall empty cards.
- **Dense surfaces use compact status.** Event tiles use the compact dot-and-label `StatusBadge` (`variant="compact"`), not the full pill. The full pill is for cards, tables and dialogs. Text labels always accompany status colour.
- **Time has one voice.** Calendar surfaces use 12-hour ranges with a shared meridiem written once (`5:00–6:00 pm`, `8:00 am–8:00 pm`) through `formatCalendarTimeRange` and `formatCalendarTimeWindow`.
- **Type floor and contrast.** Workspace meta/status text is at least `12px`; event names are `14px`. Content uses full `text-brand-muted` on light surfaces; reduced-opacity muted text is limited to placeholders and decorative icons.
- **Lime means one thing.** Lime marks the primary action or Completed, one per surface. Today, unread, active navigation, eyebrow dots, tutor-active status and feedback answer badges use navy, sky or sand. A completed card does not repeat lime on its date tile or feedback badge.
- **Touch targets.** Controls outside running text are at least `44px` on coarse pointers via the `[data-slot="button"]` and `.touch-target` rules. Desktop density stays compact.
- **Dialogs reserve the close column.** `DialogHeader` reserves trailing space for the close control; scrolling dialogs scroll an inner body and keep close pinned.
- **Overlays stay clear.** Toasts sit bottom-right, not over page headers or top-right card status.
- **Collections are server-owned and URL-addressable.** Operational lists call bounded RPCs returning `{ items, total, counts, limit, offset }` (or a keyset cursor for append-only feeds), keep filters/sort/page/detail ID in the URL, and render 25–50 real rows instead of virtualizing. Defaults follow the job: Staff for People & roles, Pending for Leave requests, Today for All consultations. Counts are pre-pagination; status counts ignore the status filter; tabs without extra filters show whole-collection totals. See `docs/adr/0005-workspace-collections-and-safe-actions.md`.
- **Details open on demand.** Large row cards are not editors. Tables/lists stay compact, and a URL-addressed Sheet (`?person=<id>`, `?consultation=<id>`) shows full briefs, role controls, audit context and detail fetched by a focused RPC.
- **Invariants come from the server.** Flags such as last-admin, tutor cover impact, affected-session counts and exact unread totals are computed in SQL alongside the paged result. The client never derives them from the rows that happened to load. Mutation responses return the useful refreshed record/result, and conflicts prompt a refresh.
- **Consequential actions show the blast radius.** Approving leave previews overlapping sessions and the number of cover requests before the commit enables. Tutor deactivation, role changes and closing an outcome name their effect and require confirmation. Rows use one pending state each; the commit button inside the open dialog carries the primary style, not every row action.
- **Summaries have one source.** `lib/consultations/summary.ts` owns status labels, order, notes and the landing fixture; `ConsultationSummaryTiles` renders both the student dashboard and the hero preview. Scheduled, Completed, Cancelled, No show and Total bookings stay together so totals reconcile, the preview uses readable type and its fixture is tested to sum correctly.
- **Guardrails live in tests.** `tests/ui-policy.test.ts` blocks new sub-12px arbitrary text in workspace UI. Playwright layout tests cover containment, dialog overlap, toolbar fit and touch targets across the verified widths, including the admin collections. Scale browser tests run against the local `db:seed-scale` fixture after the normal E2E suite. Check `docs/cicd.md` and `tests/ci-workflow.test.ts` when changing CI.
