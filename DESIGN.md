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
- **Guardrails live in tests.** `tests/ui-policy.test.ts` blocks new sub-12px arbitrary text in workspace UI. Playwright layout tests cover containment, dialog overlap, toolbar fit and touch targets across the verified widths. Check `docs/cicd.md` and `tests/ci-workflow.test.ts` when changing CI.
