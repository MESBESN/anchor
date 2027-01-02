# Anchor

A journal for the lessons you keep having to relearn.

You write a lesson and pair it with the quote that captures it. The app then
brings it back to you, over and over, at widening intervals, until it stops
being something you read and starts being something you are.

## The idea

The usual forgetting-curve app schedules in time: an hour, a day, a week. This
one does not. Time is a bad clock here, because life does not hand you your
lessons on a fixed cadence, and because a time-based schedule quietly stacks
notifications while you are away from your phone until you come back to a wall
of them and dismiss the lot.

So Anchor counts in **reviews**, not in days.

- Exactly one lesson is in front of you at a time.
- Nothing new arrives until you have rated the one that is waiting. If you
  ignore it for four hours, you come back to one lesson, not four.
- After a rating, the next one unlocks an hour later. Never more than one an hour.
- An entry's next appearance is scheduled as *"three reviews from now"*, then
  five, then eight, growing by half again each round:

      3, 5, 8, 12, 18, 27, 41, 62, 93, 140, 210, 315, 473, 710, 1065, ...

- On the twentieth appearance the lesson retires. You get one last screen: the
  journey it took, and room for a closing word.

The effect is that the schedule stretches itself to your actual pace. Review a
lot and lessons cycle quickly; go quiet for a month and nothing piles up, the
queue simply waits where you left it.

## The review itself

The notification deliberately does **not** show the quote. It tells you only
when the lesson was written — a quote sitting on a lock screen would spend the
recall before you ever opened the app.

Inside, the quote is the cue and the lesson is what you are retrieving. You
read the quote, try to bring the lesson back from memory, and only then tap
*I'm ready* to reveal it. Hiding both would leave nothing to remember *from*,
which tests nothing.

Then one tap: **1** it still hits hard, **2** settling, **3** part of me. Those
numbers accumulate, and the dashboard ranks every lesson by its average, so the
ones still cutting deepest rise to the top.

## Structure

Two tabs — **Entries** and **Habits** — with a **+** between them that adds
whichever the tab you are standing on holds, and the profile icon for the
dashboard.

Inside Entries, a toggle switches which face of the pair leads: quote first or
lesson first. That used to be two separate tabs, which was a way of reading one
list dressed up as two places to be.

Entries cannot be edited or deleted, the same way the past cannot.

## Habits

The lessons look backward. Habits look forward: a daily practice, often the
thing a lesson turned into once you stopped needing to be reminded of it.

- Every habit, every day. No schedules, no weekday pickers, no exceptions.
- No notifications, ever. The review queue pushes exactly one thing at you and
  never stacks a second on top; a daily list that nagged would be precisely the
  pile-up this app was built to avoid.
- Nothing actually resets at midnight. A checkmark is a row keyed to a local
  date, so "today" is a query and yesterday's answer is still on disk — which
  is what makes a streak possible at all. Unchecking writes a tombstone rather
  than deleting, so a phone that was offline learns the completion was undone
  instead of resurrecting it.
- The date is the device's own. A habit checked at 11pm stays on that day
  wherever you next open it.

A habit's wording is versioned, `major.minor.patch`. Editing appends a new
version instead of overwriting the old one, and **you** say which segment moves
— a wording fix, a refinement, or a rethink. The app cannot tell those apart by
reading the diff, and a version number nobody trusts is worse than none. Every
completion records which version was in force, so an old streak still means
what it meant at the time.

Stopping a habit archives it, and its history stays — that is the ordinary end
of one you kept. Deleting is separate and asks twice: it is for the habit that
was never real, a test or a typo, and it takes every version and completion
with it.

## Work

Entries look backward and habits look forward; Work is the third thing, the
one that answers *what do I do when I sit down*. It lives on the website
only. The phone will show it and never write it, which is what makes the whole
section conflict-free: one writer, so there is nothing to reconcile.

Three time scales, and they are deliberately different sizes.

