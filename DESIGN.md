# Contour Learning Hub — Design System

This is the single design reference for the Contour Learning Hub mini-LMS. It covers the visual language, design tokens, component rules, page patterns, UX writing, accessibility, motion and the workflow for changing the interface.

**Core idea: one brand, three surfaces.** Public pages, authentication pages and the signed-in workspace share one palette, typeface, button family, focus treatment, voice and component set. Only the level of expression changes between them.

---

## 1. Purpose and source of truth

| Document | Owns | Does not own |
| --- | --- | --- |
| `DESIGN.md` (this file) | Brand direction, tokens, components, page patterns, UX writing, accessibility, motion and design review | Auth flows, database/API mechanics, deployment |
| `README.md` | Setup, scripts, API reference, role promotion, high-level assumptions | Palette tables, component anatomy |
| `docs/architecture.md` | System design, data model, RLS, security, ADRs | Visual tokens, component styling |
| `app/globals.css`, `components/ui/*` | Executable implementation of the tokens and primitives | Rationale and usage rules |

**How to read this document**

- Rules are normative unless marked as a note. Examples name real files and classes.
- `app/globals.css` and `components/ui` are the implementation source of truth for exact values. If this document and the code disagree, resolve the conflict in the same change instead of letting both drift.
- Changing a token, component variant, state, page pattern or piece of standard copy means updating this document and the implementation together (see Section 9).

**Scope**

The product is a consultation booking and management mini-LMS for Contour Education students, plus a read-only admin register. It is not an official Contour marketing site or the production portal. The official Contour logo artwork is bundled locally under the rules in Section 2.4; production photography and other remote assets are not used.

---

## 2. Brand foundation

### 2.1 Product and audiences

- **Students** book consultations, mark them complete or incomplete, reschedule them and cancel them. They need clarity and confidence about what will happen next.
- **Administrators** see every consultation across the system in a read-only register. They need scannability and explicit read-only signals.

**What the product is:** a calm, warm workspace built on Contour's academic visual language. The public and authentication pages carry the brand's energy; the signed-in workspace gets out of the way.

### 2.2 Three surfaces

| Surface | Routes | Expression | Permitted devices |
| --- | --- | --- | --- |
| **Public** | `/`, 404 | Expressive and editorial | Large display headline, sky highlight block, subtle grid ground, live product preview, lime accent pill, navy closing band with soft blue/sky blur lighting, one-time entrance motion |
| **Auth** | `/login`, `/signup` | Brand-led and reassuring | Split cream page with navy narrative panel, highlight headline, capability checklist, white form card, soft blurred decorative shapes |
| **Workspace** | `/dashboard`, `/consultations/new`, `/admin`, loading/error | Calm and utilitarian | Cream canvas, white hairline cards, navy sidebar/nav, soft-blue/lime/sand status tints, dialogs, data table; no decorative grids, no marketing headline scale |

All surfaces use the same palette, Manrope type system, pill buttons, field styling, focus ring, radius scale, Lucide icons and copy rules.

### 2.3 Design principles

1. **Warm paper, confident ink.** A cream ground and deep navy text carry most of the interface. Colour is purposeful, not atmospheric.
2. **One primary commitment per view.** Lime marks the next action or a completed state. Never put two different lime actions in competition in the same viewport.
3. **Show the product.** Demonstrate the consultation dashboard as live HTML in the landing hero. Do not substitute stock photography, abstract art or invented proof.
4. **Clarity over cleverness.** Labels, statuses and errors say what happened and what to do next. Every action is a verb and an object.
5. **Calm in the workspace, expressive in the brand moment.** Highlight blocks, grid texture and contour artwork belong to public/auth surfaces. Workspace data stays quiet.
6. **Accessible and consistent by default.** Reuse tokens and primitives before inventing anything. Keyboard, focus, contrast, reduced motion and timezone-safe dates are part of "done".

### 2.4 Brand mark and asset rules

- The official **Contour** logo is the horizontal artwork pairing the circular mark with the lowercase `contour` wordmark: navy `#0C3166` (`190×34`) on light grounds and cream `#FFF9F1` (`207×36`) on navy grounds. The favicon is the official circular mark alone.
- The artwork is bundled locally in `components/brand/logo.tsx` and `app/icon.svg` from the official site assets. Never hot-link the production CDN, redraw the mark, recolour outside the two approved tones, stretch, outline, rotate, or combine the logo with an added pill or label. The exact source URLs and retrieval date are recorded in the component comment.
- **Contour Learning Hub** is the product name used in copy, headings, metadata and the footer; it is not part of the logo lockup.
- Product imagery is real interface markup: status chips, date tiles, metric cards and the dashboard preview. No emoji are used as icons.
- The bypass/error/404 pages use Lucide icons, not the brand mark as illustration.

---

## 3. Design foundations

### 3.1 Color

Tokens live in `app/globals.css` (`:root` + `@theme inline`). Tailwind classes are generated from them: `bg-primary`, `text-brand-navy`, `border-brand-line`, etc.

**Core semantic tokens**

| Token | Value | Tailwind examples | Used for |
| --- | --- | --- | --- |
| `--background` | `#fff9f1` | `bg-background` | Cream page canvas |
| `--foreground` | `#0c3166` | `text-foreground` | Primary text, deep navy ink |
| `--card` / `--popover` | `#ffffff` | `bg-card`, `bg-popover` | Cards, dialogs, sheets, table surface |
| `--primary` | `#dcff3f` | `bg-primary` | Electric-lime primary action |
| `--primary-foreground` | `#0c3166` | `text-primary-foreground` | Label on lime, always navy |
| `--secondary` | `#edf2ff` | `bg-secondary` | Soft-blue secondary action |
| `--muted` | `#f4ece1` | `bg-muted` | Sand surfaces, chips, table headers, neutral fills |
| `--muted-foreground` | `#52617d` | `text-muted-foreground` | Secondary text, helper copy |
| `--accent` | `#edf2ff` | `bg-accent` | Light-blue hover/selected surfaces |
| `--destructive` | `#b9362b` | `text-destructive`, `bg-destructive/10` | Errors, destructive labels and confirm actions |
| `--border` | `#e7ddcf` | `border-border` | Hairline card and section borders |
| `--input` | `#d8cebf` | `border-input` | Default input borders |
| `--ring` | `#4d65ff` | `ring-ring` | Focus rings and decorative blue |
| `--radius` | `1rem` | `rounded-lg` and larger | Base radius for the generated scale |

**Brand accent tokens**

| Token | Value | Tailwind examples | Used for |
| --- | --- | --- | --- |
| `--color-brand-navy` | `#0c3166` | `bg-brand-navy`, `text-brand-navy` | Ink, dark panels, active navigation, sidebar accents |
| `--color-brand-blue` | `#4d65ff` | `border-brand-blue`, `bg-brand-blue/35` | Focus borders, decorative blobs, non-text accent |
| `--color-brand-blue-ink` | `#2b45d9` | `text-brand-blue-ink` | Small blue text, links, eye-brow labels and icons on light grounds |
| `--color-brand-lime` | `#dcff3f` | `bg-brand-lime`, `text-brand-lime` (on navy only) | Primary action, completed tint, active-nav icon/dot, positive emphasis |
| `--color-brand-sky` | `#bdd8ff` | `bg-brand-sky`, `bg-brand-sky/40` | Headline highlight block, decorative shapes, feature accent |
| `--color-brand-sky-soft` | `#eaf2ff` | `bg-brand-sky-soft` | Scheduled badge/date tile, soft blue icon tiles |
| `--color-brand-cream` | `#fff9f1` | `text-brand-cream` | Text on navy, cream panels |
| `--color-brand-sand` | `#f4ece1` | `bg-brand-sand` | Warm neutral panels, cancelled tint, inactive tiles |
| `--color-brand-line` | `#e7ddcf` | `border-brand-line` | Brand-aligned hairlines on cream |
| `--color-brand-muted` | `#52617d` | `text-brand-muted` | Secondary text on cream/white |

**Contrast guardrails**

Measured contrast ratios for the pairs that matter most:

| Foreground | Background | Ratio | Rule |
| --- | --- | --- | --- |
| Navy `#0c3166` | Cream `#fff9f1` | 12.19:1 | Default text pairing |
| Navy `#0c3166` | White `#ffffff` | 12.75:1 | Cards and forms |
| Muted `#52617d` | Cream `#fff9f1` | 5.97:1 | Secondary text passes AA at all sizes |
| Muted `#52617d` | White `#ffffff` | 6.24:1 | Card helper text |
| Muted `#52617d` | Sand `#f4ece1` | 5.33:1 | Text on muted surfaces |
| Blue ink `#2b45d9` | White / cream | 7.10:1 / 6.79:1 | Links and small blue text |
| Navy `#0c3166` | Lime `#dcff3f` | 11.18:1 | The only text colour allowed on lime |
| Cream `#fff9f1` | Navy `#0c3166` | 12.19:1 | Text on dark panels |
| Destructive `#b9362b` | White | 5.79:1 | Error and destructive text |
| Cancelled text `#7a4a43` | Sand `#f4ece1` | 6.21:1 | Cancelled badge/date tile |
| Blue `#4d65ff` | White / cream | 4.54:1 / 4.34:1 | **Non-text and decorative only**; use blue-ink for text |

**Colour rules**

- **Lime is commitment and positive state.** Use default lime buttons, the completed status tint, completed date tile, active-nav indicator and lime focus dots/marks on navy. Never use lime for warnings, destructive states, body text or decoration.
- **Never place white text on lime.** Lime labels are always navy. Avoid lime text on white or cream; on navy bands, lime is permitted for short emphasis/eyebrow text.
- **Use blue-ink, not raw blue, for small text.** `brand-blue` is for borders, rings, dots, decorative shapes and non-text accents.
- **One lime primary action per decision context.** A page header, hero or empty state may repeat the same primary commitment (for example, "Create account" in the landing header and hero). Never place two different lime actions in the same viewport.
- **Status is never colour-only.** Every status pairs a tint with a label and an icon (Section 4.4).
- **Keep surfaces flat and warm.** Use cream, white and sand for hierarchy; reserve navy fills for the sidebar active item, auth narrative panel, closing CTA band and dark feature callouts.
- **New code uses tokens.** Do not add raw hex values outside `app/globals.css` except where a component-local alpha value is unavoidable; promote repeated literals to semantic tokens (see Section 10).

