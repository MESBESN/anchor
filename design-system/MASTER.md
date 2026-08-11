# Anchor — Design System (Master)

Global source of truth. Derived from the real implementation in `web/app/globals.css`
(hand-written CSS custom properties; **no Tailwind, no CSS framework**). If a rule here
disagrees with `globals.css`, `globals.css` wins and this file must be updated.

Page-specific deviations live in `design-system/pages/<route>.md` and override this file.

---

## 1. Product & Voice

Anchor is a private reflection tool: daily review, saved quotes, lessons, habits.
It is used alone, usually at night, on a phone or a laptop. It is not a social product
and has no growth surface.

Design consequences, in priority order:

1. **The user's own words are the content.** Chrome recedes; text does not compete with it.
2. **Restraint over expression.** One accent hue, no gradients, no shadows except the
   mobile drawer, no second brand color, no illustration.
3. **Calm over urgency.** No streak-shaming, no red badges, no notification dots.
   Status colors are desaturated deliberately.
4. **Dark-only.** `color-scheme: dark`, no light palette, no theme toggle. Do not add one
   without a product decision — the whole palette is tuned as a single dark ramp.

Style label: *warm editorial minimalism* — candlelight on leather, not the usual
blue-grey developer dark mode.

---

## 2. Color

### Tokens

| Role | Token | Hex |
|---|---|---|
| Canvas | `--color-canvas` | `#131211` |
| Sidebar | `--color-sidebar` | `#0f0e0d` |
| Surface | `--color-surface` | `#1b1917` |
| Surface elevated | `--color-surface-elevated` | `#242220` |
| Surface hover | `--color-surface-hover` | `#211f1c` |
| Text primary | `--color-text-primary` | `#ece5d8` |
| Text secondary | `--color-text-secondary` | `#b3a99b` |
| Text muted | `--color-text-muted` | `#7d766c` |
| Text inverse | `--color-text-inverse` | `#17140f` |
| Border subtle | `--color-border-subtle` | `#232120` |
| Border default | `--color-border-default` | `#34302c` |
| Border strong | `--color-border-strong` | `#4a443c` |
| Accent | `--color-accent` | `#c99a52` |
| Accent hover | `--color-accent-hover` | `#d9ab63` |
| Accent muted (fill) | `--color-accent-muted` | `rgba(201,154,82,.14)` |
| Accent border | `--color-accent-border` | `rgba(201,154,82,.4)` |
| On accent | `--color-on-accent` | `#17140f` |
| Secondary surface | `--color-secondary` | = surface elevated |
| Secondary hover | `--color-secondary-hover` | `#2b2825` |
| Success | `--color-success` | `#7fa66d` |
| Warning | `--color-warning` | `#cf9a4c` |
| Error | `--color-error` | `#c17358` |
| Info | `--color-info` | `#8a97a8` |
| Focus ring | `--color-focus-ring` | = accent |
| Selection | `--color-selection` | `rgba(201,154,82,.28)` |

**Never write a raw hex in a component.** Every color goes through a token. New color
needs a new token and a reason.

### Accent budget

Amber is the only chromatic voice. It is allowed on: active nav item, the single primary
CTA per screen, stat values, score bars, trajectory indicators, habit times, version tags,
focus ring, selection. Nothing else. A screen with two amber CTAs is a bug.

### Measured contrast (WCAG, computed from tokens)

| Foreground | on canvas | on surface | on elevated | Verdict |
|---|---|---|---|---|
| text-primary | 14.94 | 13.99 | 12.66 | AAA |
| text-secondary | 8.08 | 7.57 | 6.84 | AAA |
| text-muted | **4.17** | **3.91** | **3.53** | ⚠ below 4.5:1 |
| accent | 7.33 | 6.87 | 6.21 | AAA |
| success | 6.75 | 6.33 | 5.72 | AA |
| warning | 7.47 | 6.99 | 6.33 | AAA |
| error | 5.22 | 4.89 | 4.42 | AA (AA-fail on elevated) |
| info | 6.30 | 5.90 | 5.34 | AA |
| on-accent on accent | — | — | — | 7.20 AAA |