- A **project** is long-lived. Finishing one keeps its goals and its whole
  daily record readable, the way archiving a habit does; deleting one, offered
  second and confirmed twice, takes its goals and notes with it and is meant
  for the project that should not have been on the page at all.
- A **goal tree** hangs off the project, any depth. Tab makes the line you are
  on a child of the line above it, Shift+Tab promotes it back. A goal with no
  parent is a main goal, and main goals belong to the project rather than to
  any one week.
- A **week** is a lens over that tree, not a container for it. When a week
  ends nothing rolls forward. Working an older goal means deliberately pulling
  it into the current week, which is one decision rather than a list that
  quietly grows.

There is no checkbox anywhere in Work. A goal is cleared by being *called*
from the day you actually did it, and that is the only way. Writing the work
is what marks it done, so the record and the status cannot drift apart. A
parent goal has no state of its own either — it closes when its last leaf
closes, so the fill climbs the tree as the work underneath it finishes.

### The daily page

One page per day. Today is writable; the previous fourteen days are readable
and closed. Every project holding goals arrives as a header, and what you
write under a header belongs to that project.

Two characters mean something. Everything else is ordinary prose.

    Anchor
        Fixed the tombstone path at last. #Rewrite pull cursor
        -> Delete the leftover bot accounts.

- `#` calls a goal. A picker opens on the keystroke, filtered from goals
  already in memory, so it never waits on the network. The rest of the line is
  the goal's title, because titles have spaces in them and guessing where one
  ends would be guessing.
- `->` sends that sentence to tomorrow, where it arrives at the top of the
  same project's section marked *from yesterday*. It does not keep hopping. If
  it needs to travel further, send it again.

Both colour themselves as you type, which is the only feedback the section
gives: the sigil and the text after it change colour the instant the character
lands. That works because the editor is a plain textarea with transparent text
sitting exactly on a painted copy of the same string — the caret, undo,
selection and IME stay the browser's own, and colouring a keystroke costs one
string swap. It also fixes the design: the sigils may change colour and weight
and nothing else, since a pill or a chip would have its own width and the two
layers would drift apart.

Saving is automatic and reports itself in one muted word. There is no save
button, no spinner and no toast, because an interruption in the place you are
typing is not feedback.

### Getting it out

The week exports as a table — one row per goal, one column per day, a mark in
the cell where it cleared — and downloads as CSV, which is Excel without a
library or a rendered workbook. Above the table sits what you finished, how
many days running you have shown up, your best day, and one of your own
quotes. Anchor already holds better sentences than anything generic that
header could have printed.

## Scanning handwriting

On the add screen, **Scan handwriting** runs on-device OCR (ML Kit's bundled
model, no network call) over a photo. A page written with `QUOTE:`, `AUTHOR:`,
`LESSON:`, `HAPPENED:` and `FELT:` labels is split into the fields it names, in
any order, with the labels matched by edit distance so a misread `QU0TE:` still
binds. Text under no label is offered as leftovers rather than dropped, and a
page with no labels at all behaves as it always did. Filling appends rather
than overwrites, so a second page cannot erase the first, and nothing is saved
before you have seen the split — entries cannot be edited afterwards.

It reads clear print well; true cursive is a known weak spot with no good free
on-device alternative.

## Accounts and the website

Signing in is required (Profile → the app opens on a login screen if there's
no session yet): enter the URL of your deployed `web/` companion site and an
email address, and a 6-digit code is emailed to you — the same flow the
website itself uses. There are no passwords; verifying the code is the login.
See `web/README.md` to deploy the site (free, on Vercel) before you can sign
in on the phone for the first time.

The review schedule itself still lives entirely in the phone's local Room
database — signing in only obtains the credential the sync and push-reminder
features use to talk to your account on the website, and lets you set a
profile picture (Profile → tap the picture). The handwriting scanner still
never touches the network (the OCR model ships in the APK).

### How sync works

Every table on both sides is append-only, deduped by client id, and removes
things with a tombstone rather than a delete. Nothing is ever rewritten, so
there is no conflict to resolve — only records one side has not seen yet.

