# Anchor rework — the plan every session builds against

Branch: **`claude/anchor-rework`**. Every session commits here. **Nothing merges to
`main`** until the owner says so: a push to `main` builds and uploads a Play release.

This repository is **public**. No personal data (names, diary text, relationship
notes, private plans) is ever committed. Private plans live in
`content/roadmaps/private/` (git-ignored) or go straight into the app's data.

## Rules for every session

1. Work only on `claude/anchor-rework`. Before every push:
   `git pull --rebase origin claude/anchor-rework`, resolve conflicts keeping
   **both** sides' work, re-run the checks below, then push. Retry on rejection.
2. Stay inside your own area (table below). Shared files (`AnchorApp.kt`,
   `AnchorDatabase.kt`, `SyncManager.kt`, `web/lib/db.ts`, `web/lib/schema.sql`,
   `web/components/nav.tsx`, `globals.css`) get small, local edits only — add your
   block, never reformat or reorder someone else's.
3. **Room migrations have fixed numbers** (the app is at version 23 on `main`):

   | Version | Owner | What |
   |---|---|---|
   | 24 | Lessons photos | photo columns on `entries` |
   | 25 | Routines & streaks | routine tables |
   | 26 | Goals merge | theme fields on roadmaps, theme ↔ book/video links |
   | 27 | Calendar & Accounts | colour on `money_accounts` |

   Add your `MIGRATION_x_y`, register it in `addMigrations`, set
   `version = max(current, yours)`. If a lower number has not landed yet, leave
   the gap — the integrator re-checks the whole chain and regenerates
   `app/schemas` at the end. Never renumber someone else's migration.
4. **Postgres is additive only**: `CREATE TABLE IF NOT EXISTS`,
   `ALTER TABLE … ADD COLUMN IF NOT EXISTS`, also applied from a cached
   `ensure…()` function in code (see `ensureHabitGoalColumns` in `web/lib/db.ts`)
   so the live site never depends on `init-db`. **Never DROP or DELETE** in app
   code: the branch's preview shares the live database.
5. Synced tables follow the existing pattern: `syncId`/`client_id`, `seq` bumped on
   every server write, tombstones (`deleted_at`) instead of deletes, phone pushes
   dirty rows and pulls by cursor.
6. Checks before each push (run what your change touches):
   - Android: `./gradlew :app:testDebugUnitTest :app:assembleDebug`
   - Web: `cd web && npx tsc --noEmit && DATABASE_URL=postgres://u:p@localhost/db npx next build`
     plus the matching `npm run check-*` script.
7. Design: the website is blue (accent / accent-ink), the phone is gold
   (GoldFace / GoldLip). Animations are soft, short, and respect reduced motion.
   One clean row per item; details on tap.
8. Finish with a short note appended to `REWORK_STATUS.md` under your heading:
   done, not done, what the owner must do by hand.

## Decisions (the owner's, final)

### Lessons & Review — photos
- Every quote/lesson gets a photo the owner chooses (a Pinterest save or their own
  photography), attached from the gallery / file picker. Pinterest cannot be
  fetched directly.
- Adding an entry asks for a photo. An old entry without a photo asks for one each
  time it comes up in Review (spaced repetition) until it has one.
- Detail and review views: the quote sits on a **blurred copy of its photo**; text
  and card colours are taken from the photo (dominant/vibrant palette).
- Notifications show the photo (BigPicture on Android, `image` on web push).
- Storage: private Vercel Blob (same approach as `web/lib/wardrobeBlob.ts`),
  resized on upload (long edge ~1600 px, WebP/JPEG ~80%), a small thumbnail, the
  palette stored with the entry, phone-side disk cache. Fast and light.

### Habits — routines and streaks
- New **Routines** section on the Habits page (phone + web).
- A routine has a name, a time (Morning / Night / any), and ordered items: simple
  check steps, existing habits, or other routines (nesting allowed, no cycles).
- Each step is a check with **its own small streak** shown beside it. Ticking a
  habit inside a routine also ticks that habit. The routine is done when every
  item is done; it has its own streak. One reminder at its time showing steps left.
