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
2. **White paper, brown ink, and two pale washes.** The background is white and stays
   white. Warmth comes from the yellow-tinted surfaces and the serif — never from tinting
   the canvas.
3. **The accents are surfaces, not marks.** Yellow highlights a passage; azure points at
   a state. Neither is ever ink (see §2).
4. **Calm over urgency.** No streak-shaming, no red badges. Status colors are muted.
5. **Two themes, one palette.** Light is the default and the design's home register.
   Dark is a genuine second ramp (§2c), not an inversion — same brand colours, same
   rules about what may carry text. Settings → Appearance offers System / Light / Dark,
   defaulting to System.

Style label: *warm editorial* — a printed page, brown ink, a highlighter over what matters.

---

## 2. Color

Brand source: `#FEF0B6` light yellow · `#BBD3E0` light azure · `#472F26` dark gray brown.

### Tokens

| Role | Token | Hex |
|---|---|---|
| Canvas | `--color-canvas` | `#ffffff` |
| Sidebar | `--color-sidebar` | `#fefaea` |
| Surface | `--color-surface` | `#fefaea` |
| Surface elevated | `--color-surface-elevated` | `#fdf6dd` |
| Surface hover | `--color-surface-hover` | `#fbf1cf` |
| Text primary | `--color-text-primary` | `#472f26` |
| Text secondary | `--color-text-secondary` | `#6f4e41` |
| Text muted | `--color-text-muted` | `#8a6555` |
| Text inverse | `--color-text-inverse` | `#ffffff` |
| Border subtle | `--color-border-subtle` | `#f5ead2` |
| Border default | `--color-border-default` | `#e8dcc2` |
| Border strong | `--color-border-strong` | `#d3bfa2` |
| Ink | `--color-ink` | `#472f26` |
| Ink hover | `--color-ink-hover` | `#5c3f34` |
| Accent (shapes) | `--color-accent` | `#bbd3e0` |
| Accent hover | `--color-accent-hover` | `#a3c3d5` |
| Accent ink (text) | `--color-accent-ink` | `#3d6f8e` |
| Accent muted (fill) | `--color-accent-muted` | `rgba(187,211,224,.35)` |
| Accent border | `--color-accent-border` | `rgba(61,111,142,.4)` |
| On accent | `--color-on-accent` | `#472f26` |
| Cream (yellow) | `--color-cream` | `#fef0b6` |
| Cream tint | `--color-cream-tint` | `#fdf6dd` |
| Highlight | `--color-highlight` | `#fef0b6` |
| On highlight | `--color-on-highlight` | `#472f26` |
| Success | `--color-success` | `#3f6b2c` |
| Warning | `--color-warning` | `#8a5a0f` |
| Error | `--color-error` | `#a33a29` |
| Info | `--color-info` | `#3d6f8e` |
| Focus ring | `--color-focus-ring` | = accent ink |
| Selection | `--color-selection` | `rgba(254,240,182,.85)` |

**Never write a raw hex in a component.** Every color goes through a token.

### The rule that matters most: pale accents are surfaces, not ink

Both brand accents are washes. `#FEF0B6` measures **1.14:1** on white and `#BBD3E0`
measures **1.55:1** — below every WCAG threshold, including the 3:1 floor for graphical
objects. So:

- **`--color-accent` `#bbd3e0` is a shape colour.** Nav rails, tag dots, checkbox fills,
  input focus borders. Never text. Never a button label. Never the only thing
  distinguishing a state. Note it is *not* used for score bars or progress pips —
  their length and count are information, so those take `--color-accent-ink` (§10).
- **`--color-accent-ink` `#3d6f8e` is the readable accent** (5.44:1) — the same azure
  hue deepened. Every accent glyph, link, icon, section heading, and stat number uses it.
- **`--color-highlight` `#fef0b6` is the yellow doing its actual job**: a wash behind the
  user's own words, with brown on it at **10.78:1** — the most legible pair in the whole
  system. This is the signature gesture of the product, not decoration.

Corollaries:
- **Primary buttons are ink** (`#472f26` fill, white label, 12.33:1). The accent appears
  on a button only as `.btn-accent-outline` — azure border, `accent-ink` label.
- An accent fill that carries a glyph gives the glyph `--color-ink`, not white
  (see `.habit-check-done`).

### Measured contrast