- **Both surfaces can schedule, from the same rules.** The phone decides while
  it is awake and announces what it is holding; the website works the queue out
  for itself when the phone has said nothing, so a reminder does not depend on
  one device being switched on. That is a second implementation of the ladder,
  which is a real cost — they are kept honest by storing no schedule state
  anywhere, deriving everything from the same append-only log, and by
  `npm run check-schedule`, which asserts the TypeScript ladder against the
  exact numbers in `ScheduleTest.kt`. A phone announcement always wins, since
  it may hold ratings that have not synced yet.
- **Every unseen lesson holds a place of its own.** New entries used to join
  the queue at the global counter, which only moves when a review is rated —
  so a batch written in one sitting all took the *same* due position. A repeat
  returns at `counter + gap`, a larger number than that shared position, so
  every repeat queued behind the entire unseen backlog and no lesson was ever
  shown twice: spaced repetition with the repetition removed. Entries now take
  the next free slot behind the last one waiting, which is what lets a repeat
  land *between* new lessons rather than after all of them.
- **Spacing runs on two clocks.** An hour since the last rating *and* an hour
  since the last reminder was delivered. Gating on ratings alone makes the
  spacing a side effect of how fast the queue turns over rather than a property
  of the notifications, so anything that frees the pending slot lets the next
  one out at once and two arrive back to back.
- **First-write-wins on an appearance.** `(entry, appearance)` is unique, so if
  a rating is given in both places the first one stands and the second is
  dropped rather than counted twice — counting twice would shift every later
  due position.
- **Cursors are sequence numbers, not timestamps.** The server assigns a `seq`
  on insert. Paging on `created_at` was wrong in a way that lost data silently:
  that column holds the *authored* time the phone supplies, so an entry written
  last week and pushed today landed behind a cursor that had already moved past
  it and was never seen again.
- **No schedule state is stored on the server at all.** A reinstall rebuilds
  its position by replaying the review log — the ladder is deterministic, so
  the replay is exact. It happens automatically on first sign-in.

## Building

```sh
export JAVA_HOME=/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home
./gradlew :app:assembleRelease
```

The build is split by processor type, so the output is one APK per
architecture rather than a single universal one — the bundled OCR model carries
native code for four of them, and shipping only the one a device can use takes
the install from 43 MB to 14 MB. `app/build/outputs/apk/release/` will hold
`app-arm64-v8a-release.apk` (every recent phone, and an emulator on an Apple
Silicon Mac) and `app-x86_64-release.apk` (an emulator on an Intel machine).

They are signed with the debug key, which is fine for sideloading onto your own
device and not fine for anything else.

To put it on a phone: enable Developer Options and USB debugging, plug it in,
and `adb install -r app-arm64-v8a-release.apk`. Or copy the APK across and open it.

### Two things to grant

- **Notifications.** The app asks once on first launch. If you tap "Don't
  allow" (or a system update reset it), reviews will queue up forever and you
  will never be told — Android drops the notification silently, with no error
  anywhere. There is no way to re-ask in-app; you have to fix it in Settings →
  Apps → Anchor → Notifications → allow. The app now watches for this and
  shows a banner on the Quotes/Lessons screen whenever it detects
  notifications are off, with a tap-through to that settings screen.
- **Alarms & reminders.** Android will otherwise batch the hourly alarm to
  save battery and reviews will drift late (this one degrades gracefully,
  it does not go silent). Settings → Apps → Anchor → Alarms & reminders →
  allow. The dashboard (profile screen) surfaces this one too when it's off.

## The phone's settings

The phone had none until now, and the two things that live there arrived for
the same reason: both were decided once, in code, for everybody.

- **Appearance.** System / Light / Dark, matching what the website has offered
  since it grew a settings page. Dark stays the default — this is mostly read
  at the edges of the day — but "mostly" was being enforced as "always". The
  light ramp is not invented: every value is a token from
  `design-system/MASTER.md`, so the two surfaces are one palette rather than
  two answers to the same question.