**Rules that follow from the table:**

- `--color-text-muted` fails AA for normal text. It is currently used at 11–12px
  (`.text-meta`, `.text-label`), which is the *worst* case. Treat muted as **decorative /
  redundant information only** — never the sole carrier of meaning. If a muted string is
  the only place information appears, promote it to `--color-text-secondary`.
- `--color-error` on `--color-surface-elevated` is 4.42 — under AA. Error text belongs on
  canvas or surface, not on elevated cards; or pair it with an icon plus label.
- Borders are decorative separators (1.2–2.0 contrast), never information. A state
  distinguished only by border change is invalid; change fill or weight too.
- Status color never carries meaning alone (`color-not-only`). Success/error/warning
  always ship with text or an icon.

---

## 3. Typography

Two system stacks, **no webfonts loaded** — zero font CSS, zero FOIT, zero layout shift.
Do not add a Google Font; it would break both the performance profile and the voice.

- `--font-sans`: `-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif`
- `--font-serif`: `ui-serif, Georgia, "Iowan Old Style", "Palatino Linotype", "Times New Roman", serif`

### The split rule

**Serif = the user's own words.** Quotes, review text, lessons the user wrote, stat
numbers, the wordmark.
**Sans = the app talking.** Nav, labels, buttons, meta, settings, helper text.

This is the single most load-bearing typographic decision in the product. Preserve it in
every new component: ask "is this the user's voice or the app's voice?" before picking.

### Role classes (use these, not ad-hoc font-size)

| Class | Family | Size | Weight | Notes |
|---|---|---|---|---|
| `.text-brand` | serif | 20 | — | ls `.01em`, wordmark only |
| `.text-page-title` | sans | 26 | 600 | ls `-.01em`, one per page |
| `.text-section-heading` | sans | 13 | 600 | uppercase, ls `.06em` |
| `.text-reading` | serif | 18 / 1.65 | — | long-form user text |
| `.text-body` | sans | 15 / 1.55 | — | default |
| `.text-description` | sans | 14 | — | secondary color |
| `.text-meta` | sans | 12 | — | muted color |
| `.text-label` | sans | 11 | 600 | uppercase, ls `.06em` |

Base body is 15px/1.5. Type scale is **11 / 12 / 13 / 14 / 15 / 18 / 20 / 26** — do not
introduce sizes outside it; add a role class instead.

Other standing rules:

- `font-variant-numeric: tabular-nums` on anything that changes in place: habit times,
  timers, stat values, countdowns.
- Reading column capped at `--content-max-width: 720px` ≈ 65–75 characters at 18px serif.
  Never let `.text-reading` run edge-to-edge on desktop.
- Prefer wrapping over truncation. If truncating, ellipsis + full text available on
  expand.
- Mobile inputs must be ≥16px font-size or iOS auto-zooms on focus. Check any new field.

---

## 4. Layout & Spacing

- Shell: CSS grid, `--sidebar-width: 248px` sticky column + `1fr`.
- Content column: `--content-max-width: 720px`, centered.
- Breakpoint: **900px**. Below it the sidebar is replaced by a sticky topbar
  (`--topbar-height: 56px`) plus a left drawer `min(300px, 84vw)` over a
  `rgba(0,0,0,.55)` scrim, sliding in over 180ms.
- One breakpoint only. Do not add a tablet tier without a real layout that needs it.

Spacing scale (4px base): `4 / 8 / 12 / 16 / 24 / 32 / 48 / 64` via `--space-1..16`.
No arbitrary margins — every gap resolves to a token.

Radius: `--radius-sm: 8px` for controls, `--radius-md: 12px`, `--radius-lg: 18px` for
cards, `--radius-full` for pills and avatars. Controls never get card radius.

**Elevation policy:** separation comes from **border and surface step**, not shadow.
`--shadow-elevated` exists and is used on the mobile drawer only. Adding a shadow to a
card is a deviation and needs a stated reason.

Fixed elements (mobile topbar, any bottom CTA) must reserve padding so scroll content is
never hidden behind them, and must respect safe areas on notched devices.

---

## 5. Motion

