# Anchor — web

The companion site for the Anchor app: sign in with your email, add
lessons/quotes from a browser, browse everything you've written, and get the
same review reminder as a desktop/browser notification. Deploys free on
Vercel. Accounts are per-email — each person who signs in sees only their own
entries.

The phone app stays the source of truth for the review schedule itself (that
logic is entirely local to the phone). This site adds entries, displays a
synced copy, and is where sign-in and profile pictures live — see the root
`README.md` for how the two talk to each other.

## Lived lessons and borrowed ones

A lesson you learned by making the mistake arrives finished: the consequence
already welded it to a memory, and the review only has to keep it from fading.
A lesson taken from someone else's life — watched happen, or read in a book —
arrives as a sentence you agree with, and rehearsing one of those on a
schedule buys fluency rather than change. You can recite it perfectly and
still never have it fire in the moment it was for.

So an entry now records where it came from (`source`: `lived`, `witnessed`,
`learned`), and a borrowed one is asked for the two things a lived one gets
for free:

- **precedent** — the time it nearly happened to you, which gives it an
  episode of yours to attach to;
- **cue** and **response** — the if-then that gives it a moment to fire in.

Two things follow from that:

**Capture is not commit.** Anything can be written down. Only a committed
entry joins the review queue, and committing costs those three answers — a
quote you cannot answer them about is one you are not ready to live by, so it
waits in **the pile** (`/pile`) instead. The pile has no schedule and sends no
reminders; the failure mode of learning from other people is hoarding, and a
pile that nags is one you empty carelessly.

**The ladder is gated by evidence, not by agreement.** Each review of a
borrowed lesson also asks whether the situation came up and whether the lesson
met it. Until one review answers yes, the gap stops widening at rung 4 (12
reviews) instead of walking out to 93 and 140 — see `HOLD_RUNG` in
`lib/schedule.ts`. Rating something "part of me" twenty times is not evidence
and will not release it. A borrowed lesson that runs out its twenty
appearances without ever firing retires as one that never took
(`retiredUnfired`), which is a different fact from one that became part of
you, and worth not rounding off.

Committing re-issues the row's `seq` so the phone hears about it, and
`/api/sync/pull` holds candidates back unless the caller asks for them with
`?pile=1` — an older phone build has no idea what `committed_at` means and
would otherwise start reviewing quotes you had explicitly not taken on.

## Deploy (one-time setup)