- **The daily person reminder's hour.** It fired at seven in the evening
  because a constant said so. Moving it re-arms the alarm immediately, since a
  change that only took effect tomorrow would look broken in exactly the way
  that makes people stop trusting settings.

Deliberately absent: anything about the review schedule. The whole design is
that the ladder decides and you rate, and a slider would make the spacing
something you negotiate with on a bad week.

## The pile, on the phone

The website's pile now reaches the phone, read-only. Committing to a candidate
still happens at a keyboard, because taking a lesson on means writing what it
is for and a phone would only offer a button that skipped that.

It is silent here as it is there: no badge, no count on the way in, no
reminder. The failure mode of learning from other people is hoarding, and a
pile that nags is one you empty carelessly to make it stop.

One thing is worth knowing about how it is stored. Candidates live in the same
`entries` table the scheduler reads, separated by a single nullable column, so
every query that feeds the queue filters on it — and `PileIsolationTest` reads
the DAO source and fails if one of them stops. A candidate reaching the
scheduler would be the app reviewing you on a lesson you never agreed to
learn, and nothing on screen would look wrong: it would be an ordinary review
of a quote you once liked. That is the kind of bug worth a strange test.

## Layout

| Path | What lives there |
| --- | --- |
| `review/Schedule.kt` | The gap ladder and the numbers behind it |
| `review/ReviewEngine.kt` | The queue: promotion, rating, retirement, restore |
| `review/Replay.kt` | Rebuilding the schedule from the review log |
| `habits/` | Daily practices, their versions, and the completion log |
| `data/` | Room entities, DAO, database |
| `notify/` | Notifications, the hourly alarm, boot re-arming |
| `ocr/` | On-device handwriting scan (ML Kit, bundled model) |
| `auth/` | Login (email + code), session storage, profile picture upload |
| `sync/` | Website sync: push/pull, bookkeeping, due-review ping |
| `ui/` | Compose screens and the theme |
| `goals/` | The cached ladder summary and the weekly starred reminder |
| `people/` | The reminder rotation, its alarm, and the read-only map |
| `web/` | The companion website (Next.js on Vercel) |

## Goals

The things you mean to be one in a billion at.

The arithmetic of that is discouraging enough to stop you starting. Ten
thousand hours is a true number and a useless one — knowing a thing takes a
decade gives you direction and takes the legs off you at the same time. So a
goal is **fifty steps**, the total is computed and never displayed, and what
the screen says is *step 14*, which is something you can start on a Tuesday.

A step is done when its **proof** is true, not when time has passed. There are
no hours in this section, no weeks, no dates and no percentages, because time
spent is exactly the measure that lets you feel finished without being it.

### Why the proofs are written the way they are

Every criterion uses material you have not worked before, and asks for several
varied instances. That is the rule the whole format turns on.

A single fixed criterion can be satisfied by overfitting to it. Spend twenty
hours on the one problem the criterion names and you have that problem, not the
skill — the test passes and nothing was built. The defence is novelty and
variation: three unseen references, six unlabelled equations, a counterexample
you construct yourself. You cannot memorise your way through those, which is
the point.

It is the same distinction the book curriculum makes when it puts recall before
the multiple choice. Recognition feels like knowing without being it.

### The shape

- **Seven groups**, unlocking in order. Order between groups is real — measure
  theory cannot precede analysis. Order *inside* a group is mostly an accident
  of which semester a course falls in, so any step in the open group can be
  started, in any order.
- **Four at once.** Not about difficulty: four active steps is already twelve
  recurring drills once your own is counted, and a practice nobody does is
  worse than none. The list stops being true and then stops being read.
- **Two drills a step, and one you write.** The step says what to practise; the
  third is yours.
- **Nothing derived is stored.** Which group is open, whether a step has
  passed, how many are underway — all read off the rows, so the status and the
  record cannot drift apart.
- **Placement runs once.** You walk the ladder, tick what is already true, and
  the first one you leave is where you stand. Ticks are recorded as *claimed*
  rather than *passed*, because a step you claimed was never proved to anybody,
  including you.

### Starred problems