| Foreground | on white | on surface | on elevated | on hover | on highlight |
|---|---|---|---|---|---|
| text-primary `#472f26` | 12.33 | 11.79 | 11.40 | 10.92 | 10.78 |
| text-secondary `#6f4e41` | 7.39 | 7.06 | 6.83 | 6.54 | 6.46 |
| text-muted `#8a6555` | 5.16 | 4.93 | 4.76 | 4.56 | 4.51 |
| accent-ink `#3d6f8e` | 5.44 | 5.20 | 5.02 | 4.81 | 4.75 |
| success `#3f6b2c` | 6.27 | 5.99 | 5.79 | 5.55 | 5.48 |
| warning `#8a5a0f` | 5.92 | 5.66 | 5.47 | 5.24 | 5.17 |
| error `#a33a29` | 6.57 | 6.28 | 6.07 | 5.82 | 5.75 |
| info `#3d6f8e` | 5.44 | 5.20 | 5.02 | 4.81 | 4.75 |

Worst pair in the system: **4.51:1**. Every text token clears AA on every surface,
including muted on the yellow highlight. White on the ink button: 12.33.

Borders sit at low contrast: decorative separation only, never information. A state
distinguished only by a border change is invalid — change fill or weight too.
Status colour never carries meaning alone; always pair with text or an icon.

### `.highlight`

Inline class marking a passage inside the user's own words. Uses
`box-decoration-break: clone` so it wraps across line breaks like a real highlighter
instead of painting one long box.

---

## 2c. Dark theme

Lives in one block, `:root[data-theme="dark"]`. Same token names — components need no
dark-specific CSS, and a component that reads correctly in light reads correctly in dark
by construction.

| Role | Light | Dark |
|---|---|---|
| Canvas | `#ffffff` | `#16100d` |
| Sidebar | `#fefaea` | `#120d0a` |
| Surface | `#fefaea` | `#1e1713` |
| Surface elevated | `#fdf6dd` | `#291f19` |
| Surface hover | `#fbf1cf` | `#33271f` |
| Text primary | `#472f26` | `#f2e7d8` |
| Text secondary | `#6f4e41` | `#cbb9a6` |
| Text muted | `#8a6555` | `#a4907e` |
| Text inverse | `#ffffff` | `#2a1d15` |
| Border subtle / default / strong | `#f5ead2` / `#e8dcc2` / `#d3bfa2` | `#241c17` / `#362a22` / `#4d3d32` |
| Ink (strong fill) | `#472f26` | `#fef0b6` |
| Accent (shape) | `#bbd3e0` | `#bbd3e0` |
| Accent ink (text) | `#3d6f8e` | `#9cc3da` |
| On accent | `#472f26` | `#472f26` |
| Highlight | `#fef0b6` | `#e9d79a` |
| Success / Warning / Error / Info | `#3f6b2c` / `#8a5a0f` / `#a33a29` / `#3d6f8e` | `#8fbf72` / `#e2b268` / `#e08a72` / `#9cc3da` |

Three decisions worth keeping:

1. **Not an inversion.** The canvas is a dark *brown*, not neutral black, because the
   palette is warm at both ends. A neutral dark would make the yellow read as a
   warning colour rather than a highlighter.
2. **The accent does not move.** `#bbd3e0` stays pale in dark, so every rule about it
   still holds — it is a shape, and glyphs on it stay dark (`#472f26` on it is 7.93:1
   in both themes). Only `--color-accent-ink` lightens, because only it carries text.
3. **Ink flips to the yellow.** On a dark canvas the brown disappears, and yellow is the
   only brand value bright enough to carry a primary button without inventing a hue.
   The highlight dims to `#e9d79a`: pure `#fef0b6` measures 16.5:1 against the dark
   canvas and glares.

Worst text pair in dark: **4.73:1** (muted on hover surface). Clears AA everywhere.

### Theme selection

`lib/theme.ts` owns it. The preference is `system | light | dark`, stored in
`localStorage` under `anchor-theme`, defaulting to `system`.

The **resolved** theme is always written to `data-theme` on `<html>` — including when
the preference is "system". That is why there is no `prefers-color-scheme` media query
duplicating the dark block: one source of values, no drift.

`THEME_INIT_SCRIPT` runs inline in `<head>` before first paint. Without it the page
renders light and repaints dark, which is worse than having no dark mode. It is
deliberately dependency-free and duplicates a few lines of logic rather than waiting for
hydration. When the preference is "system", `ThemeSetting` also listens for OS changes
so the app follows the device live, not only at load.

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

- Section headings are the accent's quietest, most frequent appearance — small deep-azure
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
  `min(300px, 84vw)` over a `rgba(71,47,38,.45)` brown scrim, 180ms slide.
- One breakpoint only.

Spacing scale (4px base): `4 / 8 / 12 / 16 / 24 / 32 / 48 / 64`.
Radius: `8` controls, `12` medium, **`6` cards**, `--radius-full` pills/avatars.

Note the inversion: cards are *sharper* than the controls inside them. 18px cards read
soft and app-like; 6px reads as a printed card, which is the register the serif and the
paper-white canvas already set. Controls stay rounder so the hierarchy still reads.