**Status colour set**

| Status | Background | Text | Ring | Icon |
| --- | --- | --- | --- | --- |
| Scheduled | `brand-sky-soft` `#eaf2ff` | `brand-navy` | `brand-blue/20` | `CalendarClock` |
| Completed | `brand-lime/70` | `brand-navy` | `brand-navy/10` | `CircleCheck` |
| Cancelled | `brand-sand` `#f4ece1` | `#7a4a43` | `#d8bdb6/60` | `Ban` |

### 3.2 Typography

- **Typeface:** Manrope, variable weight, loaded through `next/font/google` in `app/layout.tsx`. Both `--font-sans` and `--font-heading` resolve to Manrope.
- **Monospace:** the Linux/macOS system mono stack (`--font-mono`) is reserved for technical identifiers such as the shortened student ID in the admin table.
- **Weights:** 800 for display and headings; 700 for strong card titles/names/labels; 600 for buttons, labels and emphasis; 400–500 for body copy. Avoid introducing 900 or light weights.
- **Tracking:** display and large headings use tight tracking (`-0.035em` to `-0.05em`). Body text uses default or relaxed tracking. Never apply tracking-wide to body copy; uppercase structural eyebrows alone use letter spacing (for example, `tracking-[0.14em]`).
- **Case:** sentence case for headings, buttons, labels, badges and messages. Uppercase is limited to tiny structural labels such as sidebar group headings ("WORKSPACE", "ADMINISTRATION") and auth-panel list titles. Never uppercase body text or primary buttons.
- **Sizes:** use `rem`. Body copy, labels and helper text are 12px or larger; the smallest micro text is ~11px (`0.68rem`), reserved for the date-badge month and structural nav group labels. Reading copy is 15–18px with relaxed leading.

| Role | Typical classes / size | Weight & leading | Where |
| --- | --- | --- | --- |
| Public display (H1) | `2.65rem` → `3.65rem` (sm) → `4.15rem` (lg) → `4.65rem` (xl), tracking `-0.05em` | 800, leading `0.99` | Landing hero only |
| Brand panel title (H1) | `2.65rem` → `3.15rem` (xl), tracking `-0.045em` | 800, leading `1.02` | Auth navy panel |
| Workspace page title (H1) | `2.1rem` → `2.6rem` (sm), tracking `-0.04em` | 800, leading `1.05` | Dashboard, booking, admin |
| Public section title (H2) | `2rem` → `2.6rem` (sm), tracking `-0.04em` | 800, leading `1.04` | Landing feature section |
| Closing band title (H2) | `2.1rem` → `2.8rem` (sm) → `3.2rem` (lg), tracking `-0.04em` | 800, leading `1.02`, max width ~16ch | Landing closing CTA |
| Auth card title (H2) | `text-3xl` → `2.15rem` (sm), tracking `-0.035em` | 800, leading tight | Login, signup, check-email |
| Workspace section title (H2) | `1.25rem` → `1.5rem` (sm), tracking `-0.025em` | 800 | "All consultations", admin register, booking details |
| Card/feature title (H3) | `1.2rem`–`1.35rem`, tracking `-0.02em` to `-0.03em` | 800 | Consultation cards, landing cards, aside steps |
| Metric value | `1.85rem`–`1.9rem`, tracking `-0.04em` | 800, leading none | Summary counts, date badge day |
| Lead / sub-line | `1.02rem`–`1.1rem`, leading relaxed | 400 | Landing hero supporting copy, page intros |
| Body | `0.95rem`–`1rem`, leading relaxed | 400–500 | Card copy, descriptions, form values |
| Small / helper | `0.875rem` (14px) or `0.75rem` (12px) | 400–600 | Hints, error copy, meta notes |
| Label / button | `0.875rem` (14px) buttons; labels `0.875rem` semibold | 600 | Buttons, form labels |
| Eyebrow / micro | `0.625rem`–`0.75rem`, optional uppercase | 700–800 | Section pills, sidebar group labels, date badge month |

**Rules**

- Headlines balance across lines (`text-balance`) and keep a tight leading; avoid orphaned one-word last lines in major display headings where control is available.
- Body copy follows the 55–65 character comfort range through max-widths (`max-w-xl`, `max-w-2xl`, `max-w-[35rem]`, character-based `max-w-[42ch]`).
- Numbers in summaries use tabular-friendly tight display styling; dates use the shared `<LocalDateTime>` / `<LocalDateBadge>` components (never raw ISO strings).
- Do not use italics except for a true quotation or citation. No underlined display text except link hover/focus affordances.

### 3.3 Spacing, containers and breakpoints

- **Base unit:** 4px (`0.25rem`), matching Tailwind's spacing scale. Common rhythm: `4, 8, 12, 16, 20, 24, 32, 40, 48, 56, 64, 80, 96`.
- **Flex/grid gaps:** 8–12px inside compact controls/chips; 16–24px between fields or cards; 24–40px between content blocks; 48–64px around section heads.
- **Vertical page rhythm:** workspace pages use `space-y-8` between major sections; forms use `space-y-5`/`space-y-6`; card content uses concise 8–20px spacing. Public sections use `py-20`–`py-28` on desktop and `py-10`–`py-20` in the hero.

| Context | Container | Gutters | Notes |
| --- | --- | --- | --- |
| Public landing / 404 | `max-w-7xl` (1280px) | `px-5` (20px), `sm:px-8` (32px) | Sticky 76px header; centered pill nav from `lg` |
| Auth shell | `max-w-6xl` (1152px) | `px-5`, `sm:px-8` | Header with logo + "Back to home"; split grid at `lg` |
| Workspace shell | `272px` sidebar + fluid main; content `max-w-5xl` (1024px) | `px-4` → `sm:px-6` → `lg:px-10` | Sticky `h-svh` sidebar from `lg`; sticky mobile header below |
| Auth form card | Full width of its grid column | `p-6` → `sm:p-8` → `lg:p-9` | `rounded-[2rem]` white card |
| Workspace cards | Full width of content column | `p-5` → `sm:p-6` (consultation), `p-4`–`p-5` (metrics), `p-5`–`sm:p-7` (form) | White, hairline border, generous but compact |

**Breakpoints (Tailwind defaults)**

| Prefix | Min width | Key changes |
| --- | --- | --- |
| base | 0 | Single-column layouts; stacked buttons; mobile auth hides brand panel; workspace uses top bar + Sheet |
| `sm` | 640px | Name fields become 2 columns; card action buttons sit inline; auth form padding increases; landing header shows "Sign in" |
| `md` | 768px | Landing feature cards become 3-up; footer switches to horizontal |
| `lg` | 1024px | Landing header shows centered pill nav and hero becomes split; workspace switches to 272px sidebar; auth page becomes split; booking form + aside becomes 2 columns |
| `xl` | 1280px | Display type and hero spacing step up |

- **Sticky elements:** public header, workspace mobile header, desktop sidebar. Nothing else is sticky except overlays/dialogs rendered in portals.
- **No horizontal page scroll** at any width. Wide data tables may scroll horizontally inside their own wrapper.
- **Edge alignment:** use one container per region; do not mix `max-w-*` containers for elements in the same vertical lane.

### 3.4 Radius, borders and elevation

- **Radius language:** pill buttons, status badges and icon-only controls are `rounded-full`. Form controls, icon tiles and cards use the generated radius scale from `--radius: 1rem`: cards and panels sit between `1.6rem` and `2rem`, auth/closing feature panels between `2.25rem` and `2.5rem`. Inputs and fields use `rounded-xl`. Date tiles and icon tiles use `rounded-2xl`.
- **Highlight block:** `.highlight-block` is an inline sky block behind a key phrase (currently `border-radius: 0.18em`). Use it on public/auth marketing headings only, never inside data, labels or workspace headings.
- **Hairlines:** 1px borders. Cards use `border-brand-line` at 70–85% opacity; overlays and dialogs use `ring-1 ring-brand-navy/10` (or `ring-foreground/10` from primitives). Avoid stacking heavy borders inside cards.
- **Elevation:** use soft, large-radius, navy-tinted shadows with negative spread so surfaces feel lifted without appearing glossy. Reference values in the codebase: `0 18px 45px -40px rgba(12,49,102,0.35)` for resting metric cards, `0 24px 60px -46px rgba(12,49,102,0.35)` for large form/table cards, `0 24px 55px -40px rgba(12,49,102,0.45)` on card hover. Auth cards use `0 24px 70px -42px rgba(12,49,102,0.35)`. Dark navy panels may use a stronger navy-tinted shadow.
- **Glass/translucency:** permitted only for small translucent elements on navy panels (auth checklist card, closing-band preview card, pill overlays). Never blur or glass workspace content.
- **Overlays:** Radix dialog/alert-dialog/sheet overlays use `bg-black/10` with a small backdrop blur; content surfaces sit on white (`bg-popover`).
- **Elevation levels to reuse:** `0` flat/ground, `1` resting white card with hairline border and subtle shadow, `2` interactive card hover, `3` floating panel/dialog/sheet, `brand` dark navy callout.

### 3.5 Iconography and imagery

- **Icon library:** Lucide React (`lucide-react`) only. No emoji, icon fonts, hand-drawn UI glyphs or mixed icon sets.
- **Sizes:** inline text/button icons `size-4` (16px); small badge/status icons `size-3.5` (14px); nav icons `size-[1.15rem]` (≈18px); summary/metric tile icons `size-5`–`size-5.5` (20–22px); empty-state and callout icons `size-7`–`size-8` (28–32px); dialog/sheet close and control icons follow the Button sizes (16px inside 32px controls).
- **Stroke:** use the Lucide defaults. Status icons use `strokeWidth={2.3}` for legibility at 14px; other icons stay near the default (2–2.2). Do not mix filled and outlined icon families.
- **Decorative vs meaningful:** decorative icons carry `aria-hidden="true"`. Icon-only buttons carry an accessible label (`aria-label` or screen-reader-only text). Icons never replace a visible label on standard actions except the compact menu/close controls.
- **Semantic icon map:**

  | Meaning | Icon |
  | --- | --- |
  | Dashboard / overview | `LayoutDashboard` |
  | Book a consultation | `CalendarPlus` |
  | Consultation scheduled | `CalendarClock` |
  | Mark complete | `SquareCheckBig` |
  | Completed | `CircleCheck` |
  | Mark incomplete / reopen | `RotateCcw` |
  | Reschedule | `CalendarClock` |
  | Cancel / cancelled | `X` (action trigger), `Ban` (status), `CalendarX2` (dialog callout) |
  | Admin / read-only | `ShieldCheck`, `LockKeyhole` |
  | Empty/calendar states | `CalendarDays`, `CalendarClock` |
  | 404 / error | `Compass`, `AlertTriangle` |
  | Success / loading / info / error feedback | Sonner-provided `CircleCheckIcon`, `Loader2Icon`, `InfoIcon`, `TriangleAlertIcon`, `OctagonXIcon` |

