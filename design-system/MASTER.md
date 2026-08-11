# Anchor — Design System (Master)

Global source of truth. Derived from the real implementation in `web/app/globals.css`
(hand-written CSS custom properties; **no Tailwind, no CSS framework**). If a rule here
disagrees with `globals.css`, `globals.css` wins and this file must be updated.

Page-specific deviations live in `design-system/pages/<route>.md` and override this file.
Live reference: **`/styleguide`** — a public, data-free page rendering every token,
type role, button, and card state.

---

## 1. Product & Voice

Anchor is a private reflection tool: daily review, saved quotes, lessons, habits.
It is used alone, usually at night, on a phone or a laptop.

Design consequences, in priority order:

1. **The user's own words are the content.** Chrome recedes; text does not compete with it.
2. **White paper, ink, and one bright accent.** The background is white and stays white.
   Warmth comes from the cream tint on raised surfaces and from the serif — never from
   tinting the canvas.
3. **The accent points, it does not shout.** Pink appears on small things: rails, bars,
   dots, section headings, focus rings, stat values. It never becomes a background field.
4. **Calm over urgency.** No streak-shaming, no red badges. Status colors are muted.
5. **Light-only.** `color-scheme: light`, no dark palette, no theme toggle. The palette is
   tuned as a single light ramp; adding dark mode is a product decision, not a CSS one.

Style label: *warm editorial* — a printed page, navy ink, a pink pen for what matters.

---

## 2. Color

### Tokens

| Role | Token | Hex |
|---|---|---|
| Canvas | `--color-canvas` | `#ffffff` |
| Sidebar | `--color-sidebar` | `#fbf9f7` |
| Surface | `--color-surface` | `#fbf9f7` |
| Surface elevated | `--color-surface-elevated` | `#f7f2ec` |
| Surface hover | `--color-surface-hover` | `#f5eee6` |
| Text primary | `--color-text-primary` | `#213745` |
| Text secondary | `--color-text-secondary` | `#4f6675` |
| Text muted | `--color-text-muted` | `#556c7b` |
| Text inverse | `--color-text-inverse` | `#ffffff` |
| Border subtle | `--color-border-subtle` | `#f2eae1` |
| Border default | `--color-border-default` | `#e5d8ca` |
| Border strong | `--color-border-strong` | `#cbb8a6` |
| Ink | `--color-ink` | `#213745` |
| Ink hover | `--color-ink-hover` | `#2c4759` |
| Accent (shapes) | `--color-accent` | `#ff5b8e` |
| Accent hover | `--color-accent-hover` | `#f5427c` |
| Accent ink (text) | `--color-accent-ink` | `#c62f61` |
| Accent muted (fill) | `--color-accent-muted` | `rgba(255,91,142,.12)` |
| Accent border | `--color-accent-border` | `rgba(255,91,142,.45)` |
| Cream | `--color-cream` | `#ead9c9` |
| Cream tint | `--color-cream-tint` | `#f7f2ec` |
| Success | `--color-success` | `#1f7a4d` |
| Warning | `--color-warning` | `#8a5a0f` |
| Error | `--color-error` | `#c0362c` |
| Info | `--color-info` | `#35617d` |
| Focus ring | `--color-focus-ring` | = accent ink |
| Selection | `--color-selection` | `rgba(255,91,142,.22)` |

Brand source: `#213745` navy · `#FF5B8E` pink · `#EAD9C9` cream.

**Never write a raw hex in a component.** Every color goes through a token.

### The two pinks — the rule that matters most

`#ff5b8e` measures **2.94:1 on white**. That is below every WCAG threshold, including the
3:1 floor for graphical objects. So the palette splits pink in two:

- **`--color-accent` `#ff5b8e` is a shape colour.** Nav rails, score-bar fills, tag dots,
  checkbox fills, input focus borders, decorative underlines. Never text. Never a button
  label. Never the only thing distinguishing a state.
- **`--color-accent-ink` `#c62f61` is the readable pink** (5.28:1). Every pink glyph, link,
  icon, section heading, and stat number uses this one.

Corollaries:
- **Primary buttons are ink, not pink** (`#213745` fill, white label, 12.37:1). Pink on a
  button appears only as `.btn-accent-outline` — pink border, `accent-ink` label.
- A pink fill that carries a glyph gives the glyph `--color-ink`, not white
  (see `.habit-check-done`).

### Measured contrast

