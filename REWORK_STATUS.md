# Rework status

Each session appends its notes under its own heading.

## Owner checklist (when you are back)

- [ ] Run the wipe right before merging (never earlier). Preview: `cd web && npm run reset-tabs -- --user <your email> --all`, then for real: `cd web && npm run reset-tabs -- --user <your email> --all --confirm`. Then open the app on your phone and let it sync.
- [ ] Local test on the Android emulator and on your phone (notifications)
- [ ] Claude access: on the website open **Settings → Claude → Create key** and copy
  the two lines it shows (the key is shown once).
- [ ] Claude app (phone/desktop, works with voice): Settings → Connectors → **Add
  custom connector**, name "Anchor", paste the connector URL
  (`https://<site>/api/mcp/k/<key>/mcp`). Enable it in a chat's tools menu.
- [ ] Claude Code: run the `claude mcp add --transport http anchor … --header
  "Authorization: Bearer <key>"` command from Settings, then `/mcp` to check it.
- [ ] Smoke test once deployed: ask Claude "what habits are left today?", "plan gym
  Tuesday 18:00", "I spent 120 lira on food". Revoke the key in Settings if it leaks.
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
- Found for Phase 1 (not fixed; outside this session's area): the worker upload
  refuses `.glb`/`.mp4`; claimed jobs whose Colab session died are never requeued;
  new blob path columns must join `listAllWardrobeBlobPaths`.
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