1. **Push this repo to GitHub**, then [import it on Vercel](https://vercel.com/new),
   setting the project root to `web/`.

2. **Attach a database.** In the Vercel project → Storage tab → Create →
   Postgres (free tier, Neon-backed). This automatically sets `POSTGRES_URL`
   and related env vars for you.

3. **Attach Blob storage** (for profile pictures). Storage tab → Create →
   Blob. This automatically sets `BLOB_READ_WRITE_TOKEN` for you.

4. **Create a [Resend](https://resend.com) account** (free tier) and generate
   an API key — this is what sends the 6-digit login codes.

5. **Set the rest of the env vars** (Project Settings → Environment Variables).
   See `.env.example` for the full list:
   - `ANCHOR_SESSION_SECRET` — a random string; generate with
     `node -e "console.log(crypto.randomUUID()+crypto.randomUUID())"`.
   - `RESEND_API_KEY` — from step 4.
   - `RESEND_FROM_EMAIL` — a sender verified on your Resend account/domain
     (`onboarding@resend.dev` works for testing without domain setup).
   - `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` — run `npm run generate-vapid`
     locally and paste the output in.
   - `VAPID_SUBJECT` — `mailto:` + an email address (required by the push spec).
   - `CRON_SECRET` — a random string. Vercel sends it to the nightly price
     watcher (`/api/cron/prices`), which refuses to run without it, and to the
     daily review reminder (`/api/cron/promote`), which anyone can trigger
     until it is set.
   - `ANTHROPIC_API_KEY` — optional. The price watcher reads a shop page's own
     price tags first; with a key, a page without them is read by Claude.
   - `ANCHOR_CONTACT_EMAIL` — shown on the privacy and account-deletion pages.

6. **Initialize the database schema** once, from your machine:
   ```sh
   cd web
   npm install
   vercel env pull .env.local   # pulls POSTGRES_URL, BLOB_READ_WRITE_TOKEN, etc.
   npm run init-db
   ```
   This is also how existing deployments (from before accounts existed) pick
   up the new `users`/`verification_codes` tables and `user_id` columns —
   `npm run init-db` is safe to re-run any time. Entries created before
   accounts existed have no owner (`user_id` is `NULL`) and won't show up
   under any account; there's no automatic claiming flow yet.

   It is also how an already-deployed site picks up the Work section's
   `projects`, `work_goals` and `work_notes` tables. Everything in the schema
   is `IF NOT EXISTS`, so re-running it after a deploy adds what is missing and
   touches nothing else — but the Work page will fail to load until it has
   been run.

7. Redeploy (or it'll deploy automatically once env vars are set). Visit the
   site — you'll land on a two-step sign-in: email, then the code sent to it.

## Local dev

```sh
cd web
npm install
vercel env pull .env.local
npm run dev
```

## Claude (MCP)

Anchor runs a remote MCP server inside this app, so Claude Code and the Claude
app (custom connector, text or voice) can read and add to it.

- Code: `app/api/mcp/[transport]/route.ts` (Bearer key) and
  `app/api/mcp/k/[key]/[transport]/route.ts` (key in the URL, for the Claude
  app, which cannot send headers). Both call `lib/mcp/handler.ts`;
  tools are in `lib/mcp/tools.ts`, input schemas in `lib/mcp/schemas.ts`.
- Stateless Streamable HTTP via `mcp-handler` 2.x (`@modelcontextprotocol/server`
  v2 + `zod` 4). Endpoint: `<origin>/api/mcp/mcp`.
- Auth: a personal key made in **Settings → Claude access** (shown once; only its
  SHA-256 is stored in `mcp_keys`, created on first use). Revoke it there.
- Tools (reads and safe writes, nothing deletes; no account or Wardrobe):
  `search_lessons`, `random_quote`, `add_lesson`, `list_habits`, `log_habit`,
  `add_money`, `money_summary`, `get_calendar`, `plan_calendar`,
  `mark_calendar_done`, `add_work_note`, `add_person_note`, `list_goals`,
  `mark_step_done`, `list_themes`, `mark_theme_item_done`, `list_routines`,
  `tick_routine_step`. Every write goes
  through the `lib/db.ts` helpers, so seq is bumped and the phone syncs it.
  Dates default to today in Europe/Istanbul; each tool takes `localDate` /
  `timeZone`.
- Tests without a database: `npm run check-mcp` (schemas, date words, matching,
  key auth, and an in-process initialize / tools/list / refused call / 401).

Connect:

```sh
# Claude Code
claude mcp add --transport http anchor https://<your-site>/api/mcp/mcp \
  --header "Authorization: Bearer anc_mcp_..."

# Claude app: Settings → Connectors → Add custom connector, URL:
https://<your-site>/api/mcp/k/anc_mcp_.../mcp
```

Try it by hand with the MCP Inspector (against `npm run dev` with a real
`.env.local`, or against the deployed site):

```sh
npx @modelcontextprotocol/inspector
# Transport: Streamable HTTP
# URL: http://localhost:3000/api/mcp/mcp
# Authentication → Bearer token: anc_mcp_...   (or use the /api/mcp/k/<key>/mcp URL)
# Connect → Tools → List Tools → run list_habits, then plan_calendar etc.
```

Or with curl:

```sh
curl -s http://localhost:3000/api/mcp/mcp \
  -H "Authorization: Bearer anc_mcp_..." \
  -H "Content-Type: application/json" -H "Accept: application/json, text/event-stream" \
  -H "MCP-Protocol-Version: 2025-06-18" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

## API surface used by the Android app

- `POST /api/auth/request-code` — `{ email }`, no auth required. Emails a
  6-digit code.
- `POST /api/auth/verify-code` — `{ email, code, client: "phone" }`. Returns
  `{ token }`, a long-lived (~13 month) credential the phone stores and sends
  as `Authorization: Bearer <token>` on every call below.
- `POST /api/sync/push` — phone pushes new entries/reviews it created locally.
- `GET /api/sync/pull?since=<ISO8601>` — phone pulls entries/reviews created
  elsewhere (i.e. on the website) since its last sync. Add `pile=1` to receive
  uncommitted candidates too; without it only committed entries come back.
- `POST /api/entries/<clientId>/commit` — `{ precedent, cue, response }`,
  moves a candidate into the queue. Write-once: a second call cannot revise an
  answer or move the entry's position.
- `POST /api/sync/due` — phone calls this when its hourly alarm finds a
  review due, so the same reminder fires here as a web push.
- `POST /api/profile/picture` — multipart `file` upload, stored in Vercel
  Blob; sets the account's picture.

All the sync routes are append-only / idempotent by design (entries and
reviews are immutable, matched by a client-generated UUID) and scoped to the
authenticated account, so retries and offline gaps are harmless.