- **Streak flame**: an original animated flame (Duolingo-spirited, not a copy),
  grows with the streak; every tick gives instant feedback — flare, count-up,
  haptic; bigger moments at 7 / 30 / 100. Soft tick animation on steps.

### Goals — one tab
- Books, Ideas, Work, Ladders and Goals become **one Goals tab**.
- The roadmap (`/goals`, levels, mind map) is the backbone. Each roadmap is a
  **theme** — e.g. University (runs for years, planned in 2-month blocks),
  Communication. **At most 3 active themes.**
- A theme holds its roadmap, **books** and **videos**. The existing test machinery
  (book exams, idea tests) attaches to any book / video / step — only where wanted.
- A theme can be **retired**: a calm, beautiful animation; stays readable
  (everything done in it is still visible).
- Ladders are removed. Work, Ideas and Books pages are removed as separate pages.
- Website nav shrinks to about 7: Review, Lessons, Habits, Goals, Calendar,
  People, Money, Wardrobe (+ Profile/Settings). The phone's pager swaps Books for
  Goals and trims its menu to match.
- Old Books, Ideas, Goals, Ladders and Work data is wiped **at merge time**
  (see Wipe), no backup wanted.

### Calendar
- Stays as it is. A **morning summary** notification of the day's plan (no
  hourly reminders). Claude can add/change plans through the MCP.

### People, Profile, Settings
- Unchanged.

### Money
- Unchanged, except **Accounts**: an Accounts button opens a swipeable pager, one
  page per account, a **plain colour card** at the top (colour chosen in the
  app; no real card details), then balance, debt and account type. Builds on the
  existing account screen (`AccountScreen.kt`, `web/components/money/AccountView.tsx`).
- **All Money data** is wiped at merge time.

### Wardrobe
- Kept, and coming to the phone later. First a **research session**: a Blender
  twin with the owner's proportions, built on Google Colab (free GPU), clothes
  added by barcode + photo, try-on with a short animation. Prove it on one body
  and one pair of jeans before building.

### Claude MCP
- Remote MCP inside the Next.js app: `web/app/api/mcp/[transport]/route.ts`
  (`mcp-handler` + `@modelcontextprotocol/sdk` + `zod`, stateless HTTP).
- Auth is deliberately simple: a **personal key** (issued/revoked in Settings,
  hashed in the DB) sent as a Bearer header for Claude Code, and the same key in a
  **secret URL** for the Claude app's custom connector. No OAuth.
- Tools reuse `web/lib/db.ts` helpers so the phone syncs what Claude changes.
  Reads + safe writes (log habit/amount, add lesson, add expense/income, plan
  calendar slots by weekday, add work/person notes, goals/themes, routines).
  No deletes, no account, no Wardrobe in v1.

## Wipe (runs once, at merge, by the owner)
Extend `web/scripts/reset-tabs.mjs` so one run empties: all Money (already),
Goals/roadmaps (all plans), Books (books, chapters, questions, exams, progress),
Ideas (all), Work (projects, goals, notes), Ladders. Synced rows are tombstoned so
the phone drops them too. Dry run by default, `--confirm` to delete. The owner
runs it right before merging — never earlier.

## Theme plan files
Private theme plans use the existing roadmap JSON (see README, "roadmaps") plus
the theme additions the Goals session defines (books, videos, chapter tests).
They live in `content/roadmaps/private/` and are loaded with
`npm run seed-roadmap` or through the MCP.

## Sessions

| # | Session | Area |
|---|---|---|
| 1 | Data, wipe & sync | the wipe script, sync checks for every new table, migration chain |
| 2 | Lessons photos | entries + review + notifications + storage |
| 3 | Routines & streaks | habits page |
| 4 | Goals merge | goals/books/ideas/work/ladders, nav on web and phone |
| 5 | Claude MCP | `web/app/api/mcp`, Settings key |
| 6 | Calendar & Accounts | morning summary, account pager and colours |
| 7 | Wardrobe research | `wardrobe/research/` docs + Colab notebook only |
| 8 | Product roadmap | `docs/ROADMAP-2027.md` only |
| 9 | Communication plan | private plan file, never committed |
| 9b | Test builder | chapter tests for the plan's four books, private |

Local testing on the Android emulator and the owner's phone comes last.
