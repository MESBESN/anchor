# Rework status

Each session appends its notes under its own heading.

## Owner checklist (when you are back)

- [ ] Run the wipe right before merging (never earlier). Preview: `cd web && npm run reset-tabs -- --user <your email> --all`, then for real: `cd web && npm run reset-tabs -- --user <your email> --all --confirm`. Then open the app on your phone and let it sync.
- [ ] Local test on the Android emulator and on your phone (notifications)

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
