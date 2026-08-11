# Page overrides

One file per route, named after the route segment: `review.md`, `quotes.md`,
`lessons.md`, `habits.md`, `add.md`, `settings.md`, `profile.md`, `login.md`.

A page file lists only **deviations** from `../MASTER.md` and the reason for each.
Anything not mentioned inherits from Master unchanged.

When building or editing a page: read `../MASTER.md` first, then check for
`pages/<route>.md`. If it exists, its rules win. If it does not exist, Master is the
complete spec — do not invent local rules, add them here instead.

Current routes (`web/app/(shell)/`):
`review` · `quotes` · `lessons` · `habits` · `habits/[clientId]` · `add` · `profile` ·
`settings`; plus `login` outside the shell.