| Foreground | on white | on surface | on elevated | on hover |
|---|---|---|---|---|
| text-primary `#213745` | 12.37 | 11.78 | 10.86 | 10.58 |
| text-secondary `#4f6675` | 6.02 | 5.73 | 5.41 | 5.23 |
| text-muted `#556c7b` | 5.50 | 5.24 | 4.94 | 4.78 |
| accent-ink `#c62f61` | 5.28 | 5.02 | 4.74 | 4.59 |
| success `#1f7a4d` | 5.32 | 5.06 | 4.67 | 4.55 |
| warning `#8a5a0f` | 5.92 | 5.63 | 5.31 | 5.14 |
| error `#c0362c` | 5.52 | 5.25 | 4.84 | 4.72 |
| info `#35617d` | 6.65 | 6.33 | 5.84 | 5.69 |

Every text token clears **AA (4.5:1) on every surface** — including muted, which failed
under the old dark palette. White on the ink button: 12.37.

Borders sit at 1.2–1.9 contrast: decorative separation only, never information. A state
distinguished only by a border change is invalid — change fill or weight too.
Status colour never carries meaning alone; always pair with text or an icon.

---

## 2b. Alternate palette: "dune" (candidate)

Set `data-palette="dune"` on `<html>`. Same token names, same components — only the
values move. Compare the two live at `/styleguide`.

Brand source: `#FEF0B6` light yellow · `#BBD3E0` light azure · `#472F26` dark gray brown.

**This palette inverts how the accent works.** Both brand accents are pale washes —
`#FEF0B6` is 1.14:1 on white and `#BBD3E0` is 1.55:1 — so *neither can ever be ink*.
They are surfaces you put brown text **on**. The yellow behind a quote is a highlighter
at 10.78:1, which is the exact gesture this product is about. The readable accent is the
azure deepened to `#3d6f8e` (5.44:1).

| Role | Value |
|---|---|
| Canvas | `#ffffff` |
| Sidebar / Surface | `#fefaea` |
| Surface elevated | `#fdf6dd` |
| Surface hover | `#fbf1cf` |
| Text primary / Ink | `#472f26` |
| Text secondary | `#6f4e41` |
| Text muted | `#8a6555` |
| Border subtle / default / strong | `#f5ead2` / `#e8dcc2` / `#d3bfa2` |
| Accent (shape) | `#bbd3e0` |
| Accent ink (text) | `#3d6f8e` |
| Cream | `#fef0b6` |
| Highlight | `#fef0b6` |
| Success / Warning / Error / Info | `#3f6b2c` / `#8a5a0f` / `#a33a29` / `#3d6f8e` |

Worst measured text/background pair in this palette: **4.51:1** — clears AA everywhere,
including muted on the yellow highlight.

### `--color-highlight`

Both palettes define `--color-highlight` and `--color-on-highlight`, used by the
`.highlight` inline class to mark a passage inside the user's own words. In rose it is a
faint pink tint; in dune it is the yellow doing its actual job. `box-decoration-break:
clone` keeps it wrapping like a real highlighter across line breaks.

---

## 3. Typography

Two families, self-hosted via `next/font/google` in `app/layout.tsx` (no external request,
no layout shift, `display: swap`):

- **Fraunces** → `--font-serif` (axes `SOFT`, `WONK`) — soft, warm, high-character.
- **Figtree** → `--font-sans` — humanist, quiet.

Both fall back to the previous system stacks.

### The split rule

**Serif = the user's voice and the brand.** Quotes, review text, lessons the user wrote,
stat numbers, the wordmark, **and page titles**.
**Sans = the app talking.** Nav, labels, buttons, meta, settings, helper text.

Page titles moved to the serif in this revision: on a white page the warm serif is what
carries the brand, and 28px is large enough to show its character.

### Role classes (use these, not ad-hoc font-size)

| Class | Family | Size | Weight | Notes |
|---|---|---|---|---|
| `.text-brand` | serif | 21 | 600 | wordmark only |
| `.text-page-title` | serif | 28 | 600 | ls `-.01em`, one per page |
| `.text-section-heading` | sans | 13 | 600 | uppercase, ls `.06em`, **accent-ink** |
| `.text-reading` | serif | 18 / 1.65 | — | long-form user text |
| `.text-body` | sans | 15 / 1.55 | — | default |
| `.text-description` | sans | 14 | — | secondary color |
| `.text-meta` | sans | 12 | — | muted color |
| `.text-label` | sans | 11 | 600 | uppercase, ls `.06em` |

Type scale: **11 / 12 / 13 / 14 / 15 / 18 / 21 / 28**. Do not introduce sizes outside it;
add a role class instead.

Standing rules:

- Section headings are the accent's quietest, most frequent appearance — small pink
  uppercase over white. This is what makes the UI read as "fresh" without colour blocks.
- `font-variant-numeric: tabular-nums` on anything that changes in place.
- Reading column capped at 720px ≈ 65–75 characters at 18px serif.
- Prefer wrapping over truncation.
- **Inputs are 16px** — anything smaller makes iOS Safari zoom on focus.

---

## 4. Layout & Spacing

