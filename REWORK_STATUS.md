# Rework status

Each session appends its notes under its own heading.

## Owner checklist (when you are back)

- [ ] Run the wipe right before merging (never earlier). Preview: `cd web && npm run reset-tabs -- --user <your email> --all`, then for real: `cd web && npm run reset-tabs -- --user <your email> --all --confirm`. Then open the app on your phone and let it sync.
- [ ] Local test on the Android emulator and on your phone (notifications)
- [ ] Lesson photos: in Vercel → Storage create a **private** Blob store and set
  `ENTRY_PHOTO_BLOB_READ_WRITE_TOKEN` to its read-write token (Production and
  Preview). If unset, the wardrobe's `WARDROBE_BLOB_READ_WRITE_TOKEN` is used; with
  neither, photo upload answers 503 and lessons stay photo-less.
- [ ] Claude access: on the website open **Settings → Claude → Create key** and copy
  the two lines it shows (the key is shown once).
- [ ] Claude app (phone/desktop, works with voice): Settings → Connectors → **Add
  custom connector**, name "Anchor", paste the connector URL
  (`https://<site>/api/mcp/k/<key>/mcp`). Enable it in a chat's tools menu.
- [ ] Claude Code: run the `claude mcp add --transport http anchor … --header
  "Authorization: Bearer <key>"` command from Settings, then `/mcp` to check it.
- [ ] Smoke test once deployed: ask Claude "what habits are left today?", "plan gym
  Tuesday 18:00", "I spent 120 lira on food". Revoke the key in Settings if it leaks.