The one part of Goals that comes back to you unasked. You star a problem that
beat you; once a week they return, book closed, and **a star clears only when
you produce it cold**. Trying and failing counts an attempt and leaves the star
where it is — which is what makes the list a record of what you cannot do
rather than a list of things you have seen.

The weekly notification carries a count and never a problem. Naming one would
turn it into a flashcard.

### Where it lives

The ladder is content, in `content/goals/`, carried in by `npm run seed-goals`
as one document on the goal row. Mathematics ships with all fifty steps, and
*The Build* — the ten steps of a Mathematical Engineering degree — authored in
full: what each trains, two books, how to work it, two drills, and a proof.
Later groups are titles only, deliberately. Writing step 43 before step 20 has
been walked produces fiction, and a novice cannot tell fiction from a plan.

`npm run check-goals` asserts the ladder and the rules. One check matters more
than the rest: `goal_criteria` stores a criterion's *position*, so inserting one
mid-proof would silently mark the wrong criterion as met on every existing
account. The counts are recorded in the check, so that change has to be
deliberate.

The phone shows what is underway and what is starred, and fires the weekly
reminder. The ladder itself stays on the website — it is a desk activity,
worked through with the books open.

### Roadmaps

The fifty-step ladders above are retired from the navigation (`/ladders`
redirects to `/goals`). What `/goals` opens on is the list of **themes**, and
each theme is a **roadmap**: one big goal with an end, written out in full beforehand. Steps sit
in categories, unlock through prerequisites, and up to five can be in progress
at once. Deadlines belong to the categories, and pace compares what is done with
a straight line from the start date to the deadline.

With more than one roadmap a picker chooses which to look at, and each can be
read as a **list** or a **map**. Both choices are remembered in that browser;
until you make one, a roadmap opens the way its file asks.

The map puts the plan in the centre, its categories around it as branches and
the steps beyond them; on a narrow screen it becomes an indented tree. It opens
on the branches you are working in, or on the unfinished one with the nearest
deadline, because a plan seen all at once is a wall. Picking a step holds its
why, what finishes it, what it comes after and its buttons at the bottom of the
window, with the map still in view. `lib/roadmapMap.ts` decides where everything
goes and knows nothing about the browser except the heights it is handed, which
is what lets a check assert that no two boxes overlap.

The phone does not draw the tree. It shows what is in progress and what is ready,
and it has the timer. Its sync passes over `layout`, `detail`, `doneWhen` and
levels, so it still counts pace from the roadmap's start and can call a level
behind that has not begun. It passes over bonus, extra time, due dates and
further links as well, and shows a closed level's steps as ready. What you do to
one there is kept rather than refused.

#### Levels

A roadmap can be walked in **levels**: stretches of time one after another, each
with a theme, its own hours a week and its own categories. They stand on the page
as a path, and the one today falls in is the one you see first.

A level is **complete** when its last day is over and every must step in it is
done. That plays a short finish the first time each browser sees it, and again
whenever you ask. Until then the next level is **closed**: its steps are locked,
and it names the steps that still hold it. With everything done early the page
says when the level will complete; with the last day gone by and steps left it
stays **open**, and doing them, however late, opens the next one at once. None of
this is stored. It is read from the steps and your own date, so undoing a step
takes a finish back.

A **bonus** step is optional. It is marked, counted beside the must steps, and
holds nothing up. A category marked as **extra time** sits outside the level's
hours a week; its must steps still have to be done.

Pace inside a level counts from the level's first day, and one that is closed is
never behind. A last level without an end date is a **direction**: some words,
and nothing to complete. A level can carry a **motto** and a paragraph under it.
On the website they are shown on that level and nowhere else. The phone shows the
first level's motto over the whole screen while that level lasts, from nine in
the morning to nine at night: every two hours in its first week, every three in its second,
every four after that. It needs Android's **Display over other apps** (Profile
has a card that opens it) and is a notification without it, or during a call or
Do Not Disturb. Turning off the **Motto** notifications does not stop the full
screen; taking the permission back does.

