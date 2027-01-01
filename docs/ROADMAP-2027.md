# Anchor roadmap — 2027

Anchor is one person's life app: an Android phone app and a website, synced,
plus a Claude MCP so Claude can read and change the data. This page says where
it stands after the rework in `PLAN.md`, what it should stay true to, and what
comes next. It is a plan, not a promise: sizes are rough and the owner reorders
freely.

Sizes: **S** = a session or less · **M** = a few sessions · **L** = a project of its own.

---

## 1. Where the app is after the rework

**Lessons & Review.** This is the core, and it is solid: spaced repetition counted in
reviews rather than days, one lesson at a time, a deterministic ladder that both
surfaces compute (`check-schedule` keeps them honest), retirement after 20
appearances. The rework adds a photo per entry, a blurred-photo card with colours
taken from the photo, and photo notifications. *Gaps:* photo upload and palette
extraction are new and untested on a real phone; old entries get photos one review
at a time, so the library looks mixed for a while.

**Habits.** Versioned habits, goals per habit (Room 21), tombstoned completions.
The rework adds Routines (ordered, nestable steps with their own streaks) and the
animated streak flame. *Gaps:* routines and nesting are the most complex new sync
shape; a partly logged day still counts as "touched" in some web views; the flame's
feel needs tuning on a device.