- **Imagery:** there are no photographs. Product visuals are live HTML mockups of the dashboard preview (landing hero), built from the same tokens and date/status patterns as the real app. It is labelled as a preview for assistive technology and never presented as live user data.
- **Decorative brand artwork:** the landing hero uses `.hero-grid-lines` and soft blurred sky/lime blobs; the closing band uses soft blue/sky blur shapes only. These are decorative (`aria-hidden`) and confined to public/auth surfaces. Auth pages use soft blurred sky/lime/blue shapes. Do not invent faux contour-line motifs alongside the official logo.

### 3.6 Motion

- **Principle:** motion clarifies entrance, state and cause/effect; it never performs, loops for attention or blocks interaction. All motion respects `prefers-reduced-motion`.
- **Durations and easing:**
  - Controls/links/cards: `transition-colors` or `transition-all duration-200`; feature cards `duration-300`.
  - Hero/card entrance: `.enter-rise` — 720ms `cubic-bezier(0.22, 1, 0.36, 1) both`, staggered with `.enter-delay-1` (90ms), `.enter-delay-2` (180ms), `.enter-delay-3` (280ms).
  - Dialog/sheet/toast transitions come from shadcn/Radix + `tw-animate-css` presets; do not replace them with custom keyframes.
- **Allowed interactions:**
  - Buttons step on hover by colour/border change and press with a 1px translate (`active:translate-y-px` in the Button primitive). Links and nav items change background/underline; no tilt.
  - Linked feature cards lift `-translate-y-0.5` and deepen their shadow; their short accent bar grows from `w-10` to `w-16` over 300ms. Consultation cards deepen shadow on hover without moving controls.
  - Hero/landing entrance plays once on load. No scroll-triggered reveals.
- **Disallowed:** parallax, scroll-jacking, marquees, auto-rotating carousels, looping countdowns, bouncing/pulsing attention loops, hover tilt, animated gradients.
- **Reduced motion:** `app/globals.css` disables the `.enter-rise` animation and shortens transitions/animations to near-zero while preserving focus/hover state changes. Functionality and information must never depend on animation.

---

## 4. Component catalogue

Primitives live in `components/ui` and are built on shadcn/ui (`radix-nova` style) with Radix primitives. Product compositions live in `components/app`, `components/auth`, `components/brand` and `components/consultations`. App code imports `cn` from `@/lib/utils`; generated UI primitives import from `cn`. Do not import Radix primitives directly outside `components/ui`.

### 4.1 Brand lockup (`components/brand/logo.tsx`)

- `ContourLogo`: the official horizontal lockup with `tone="navy" | "cream"`, exact official vector geometry and aspect ratio. Renders decoratively (`aria-hidden`) and scales with `h-auto`; default placement width is `w-32 sm:w-36 lg:w-40`.
- `ContourMark`: the official circular mark without the wordmark, fixed navy, used at 32px in the dashboard preview and as the source for `app/icon.svg`.
- `BrandLogo`: fixed home link (`/`) wrapping the navy `ContourLogo`, with `aria-label="Contour home"` and a 44px minimum hit area. Used in the landing header/footer, auth header, 404 header and workspace header/sidebar. It takes no props and never adds a `Learning Hub` pill; the auth narrative panel places the cream `ContourLogo` directly on navy.
- Keep clear space around the logo, use navy on light grounds and cream on navy only, and never stretch, recolour, outline or rotate the artwork. Do not place the lockup over photography.

### 4.2 Buttons and links (`components/ui/button.tsx`)

`Button` is a pill control with five variants and five sizes. It supports `asChild` for Next.js `Link` and Radix triggers.

| Variant | Appearance | Use |
| --- | --- | --- |
| `default` | Lime fill, navy label; hover/expanded shifts to `#d2f43a` | The primary action: Create account, Sign in, Book consultation, Save new time, Book your first consultation |
| `outline` | Transparent/navy label, `border-brand-navy/20`; hover adds subtle navy wash and stronger border | Secondary choice beside lime (Sign in, Back to dashboard, Reschedule, Keep current time, Sign out). On navy bands override to `border-white/25 text-brand-cream hover:bg-white/10` |
| `secondary` | Soft-blue `#edf2ff` fill, navy label; hover `#dfe8ff` | Supportive positive state action such as "Mark complete" on a scheduled card |
| `ghost` | Text-only navy; hover adds `bg-brand-navy/6` | Tertiary/quiet actions, compact "Cancel" trigger on cards, dialog/sheet close icons |
| `destructive` | `bg-destructive/10` with destructive text; hover slightly stronger tint | Confirmation action inside an alert dialog and destructive form controls only |

| Size | Height / footprint | Use |
| --- | --- | --- |
| `sm` | `h-9` (36px), `px-4`, text-sm, icons 14px | Compact card actions, dialog footer buttons, header nav CTA on landing at base size |
| `default` | `h-10` (40px), `px-5`, icons 16px | Standard button, icon buttons (`size-10`), compact sign-out |
| `lg` | `h-12` (48px), `px-6`, ~15px text | Primary forms, auth submit, hero/closing CTAs, 404 actions |
| `icon` | `size-10` (40px, square) | Icon-only controls such as mobile menu trigger |
| `icon-sm` | `size-8` (32px, square) | Close buttons in dialog/sheet headers and compact icon-only triggers |

- **Shared button rules:** font-semibold, `rounded-full`, `whitespace-nowrap`, 3px focus-visible ring using `ring-ring/40` plus ring border. Active press translates 1px except popup triggers. Disabled buttons use 50% opacity and `pointer-events-none`. Icons inside buttons shrink to their explicit size; default unspecified icons are 16px.
- **Text links:** inline links in auth/forms use `font-bold text-brand-blue-ink underline decoration-brand-blue/30 underline-offset-4 hover:decoration-brand-blue-ink`; plain text links in nav use `hover:bg-brand-navy/5` or colour shift; footer/legal links are `text-sm font-semibold text-brand-navy` with underline on hover.
- **Action hierarchy:** the default lime button is the one commitment in a group. Use outline/secondary for the alternate path, ghost for dismissive/tertiary actions, destructive only for the irreversible confirmation. Icon-only buttons always carry an accessible name.

### 4.3 Form fields (`components/ui/input.tsx`, `textarea.tsx`, `form-field.tsx`, `field.tsx`)

Used in auth forms, the booking form and the reschedule dialog through one shared `FormField` component (`components/ui/form-field.tsx`). Each field is a visible label, control, optional hint and error slot; exports `fieldControlClass` / `fieldTextareaClass` keep control styling consistent.

- **Layout:** label above control with the shadcn `Field` wrapper (8px gap); fields in stacks 20px/24px apart. First/last name share a two-column row from `sm`. Booking form sits in a white card (`p-5`, `sm:p-7`); auth forms sit in white cards with `p-6` → `sm:p-8` → `lg:p-9`.
- **Label:** 14px, semibold, navy (`text-sm font-semibold text-brand-navy`), never placeholder-only or `aria-label`-only. Button-based controls (the date-time picker) use `aria-labelledby` pointing at the label id plus the visible value span so the accessible name includes both label and selection.
- **Control styling:** height `h-12` (48px), `w-full`, `rounded-xl`, `text-base` (16px — prevents mobile zoom), horizontal padding ~14px (`px-3.5`), placeholder at `brand-muted/55`, cream/40 fill with navy/15 border. Textarea adds `min-h-32`, `py-3`, `leading-relaxed`, `resize-y`. Focus: blue border (`focus-visible:border-brand-blue`) and white fill.
- **Date-time picker (`components/consultations/date-time-picker.tsx`):** composed shadcn `Popover` (named `"Choose a date and time"`) + `Calendar` (`react-day-picker`) + accessible time-slot button group. The trigger mirrors an input (`h-12`, calendar icon, chevron, invalid styles) and shows the selected wall-clock value with zone abbreviation (e.g. "Sat, 15 June 2030, 9:30 am AEST"). The calendar disables closed weekdays, days outside the notice/horizon window and days with no bookable slot; time buttons use `aria-pressed` and commit `YYYY-MM-DDTHH:mm` in `policy.timeZone`. Popover footer shows weekday/hours summary and timezone, with a Clear action when a value exists. Escape/close returns focus to the trigger.
- **Hint text:** 12px, relaxed leading, `text-brand-muted` (for example the policy timezone/hours/notice summary under Date and time, or "Times are shown in Australia/Melbourne. Choose an available time in the future.").
- **Errors:** validation runs on submit, not while typing. Invalid controls get `aria-invalid="true"` and `aria-describedby` pointing at the error paragraph; errors replace the hint. Error copy is 14px, font-medium, `text-destructive`, placed directly below the control. The first invalid field is focused after a failed submit. A form-level failure uses a rounded alert box (`border-destructive/20 bg-destructive/5`, destructive text, `AlertCircle` icon, `role="alert"`).
- **Pending states:** the submit button disables, shows a spinning `Loader2`, and changes to the present-participle label ("Signing in…", "Creating account…", "Booking…", "Saving…"). Other actions in the same group disable while the mutation is in flight.
- **Disabled:** reduced opacity and `cursor-not-allowed`; never rely on disabled state to communicate an error.

### 4.4 Status and date badges (`components/consultations/status-badge.tsx`, `local-date-time.tsx`)