Shifting moves the end of the level you are in and everything after it, along with
the deadlines and due dates. A level that has begun keeps its first day, and one
that is over keeps both.

#### Writing one

A roadmap is a JSON file in `content/roadmaps/`:

```json
{
  "id": "example",
  "title": "An example, not a plan",
  "startDate": "2030-01-01",
  "weeklyHours": 5,
  "speedFactor": 1,
  "layout": "map",
  "categories": [
    { "id": "example-a", "title": "First branch", "deadline": "2030-03-01", "position": 0 }
  ],
  "nodes": [
    {
      "id": "example-a1",
      "category": "example-a",
      "title": "First step",
      "detail": "Why this step matters.",
      "doneWhen": "What is true once it is finished.",
      "sourceUrl": "https://example.com",
      "baseHours": 4,
      "hardship": 1,
      "prereqs": [],
      "position": 0
    }
  ]
}
```

| Where | Required | Optional |
| --- | --- | --- |
| roadmap | `id`, `title`, `startDate`, `weeklyHours`, `speedFactor`, `categories`, `nodes` | `layout` (`"list"` or `"map"`, `"list"` if left out), `note` |
| category | `id`, `title`, `deadline`, `position` | `sourceUrl` |
| node | `id`, `category`, `title`, `baseHours`, `hardship`, `position` | `detail`, `doneWhen`, `sourceUrl`, `prereqs`, `alsoCategories`, `videoCount`, `estimated` |

- **Ids are permanent and unique across every file.** Progress hangs off them,
  so renaming one loses it. Start each with the roadmap's own id.
- **A step's estimate is `baseHours` × `hardship` ÷ `speedFactor`.** The factor
  is for video courses, watched faster than they play. For anything else make it
  1, and the page gives one number instead of comparing two.
- **`alsoCategories`** shows a step in a second branch without counting its hours
  twice in the plan.
- **Unknown keys are refused**, so a misspelt `doneWhen` is an error rather than
  a line that never appears.

To walk it in levels, add a list of them and name one in each category:

```json
"levels": [
  { "id": "one", "title": "Level 1", "theme": "A theme", "startDate": "2030-01-01", "endDate": "2030-03-10", "weeklyHours": 3 },
  { "id": "later", "title": "After that", "startDate": "2030-03-11", "direction": "Where this is heading." }
],
"categories": [
  { "id": "example-a", "level": "one", "title": "First branch", "deadline": "2030-03-01", "position": 0 }
]
```

A level needs `id`, `title` and `startDate`, and with an `endDate` also
`weeklyHours`; `theme`, `direction`, `motto` and `mottoText` are optional. Levels may not overlap, only
the last may go without an end, and a category's deadline must fall inside its
level. A category that names none belongs to the whole plan and shows in every
level. The roadmap's own `weeklyHours` is still required. A category can say
`"extraTime": true`.

A step can also have:

```json
"bonus": true,
"due": "2030-02-15",
"links": [
  { "label": "Part one", "url": "https://example.com/1" },
  { "label": "Part two", "url": "https://example.com/2" }
]
```

`due` has to fall inside its category's time. `baseHours` may be 0, for something
like sitting an exam. A must step cannot wait on a bonus step, and no step can
wait on a later level, because that one would never open.

**A personal plan goes in `content/roadmaps/private/`, never beside the others.**
This repository is public and git ignores that folder, so a plan there cannot be
committed by accident. Keep a copy of it somewhere else too, since git will not.

Then, from `web/`:

```sh
npm run check-roadmaps     # every file, and the map's layout; no database
npm run init-db            # after an update that adds columns, such as levels
npm run seed-roadmap -- --user <email> --file <name>.json --dry
npm run seed-roadmap -- --user <email> --file <name>.json
```

