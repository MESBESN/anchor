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
when the lesson was written. You open it, sit with the date, try to bring the
lesson back from memory, and only then tap *I'm ready* to reveal it.

Then one tap: **1** it still hits hard, **2** settling, **3** part of me. Those
numbers accumulate, and the dashboard ranks every lesson by its average, so the
ones still cutting deepest rise to the top.

## Structure

Two tabs over the same set of linked entries — **Quotes** leads with the quote,
**Lessons** leads with the lesson — a **+** between them to write a new one, and
the profile icon for the dashboard.

Entries cannot be edited or deleted, the same way the past cannot.

On the add screen, **Scan handwriting** runs on-device OCR (ML Kit's bundled
model, no network call) over a photo and lets you drop the extracted text into
either field. It reads clear print well; true cursive is a known weak spot with
no good free on-device alternative.

## The website (optional)

The `web/` directory is a companion site — same design, add entries from a
browser, get the same review reminder as a desktop/browser notification. See
`web/README.md` to deploy it (free, on Vercel).

The phone stays fully offline-first and is the sole authority on the review
schedule; the website only adds entries and displays a synced copy. Point the
phone at it from **Profile → Website sync** (server URL + a shared passcode).
Leave those blank and the app behaves exactly as before — local only, no
account, database never leaves the phone.

## Building

By default everything is local: no account, no server. The handwriting scanner
never touches the network (the OCR model ships in the APK). The only thing
that uses the network at all is website sync, and it's off until you turn it
on in Profile.

```sh
export JAVA_HOME=/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home
./gradlew :app:assembleRelease
```

The APK lands in `app/build/outputs/apk/release/`. It is signed with the debug
key, which is fine for sideloading onto your own device and not fine for
anything else.

To put it on a phone: enable Developer Options and USB debugging, plug it in,
and `adb install -r app-release.apk`. Or copy the APK across and open it.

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

## Layout

| Path | What lives there |
| --- | --- |
| `review/Schedule.kt` | The gap ladder and the numbers behind it |
| `review/ReviewEngine.kt` | The queue: promotion, rating, retirement |
| `data/` | Room entities, DAO, database |
| `notify/` | Notifications, the hourly alarm, boot re-arming |
| `ocr/` | On-device handwriting scan (ML Kit, bundled model) |
| `sync/` | Optional website sync: push/pull, settings, due-review ping |
| `ui/` | Compose screens and the theme |
| `web/` | The companion website (Next.js on Vercel, optional) |