- Shell: CSS grid, `--sidebar-width: 248px` sticky column + `1fr`.
- Content column: `--content-max-width: 720px`, centered.
- Breakpoint: **900px** → sticky topbar (`--topbar-height: 56px`) + left drawer
  `min(300px, 84vw)` over a `rgba(33,55,69,.4)` navy scrim, 180ms slide.
- One breakpoint only.

Spacing scale (4px base): `4 / 8 / 12 / 16 / 24 / 32 / 48 / 64`.
Radius: `8` controls, `12` medium, `18` cards, `--radius-full` pills/avatars.

**Elevation:** separation comes from border and surface step. Two shadow tokens exist and
are deliberately tiny: `--shadow-card` (`0 1px 2px rgba(33,55,69,.05)`, buttons only) and
`--shadow-elevated` (`0 16px 40px rgba(33,55,69,.14)`, mobile drawer only). Shadows are
navy-tinted, never black — black shadow on warm white reads grey and dirty.

---

## 5. Motion

- Standard transition `0.15s ease`; press feedback `0.08s`, `scale(0.98)`; drawer 180ms.
- Range for anything new: 150–300ms. Exit ~60–70% of enter.
- `transform` and `opacity` only.
- Motion expresses cause and effect; decorative animation is out of style.
- `prefers-reduced-motion: reduce` global kill switch — any new animation must survive it.
- Loading over ~300ms uses the skeleton shimmer (a white sweep at 70% over the cream
  surface, not the old dark-mode white-at-3.5%).

---

## 6. Components

Reuse before inventing, in `web/components/`:

`AppShell` · `Sidebar` / `nav` / `NavLink` · `PageHeader` · `Button` · `SegmentedControl` ·
`SearchField` · `EmptyState` · `EntryBrowser` · `QuoteCard` · `LessonCard` ·
`HabitsBrowser` / `HabitDetail` · `ReviewFlow` · `NotificationSetting` ·
`ProfilePictureUpload` · `LogoutButton` · `icons.tsx`.

Button variants: `.btn-primary` (ink fill) · `.btn-secondary` (white + border) ·
`.btn-accent-outline` (pink border, accent-ink label) · `.btn-ghost` ·
`.btn-danger-ghost` · `.btn-block`.

Rules:

- **Icons from `icons.tsx` only.** SVG, consistent stroke. No emoji as an icon.
- **One primary CTA per screen.**
- Destructive actions use `.btn-danger-ghost`, sit apart from primary actions, confirm
  before firing, and offer undo where the data is recoverable.
- Disabled: reduced opacity + `disabled` attribute + no pointer cursor.
- Long card content uses `<details>` disclosure.
- Every list has three designs: loaded, empty (`EmptyState`), error (message + retry).

---

## 7. Accessibility (non-negotiable)

- `:focus-visible` → 2px `accent-ink` outline. **Never remove focus rings.**
- Inputs additionally show a 3px `accent-muted` ring on focus.
- Touch targets: 44px icon buttons, 40px buttons and nav rows, 8px minimum gap.
- Icon-only controls carry `aria-label`; `nav` and `aside` are labelled.
- Visible labels on every field; errors next to the field, stating cause *and* fix,
  announced via `role="alert"` / `aria-live`; focus the first invalid field on submit.
- Headings h1→h6 without skipping.
- Colour is never the only signal.
- Keyboard: tab order matches visual order; drawer and modals trap focus, close on
  Escape, restore focus to the trigger.

---

## 8. Anti-patterns for Anchor specifically

- Tinting the canvas. It is white.
- `#ff5b8e` as text, as a button label, or as a large background field.
- A second accent hue, or pink used decoratively without meaning.
- Gradients, glows, glassmorphism, heavy shadows, black shadows.
- Sans-serif for the user's own words, or serif for chrome.
- Streak/urgency pressure: red counters, guilt copy.
- Emoji as icons.
- Raw hex or off-scale px values in components.
- Inputs under 16px.

---

## 9. Pre-delivery checklist

- [ ] All colours and spacing via tokens; no raw hex, no off-scale px
- [ ] Pink audit: `--color-accent` only on shapes, `--color-accent-ink` on anything read
- [ ] Serif/sans split respects "user's words vs app's voice"
- [ ] Exactly one primary CTA on the screen
- [ ] Focus visible everywhere; tab order matches visual order
- [ ] Touch targets ≥44px (icon) / ≥40px (button, nav row)
- [ ] Loading, empty, and error states all designed
- [ ] Animations ≤300ms, transform/opacity only, usable with reduced-motion on
- [ ] Verified at 375px, the 900px boundary, and 1440px; no horizontal scroll
- [ ] Inputs ≥16px (no iOS zoom)
- [ ] Nothing hidden behind the sticky topbar or a safe area
- [ ] `/styleguide` still renders correctly after token changes