- **`StatusBadge`:** pill with `px-2.5 py-1`, 12px bold label, leading-none, 1px inset ring and a 14px Lucide icon. Always label + icon + colour tint; never colour alone. Exact tints and icons are in Section 3.1 and semantic tokens (`status-cancelled`, `status-cancelled-ring`, hover tokens) live in `app/globals.css`. The badge is presentational and inherits layout classes from the caller (for example, showing on the date-tile row on mobile and beside the title from `sm` up).
- **`LocalDateBadge`:** 72px (`size-[4.5rem]`) rounded tile with a two-line date: day number at 1.7rem extrabold, tight tracking, and uppercase short month at 11px bold, letter-spaced, rendered in the stored booking timezone. Tone follows status: scheduled = soft sky, completed = lime/75, cancelled = sand with muted text. It wraps the date in `<time dateTime={iso}>`.
- **Time rendering rule:** all visible dates and times use `LocalDateTime` or `LocalDateBadge` with an explicit `timeZone` (the consultation's stored IANA zone). Formatting uses a deterministic `en-AU` locale on server and client, includes the zone abbreviation (AEST/AEDT) and never swaps from a UTC fallback after hydration. Never format raw ISO strings inline in components; never use `suppressHydrationWarning` as a shortcut. Wall-clock conversions live in `lib/scheduling/zoned.ts` (no `datetime-local` inputs or `new Date("YYYY-MM-DDTHH:mm")` parsing).

### 4.5 Consultation card (`components/consultations/consultation-card.tsx`)

The primary workspace object. Each card is a white rounded card (`rounded-[1.75rem] border p-5 sm:p-6`, resting shadow) with a flexible horizontal layout from `sm` and stacked layout on mobile.

**Anatomy**

1. **Date column:** `LocalDateBadge` at the left; on mobile the status badge sits opposite the date tile in the same row. From `sm` up, the date tile occupies its own column and the status badge moves to the top-right of the content column.
2. **Header/content:** title "Consultation for {First} {Last}" (≈1.2rem extrabold, navy, tight tracking) with the status badge at the top-right on `sm+`; reason copy below at 0.95rem relaxed leading, muted, max ~60ch.
3. **Schedule line:** `CalendarClock` in blue-ink with `<LocalDateTime>` full date/time in the booking timezone (with AEST/AEDT), plus a sand duration pill ("60 min"), 14px semibold navy/85.
4. **Actions (active cards):**
   - Complete/incomplete toggle: scheduled cards use `secondary` "Mark complete" with `SquareCheckBig`; completed cards use `outline` "Mark incomplete" with `RotateCcw`. Pending label is "Saving…" / "Reopening…" with a spinner.
   - "Reschedule": `outline`, `CalendarClock`; opens the reschedule dialog using the shared date-time picker.
   - "Add to calendar": `ghost` blue-ink link with `CalendarPlus`, downloading `/api/consultations/{id}/ics`.
   - "Cancel": `ghost`, destructive text (`text-destructive hover:bg-destructive/10`), `X` icon; opens the confirmation alert dialog.
   - Action row wraps with 10px gaps below the schedule line. All card actions disable while any mutation is in flight.
5. **Cancelled state:** card background drops to `bg-white/55` with a softer border; the reason/date stay readable for history; the action row is replaced by a rounded sand note (`Lock` icon, 14px muted copy): "Cancelled consultations are kept for history and cannot be changed. Book a new consultation if you need another time." There are no further actions.
6. **Completed state:** lime-tinted date tile, status badge and "Mark incomplete"/"Reschedule"/"Cancel" actions remain available. Hover deepens the shadow without moving the buttons.

**Response handling:** success shows a Sonner toast with the exact copy in Section 6 and calls `router.refresh()`. Errors with field-level detail stay in the dialog and focus the relevant field. `conflict` / `not_found` close the dialog, show an error toast and refresh; `unauthenticated` sends the user to `/login`.

### 4.6 Dialogs and confirmations (`components/ui/dialog.tsx`, `alert-dialog.tsx`)

- **Reschedule dialog:** white, `rounded-[1.75rem]`, `p-6`, `ring-brand-navy/10`, `sm:max-w-md`; title "Reschedule consultation" (1.25rem extrabold navy); description explains the effect ("The consultation stays scheduled; if it was completed, it returns to scheduled."); one shared `DateTimePicker` field ("New date and time") prefilled in the policy timezone with label, hint/error; footer actions "Keep current time" (outline, small) and "Save new time" (default lime, small). Escape/overlay click closes unless the save request is pending. Header close control is 32px icon-sm ghost.
- **Cancel confirmation:** `AlertDialog` with `sm:max-w-md`, white, `rounded-[1.75rem]`, `p-6`, `ring-brand-navy/10`. Header includes a 48px destructive icon tile (`CalendarX2`), title "Cancel this consultation?", and a description naming the student, consultation time and finality. Footer actions: "Keep consultation" (outline) and "Cancel consultation" (destructive), with pending "Cancelling…" + spinner. The confirm action prevents auto-close while the request runs so success controls closure; errors keep the dialog open and show a toast.
- **Rules:** every dialog has a Radix title and description. Destructive confirmations never use default lime for the destructive choice. Use explicit outcome verbs, never "OK"/"Yes". Do not nest dialogs or place a form-only flow in an alert dialog.

### 4.7 Metric cards (student dashboard and admin register)

- **Shared recipe:** white card, rounded ~`1.6rem`, hairline border, resting shadow, a coloured icon tile (`size-12` on student cards, `size-11` on admin), a 29–30px extrabold value with tight tracking, a 14px semibold muted label and (on student cards) a 12px note explaining the metric.
- **Student density:** 3-up row from `sm`, horizontal icon-tile + value/label pair; labels "Scheduled", "Completed", "Total bookings"; tiles soft sky (`CalendarClock`), lime (`CircleCheck`), sand (`ListChecks`).
- **Admin density:** 2-up from base, 4-up from `lg`; vertical tile above value/label; labels "All consultations", "Scheduled", "Completed", "Cancelled"; icons `Users`, `CalendarClock`, `CircleCheck`, `Ban` with sky-soft, sky-soft, lime, and sand/brown-red tiles.
- Values count only the rows relevant to the caller: student cards count the signed-in student's own consultations via `student_consultation_status_counts()` (own rows only, even for admins); admin cards count every consultation visible in the register via the RLS-scoped `consultation_status_counts()`. Both are independent of the 20-row page size and show zero values without hiding the cards.

### 4.8 App shell and navigation (`components/app/app-nav.tsx`, `app/(app)/layout.tsx`)

- **Desktop sidebar (`lg+`):** sticky, full viewport height, 272px wide, white/75 surface with a right hairline (`border-brand-line/80`), `px-5 py-6`. Top: full navy `BrandLogo`. Navigation groups have 11px bold uppercase labels with wide tracking ("Workspace", "Administration"); links are rounded pills (`rounded-2xl px-4 py-3`, 14px semibold, gap-3) with an icon. Default links are muted with hover sand fill and navy text. Active links are navy fills with white text, lime icon and a lime dot at the right, plus `aria-current="page"`. Admin users get an "Administration" group with a single "All consultations" link (`ShieldCheck`).
- **User card (sidebar bottom and Sheet bottom):** rounded ~`1.35rem`, sand-tinted (`bg-brand-sand/55`), hairline border. Avatar is a 40px navy rounded tile (`rounded-2xl`) with the first email letter in lime. Email is truncated with a `title`; role badge is white with navy text/ring for Student, or navy with lime text for Admin. Sign-out is a full-width outline button with `LogOut` icon and "Signing out…" pending state.
- **Mobile header (`<lg`):** sticky cream bar with bottom hairline, `px-4 py-2.5` (`sm:px-6`), full navy brand lockup, and a 40px outline icon button with `Menu` and `aria-label="Open navigation menu"`. Opening it presents a left `Sheet` (`w-[19rem]`, cream ground, `p-5`) containing the same `SidebarContent`; an accessible title and role-aware description are screen-reader-only (students hear dashboard/booking form, admins also hear all consultations). Selecting a link closes the sheet.
- **Main column:** fluid; content is centered at `max-w-5xl` with responsive gutters. A thin footer below content shows "Contour Learning Hub · Consultation management" and "Next.js + Supabase" in 12px muted text inside the content width.
- **Workspace page header pattern:** small white pill with lime dot and context label ("Student dashboard", "Admin register", or on booking pages a back link + "New booking" pill), page H1, supporting paragraph (max ~2xl), optional primary lime button on the right (`sm` row, stacked on mobile) and/or a read-only indicator.

### 4.9 Admin register table (`app/(app)/admin/page.tsx`, `components/ui/table.tsx`)

- Wrapped in a white rounded card (`rounded-[1.9rem]`, hairline border, resting shadow) with a header row (title "Consultation register", sub-line "Ordered by scheduled time, earliest first.", count pill "N consultations") and a bottom hairline.
- `Table` renders inside its own horizontally scrollable wrapper with `min-w-[780px]`. Columns: **Student** (bold name + 11px mono `ID xxxxxxxx…` with full UUID in `title`), **Reason** (wrapping, muted, min ~15rem/max ~26rem), **Scheduled for** (full local date/time, semibold navy, non-wrapping), **Status** (`StatusBadge`).
- Header row is sand/45 tinted; header cells are 12px bold navy, left aligned, `h-11`. Body rows use 14px text, generous vertical padding (`py-4`), and a brand-line divider; hover only subtly warms the row (`hover:bg-brand-cream/60`). There are no row actions, selection checkboxes or sorting controls.
- Non-admin users never see this page; client code never renders a write control here. The page header repeats "Read-only access" in a navy pill with lime `LockKeyhole`.

### 4.10 Feedback and system states

- **Toasts (Sonner):** mounted once at the root in `app/layout.tsx`, `position="top-right"`, `richColors`, `closeButton`, light theme, custom icons. Use for successful mutations and for failures that are not attached to a single field. Exact copy is in Section 6.
- **Empty states:** centered inside a rounded dashed-border card (`rounded-[1.9rem] border-dashed border-brand-navy/20 bg-white/70`, generous vertical padding), with a 64px soft-blue icon tile (`CalendarDays` for the student dashboard), a 20px extrabold heading, 15px muted explanation, and one primary lime button ("Book your first consultation" on the student dashboard). The admin register empty state sits inside the register card with a sand calendar tile, heading "No consultations in the system yet" and a short explanatory line; it has no action button because the admin register is read-only.
- **Loading (`app/(app)/loading.tsx`):** `Skeleton` blocks shaped like the page header, three metric cards and card rows, using sand fills and the app's radius scale. The wrapper carries `role="status"`, `aria-label="Loading page"` and screen-reader-only "Loading your workspace…". Skeletons match the final layout closely enough to avoid dramatic layout shift.
- **Error boundary (`app/(app)/error.tsx`):** white rounded card with a destructive-tinted `AlertTriangle` tile, heading "Something went wrong loading this page", a short explanation asking the user to retry and check that Supabase/env is running, and a lime "Try again" button wired to `reset()`. Keep this failure copy generic; never expose database or stack details to users.
- **Field errors vs top-level errors:** field validation always appears beneath the field and receives focus. Top-level form failures use the alert box pattern from Section 4.3. API failures that do not map to a field use toasts on mutation, or the alert box on the booking form.
- **Pending state rule:** every asynchronous action disables its trigger, shows a spinner and changes its label to a present-participle verb ("Saving…", "Booking…", "Cancelling…"). Do not rely on spinners alone.
- **404 (`app/not-found.tsx`):** public 404 page on cream with brand lockup header, `Compass` tile, "404" blue-ink eyebrow, display heading "That page is off the map", short recovery copy, primary lime "Back to dashboard" and outline "Go to home".

### 4.11 Auth shell and forms (`components/auth/*`, `app/(auth)/*`)

- **Shell (`AuthShell`):** cream page with decorative blurred circles (sky/45 top-right, lime/25 bottom-left, `aria-hidden`), header (`max-w-6xl`) containing `BrandLogo` and a quiet "Back to home" link with `ArrowLeft`. Main is a centered `max-w-6xl` grid: `1.02fr / 0.98fr` at `lg` with 40px gap, otherwise single column.
- **Narrative panel (`lg+` only):** navy card (`rounded-[2.25rem]`, `p-10`, `xl:p-12`), decorative blue blurred blobs, the official cream `ContourLogo` at top, a display paragraph "Your consultations, in one place." with the final phrase in `.highlight-block` (white/navy ink), student-focused supporting copy, a translucent checklist card ("WHAT YOU CAN DO" in 12px lime uppercase bold with lime check circles): three student bullet points, and the small reasoning line "A mini-LMS built with Next.js and Supabase." anchored near the bottom. On smaller screens this panel is hidden and the form card leads. The panel headline is intentionally a paragraph, not a heading, so the form title remains the page's single `h1` at every breakpoint.
- **Form card:** white `rounded-[2rem]` card, `border-brand-line/80`, `p-6` → `sm:p-8` → `lg:p-9`, large auth shadow. Top: blue-ink 14px eyebrow ("Welcome back" / "Get started"), the page `h1` at auth-card scale, supportive sub-line. Fields follow Section 4.3 with cream/40 fill. Errors: rounded destructive alert box at top when the action returns a top-level error, plus field errors under inputs and focus on the first invalid field. Submit button is a full-width `lg` (h-12) primary with spinner/label swap (`Signing in…` + `LogIn`; `Creating account…` + `UserPlus`). Bottom: centered 14px muted prompt with a blue-ink bold underlined link to the alternate auth page.
- **Sign-up confirmation state:** when Supabase requires email confirmation (`?status=check-email`), the right column shows a white rounded card with a 56px `MailCheck` tile, `h1` "Check your inbox", explanatory copy, a full-width primary "Go to sign in" link, and a secondary "Create the account again" link back to `/signup` for a wrong address. Local development disables confirmations and returns a session immediately.
- **Login error state:** `/login?error=confirmation` shows the generic confirmation-link failure alert at the top of the form; never echo raw URL parameters or auth error details.

### 4.12 Pre-booking brief assistant (`components/consultations/brief-assistant.tsx`)

- **Trigger row:** sits directly under the "Reason for consultation" field. Left: 12px muted helper "Optional: get quick feedback and official sources before you book." Right: an outlined white pill button with `Sparkles` and label "Check my brief" (then "Check again" after a check; disabled with a spinning `Loader2` and label "Checking…" while streaming). `type="button"` so it never submits the booking form.
- **Panel (`Brief check`):** inline cream-tinted rounded card (`rounded-2xl border border-brand-line/85 bg-brand-cream/60 p-4 sm:p-5`, `space-y-5`) below the trigger, with a sky-soft `Sparkles` icon tile and the H3 "Brief check". It is supplementary, never a modal, and never blocks or replaces the lime "Book consultation" action. While streaming the panel carries `aria-busy="true"` and a visually hidden `role="status"` ("Checking your brief." → "Brief check ready.").
- **Content order:** stale notice (if the brief changed after the check) → "What we understood" (streamed summary with a pulsing blue caret, then AI `Suggestions` and `Helpful to mention` lists) OR the fallback sentence → "Make your brief stronger" checklist → tinted blue "Suggested wording" block with "Use this wording" → "Official sources" cards → thumbs feedback row → disclaimer. Sources and checklist arrive with the first stream event so they show while the model is still writing.
- **Checklist:** four rows, each with a 20px round status icon (lime circle + navy `Check` for done, white ringed circle + blue-ink `Plus` for to-add), label and optional muted hint. Status is announced in screen-reader text ("Done:" / "To add:") so it is never icon-only.
- **Suggested wording:** `rounded-2xl border border-brand-blue/20 bg-brand-sky-soft/70 p-4` block with a white secondary pill "Use this wording" that fills the reason textarea; once applied it becomes a static lime/white confirmation pill with `Check` ("Added to your brief") and a muted note that the wording stays editable. It is never applied automatically.
- **Official sources:** white/85 hairline cards. Each has an `ExternalLink` (same tab, external-link icon) with a numbered sky-soft badge and the doc title, plus a 12px muted meta line `{source} · {topic} · Reviewed {date}`. Inline `[n]` markers inside the summary render as compact sky-soft numbered chips (`aria-label="Source n: {title}"`, same tab) only when `n` matches a server-selected citation; unknown numbers stay plain text. This chip is the one external-link variant without the icon: the number badge keeps it superscript-sized inside body copy, while the source card below carries the icon.
- **Feedback row:** hairline-separated row with muted "Was this check helpful?" text (or "Sending feedback…") and two ghost icon buttons (`icon-sm`, `ThumbsUp` / `ThumbsDown`, explicit `aria-label`s). Success swaps the row for "Thanks — your feedback helps improve this tool."; failure shows a small destructive message and keeps the buttons. Never a toast.
- **Fallback, errors and disclaimer:** fallback mode shows "AI suggestions aren't available right now. Use the checklist and official sources below to strengthen your brief." and hides the AI sections/draft. Client/API failures use the standard destructive alert box (`role="alert"`) above the panel. The panel always ends with the 11px muted line "AI suggestions can be wrong. Check the linked official sources or ask your tutor."

---

## 5. Surfaces and page patterns

### 5.1 Public landing (`/`, `app/page.tsx`)

The landing page is a compact product overview, not a second marketing site. It has four parts:

1. **Sticky header (76px, cream, bottom hairline):** left official navy `BrandLogo`; centered white/80 pill nav cluster at `lg+` with in-page anchors "How it works" and "Manage bookings" plus the external "Contour Education" link (official website, same tab, external-link icon); right "Sign in" text link (from `sm`) and lime "Create account" button (`sm`, arrow icon hidden below `sm`). The old "Admin view" anchor tab has been removed. A skip link to `#main-content` is the first focusable element and appears as a lime pill at the top-left on focus.
2. **Hero (cream ground, decorative grid + sky/lime blobs, top padding 40–80px, bottom 80px, minimum `calc(100svh - 77px)` at `lg`):** two-column grid at `lg` (`1.04fr / 0.96fr`, 40–64px gap).
   - Left: white pill with lime dot + "Contour Learning Hub"; display H1 "Consultation booking for Contour students." where "students." sits in `.highlight-block whitespace-nowrap`; 1.02–1.1rem muted student-focused lead describing the four-field booking flow, dashboard management and no admin copy; CTA row (full-width stacked below `sm`): lime "Create account" with `ArrowRight` + outlined white "Sign in"; three check points with lime check circles ("Four booking fields", "One student dashboard", "Local time on every booking").
   - Right: product preview. A `role="img"` labelled live HTML dashboard mock sits on layered decorative sky rounded shape and lime circle: top bar with the official mark, "Your consultations / Student dashboard", "MC" avatar; a three-tile summary row (Scheduled 2 navy tile, Completed 1 sand tile, New booking 1 lime tile); a soft-blue featured consultation block with white date tile (24 / DEC), "Consultation for Mia Chen", reason, scheduled-information line, "Mark complete" and "Reschedule" chips, and a white "Scheduled" badge; a completed white row with lime title, name, "Completed" badge and truncated reason; floating navy pill top-right "Consultation management" with lime dot; floating white "Local time on every booking / Dates follow your timezone." callout at bottom-left with navy tile and lime `CalendarClock`. Decorative preview tiles are spans/divs, not focusable controls.
3. **How it works (cream, `py-20`–`py-28`, `scroll-mt-24`):** centered headline row (left: blue-ink pill "How it works" + H2 "Built for students. Read-only for admins." with "Read-only" in `.highlight-block`; right: a short supporting line, bottom-aligned at `lg`). Three equal white cards (`rounded-[2rem]`, `p-6 sm:p-7`, hairline border, resting shadow, hover lift + deeper shadow) on a 1-column → 3-column (`md`) grid:
   - **01 Book a consultation** (sky-soft icon tile `CalendarPlus`; body describes the four fields; footer chips: First name, Last name, Reason, Date & time; blue accent bar).
   - **02 Manage your schedule** (lime icon tile `ListChecks`; body describes complete/incomplete, reschedule, cancel; footer chips styled like the real statuses: Scheduled, Completed, Cancelled, Incomplete; lime accent bar).
   - **For admins — Review every booking** (`id="admin-register"`; sand icon tile `ShieldCheck`; body describes the read-only admin register and database roles; footer chips: Admin role, All students, No edits; sky accent bar). Cards 01/02 are student steps; the admin card is tagged "For admins" rather than numbered as step 03.
   - Each card shows its step number or role tag in muted 12px extrabold tracking at the top-right; the accent bar grows on hover.
4. **Closing CTA (cream wrapper with bottom padding):** single-column navy rounded panel (`rounded-[2.5rem]`, `px-6 py-10` → `sm:px-10 sm:py-14` → `lg:px-14 lg:py-16`, `max-w-2xl` content, overflow hidden) with decorative blue/sky blur only — no admin preview card and no fake contour-line SVG. Content: translucent pill "Ready when you are" in lime text, H2 "Book your next consultation in four fields." max 16ch, cream/80 student supporting copy, lime "Create account" + outlined-on-navy "Sign in" buttons, and a quiet cream/85 admin note ("Admin accounts are assigned by the Contour team. Admins sign in to review all consultations read-only.").
5. **Footer (cream with top hairline):** top row official navy `BrandLogo` + student-focused independent-project description + footer nav (How it works anchor, Sign in, Create account); bottom row separated by hairline with "© 2026 Contour Learning Hub · Mini-LMS assessment" and "Not the official Contour Education portal." followed by a same-tab external link "Visit the official Contour Education website".

### 5.2 Auth pages (`/login`, `/signup`)

- Use the shell and forms in Section 4.11.
- `/login` is for signed-out users; signed-in sessions redirect to `/dashboard`. `/signup` mirrors it with the check-email variant when confirmation is required; signed-in sessions also redirect to `/dashboard`.
- Keep the page focused on one task. No marketing nav, no social auth buttons, no multi-step wizard.

### 5.3 Student dashboard (`/dashboard`)

Inside the workspace shell, a single content column (`space-y-8`):

1. **Page header:** dot pill "Student dashboard" → workspace H1 "Your consultations" → supporting paragraph; right-aligned lime `lg` button "Book consultation" with `CalendarPlus` (stacks below the intro on mobile).
2. **Metric row:** three student metric cards (Section 4.7), 1 column below `sm`, 3 columns from `sm`.
3. **Consultation list section:** section header with H2 "All consultations" + 14px muted line "Scheduled bookings come first, soonest at the top." and a right-aligned sand count pill ("N bookings") when there are rows.
   - **Empty:** empty-state card described in Section 4.10. Do not show a count pill when empty.
   - **Populated:** stacked consultation cards (`space-y-4`), ordered in SQL by `list_student_consultations()`: scheduled first soonest-first, then completed/cancelled most-recent-first. 20 rows per page with a compact `PaginationNav` footer ("Showing X–Y of Z bookings", Previous/Next pill links, "Page N of M"); an out-of-range `?page=` shows a friendly panel linking back to the last page. Admin register pages 20 rows the same way except ordering is `scheduled_at` then `id` ascending.

### 5.4 Booking page (`/consultations/new`)

Workspace shell; content begins with a quiet "Back to dashboard" link, then a dot pill "New booking", H1 "Book a consultation" and a short intro. A two-column grid at `lg` (`minmax(0,1fr) 19rem`, `gap-6`, items start):

- **Left — form card:** white rounded `1.9rem` panel with hairline border + resting shadow, `p-5 sm:p-7`. Header block with H2 "Consultation details", helper copy ("All fields are required…") and a bottom hairline; form fields per Section 4.3: First name + Last name (two columns from `sm`, 80-char limit), Reason for consultation (textarea, 1000-char limit, hint "Keep it short and specific so your tutor can prepare.") followed by the optional **brief assistant** trigger row and its inline "Brief check" panel (Section 4.12), Date and time (calendar/date-time picker following the scheduling policy, shown in `policy.timeZone` with the allowed days, hours and notice). Footer row separated by a hairline: lime "Book consultation" (with `CalendarPlus` + `ArrowRight`, h-12) and outlined "Back to dashboard"; stacked on mobile.
- **Right — navy info aside:** rounded `1.9rem`, navy ground, `p-6`, cream text, strong navy shadow. Contains a translucent pill "What happens next", H2 "From booking to done, in one place.", an ordered list of three steps with number badges and lime/translucent icon tiles (saved on dashboard; mark complete/reopen; reschedule or cancel while active) and a bottom translucent note restating local time + future-only rule. The aside sits below the form on mobile.

The date-time picker operates on wall-clock `YYYY-MM-DDTHH:mm` in `policy.timeZone`; the footer summary and aside restate the timezone, open weekdays/hours, notice window and horizon from `scheduling_settings`. On submit, the client validates required fields and the selected slot against the policy, then POSTs `{ firstName, lastName, reason, localStart, timeZone }` with a per-attempt `Idempotency-Key` (retained across network/5xx retries, cleared after field edits). The API resolves the instant DST-safely, reloads the policy, revalidates everything and enforces the same rules in PostgreSQL. Success: toast "Consultation booked." and navigate to `/dashboard`.

### 5.5 Admin register (`/admin`)

Admin-only page inside the workspace shell. The page itself calls `requireAdmin()`; non-admins redirect to `/dashboard`; RLS remains the final gate.

1. **Header:** dot/context pill "Admin register" with `ShieldCheck`, H1 "All consultations", explanatory line about the read-only register, and a navy read-only pill ("Read-only access" with lime `LockKeyhole`) aligned at the right from `sm` (self-start on mobile).
2. **Metrics:** four admin metric cards in a 2-column grid at base and 4-column at `lg`.
3. **Register card:** table pattern from Section 4.9 with its empty state when there are no rows. There are no action buttons, no book action, no links to mutate records.

### 5.6 Utility pages

- **Loading:** workspace loading skeleton (Section 4.10).
- **Error boundary:** workspace error card (Section 4.10); reports generic failure and offers "Try again".
- **Not found:** public 404 (Section 4.10). Signed-in navigation, if needed, uses the same public layout.
- **Auth callback errors:** redirect to `/login?error=confirmation`; the login page shows the generic confirmation alert.

### 5.7 Status model in the interface

| Status | Meaning | Card treatment | Allowed actions |
| --- | --- | --- | --- |
| `scheduled` | Booked and active | White card, sky-soft date tile, Scheduled badge | Mark complete, Reschedule, Cancel |
| `completed` | Finished | White card, lime date tile, Completed badge | Mark incomplete, Reschedule, Cancel |
| `cancelled` | Terminal history | Translucent white card, sand date tile, Cancelled badge, sand lock note instead of actions | None |

- Rescheduling a completed consultation reopens it as scheduled; the reschedule dialog says so.
- Cancellation is final; do not show disabled actions as a hint of possible recovery. Hide the action row entirely and explain finality in one sentence.

---

## 6. Content and UX writing

### 6.1 Voice

- **Plain, warm, specific.** Write as a helpful tutor or administrator would speak: direct sentences, no hype, no jargon, no exclamation marks.
- **Person:** "you" for the student's actions and data ("Your consultations", "Choose a time in the future"); neutral/direct for system outcomes and admin surfaces ("Every student booking across the system…").
- **Tone moves with risk:** marketing and auth headings can be confident; forms, errors, cancellations and billing-like consequences stay plain and calm.
- **No filler:** avoid "seamless", "effortless", "powerful", "unlock", "supercharge", "next-generation" and similar marketing filler. Say what the screen does.

### 6.2 Terminology

| Use | Meaning | Avoid |
| --- | --- | --- |
| **Consultation** | The booked session object | Appointment, meeting, session (for the object), booking (as a noun for the object) |
| **Book consultation** | Create a new consultation via the four-field form | New booking, Add consultation, Create appointment |
| **Reschedule** | Move an active/completed consultation to a new future time | Change time, Move booking, Edit date |
| **Mark complete / Mark incomplete** | Toggle status between scheduled and completed | Finish, Close, Done, Reopen (except pending label "Reopening…"), Uncomplete |
| **Cancel / Cancel consultation** | Permanently mark a consultation cancelled (terminal) | Delete, Remove, Archive, Dismiss |
| **Keep consultation** | Dismiss the cancel confirmation without changes | No, Go back, Close |
| **Scheduled / Completed / Cancelled** | Exact status labels and badge copy (sentence case) | Pending, Done, Canceled (US spelling), Closed |
| **Student / Admin** | Role labels (sentence case in body, badge copy as written) | User, Member, Staff, Client |
| **Admin register / All consultations** | The admin read-only list; page title and sidebar destination "All consultations", context pill "Admin register", table title "Consultation register" | Admin view, Admin panel, Dashboard, Records, Log |
| **Read-only** | No edits, reschedules or cancellations available | View-only, Locked, Disabled |
| **Local time** | The viewer's browser timezone | System time, Server time, UTC (never expose UTC to users) |

### 6.3 Headings, labels and buttons

- Headings name the object or screen in sentence case: "Your consultations", "Book a consultation", "All consultations", "Consultation details", "No consultations booked yet".
- Public hero H1: category + audience, "Consultation booking for Contour students." Auth form/page H1: benefit-led and human; the navy panel's "Your consultations, in one place." is display copy rather than a heading, so each auth page keeps one visible `h1` on every breakpoint.
- Buttons are **verb + object** (1–4 words), title case only for proper nouns: `Create account`, `Sign in`, `Sign out`, `Book consultation`, `Book your first consultation`, `Mark complete`, `Mark incomplete`, `Reschedule`, `Cancel`, `Save new time`, `Keep current time`, `Cancel consultation`, `Keep consultation`, `Back to dashboard`, `Go to home`, `Try again`.
- Labels are nouns naming the data: "First name", "Last name", "Reason for consultation", "Date and time", "New date and time", "Email address", "Password", "Confirm password". Never use questions or placeholder-only labels.
- Link text names its destination or action ("Create an account", "Sign in", "Back to home", "Back to dashboard", "Contour Education"). Never "Click here" or "Learn more". External links add an `ExternalLink` icon (`aria-hidden`) and open in the same tab; do not force new tabs.

### 6.4 Standard messages

**Toasts (success):**

- "Consultation booked."
- "Consultation marked as complete."
- "Consultation marked as incomplete."
- "Consultation rescheduled."
- "Consultation cancelled."

**Status/consequence copy:**

- Cancelled note: "Cancelled consultations are kept for history and cannot be changed. Book a new consultation if you need another time."
- Reschedule dialog description: "Pick a new date and time for {name}. The consultation stays scheduled; if it was completed, it returns to scheduled."
- Cancel dialog title: "Cancel this consultation?" Description names the student, local date/time and states it stays in history and cannot be changed afterwards.
- Admin read-only: "Every student booking across the system, in one read-only list. Admins can review consultations here but cannot edit, reschedule or cancel them."

**Pre-booking brief assistant copy:**

- Buttons: "Check my brief", "Checking…", "Check again", "Use this wording"; applied state "Added to your brief"; feedback labels "This check was helpful" / "This check was not helpful".
- Panel headings and labels: "Brief check", "What we understood", "Suggestions", "Helpful to mention", "Make your brief stronger", "Suggested wording", "Official sources", "Was this check helpful?", "Sending feedback…", "Thanks — your feedback helps improve this tool."
- Pending/streaming: "Reading your brief…"; trigger helper "Optional: get quick feedback and official sources before you book."
- Empty brief: "Write a few words about what you need help with first." (client) / "Add a few more words about what you need help with." (schema).
- Stale: "You've edited your brief since this check. Choose Check again for feedback on the new version."
- Fallback: "AI suggestions aren't available right now. Use the checklist and official sources below to strengthen your brief." (omit "and official sources" when no sources matched). No sources: "No matching official sources for this brief yet."
- Disclaimer: "AI suggestions can be wrong. Check the linked official sources or ask your tutor."
- Checklist labels: "Names a subject or course" / "Add the subject or course"; "Describes a specific topic or task" / "Name the topic or task"; "Says what you want from the session" / "Say what you want from the session"; "Shares what you've tried or where you're stuck" / "Mention what you've tried or where you're stuck".
- API errors: "Too many requests. Wait a few minutes and try again."; "The assistant stopped before finishing. Try again."; "The connection dropped while checking your brief. Try again."; "Could not save your feedback. Try again."

**Errors:** lead with what happened, then what to do. Field errors are short imperatives ("Enter a first name.", "Choose a date and time in the future.", "Passwords do not match.", "Use at least 8 characters."). Top-level errors and API messages are complete sentences ("That email and password combination is not correct.", "Could not create the consultation. Try again.", "This consultation can no longer be changed. Refresh the page and try again.", "The authentication service is unavailable. Check that Supabase is running and try again."). Never show raw error codes, stack traces, SQL or `console` messages.

**Empty states:** heading states the fact ("No consultations booked yet", "No consultations in the system yet"); the body says what will appear there and the next step. Keep one action at most.

**Pending labels:** present participle + ellipsis: "Signing in…", "Creating account…", "Booking…", "Saving…", "Reopening…", "Cancelling…", "Signing out…".

### 6.5 Formatting rules

- **Dates and times:** always render through `<LocalDateTime>` / `<LocalDateBadge>` with the consultation's stored IANA `timeZone`; the full display includes weekday, day, month, year, hour, minute and zone abbreviation in deterministic `en-AU` formatting (for example, "Thu, 24 December 2026, 4:30 pm AEDT"). Use `<time dateTime={iso}>`; never concatenate raw ISO strings, rely on the viewer's device timezone, or assume UTC in copy.
- **Relative/future wording:** use "future" ("Choose a time in the future."), never "upcoming" for validation. When a sentence says "later", the UI states where ("from your dashboard", "while it is active").
- **Names:** render first and last name as entered, trimmed. Do not invent title-casing or initials from names, except the email initial in the avatar.
- **IDs:** the admin table shows the first 8 characters of the student UUID plus an ellipsis with the full value in `title`. Never show raw UUIDs in primary UI.
- **Punctuation:** sentence case; periods on full sentences, no periods on button labels, badge labels or one-line headings. Use the typographic ellipsis in pending labels where already established. No exclamation marks.
- **Numbers:** counts in metric cards display without units; the label names the unit ("Scheduled", "Total bookings"). The count pill uses "N booking(s)" / "N consultation(s)" with correct pluralisation.

---

## 7. Accessibility and inclusive design

Target: **WCAG 2.2 AA** for all surfaces.

### 7.1 Structure and semantics

- Every page has one main landmark, a logical heading outline (one `h1` then descending `h2`/`h3` without skipped levels) and labelled navigation regions (`aria-label` on landing/footer/sidebar navs).
- Public landing pages include a "Skip to main content" link as the first focusable element; it becomes a visible lime pill at the top-left on focus.
- Decorative layers (blurred blobs, grid overlay, mock-preview internals) are hidden from assistive technology (`aria-hidden`, `role="img"` with a concise label on the preview composite). Preview mockups use non-interactive elements (spans/divs), never fake buttons or links. Official logo SVGs are `aria-hidden`; the wrapping home link carries the accessible name "Contour home".
- Current page navigation uses `aria-current="page"`. The mobile Sheet has an accessible, role-aware description. External/icon-only controls carry explicit labels. External links use the shared `ExternalLink` component, open in the same tab and show a decorative external-link icon plus optional screen-reader context. Official Contour URLs live in `lib/site.ts`.

### 7.2 Keyboard and focus

- All interactive controls are native buttons/links or accessible Radix primitives and appear in reading order. No positive `tabIndex`.
- Focus is always visible: 2–3px ring in `--ring` (`#4d65ff`) at 40–50% opacity with a ring/border change; inputs also switch to a blue border. Never remove outlines without an equivalent replacement.
- Radix Dialog / AlertDialog / Sheet provide focus trapping, Escape handling, labelled titles/descriptions and focus restoration. Do not nest dialogs.
- Focus never moves unexpectedly during typing. After a failed submit, focus moves to the first invalid field; successful mutations move on via navigation or refresh.

### 7.3 Forms

- Every control has a programmatically associated visible `<label>`. Placeholders are examples, never labels.
- Fields are 48px tall with 16px text (`text-base`) to avoid iOS input zoom; inputs use `inputMode`/`type`/`autoComplete` appropriate to the data (email, current-password, new-password, given-name, family-name).
- Errors are checked on submit, not while typing. Each invalid field gets `aria-invalid="true"` and `aria-describedby` linking to its error paragraph. The error explains how to fix it. The form-level alert uses `role="alert"`.
- Buttons stay enabled until pressed; once pending, they disable, show a spinner and update the accessible label ("Booking…"). Do not clear typed values on validation failure. Controlled inputs preserve values when an action returns an error.
- Disabled controls are never the only way to explain why an action is unavailable.

### 7.4 Color, contrast and status

- Body copy, labels, buttons and links use the pairs listed in Section 3.1. Small text meets 4.5:1; large display text and UI boundaries meet at least 3:1.
- Never use colour alone: status includes label + icon; errors include icon/text/border; focus uses ring + border; offline/pending state includes text.
- Do not place white text on lime, lime text on white/cream, or small text in raw blue `#4d65ff` on cream. Do not use opacity-reduced text for primary information.
- Meaningful images have alt text; purely decorative visuals have empty alt text or `aria-hidden`. There are no photographs.

### 7.5 Time, motion and cognition

- Dates use native `<time dateTime>` with a deterministic SSR fallback and local-timezone display after hydration, so server/client timezone differences do not produce wrong visible times or hydration warnings.
- All motion respects `prefers-reduced-motion`; nothing flashes, loops for attention or autoplays. Content is not hidden behind entrance animations (`.enter-rise` ends fully visible; reduced motion disables it).
- Copy is plain and consistent; the same term ("consultation", "reschedule", "cancel") is used everywhere. Destructive dialogs state the consequence and keep the safe option as a clear alternative.

### 7.6 Touch and targets

- Primary form/hero actions are 48px tall (`lg`); standard actions are 40px (`default`); compact card/dialog actions are 36px (`sm`); icon-only close/menu controls are 32–40px. Keep at least 8px between adjacent targets.
- For new touch-first controls, target 44×44px where the layout allows; never shrink an interactive control below the existing compact sizes.
- Buttons never rely on hover to reveal their action or meaning. Hover effects are enhancements.

### 7.7 Screen-reader copy notes

- Icon-only "Cancel" uses visible text on the card; dialog close icons carry `sr-only` "Close".
- Loading skeleton announces "Loading page" / "Loading your workspace…" rather than repeating decorative blocks.
- Toasts are announced by Sonner's live region; form alerts and field errors are linked to inputs. Avoid duplicate announcements for the same error.

---

## 8. Responsive and touch behavior

### 8.1 Principles

- Mobile-first, fluid widths, `rem` type and spacing. No fixed pixel widths for content containers; minimum widths apply only to scrollable data tables (`min-w-[780px]` inside an overflow-x wrapper).
- No horizontal page overflow at any supported width (320px and up). Avoid negative-margin tricks or decorative elements that push the document width; decorative blobs stay inside `overflow-hidden` ancestors or are hidden when they would overflow.
- Touch targets follow Section 7.6; buttons that stack on mobile are full width, while inline groups wrap with consistent gaps.
- Prefer CSS layout changes over separate mobile-only components. The mobile Sheet reuses the desktop sidebar content.

### 8.2 Key responsive transitions

| Area | Base (<640) | `sm` (≥640) | `md` (≥768) | `lg` (≥1024) | `xl` (≥1280) |
| --- | --- | --- | --- | --- | --- |
| Landing header | Official navy logo + lime "Create account" (no arrow); pill nav hidden; "Sign in" hidden | Shows "Sign in"; CTA padding/arrow return | — | Centered pill nav appears ("How it works", "Manage bookings", "Contour Education"); hero becomes split | — |
| Landing hero | Stacked; H1 2.65rem; preview below text with compact padding; target `lg` min-height does not apply | H1 3.65rem; preview padding expands; floating local-time card appears | — | Two columns; H1 4.15rem; hero fills viewport (`min-h-[calc(100svh-77px)]`) | H1 4.65rem; larger gap |
| Feature cards | 1 column | — | 3 columns | — | — |
| Landing closing CTA | Single column, navy panel, full-width CTAs | Larger padding/wider copy column | — | Single column remains, max-w-2xl content | — |
| Auth | Single column; narrative panel hidden; form card leads with the page `h1` | Larger card padding/type | — | Split shell; navy narrative panel visible with cream logo; form `h1` remains the only page heading | Panel display copy scales to 3.15rem |
| Workspace shell | Sticky top bar + Sheet menu; sidebar hidden | Header gutters widen | — | 272px sticky sidebar; top bar hidden |
| Workspace H1 | 2.1rem | 2.6rem | — | — | — |
| Student metrics | 1 column | 3 columns | — | — | — |
| Admin metrics | 2 columns | — | — | 4 columns | — |
| Consultation card | Date tile + status badge row; content stacked; actions wrap; full-width buttons in forms only | Date tile column + content column; status badge beside title; action buttons inline | — | — | — |
| Booking layout | Header, form card, aside stacked | Name fields 2 columns | — | Form (flexible) + 19rem aside side by side | — |
| Dialogs | `max-w-[calc(100%-2rem)]`, content-height, 24px padding | `sm:max-w-md`; footer actions right-aligned | — | — | — |
| Admin table | Horizontal scroll inside rounded card wrapper | — | — | — | — |

### 8.3 Special responsive rules

- On auth pages the navy panel is intentionally hidden below `lg`; the form card must stand alone without relying on panel copy for required instructions.
- On mobile, reschedule/cancel dialogs remain fully usable within the viewport; fields and footer buttons stack with full-width buttons where space is tight.
- Long text wraps rather than clipping: reasons wrap within cards; emails truncate with a tooltip/title only in the constrained sidebar user card; IDs shorten only in the admin table.
- Keep the landing page hero copy concise enough that the preview remains visible near the fold at 390px without huge gaps through the `sm`–`md` range.

---

## 9. Implementation map and workflow

### 9.1 Token flow

1. Raw values live in `app/globals.css`: semantic shadcn variables in `:root`, brand color tokens and radius scale in `@theme inline`.
2. Tailwind v4 utility classes consume those tokens (`bg-background`, `text-brand-navy`, `border-brand-line`, `rounded-xl`, `font-heading`, etc.).
3. Components use Tailwind utilities and `cn` for conditional classes. `components/ui` primitives define base states; feature components add layout and semantic overrides via `className`.
4. Component-local brand literals should be replaced by semantic tokens as files are touched, then documented here.

### 9.2 Component ownership

| Location | Owns | Rules |
| --- | --- | --- |
| `app/globals.css` | Tokens, base layer, shared utilities (`.highlight-block`, `.hero-grid-lines`), keyframes and reduced-motion handling | Add tokens here first; never define page-specific CSS in components unless unavoidable |
| `components/ui/*` | shadcn/ui primitives (`button`, `input`, `label`, `textarea`, `dialog`, `alert-dialog`, `sheet`, `table`, `skeleton`, `sonner`) | Locally owned; keep exports limited to what the app uses. Restyle only through shared variants/base classes |
| `components/brand/*` | `ContourLogo`, `ContourMark`, `BrandLogo` | No ad-hoc logo drawing elsewhere; official vector artwork only |
| `components/app/*` | App shell navigation, sidebar/mobile header/sheet, user card | Reuse the same content component for desktop and mobile |
| `components/auth/*` | Auth shell and forms | Keep auth-specific layout here; prefer shared input/label/button primitives |
| `components/consultations/*` | Consultation presentation and interactions (card, booking form, status/date badges) | Status/date semantics belong in shared badge/date components |
| `app/**/page.tsx`, `layout.tsx`, `error.tsx`, `not-found.tsx`, `loading.tsx` | Route composition, headers, grids, empty states | Pages compose patterns documented here; don't introduce one-off controls |
| `lib/consultations/presentation.ts` | Canonical status/role labels | Copy changes used in badges/nav flow from here |

### 9.3 Adding or changing UI

Before adding a component or page pattern:

1. **Check existing patterns.** Can this be built from Button, Input, Dialog, AlertDialog, a consultation card, a metric card, the register table or the auth shell?
2. **Choose tokens first.** Use existing color, type, spacing, radius and elevation tokens. If a new token is genuinely required, add it to `app/globals.css`, document it in Section 3, and replace raw hex in touched components.
3. **Use shadcn/ui primitives for new interactive primitives.** Keep generated source in `components/ui`, limit exports to what is used, and avoid importing Radix directly outside `components/ui`.
4. **Define all states:** default, hover, focus-visible, active, disabled, pending, error and empty. For asynchronous actions, define the pending label, disabled set and what refreshes on success/failure.
5. **Write copy with Section 6.** Reuse the terminology table and standard messages; do not introduce synonyms for existing concepts.
6. **Verify accessibility and responsiveness** using Section 7 and Section 8, including keyboard use, focus order, reduced motion and local timezone rendering.
7. **Update this document** whenever the change alters a token, component rule, page anatomy, state model or standard copy.

### 9.4 Documentation cross-links

- `README.md` links here for design and keeps only a one-paragraph summary.
- `docs/architecture.md` links to this file for visual/component rules; architecture owns routes, server/client boundaries, data and security.
- If this document and the code diverge, fix the code or the document in the same pull request. Never leave a known mismatch undocumented.

---

## 10. Quality checklist, known deviations and backlog

### 10.1 Design review checklist (definition of done)

**Visual system**

- [ ] Only existing palette tokens are used for new colors; lime is reserved for primary action/completion; no white-on-lime or lime-on-light text.
- [ ] Typography uses Manrope roles and established sizes/weights; sentence case is preserved; body copy is within comfortable measure.
- [ ] Spacing, radius, borders and shadows reuse the established scale and elevation levels; no new one-off card recipe.
- [ ] Icons are Lucide, correctly sized, decorative icons hidden, icon-only controls labelled.
- [ ] One primary commitment per decision context; secondary/tertiary/destructive hierarchy is respected.
- [ ] Status uses label + icon + tint; cancelled styling communicates terminal history.

**Layout and states**

- [ ] Every state is designed: default, hover, focus-visible, active, disabled, pending, error, empty and loading where relevant.
- [ ] Destructive confirmations name the outcome, state the consequence and provide a clear safe alternative.
- [ ] Pages hold at 320px, 390px, 768px, 1024px and 1440px without horizontal overflow, clipped content or overlapping controls; tables scroll inside their own wrapper.
- [ ] Primary form actions are 48px tall; touch controls meet the target guidance; keyboard focus is never hidden or removed.
- [ ] Dates use `<LocalDateTime>`/`<LocalDateBadge>` and show local time after hydration; no raw timestamps in UI copy.

**Content and accessibility**

- [ ] Headings name objects and follow one `h1` + descending `h2`/`h3` outline with landmarks and correct page title.
- [ ] Labels are visible; errors are linked with `aria-invalid` + `aria-describedby`; first invalid field receives focus; pending labels and disabled sets are defined.
- [ ] Buttons are verb + object; copy follows the terminology table; no exclamation marks, filler or synonyms for consultation/status terms.
- [ ] Contrast pairs pass the Section 3.1 rules; focus rings are visible; no information depends on colour or motion alone.
- [ ] Entrance/hover motion respects `prefers-reduced-motion`; no new looping, parallax, auto-rotating or scroll-jacking animation.
- [ ] Existing tests pass and any new component/pattern has a visual check against this checklist and the manual flows in the README/architecture verification sections.

### 10.2 Known deviations and maintenance backlog

These are the current gaps between the rules above and the codebase. They are intentionally listed so the document stays honest, and should be closed as the related files are touched.

| Area | Deviation | Follow-up |
| --- | --- | --- |
| Native browser date/time UI | None: booking and reschedule use the shared composed shadcn `DateTimePicker`; no `datetime-local` input remains | Keep `components/ui/calendar.tsx` / `popover.tsx` in sync with shadcn CLI updates through review |
| Token literals | Recurring literals promoted to semantic tokens (`brand-lime-hover`, `brand-secondary-hover`, `brand-sky-hover`, `status-cancelled`, `status-cancelled-ring`); metadata `themeColor` remains a literal by design | Add a token whenever a new repeated component literal appears |
| Unused Button options | Button variants/sizes are intentionally limited to what the product uses; when adding a new variant, update Section 4.2 and avoid reintroducing unused variants | Keep `components/ui/button.tsx` and Section 4.2 in sync |
| Workspace/auth skip links | Added `#main-content` skip links to both the workspace shell and auth shell | Preserve when shell markup changes |
| Shared field classes | Closed: auth, booking and reschedule use `FormField` + shared `fieldControlClass`/`fieldTextareaClass` | Keep new fields on `FormField` |
| Automated visual checks | Closed: jsdom Testing Library + axe component tests and Playwright E2E at 1440px/390px across browser timezones (screenshots saved as CI artifacts); pixel-baseline diffs remain optional because font rendering differs across OS | Add curated visual baselines on a fixed Linux container if pixel diffing is required |
| Hosted email/CSP follow-ups | Reminders, password reset and nonce CSP need external services/product decisions | Tracked in `docs/roadmap.md` |

### 10.3 Change log

| Date | Change |
| --- | --- |
| 2026-12-18 | Initial unified design system: brand foundation, tokens, component catalogue, surfaces, UX writing, accessibility, responsive rules, implementation workflow and known deviations. |
| 2026-12-19 | Applied official Contour logo artwork (local vector assets, navy/cream lockups and mark), refactored brand lockup and favicon, removed fabricated Learning Hub pill and faux contour art, removed landing "Admin view" anchor, added official Contour Education links, made public/auth copy student-first, standardised "Admin register" / "All consultations" terminology, simplified the closing CTA and closed the auth mobile heading-outline gap. |
| 2026-12-19 | Cleanup: removed unused chart/sidebar CSS tokens, unused brand accent tokens and the legacy `.float-soft` animation; renamed the official mark component to `ContourMark`; removed unused logo/sign-out props; synced README, DESIGN and repository maps. |
| 2026-12-19 | Scheduling/date-time remediation: composed shadcn date-time picker with accessible time slots and policy-disabled days; shared `FormField` across all forms; timezone-aware deterministic `LocalDateTime`/`LocalDateBadge` (booking IANA zone); duration pill and Add-to-calendar link; semantic status/hover tokens; workspace and auth skip links; clarified policy summaries and copy. |