- [ ] Routine reminders on the web: in GitHub → Settings → Secrets → Actions add
  `SITE_URL` (the site's address) and `CRON_SECRET` (same value as in Vercel). The
  15-minute workflow only runs once the branch is on `main`.
- [ ] Your private theme plan: the JSON and a readable copy were sent to you as files
  (not in the repo). Save the JSON in `content/roadmaps/private/`, then after the wipe
  run `cd web && npm run seed-roadmap -- --user <your email> --file <file>.json` (a bare name is looked up in that folder).
  The video links are unchecked (a few are searches) and the chapter tests were
  written from the books' outlines: skim them once.
- [ ] Note on the Claude app connector: its URL holds the key, so it shows in Vercel
  request logs. Claude Code uses the header key instead. Revoke and re-create if
  the URL is ever shared.
- [ ] Run the Wardrobe Colab notebook: open `wardrobe/research/colab/twin_and_jeans.ipynb`
  in Colab (GitHub tab, branch `claude/anchor-rework`, T4 GPU), fill the 🟡 cells
  (measurements, jeans fit/colour, optional photos), Run all, about 10 min. Keep the zip
  private; send back `metrics.json` + `turntable.mp4` if you want the body tuned.

## 8. Product roadmap

- Done: `docs/ROADMAP-2027.md` — state after the rework per area (with gaps),
  principles, Now/Next/Later with why/size/dependency, risks, and self-use metrics
  (no analytics SDKs). Documentation only; no app code changed.
- Not done: the metrics that need new fields (`source` on writes, a notification
  log) are listed as part of MCP phase 2 and notifications quality, not built.
- Owner: reorder the Now/Next/Later tables to taste; the Play Store steps in
  `RELEASING.md` are still the blocker for the Play presence item.

## 1 · Data, wipe & sync

**Done**
- `web/scripts/reset-tabs.mjs`: one run with `--all` empties, for one account,
  Money (as before), Goals (every roadmap/theme, levels, steps, progress, timer
  sessions, and the theme tables `theme_items/questions/tests/test_answers/
  test_attempts`), Books (everything), Ideas (everything), Work (projects, work
  goals, notes) and Ladders (`goals`, `goal_steps`, `goal_criteria`,
  `goal_starred`, `goal_sources`). Tabs can also be named singly
  (`--money --goals --books --ideas --work --ladders`). No tab named → refuses.
  Dry run by default, `--confirm` acts in one transaction, the local JSON
  backup (`web/backups/`, git-ignored) is kept. `--plan` is gone (Goals now
  means every plan).
- The statements live in `web/scripts/reset-tabs-plan.mjs`. Tables a phone
  pulls by cursor (Money, roadmaps, Work) and the theme tables are tombstoned
  (emptied, `deleted_at`, fresh `seq`); Books/Ideas/Ladders (fetched whole by
  the phone) and the answer/attempt logs are deleted. Jar photos are deleted
  from Blob; Books/Ideas/themes have no blobs.
- `npm run check-reset-tabs`: checks flags and the plan on fixture rows; with
  `RESET_TABS_TEST_PSQL="… -d reset_tabs_test"` it applies `schema.sql` to a
  throwaway local Postgres, seeds two accounts in every wiped table, runs the
  real statements and asserts: account 1 emptied/tombstoned with seq bumped,
  account 2 and `entries` untouched, Jar weeks zeroed, second run harmless.
  Passed locally on Postgres 16. Never run against a real database.

**Fixed on the way**
- `schema.sql` did not apply to a fresh database (`ALTER TABLE push_subscriptions`
  and `pending_review` ran before their `CREATE`); now `ALTER TABLE IF EXISTS`.
- Sync: a phone still timing a step removed on the server could resurrect the
  timer session (`upsertRoadmapTimerSession` now ignores removed steps and
  keeps tombstones).
- Phone: `IdeaRepository.refresh` never pruned when the server had **zero**
  ideas, so after the wipe the phone would have kept (and notified about) the
  old ideas. Now it clears them.

## 5. Claude MCP

- Done: remote MCP server in the Next.js app, stateless Streamable HTTP.
  `web/app/api/mcp/[transport]/route.ts` (Bearer) and
  `web/app/api/mcp/k/[key]/[transport]/route.ts` (key in the URL for the Claude
  app's connector), shared `web/lib/mcp/handler.ts`. Endpoint `<origin>/api/mcp/mcp`.
- Packages: the current `mcp-handler` (2.6) requires the MCP SDK **v2** split
  package `@modelcontextprotocol/server` (not `@modelcontextprotocol/sdk` 1.x) and
  `zod` 4, so those are what is installed. Decision: stay on the current major.
- Auth: personal key `anc_mcp_…` (32 random bytes, base64url). Only its SHA-256 is
  stored, in a new `mcp_keys` table (`ensureMcpKeyTable()` in `web/lib/mcpKeysDb.ts`,
  also in `schema.sql`; additive, revoke = `revoked_at`, never deleted). Settings →
  Claude access creates (shown once with the ready `claude mcp add` command and the
  connector URL) and revokes keys; `/api/claude-keys` accepts the browser session
  only. A missing or malformed key is a plain 401 without an OAuth challenge, and
  never reaches the database.
- Tools (18): lessons (`search_lessons`, `random_quote`, `add_lesson`), habits
  (`list_habits` with today's status and goal progress, `log_habit` with optional
  amount), money (`add_money`, `money_summary` week/month against the budget),
  calendar (`get_calendar` day/week, `plan_calendar` several slots by weekday or
  date, `mark_calendar_done`), `add_work_note` (today only, appends),
  `add_person_note` (reminder line by default), goals (`list_goals`,
  `mark_step_done` via `applyNodeAction`, so the work-note line is written too),
  themes (`list_themes`, `mark_theme_item_done`), routines (`list_routines` with
  steps left and streaks, `tick_routine_step`; a habit inside a routine is ticked
  as that habit). All writes use the existing `lib/db.ts` / `themesDb.ts` /
  `routineActions.ts` helpers, so seq is bumped and the phone syncs. No
  delete, account or Wardrobe tools. Arguments are never logged (a failing tool
  logs only its name). Dates default to Europe/Istanbul; `localDate`/`timeZone`
  on every dated tool. Names match loosely (case/accents ignored); an ambiguous
  name is asked back, never guessed.
- Decisions: calendar times outside 09:00–23:00 (or no time) go on the day line,
  prefixed with the time; `plan_calendar` adds beside an existing plan unless
  `replace: true`. Lessons added by Claude have `origin = 'claude'`.
- Tests: `npm run check-mcp` (schemas, date words, matching, key auth, and an
  in-process initialize → tools/list → refused call → 401 against the real
  handler). `tsc` and `next build` pass. Not tested against a real database here
  (none available); Inspector/curl steps are in `web/README.md` → "Claude (MCP)".
- Also restored the accounts pager reduced-motion block lost in a `globals.css` merge (it broke `next build`).
- `log_habit` (and a habit ticked through a routine) also runs
  `recomputeRoutineChecks`, as the website's habit tick now does.
- Not done: no tools to create/edit routines, themes or roadmaps (only reads and
  ticks), by design for v1. Seeding a private theme plan stays `npm run seed-roadmap`.

## 7. Wardrobe research

- Done (no app code changed): `wardrobe/research/REPORT.md`. It covers the recommended
  pipeline (a mesh twin next to the existing splat, template garments from barcode +
  photos, one shared skeleton, GLB + Draco, three.js / SceneView), tools and licences,
  honest limits, privacy, the Colab budget, a size budget, a phased plan with effort,
  and how it plugs into `wardrobe_jobs` (new job types, additive columns, routes).
- Done: `wardrobe/research/colab/twin_and_jeans.ipynb`, built from `twin_and_jeans.py`
  by `build_notebook.py`. Body from measurements, parametric jeans, cloth drape, rig,
  2 s clip, turntable, compressed GLB, 3D viewer, optional token check against the
  worker API (it claims no jobs).
- Tested here with Blender 4.2 (PyPI `bpy`, CPU): girths within 0.1 cm on 4 bodies;
  GLB 1.29 MB → 243 KB Draco; loads and animates in three.js. Not run on Colab itself.
- Phase-1 backend fixes (the planner asked for them, since nobody else owns the wardrobe backend):
  - The worker upload now accepts `.glb` (`model/gltf-binary`, 40 MB) and
    `.mp4`/`.webm` (25 MB), with a limit per file type. Outputs go to `avatars/`,
    `garments/` or `outfits/` by job type.
  - A claimed/running job with no heartbeat for 10 min is requeued, then failed after
    3 claims (a `build_avatar` job also fails its avatar). The sweep runs before each
    claim and on the jobs list. `worker.py` now sends a heartbeat every minute.
  - New columns, added additively in `schema.sql` and in `ensureWardrobeColumns()`:
    `wardrobe_jobs.attempts`, `wardrobe_jobs.uploaded_paths_json`,
    `wardrobe_avatars.twin_glb_path`, `wardrobe_garments.glb_path`/`preview_path`,
    `wardrobe_outfits.baked_glb_path`.
  - `listAllWardrobeBlobPaths` now reads all of those columns, plus paths inside job
    results and every path a worker was allowed to upload. It keeps only the
    user's own paths. Avatar and garment deletion also remove the new files.
  - Checks: `npm run check-wardrobe` (extended), `tsc` and `next build` pass. I ran
    the sweep and append SQL on a throwaway local Postgres 16 with `schema.sql`.
    They have not run against the live database.
- Owner: run the notebook (checklist above).

**Part 2 — sync review so far** (verified on the branch as it stood)
- Routines (session 3): push dirty / pull by three cursors / seq bumped on
  every accepted write / tombstones come down; checks match on (target, day).
  Fixed: the phone's routine cursors were not reset on account deletion.
  Note: the routine tables are created only by `ensureRoutineTables()`, not
  in `schema.sql` (fine at runtime; `init-db` just won't make them).
- Themes (session 4): every write to `theme_items` / `theme_questions` bumps
  seq, removals are tombstones, `themeItems` is in `/api/sync/pull`. The wipe
  tombstones them, so a phone that pulls them drops them.
- Entry photos (session 2, web): fixed account deletion leaving the private
  photos behind (`deleteEntryPhotosOf`, by the `entries/<user>/` prefix).
- Account colour (session 6, web): an older phone that sends no colour keeps
  the stored one; seq bumped like any account write.
- Android build: Maven Central was returning 429 to this container; a local,
  uncommitted Gradle init script pointing at Google's Central mirror fixed it.
  `./gradlew :app:testDebugUnitTest :app:assembleDebug` green at d660d99.
- Waiting on: Room 24 (photos, phone), 26 (Goals, phone), 27 (accounts, phone).
  The chain test (`MigrationChainTest`) is ready and goes in once the gap at
  23→24 is closed (committed now it would turn the suite red on purpose).
## 3 · Routines & streaks

**Done**
- Data: Room **migration 25** (`MIGRATION_24_25`, `version = 25`) adds
  `routines`, `routine_items` (kind `step | habit | routine`) and
  `routine_checks` (a step ticked or a routine done, one row per target and
  day, tombstoned on undo). Its own `RoutineDao` (`data/Routine.kt`), so
  `AnchorDao` is untouched. `app/schemas/.../25.json` is generated; migration 24
  was not on the branch yet, so the chain has the planned gap.
- Postgres: the same three tables, created on first use by
  `ensureRoutineTables()` (`web/lib/routinesDb.ts`) and mirrored at the end of
  `schema.sql`. Additive only. `routines.tz` and `routines.last_reminded_on` are
  server-only columns for the web reminder.
- Sync: `habits/RoutineSync.kt` ↔ `POST /api/routines/sync`, run at the end of
  every sync next to Jar/Notes. Dirty rows go up (last write wins on
  `updated_at`, every accepted change gets a new `seq`), then the rows past the
  phone's three cursors come down, tombstones included (cursors in the
  `routine_sync` shared prefs). Checks match on (target, day), not on id.
- Shared rules: `habits/RoutineMath.kt` and `web/lib/routines.ts`, the same
  numbers in `RoutineMathTest.kt` and `npm run check-routines`. Done = every
  line done (nested routines flattened, each habit/step counted once, stopped
  or missing habits left out, an empty routine never done), steps left, no
  cycles (`wouldCycle` refuses the line; the walk also skips a loop that
  slipped in), step streaks, routine streak, milestones (7 / 30 / 100, then
  every 100), flame tiers.
- Ticking a habit line ticks the real habit (phone: `HabitRepository.setDone`;
  web: `/api/habits/[id]/completion`). Every tick, on either side, rewrites the
  day's routine checks (`recompute` / `recomputeRoutineChecks`), so a routine's
  streak keeps what was true on each day even after lines are added later.
- UI: a **Routines** section at the top of Habits on both sides. One row per
  routine (flame + streak, name, time, steps left); stopped routines sit under
  Stopped. Phone: tap opens a full-screen checklist (nested routines open in
  place), Edit turns it into the editor (name, Morning/Any/Night, reminder
  HH:MM, add step / pick a habit / pick a routine, rename, reorder with arrows,
  remove, stop, delete). Web: the row expands inline with the same checklist and
  editor. Every line shows its own small streak. Actions go through one
  endpoint, `POST /api/routines { op }` (helpers in `web/lib/routineActions.ts`,
  also used by the MCP).
- Streak flame: an original flame (teardrop with a paler heart, a lick on the
  left) — Compose Canvas on the phone (golds, `StreakFlame.kt`), SVG + CSS on
  the web (blues, `StreakFlame.tsx`). Sways while lit, dims when today is not
  done, a cold ember at 0, grows by tier, flares on tick with a count-up of the
  number; sparks at milestones (plus confetti in the phone checklist and a
  firmer haptic; a banner on the web). Replaces the 🔥 emoji on habit rows too.
  Reduced motion: no sway, flare, sparks or count-up (phone "Remove animations",
  web `prefers-reduced-motion`).
- Reminders: phone `habits/RoutineAlarm.kt` (HabitAlarm pattern, request code
  125, armed wherever habits are re-armed) — one notification per routine at
  its time with the steps left, skipped when done. Web: `/api/cron/routines`
  sends one browser push per routine per day in the routine's time zone.

**Decisions made while the owner was away**
- Routine "done" is also written down per day (routine_checks) rather than
  only derived, so adding a step today does not rewrite past streaks.
- A nested routine line is not tickable; it opens that routine.
- The web reminder needs a scheduler every ~15 minutes, which Vercel Hobby
  cron cannot do, so `.github/workflows/routine-reminders.yml` calls it. If the
  phone and a browser both have notifications on, both ring.

**Owner, by hand**
- For the web reminder: add repository secrets `SITE_URL` and `CRON_SECRET`
  (same value as the site's `CRON_SECRET`); the workflow only runs on `main`.
- On the phone: make a routine with a reminder a few minutes ahead and check
  it rings and is silent once done; tick a habit inside a routine and check the
  habit row ticks too.

**Not done**
- No drag-to-reorder for routines themselves (they keep creation order; lines
  reorder with arrows). Routines are not in the phone's Today/other screens.

## 6 · Calendar & Accounts

**Done**
- Morning summary, phone: `calendar/MorningSummaryAlarm.kt` (AlarmManager,
  request code 104, armed on launch, after firing, after reboot and when the
  setting changes). One notification a day, "3 things today" / "09:00 Lecture ·
  14:00 Lesson · 19:00 Gym" (day line last, no time), silent on a day with
  nothing planned, never twice a day. Settings: on/off switch and time in
  15-minute steps (default 07:30). Opens the Calendar page. Own channel
  "Morning summary".
- Morning summary, web: `/api/cron/morning` + `lib/push.ts notifyMorningSummary`,
  table `calendar_morning` (ensured in code). Settings → Notifications has an
  on/off and a time. Sent in the browser's timezone (noted when the calendar
  page loads or the setting is saved), at most once a local day, only if
  something is planned.
- Accounts: `color` on `money_accounts` (Room MIGRATION_26_27, version 27;
  Postgres `ensureMoneyAccountColor`; synced both ways, an old phone that sends
  no colour keeps the stored one). Palette of 10 + custom (web colour input,
  phone hue/depth sliders); null = default (blue, gold for credit cards).
- Accounts pager: phone `AccountsPagerScreen` (HorizontalPager, card leans and
  shrinks with the swipe, animated dots; the Money page's "Accounts" link and an
  account bar both open it). Web `AccountsPager.tsx` (scroll-snap, arrow keys,
  dots, the address follows the page; "Accounts" link in "Where it is"). Each
  page: colour card (name, type, decorative dots only), balance now, debt, type,
  the month's movements and cashback as before.
- Checks: `check-money`, `check-calendar` extended (shared answers with
  `CalendarMathTest`, new `AccountColorsTest`); tsc, next build,
  `:app:testDebugUnitTest :app:assembleDebug` pass.

**Decisions made while the owner was away**
- Debt = minus the balance whenever it is below zero (any kind). There is no
  loan account kind; adding one was left out to keep Money unchanged.
- Web summary defaults to on. If both the phone and a browser have
  notifications on, both ring (separate switches).
- Vercel Hobby runs crons once a day, so `/api/cron/morning` runs at 06:30 UTC
  and sends from an hour before to five hours after your chosen time. That fits
  UTC to about UTC+5. For an exact time, call the route every 15 min from a
  scheduler (same `CRON_SECRET` Bearer), e.g. extend
  `.github/workflows/routine-reminders.yml`.
- The old accounts list screen is replaced by the pager.
- `app/schemas/27.json` not committed: the integrator regenerates it.

**Owner, by hand**
- Phone: plan something for tomorrow, set the summary a few minutes ahead,
  check it rings once; swipe the accounts pager and pick a colour.

**Not done**
- The phone pager was not looked at on an emulator (web pager was screenshotted).
## 4 · Goals merge (themes)

Done
- **Theme plan format** (pushed first): a roadmap file plus `theme` (`color`,
  `status`), `books` (chapters, per-chapter `questions`), `videos` (`title`,
  `url`, `minutes`, `week`), and `questions` on any step. Letters for answers
  (`"answer": "B"`). Checked by `roadmap-doc.mjs`, documented in the README
  ("Themes: books, videos and tests"), public example
  `content/roadmaps/example-theme.json`. Question ids are global and immutable.
- **Period blocks are levels.** A 2-month block is a level with an end date;
  extending = putting the next block before the direction and seeding again
  (the existing level-at-a-time seeding). No separate block table.
- **Data (Postgres, additive):** `roadmaps.theme_status / theme_color /
  retired_at`; `theme_items` (books, chapters, videos in one synced table),
  `theme_questions`, `theme_tests`, `theme_test_answers`, `theme_test_attempts`.
  Block in `schema.sql` between `-- ---- themes (the Goals tab)` and
  `-- ---- end of themes`; applied by `ensureThemeTables()` (`lib/themesDb.ts`)
  and by `seed-roadmap`. `check-goals` asserts the two copies match and that
  the block is additive only. Null status = active.
- **One test engine:** theme tests use the ideas' engine (`lib/ideas.ts`
  `foldAnswers`/`selectQuestions`/gap ladder) with two new helpers for short
  banks (`testSize`, `passScoreFor`: all questions up to ten, 8-in-10 rounded
  up). Same three-call API shape (`/api/themes/tests/[kind]/[target]`, `/answer`),
  so the web `IdeaTest` component and the phone `IdeaTestFlow` run them unchanged.
  Abandoned sittings are never filed (no DELETE).
- **Max 3 active** enforced on the server (`activateProblem`), in the seed
  (refuses a fourth), and in the UI with a friendly message. A fourth that was
  already active (old data) shows as "Waiting for a place".
- **Website:** `/goals` is the themes page (active first with progress rings,
  waiting, Retired shelf); `/goals/<id>` is a theme: Roadmap (the existing list/map,
  levels, motto — reused as `RoadmapPanel`), Books (chapters tick, tests),
  Videos, Tests; Retire with a calm ~3 s animation (reduced motion: still card);
  retired themes read-only with Bring back. Sidebar: Review, Lessons, Habits,
  Goals, Calendar, People, Money, Wardrobe (+ Profile/Settings). `/ideas`,
  `/books`, `/work`, `/ladders` (and subpaths) redirect to `/goals`
  (temporary redirects). Pages and data are not deleted.
- **Phone:** Room **26** (theme columns on `roadmaps`, `theme_items`), pulled by
  cursor (`themeItemsSeq`). The pager's Books page is now **Goals**
  (`ThemesScreen.kt`: cards with rings, shelf, theme screen with
  Steps/Books/Videos/Tests, retire overlay animation), fetched from
  `/api/themes` like Books was, cached for offline. + on Goals opens the
  roadmap/timer. Profile drops the Work, Ideas and Ladders cards. The motto
  skips retired themes. Old notification launch targets still work.

Decisions made without the owner
- **Notes** is not in the owner's nav list, so it left the sidebar; `/notes`
  still works (no redirect) and keeps its place on the phone's Profile.
- Checking a book/chapter/video is a plain tick (no reading workout); the old
  Books workout/lessons flow is not carried over.
- The Ideas page and its content banks are not ported into themes; a theme
  attaches tests only where its plan file declares questions.

Not done / for the owner
- Android: `:app:testDebugUnitTest :app:assembleDebug` pass here (with the
  planner's local Maven mirror; Maven Central returned 429). Room 26 schema
  committed (`app/schemas/.../26.json`); the 23→24 gap is left for photos.
  Not tried on a device or emulator.
- Seed each private theme plan: `npm run seed-roadmap -- --user <you> --file <plan>.json`
  (at most three active; set `"status": "retired"` in a file to seed it onto the shelf).
## 2 · Lessons photos

**Done**
- Data: photo fields on entries. Room **migration 24** (`MIGRATION_23_24`, chained before 25–27) (`photoPath`,
  `photoThumbPath`, `photoWidth`, `photoHeight`, `photoPalette`,
  `photoUpdatedAt`, plus phone-only `photoLocal`, `photoThumbLocal`,
  `photoDirty`). Postgres: `photo_path`, `photo_thumb_path`, `photo_width`,
  `photo_height`, `photo_palette` (JSON array of hex), `photo_updated_at` —
  in `schema.sql` and `ensureEntryPhotoColumns()` (called before every entries
  read/write that needs them). The photo is the one part of an entry edited
  after writing, so the newer photo wins by `photo_updated_at`, and the server
  bumps the row's `seq` so the other side pulls it.
- Storage: `web/lib/entryPhotoBlob.ts`, a private Vercel Blob like the
  wardrobe's (local `.entry-photos-local/` in dev). Paths
  `entries/<user>/<entry>/<stamp>-full|thumb.webp`, never overwritten, never
  deleted (a replaced photo's old files stay; the preview shares live data).
- `POST /api/entries/photo` (cookie or phone Bearer): takes the resized photo,
  a thumbnail, the palette and the size; checks ownership, type (magic bytes)
  and size (3 MB / 400 KB). `GET /api/entries/photo?path=` serves to the owner
  only (cache `immutable`), or to a short-lived HMAC-signed link (3 days) — the
  web push image, which the browser loads without cookies.
- Decision: **no sharp on the server.** Both clients resize before upload
  (long edge 1600 px WebP ~80%, 400 px thumbnail; Safari falls back to JPEG)
  and read the palette from a 64 px copy. Keeps the function fast and free of
  native deps.
- Palette + contrast: one algorithm in `web/lib/entryPhoto.ts` and its Kotlin
  twin `photos/PhotoPalette.kt` (dominant, vibrant, muted, dark, light). The
  theme pushes the panel away from the text until text and subtle text reach
  4.5:1 and the accent 3:1 against the panel laid over pure white **and** pure
  black, so whatever shows through the blur stays readable. Tests:
  `npm run check-entry-photo` and `PhotoPaletteTest` assert the same cases,
  including a sweep of the colour cube.
- Phone: `photos/EntryPhotos.kt` resizes with `ImageDecoder`/`Bitmap` (EXIF
  aware), saves to `filesDir/entry_photos` (the disk cache too), uploads after
  the entries push, downloads missing photos through the auth route after the
  pull; restore applies photo fields too. Coil draws from the cached files.
- Flow: adding a lesson (web and phone) has a photo picker; keeping without one
  asks once ("Keep without"). Review (web and phone) shows "This lesson has no
  photo yet" every time such an entry comes up, until it has one ("Not now"
  only hides it for that showing). Detail: "Add a photo" / "Change photo"
  (phone); the web lessons list asks inside the entry's disclosure.
- Look: detail and review show the photo, then the quote on a translucent
  panel over a blurred copy, in the palette's colours; soft fade-in (off under
  reduced motion). Thumbnails in the lists. Android < 12 has no blur: the photo
  shows softly behind the panel (contrast still guaranteed).
- Notifications: Android review and retirement notifications use
  BigPictureStyle with the cached thumbnail; web push sends `image` (signed
  link) and the service worker shows it. Still no quote in notifications.

**Not done / notes**
- Pulled photos appear on the phone after the sync that downloads them; a
  photo not yet cached shows the plain quote.
- Nothing deletes old photo files in Blob (by design for now).
- Checks: `./gradlew :app:testDebugUnitTest :app:assembleDebug` (PhotoPaletteTest 6/6),
  web `tsc`, `next build`, `npm run check-entry-photo` pass. Not tested on a device or
  against a real database/Blob store here.

**Part 2 — migration chain & phone-side sync (all feature sessions landed)**
- Room chain 1→27 is complete and ordered: every step has a migration, all are
  registered in `addMigrations`, `version = 27` is the highest target, `27.json`
  is current (a fresh build left it unchanged). New JVM test
  `MigrationChainTest` asserts exactly that, from the source (no device needed).
- Each rework migration checked against its entities by replaying the SQL of
  23→24→25→26→27 on SQLite over the exported `23.json` and comparing with
  `27.json`, Room-style (columns, affinity, not-null, pk, defaults, indices,
  foreign keys): identical. (The replay tool is local, not committed; a Room
  `MigrationTestHelper` test would need Robolectric or a device, not added.)
- `24.json` is not generated: Room only exports the current version, and a
  faithful 24 needs the entity set of that moment (photos only, no routines/
  themes/colour). `25.json`/`26.json` were exported by sessions built before
  the photo columns were added, so they lack those; harmless, since nothing reads
  intermediate snapshots (no MigrationTestHelper), and 27 is right.
- Phone sync reviewed: photos (server bumps entry seq on every photo write;
  phone takes the newer photo, keeps an unsent newer local one, uploads after
  entries), themes (items pulled by their own cursor from 0, tombstones delete,
  theme screen reads live `/api/themes`), account colour (pushed with every
  dirty account, last write wins, a server without the column keeps the
  phone's colour). No gaps found.
- Checks: `./gradlew :app:testDebugUnitTest :app:assembleDebug` green with the
  new test; web `tsc` green. The wipe still covers every Goals/Books/Ideas/
  Work/Ladders/Money table on the branch.