**Goals.** Books, Ideas, Work and Ladders collapse into one Goals tab built on
roadmaps with levels. Each roadmap is a theme (max 3 active) holding books, videos
and optional tests; retired themes stay readable. *Gaps:* the merge removes whole
pages, so some old affordances (Work's daily page and weekly export, the book
reader's flows) will be missed or half-rebuilt; tests attach in principle but only
a few have real content.

**Calendar.** Unchanged, plus a morning summary notification and MCP planning.
*Gaps:* no recurring-event editing beyond weekday plans; summary quality depends on
plans being entered.

**People.** Unchanged: notes and one person a day. *Gaps:* none urgent.

**Money.** The Jar, accounts with a colour card and a swipeable pager, charts for
week and month, a price watcher. All Money data is wiped at merge, so it starts
from zero. *Gaps:* the price watcher breaks on shops that block scraping; no
recurring transactions; no import.

**Wardrobe.** A web page with a 3D viewer (Gaussian splat) and upload/job
plumbing. The rework is research only: a Blender twin on Colab, one body and one
pair of jeans. *Gaps:* not on the phone; not useful day to day yet.

**Claude MCP.** v1 in the Next.js app: personal key (Bearer or secret URL), reads
plus safe writes across lessons, habits, money, calendar, goals, routines. *Gaps:*
no deletes or edits of existing rows, no Wardrobe, no per-key scopes, no audit view
of what Claude changed.

**Platform.** Room on the phone, Postgres + Next.js on Vercel, append-only sync
with `seq` cursors and tombstones, ML Kit OCR on-device, a Play release workflow
from `main`. *Gaps:* few automated UI tests; phone↔web round trips are checked by
hand; no user-facing export; no Play listing live yet (account setup was pending).

---

## 2. Principles

1. **Few tabs.** About seven on the web, matching pages on the phone. A new thing
   joins an existing tab before it earns its own.
2. **One clean row per item.** Lists stay scannable; details open on tap.
3. **Instant feedback.** Every tap answers within a frame: tick, count-up, haptic.
   Soft, short animations; reduced motion respected.
4. **Private by default.** Data lives in the owner's own database. No analytics
   SDKs, no ads, no third-party trackers. Personal content never enters this
   public repository.
5. **Claude-first input.** Typing on a phone is the slowest way in. Anything the
   owner does often should be doable by telling Claude (MCP now, voice later).
6. **Nothing piles up.** One review at a time, no nagging lists. A notification
   must be worth the interruption.
7. **Append-only, offline-safe.** Records are never rewritten; tombstones, not
   deletes. Every feature must survive a phone that was offline for a week.

---

## 3. Now / Next / Later

### Now — Q1 2027: land the rework and make it trustworthy

| Item | Why | Size | Depends on |
|---|---|---|---|
| **Integrate & stabilise** — migration chain 24–27 verified, schemas regenerated, every new synced table round-tripped phone↔web | The rework touched shared files from many sessions at once; bugs hide in the seams | M | All rework sessions landed |
| **Run the wipe and merge** (owner) | Old Money/Goals/Books/Ideas/Work data must go before the new shapes are used | S | Integration green |
| **Device test pass** — emulator + the owner's phone: photos, flame, routines, morning summary, account pager | Nothing in the rework has been seen on a real screen yet | S | Merge |
| **Bug-fix sprint** (two weeks of real use, fix what hurts) | First real use always finds the rough edges | M | Device test |
| **Notifications quality** — one channel per kind, photo review, morning summary, routine reminder; quiet hours; never two at once; check permission/exact-alarm state on every launch | Notifications are the app's voice; a duplicate or silent failure breaks trust fastest | M | Lessons photos, Routines, Calendar summary |
| **Play Store presence** — finish the developer account, internal testing track, then closed testing; update `play/LISTING.md` for the new tabs and screenshots | Automatic updates to the owner's phone; a real install path | S–M | Owner's account + secrets (see `RELEASING.md`) |

### Next — Q2–Q3 2027: robustness and the second wave

| Item | Why | Size | Depends on |
|---|---|---|---|
| **Offline-first robustness** — a sync status line (last synced, rows waiting), retries with backoff, a sync self-test in Settings, photo uploads queued offline | Sync is silent when it works and invisible when it doesn't | M | Stabilise |
| **Data export & backup** — one-tap export of everything (JSON + photos, zipped) from web Settings and MCP; a monthly automatic backup to the owner's storage; a tested restore | Years of lessons and streaks live in one database; a wipe script already exists, a restore does not | M | Stabilise |
| **MCP phase 2** — edit/undo of existing rows, scoped keys (read-only key), an "activity by Claude" list in Settings, Wardrobe reads, a `plan_theme` prompt | Makes Claude the main input path without giving up control | M | MCP v1 in daily use |
| **Theme planning sessions** — a guided 2-month block review per theme (what got done, what moves, what drops), run with Claude through the MCP and saved as the next block | Themes run for years; they need a rhythm or they drift | M | Goals merge, MCP phase 2 |
| **Accessibility pass** — TalkBack/screen-reader labels (only ~40 `contentDescription`s today), font scaling to 200%, contrast on photo-coloured cards, focus order on web, reduced motion everywhere | Photo-derived colours and animations are exactly where accessibility breaks | M | Lessons photos, flame |
| **Performance budgets** — cold start < 1.5 s on a mid phone, tab switch < 100 ms, review card with photo < 300 ms from cache, web LCP < 2 s, APK < 20 MB per ABI; checked in CI where possible | Photos and 3D are the two heaviest things the app has ever carried | S to set, ongoing | Lessons photos |
| **Wardrobe phase 1 → 2** — research result decides: if the twin + jeans proof works, build the garment pipeline (barcode + photo → asset) and try-on on the web | Only build what the research proves | L | Wardrobe research |
| **Voice input** — dictate a lesson, a habit log or an expense, routed through the same actions as the MCP | Claude-first input where typing is slowest | M | MCP phase 2 |

### Later — Q4 2027 and beyond

| Item | Why | Size | Depends on |
|---|---|---|---|
| **Wardrobe phase 3: phone** — outfit of the day, try-on viewer on Android | The phone is where getting dressed happens | L | Wardrobe phase 2 |
| **Wardrobe phase 4: planning** — outfits tied to Calendar plans, wear counts, what to buy next (feeds the Jar) | Connects three tabs the owner already uses | M | Phase 3 |
| **PWA** — installable website with offline review and web push | Cheap second device path, reuses everything | M | Offline-first, performance budgets |
| **iOS** — only if the owner moves phone; PWA first, native later (Compose Multiplatform is the likely route) | Large cost for one user; decide when needed | L | PWA |
| **Home-screen widgets** — today's routine, the waiting review, the Jar | One glance instead of opening the app | M | Stabilise |
| **Yearly review** — a generated look back (lessons retired, longest streaks, themes finished) | A natural end-of-year ritual | S–M | Export |

---

## 4. Risks

- **Rework seams.** Many sessions, shared files, four migrations. *Mitigation:* one
  integrator pass, round-trip checks per table, nothing merges until the device test.
- **Notification trust.** One duplicate, late or silent reminder and the owner stops
  relying on it. *Mitigation:* the notifications quality item comes first.
- **Scope creep in Goals.** Tests, videos and books on every theme can turn one tab
  into five again. *Mitigation:* max 3 active themes; tests only where wanted.
- **Wardrobe as a sink.** 3D is endless. *Mitigation:* phases gated on a working
  proof; stop if phase 1 fails.
- **Data loss.** One database, a wipe script, no restore. *Mitigation:* export and
  backup in Next.
- **Public repo, private life.** *Mitigation:* private plans stay git-ignored or in
  the app's data; review diffs for personal content before every push.
- **Claude writes the wrong thing.** *Mitigation:* no deletes in v1; activity list
  and undo in phase 2.

## 5. What to measure

About the owner's own use, computed from data the app already stores — no
analytics SDK, nothing leaves the owner's database. Shown on the Profile screen,
reviewed in each theme planning session.

| Metric | Source | Healthy looks like |
|---|---|---|
| **Days active per week** | any write that day | 6–7 |
| **Review completion** — reviews rated ÷ reviews unlocked | review log | > 80% |
| **Time to rate** — unlock → rating | review log | median under 3 h |
| **Lessons retired per month** | 20th appearance | steady, not zero |
| **Streak retention** — habits/routines with a streak ≥ 7, and how many restart within 3 days after a break | completions | most breaks recover fast |
| **Routine completion rate** — mornings/nights fully done | routine completions | rising over the quarter |
| **Theme progress** — steps done per 2-month block, per active theme | roadmap steps | on plan ± one level |
| **Input path mix** — share of writes from phone / web / MCP | a `source` field on writes | MCP share rising |
| **Notification response** — opened within an hour ÷ sent | notification log | rising; a falling rate means too many |
| **Sync health** — rows waiting, failed pushes, last sync | sync state | zero waiting at end of day |

The input-path and notification-log fields do not exist yet; adding them is part
of MCP phase 2 and notifications quality respectively.
