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
