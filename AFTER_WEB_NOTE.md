# After the web version is updated

Written 8 September 2026, during the session that built People and Goals.
Updated 14 September 2026, when most of it was done in the same session.

Two of the three items below were closed once the website had settled, which
was the condition they were waiting on. What is left is genuinely left.

---

## 1. Notifications — partly done

The app now has three reminder streams where it used to have one.

- **Reviews.** One at a time, nothing new until the waiting one is rated. The
  founding rule, and it still holds.
- **People.** One a day, at an hour you set. Cannot stack.
- **Starred problems.** Once every seven days, and it says how many rather than
  which.

**Done:** the hour is yours now, in the phone's Settings, and changing it
re-arms the alarm immediately.

**Still open:**

- **The three streams have never been considered as a set.** Each was designed
  on its own and each is individually well-behaved. Nobody has asked what a day
  holding all three feels like, or whether a quiet-hours window is wanted. The
  ceiling is currently two notifications on an ordinary day and three on one day
  in seven, which is defensible but was never chosen — it is what the three
  designs happen to add up to.
- **`vercel.json` and the code still disagree.** The cron is registered daily
  (`0 6 * * *`) while `/api/cron/promote` and the README both say hourly. On
  Vercel's Hobby plan daily is the only frequency allowed, so the comment is
  what is wrong. Either fix the comment or move to a plan (or an external
  pinger) that can run it hourly — but stop shipping a file that says one thing
  and a comment beside it that says another.
- **Notification permission is asked once and never again.** There is a banner
  when it is off, which is right, but nothing covers a system update quietly
  revoking it.

## 2. App style settings — done

- **A settings screen exists**, with Appearance (System / Light / Dark) and the
  daily person reminder's hour.
- **The phone has a light ramp**, taken token for token from
  `design-system/MASTER.md` rather than invented, so the two surfaces are one
  palette. Dark is still the default.

What was *not* done: a full audit of every phone screen against the design
system. The palette is now shared; the spacing, type scale and component shapes
have not been compared. That is a design pass rather than a bug, and it wants
someone looking at both screens side by side.

## 3. Still website-only, on purpose

Worth writing down so it is not mistaken for a gap:

- **Books.** Reading is a desk activity. The phone would only be able to show
  progress, and a curriculum you cannot work is a curriculum you scroll.
- **Work.** One writer, which is what makes the whole section conflict-free.
  The phone reads it.
- **The Goals ladder.** Fifty steps of prose, their books and their proofs are
  worked through with books open. The phone shows what is underway and what is
  starred, which is what survives being away from the desk.
- **Committing a candidate out of the pile.** It means writing what the lesson
  is for, and a phone would only offer a button that skipped that.
