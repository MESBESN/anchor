# After the web version is updated

Two things to come back to, deliberately deferred rather than forgotten. Both
are about the phone, and both are cheaper to do once the website has settled
into its new shape than to guess at while it is still moving.

Written 8 September 2026, during the session that built People and specced
Goals.

---

## 1. Notifications

The app now has three reminder streams where it used to have one, and they
have never been looked at together.

- **Reviews.** One at a time, nothing new until the waiting one is rated. The
  founding rule, and it still holds.
- **People.** One a day, fired locally at 19:00. Cannot stack.
- **Starred questions** (Goals, not yet built). Once a week.

What needs deciding:

- **The hour is hard-coded.** `PersonReminderAlarm.HOUR` is 19:00 with no way
  to change it, because the phone has no settings screen. It should be yours to
  set — and once one reminder has a time, they all want one.
- **Three streams have never been considered as a set.** Each was designed on
  its own and each is individually well-behaved. Nobody has asked what a day
  holding all three actually feels like, or whether a quiet hours window is
  wanted.
- **`vercel.json` and the code disagree.** The cron is registered daily
  (`0 6 * * *`) while `/api/cron/promote` and the README both say hourly. On
  Vercel's Hobby plan daily is the only frequency allowed, so the code comment
  is the one that is wrong. Either fix the comment or move to a plan or an
  external pinger that can run it hourly — but stop shipping a file that says
  one thing and a comment that says another.
- **Notification permission is asked once and never again.** There is a banner
  when it is off, which is right, but nothing covers a system update quietly
  revoking it.

## 2. App style settings

The website has Settings → Appearance with System / Light / Dark, and a full
design system in `design-system/MASTER.md`. The phone has neither.

- **No settings screen at all.** Theme, reminder hour, and anything else that
  accumulates have nowhere to live. This is the blocker for most of the above.
- **The phone has drifted from the design system.** `MASTER.md` was written
  from `web/app/globals.css` and the phone's Compose theme has never been
  reconciled with it. Same brand, two palettes maintained by hand.
- **Dark mode.** The website has a genuine second ramp rather than an
  inversion. Whatever the phone does, it should be the same decision, not a
  second answer to the same question.

---

Both are folded into the phone catch-up phase: bringing the app up to whatever
the website becomes, with People, Goals, and the sections it does not have yet
(Books, Pile, Settings).