`check-roadmaps` also warns when the deadlines ask for more hours a week than the
plan has, adding up each category's hours over the weeks from the start date to
its deadline. That is a warning and not an error: it assumes the categories run
side by side, and you may mean to take them in turn. With levels each one is
weighed by itself, from its own first day against its own hours, and the check
also points out a level with no must steps. Bonus steps and extra time are left
out. `--file` takes a path, or a name in `content/roadmaps` or its `private`
folder, and `check-roadmaps` reads that folder as well when it is there.

Seeding again corrects the plan and never touches progress. It leaves a deadline
that already exists alone too, since the shift button may have moved it, so a new
deadline in the file reaches only a new category. A step's `due` does follow the
file, plus whatever delay the shift button had already given it. A level's dates follow the same
rule, except a direction's, which follow the file. So a plan can be written and
seeded a level at a time: put the next one in front of the direction, move the
direction's start, and seed again. What is new starts after any delay the shift
button has already made. A step taken out of the file
goes from the page; a category taken out stays, empty.

The site can be deployed before `init-db` has run: until then every roadmap is a
list without notes. `web/scripts/fixtures/sample-plan.json` is an invented plan
for the tests, and the seed refuses to write it.

#### Themes: books, videos and tests

Books, Ideas, Work and the ladders are folded into one **Goals** tab, and what
it holds is **themes**. A theme is a roadmap with three more things: a colour
and a status, the **books** and **videos** it is walked with, and, wherever
wanted, a multiple-choice **test**. At most **three** themes are active at
once. A finished one is **retired**: it moves to the Retired shelf and
everything done in it stays readable.

A theme is planned in **period blocks** of about two months, and those are the
roadmap's levels: a block is a level with an `endDate`, and the plan keeps
extending by putting the next block in front of the direction and seeding
again, as above. `content/roadmaps/example-theme.json` is a small public one.

Add `theme` to a roadmap file to make it one, and then `books` and `videos`:

```json
"theme": { "color": "#4f7cac", "status": "active" },
"books": [
  {
    "id": "sketch-book-seeing",
    "title": "A Book About Seeing",
    "author": "An Author",
    "level": "sketch-block-1",
    "step": "sketch-contour",
    "chapters": [
      {
        "id": "sketch-book-seeing-1",
        "title": "Edges",
        "week": 1,
        "questions": [
          {
            "id": "sketch-book-seeing-1-q1",
            "stem": "What does the chapter call the line where one shape meets another?",
            "options": ["A shared edge", "A vanishing point", "A value", "A gesture"],
            "answer": "A",
            "why": "Two shapes meeting share one edge, which is the line you draw."
          }
        ]
      }
    ]
  }
],
"videos": [
  { "id": "sketch-video-values", "title": "Value scales in ten minutes", "url": "https://example.com/v",
    "minutes": 10, "week": 10, "step": "sketch-values", "questions": [] }
]
```

| Where | Required | Optional |
| --- | --- | --- |
| theme | | `color` (`#rrggbb`), `status` (`"active"` or `"retired"`, `"active"` if left out) |
| book | `id`, `title` | `author`, `url`, `level`, `step`, `chapters`, `questions` |
| chapter | `id`, `title` | `week`, `questions` |
| video | `id`, `title`, `url`, `minutes`, `week` | `level`, `step`, `questions` |
| node (step) | as above | `questions` |
| question | `id`, `stem`, `options` (2 to 6), `answer` (a letter, `"A"` for the first option) | `why`, shown after answering |

- **`week`** counts from the roadmap's `startDate`: week 1 is its first seven
  days. It places a video or a chapter in the plan; nothing locks by it.
- **`level`** files a book or video under a block, and **`step`** ties it to the
  step it serves, so the step's page lists it.
- **A test is its questions.** Leave `questions` out and there is no test. A
  book's test can be per chapter, or whole-book under the book itself. A test
  asks up to ten of them, and passing is eight in ten (rounded up for a short
  bank); it comes back on the ideas' widening gap. The same engine runs the
  old book exams and idea tests.
- **Ids are permanent and unique across every file**, questions included:
  answers hang off a question's id, so a reworded question takes a new id.
- The seed writes `status` only when it first creates the theme, since the
  app's Retire button owns it after that, and it refuses to make a fourth
  theme active. `check-roadmaps` warns when more than three files say active.

