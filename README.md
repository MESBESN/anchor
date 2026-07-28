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
- Two reviews are never less than an hour apart, and the hour is measured from
  the moment the last notification was *pushed*, not only from when you rated
  it. Clearing one the second it arrives does not pull the next one forward.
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

One list of entries, each card carrying the quote with its lesson beneath it.
There is no navigation bar: a floating **+** to write a new one, and the profile
icon for the dashboard.

The dashboard is where the app reports back — totals, the state of the queue and
when the next review unlocks, the lesson carried heaviest, how often you have
reached for 1, 2 and 3, every lesson ranked by points, and the full ladder.

Entries cannot be edited or deleted, the same way the past cannot.

## Building

Everything is local: no account, no server, no network permission. The database
never leaves the phone.

```sh
export JAVA_HOME=/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home
./gradlew :app:assembleRelease
```

The APK lands in `app/build/outputs/apk/release/`. It is signed with the debug
key, which is fine for sideloading onto your own device and not fine for
anything else.

To put it on a phone: enable Developer Options and USB debugging, plug it in,
and `adb install -r app-release.apk`. Or copy the APK across and open it.

### About the alarm

Nothing to grant by hand. The hourly gap is the whole promise of the app, so it
needs an exact alarm, and on Android 13+ the usual `SCHEDULE_EXACT_ALARM` is
denied until the user digs into settings — without it the OS batches the alarm
into a window of up to 45 minutes. The app declares `USE_EXACT_ALARM` instead,
which is granted at install. Play Store policy limits that permission to alarm
and calendar apps; that does not apply here, since this is sideloaded for one
person and never published.

You can confirm it is exact with `adb shell dumpsys alarm | grep -A3 anchor` —
`window=0` means no slack.

## Layout

| Path | What lives there |
| --- | --- |
| `review/Schedule.kt` | The gap ladder and the numbers behind it |
| `review/ReviewEngine.kt` | The queue: promotion, rating, retirement |
| `data/` | Room entities, DAO, database |
| `notify/` | Notifications, the hourly alarm, boot re-arming |
| `ui/` | Compose screens and the theme |