**Elevation:** separation comes from border and surface step. Two shadow tokens exist and
are deliberately tiny: `--shadow-card` (`0 1px 2px rgba(33,55,69,.05)`, buttons only) and
`--shadow-elevated` (`0 16px 40px rgba(33,55,69,.14)`, mobile drawer only). Shadows are
brown-tinted, never black — black shadow on warm white reads grey and dirty.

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
`.btn-accent-outline` (azure border, accent-ink label) · `.btn-ghost` ·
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

- Tinting the canvas. It is white in light and dark brown in dark; warmth comes from
  the surfaces above it.
- Hardcoding a colour that only works in one theme, or adding `prefers-color-scheme`
  rules to a component. Components read tokens; the theme block moves the values.
- `#bbd3e0` or `#fef0b6` as text or as a button label. They are washes, not ink.
- The yellow anywhere except behind the user's own words, or as a surface tint.
- A fourth hue, or the accents used decoratively without meaning.
- Gradients, glows, glassmorphism, heavy shadows, black shadows.
- Sans-serif for the user's own words, or serif for chrome.
- Streak/urgency pressure: red counters, guilt copy.
- Emoji as icons.
- Raw hex or off-scale px values in components.
- Inputs under 16px.

---

## 9. Pre-delivery checklist

- [ ] All colours and spacing via tokens; no raw hex, no off-scale px
- [ ] Accent audit: `--color-accent` only on shapes, `--color-accent-ink` on anything read
- [ ] Serif/sans split respects "user's words vs app's voice"
- [ ] Exactly one primary CTA on the screen
- [ ] Focus visible everywhere; tab order matches visual order
- [ ] Touch targets ≥44px (icon) / ≥40px (button, nav row)
- [ ] Loading, empty, and error states all designed
- [ ] Animations ≤300ms, transform/opacity only, usable with reduced-motion on
- [ ] Verified at 375px, the 900px boundary, and 1440px; no horizontal scroll
- [ ] Inputs ≥16px (no iOS zoom)
- [ ] Nothing hidden behind the sticky topbar or a safe area
- [ ] Checked in **both themes** — `/styleguide` has the switcher at the top
- [ ] No flash of the wrong theme on reload with a stored preference
- [ ] `/styleguide` still renders correctly after token changes

---

## 10. The Android app

`app/src/main/java/com/mesbesn/anchor/ui/theme/Theme.kt` is the phone's copy of §2 and
§2c. Compose has no CSS custom properties, so the same idea is expressed as an
`AnchorColors` data class provided through a `CompositionLocal`. Screens read
`AnchorTheme.colors.*`, never a literal.

Every value matches the web exactly. When one moves, both move.

### Mapping

| Web token | Compose |
|---|---|
| `--color-canvas` | `AnchorTheme.colors.canvas`, also `colorScheme.background` |
| `--color-surface-elevated` | `colors.surfaceElevated`, also `colorScheme.surfaceVariant` |
| `--color-ink` | `colors.ink`, also `colorScheme.primary` |
| `--color-text-inverse` | `colors.textInverse`, also `colorScheme.onPrimary` |
| `--color-accent` | `colors.accent`, also `colorScheme.secondary` |
| `--color-accent-ink` | `colors.accentInk` — no Material equivalent, use directly |
| `--color-on-accent` | `colors.onAccent`, also `colorScheme.onSecondary` |
| `--color-highlight` | `colors.highlight` |

`accentInk` has no Material slot, which is exactly why it is easy to get wrong: reach for
`colorScheme.primary` for accent-coloured text and you get the ink fill instead.

### Theme selection on the phone

`AppearanceSettings` (DataStore, store `anchor_appearance`) holds `SYSTEM | LIGHT | DARK`,
written as the enum *name* — ordinals would silently reinterpret saved choices if the enum
ever gained a value. `MainActivity` collects it and passes it to `AnchorTheme`.
Profile → Appearance is the control.

`res/values/themes.xml` and `res/values-night/themes.xml` set the pre-Compose window
background. Those resolve from the *system* setting, before any app code runs, so someone
who forces Light on a dark phone sees one frame of dark brown at cold start. The
alternative is a white flash for every dark-mode user.

### Bars and pips carry information

A score bar's length and the count of filled pips are content, not decoration, so they
use `accentInk` rather than the pale `accent`. The pale wash measured 1.14:1 against its
track on the web and 1.49:1 against the surface on the phone — present, and unreadable.
This is the one place the accent rule bends: normally the pale colour does the shapes.

### Known gap

The phone uses the platform serif and sans, not Fraunces and Figtree. The serif/sans
split — the user's words versus the app's voice — is preserved; the specific faces are
not. Closing that means bundling the font files in `res/font`.