- Standard transition: `0.15s ease`. Press feedback: `0.08s`, `scale(0.98)`.
- Drawer: 180ms slide.
- Range for anything new: 150–300ms. Exit ~60–70% of enter duration.
- `transform` and `opacity` only. Never animate `width`, `height`, `top`, `left` —
  they cause reflow and CLS.
- Motion must express cause and effect (where a thing came from, what it became).
  Decorative animation is out of style for this product.
- `prefers-reduced-motion: reduce` has a global kill switch in `globals.css`.
  Any new animation must survive it — verify the UI is still usable and legible with
  motion off.
- Loading over ~300ms uses the existing skeleton shimmer, not a spinner.

---

## 6. Components

Existing vocabulary — **reuse before inventing**, in `web/components/`:

`AppShell` · `Sidebar` / `nav` / `NavLink` · `PageHeader` · `Button`
(`.btn-primary` / `.btn-secondary` / `.btn-ghost` / `.btn-danger-ghost` / `.btn-block`) ·
`SegmentedControl` (`aria-pressed`) · `SearchField` · `EmptyState` · `EntryBrowser` ·
`QuoteCard` · `LessonCard` · `HabitsBrowser` / `HabitDetail` · `ReviewFlow` ·
`NotificationSetting` · `ProfilePictureUpload` · `LogoutButton` · `icons.tsx`.

Rules:

- **Icons come from `icons.tsx` only.** SVG, consistent stroke. No emoji as an icon,
  ever. No second icon set.
- **One primary CTA per screen.** Everything else is secondary or ghost.
- Destructive actions use `.btn-danger-ghost`, sit visually apart from primary actions,
  and confirm before firing. Offer undo where the data is recoverable.
- Disabled controls: reduced opacity + `disabled` attribute + no pointer cursor. Never a
  button that looks live and does nothing.
- Cards use `<details>` disclosure where content is long — progressive disclosure over
  a wall of text.
- Every list state has three designs: loaded, empty (`EmptyState`: icon + ~32ch body +
  one action), and error (message + retry). A blank region is not an empty state.

---

## 7. Accessibility (non-negotiable)

- `:focus-visible` → 2px amber outline. **Never remove focus rings.**
- Touch targets: 44px minimum for icon buttons, 40px minimum for buttons and nav rows.
  8px minimum gap between adjacent targets.
- Icon-only controls carry `aria-label`. `nav` and `aside` are labelled.
- Form fields have visible labels — placeholder is not a label. Errors render next to
  the field, state cause *and* fix, and are announced (`role="alert"` / `aria-live`).
  After a failed submit, focus the first invalid field.
- Headings run h1→h6 without skipping.
- Color is never the only signal.
- Keyboard: tab order matches visual order; drawer and any modal trap focus, close on
  Escape, and restore focus to the trigger.

---

## 8. Anti-patterns for Anchor specifically

- Adding a light theme or theme toggle.
- A second accent hue, or amber used for decoration.
- Gradients, glows, glassmorphism, shadows on cards.
- Webfonts.
- Sans-serif for the user's own words, or serif for chrome.
- Streak/urgency pressure: red counters, "don't break the chain" badges, guilt copy.
- Emoji as icons.
- Raw hex or ad-hoc px values in components.
- Toasts that steal focus; modals used as primary navigation.

---

## 9. Pre-delivery checklist

- [ ] All colors and spacing via tokens; no raw hex, no off-scale px
- [ ] Serif/sans split respects "user's words vs app's voice"
- [ ] Exactly one primary CTA on the screen
- [ ] Focus visible on every interactive element; tab order matches visual order
- [ ] Touch targets ≥44px (icon) / ≥40px (button, nav row)
- [ ] Muted text carries no unique meaning (fails AA)
- [ ] Loading, empty, and error states all designed
- [ ] Animations ≤300ms, transform/opacity only, usable with reduced-motion on
- [ ] Verified at 375px, 900px boundary, and 1440px; no horizontal scroll
- [ ] Mobile inputs ≥16px font-size (no iOS zoom)
- [ ] Nothing hidden behind the sticky topbar or a safe area