## People

Entries look backward and Habits and Work look forward. People looks sideways,
at the people the rest of it happens among: what they like, what they do not,
what to watch for.

It is the Work goal tree with two axes taken out. A note about someone does not
belong to a week and is never done — it is either still true or it has been
replaced — so there is no week here and no clearing. What is left is the part
that carried the idea: one line per thing, Tab to make a line a child of the
one above it, Shift+Tab to promote it back, any depth.

Nothing fixes the branches. *Likes* and *Dislikes* are only what you might type
first; the things worth remembering about a person rarely divide that neatly,
and a form with two boxes would decide in advance what you are allowed to
notice.

A line written with a leading `#` is one the daily reminder may choose. The
sigil colours as you type — the only feedback the section gives, the same rule
Work's sigils follow — and it is read on the server, so the stored sentence
never carries the mark.

### One a day

Once a day the phone shows you one person and one of their sentences.

- **The rotation is derived, not stored.** Two rounds of least-recently-used:
  the person longest unreminded, then their sentence longest unsent.
  Never-sent sorts first in both, so someone added today does not wait out the
  cycle, and marking a second line gets you a second sentence rather than a
  coin toss that keeps landing on the first. A reinstall replays the delivered
  log and picks the cycle up where it was.
- **A person with no marked line is skipped.** Their name on its own is a
  notification with nothing inside it.
- **The phone fires it, not the server.** A daily reminder wants a local hour,
  and the server does not know what hour it is where you are standing. So the
  device that knows the hour fires, and records having fired, and both sides
  replay the same log. That is a second implementation of the rule — kept
  honest by `npm run check-people`, the way `check-schedule` keeps the ladder
  honest.
- **The row is written before the notification goes out.** If the insert is
  refused by the unique index on the day, today has already had its reminder
  and this is a second wake-up. That order makes a duplicate impossible rather
  than unlikely.
- **This reminder carries its sentence**, where a review reminder deliberately
  withholds the quote. The two do opposite jobs: a review is a test, and
  showing the lesson would spend the recall before the app was opened. There is
  nothing to recall here — the sentence *is* the reminder.
- **It never stacks.** The review queue's rule exists because a queue can back
  up; this cannot. One a day whether or not you read yesterday's. Two
  notifications a day is the ceiling.

Like Work, the website is the only writer of the map and the phone only shows
it. The delivered log is the one thing that travels the other way.

## Books

A twenty-book curriculum, on the website and as the phone's fifth page.

One book is open at a time. You choose it from the shelf, and when its last
chapter is done you close it with a closing word, and Anchor suggests which
book is next. A book you stop reading is *set aside* rather than finished.

Each chapter is three moves:

1. **Read it.** Anchor does not hold the text; one tap says you read it.
2. **The lesson.** One line, from memory with the book closed, and a quote if
   a line landed. It goes straight into the review queue, and the chapter is
   done. Spaced recall of a line you produced yourself is what makes it stick.
3. **Make it a habit (optional).** *When X, I do Y* for a practice book; *when
   X, I see it as Y* for an interpretive one. At most one per chapter.

It used to be six steps and a habit for every chapter, which was too heavy to
keep doing and made far more habits than a habit list can hold.

A book lesson is a *borrowed* lesson, a sentence you agree with rather than a
mistake you paid for, so the queue holds it at rung 4 until a review reports
that the situation came up and the lesson met it. The book's page reports how
many have fired, which is the honest measure of what a book did to you.

**The exam.** A finished book gets an exam that comes back on the same
widening gap as an idea's test: ten questions, eight to pass, then 3, 5, 8, 12,
18, 27 and 41 days. The phone notifies when one reopens. Questions live in
`content/books/exams/<slug>.md` (format in that folder's `AUTHORING_SPEC.md`);
until a book's bank is written its page says "Exam coming".

Content lives in `content/books/` and is carried in by `npm run seed-books`,
which refuses a catalog that would move a chapter with saved work under it.
