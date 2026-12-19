# ADR 0004: Workspace UI contract

## Context

The signed-in workspace is a dense product UI, not a marketing page. Layout
regressions (a status pill overflowing its event tile, a dialog badge sitting
under the close button, and four- and five-column summaries inside the narrow
`lg` workspace) came from ad-hoc per-page sizing rather than from missing
utility classes. Unit tests and the existing end-to-end suite could not see
these failures: they asserted data and page-level horizontal overflow, not
geometry inside a card or overlap between controls.

The workspace also had no shared contract for responsive widths, dense status
labels, touch targets, time formatting, or how lime is used.

## Decisions

### Width and breakpoints

- The authenticated shell is a width-agnostic frame. Standard pages opt into
  `max-w-5xl`; schedule pages opt into `max-w-7xl` with
  `<div data-workspace="wide">` on the page root. The footer follows the same
  width.
- Verified widths are `320`, `390`, `768`, `820`, `1024`, `1280`, and `1440`.
- At `lg` (`1024px`) the `272px` sidebar appears, leaving roughly `672px` of
  content. Summary grids must therefore use two columns at `lg` and only move
  to four or five columns at `xl`.
- Tables may scroll horizontally below `xl`, but their scroll container is a
  focusable, labelled `region`.

### Schedule week view

- `xl` and above: one divided calendar panel with seven day columns. Days are
  not separate cards inside another card.
- Below `xl`: the same panel stacks as day rows with a date rail. Empty days
  collapse to the height of their header instead of forcing a tall card.
- Session tiles are flat, full-width buttons with a status rail; they use the
  compact `StatusBadge` (`variant="compact"`) rather than the full pill.
- The day header keeps weekday and date as separate lines on narrow widths so
  the `Today` chip never forces `Sat 19 Dec` to wrap mid-date.
- Times use one 12-hour format across calendar surfaces:
  `5:00–6:00 pm`, `8:00 am–8:00 pm`. A shared meridiem is written once.

### Type and contrast

- Workspace meta and status labels use at least `text-xs` (12px); event names
  use `text-sm` (14px). Arbitrary sizes below `0.75rem` are blocked by the UI
  policy test.
- Content text uses full `text-brand-muted` on light surfaces. Reduced-opacity
  muted text is reserved for placeholders and decorative icons.

### Colour semantics

- Lime is reserved for the primary action and the Completed state, one per
  surface. A completed consultation card does not also use lime for its date
  tile or feedback answer.
- Today, unread markers, active navigation accents, workspace eyebrow dots,
  tutor-active status and feedback answer badges use navy, sky or sand.
- Status is never communicated by colour alone: compact badges pair the dot
  with a text label.

### Controls, dialogs and overlays

- Interactive controls outside running text are at least `44px` on coarse
  pointers. `app/globals.css` applies this through the `[data-slot="button"]`
  and `.touch-target` rules so desktop density stays compact.
- Dialog headers reserve the trailing close-button column. Session dialogs
  scroll an inner body so the close control stays pinned.
- Toasts appear bottom-right so they do not cover page headers or the
  top-right status of the first card.

### Guardrails

- `tests/ui-policy.test.ts` blocks new sub-12px arbitrary text sizes in
  workspace UI.
- Playwright layout coverage checks 320–1440 widths for containment,
  overlap between dialog controls, toolbar fit and touch-target height. These
  checks belong in PR CI and must block merge.
- Shell/CI changes remain contract-tested by `tests/ci-workflow.test.ts` and
  `docs/cicd.md`.

## Consequences

- New pages get the standard width and primitives by default; a wider page
  must opt in explicitly.
- Dense surfaces use shared compact badge variants instead of inventing new
  pills.
- Visual regressions become testable through geometry assertions rather than
  screenshots alone. Screenshot baselines can be added in CI once owned by the
  team; they are not required to catch the failures described here.
