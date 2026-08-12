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

## API surface used by the Android app

- `POST /api/auth/request-code` — `{ email }`, no auth required. Emails a
  6-digit code.
- `POST /api/auth/verify-code` — `{ email, code, client: "phone" }`. Returns
  `{ token }`, a long-lived (~13 month) credential the phone stores and sends
  as `Authorization: Bearer <token>` on every call below.
- `POST /api/sync/push` — phone pushes new entries/reviews it created locally.
- `GET /api/sync/pull?since=<ISO8601>` — phone pulls entries/reviews created
  elsewhere (i.e. on the website) since its last sync.
- `POST /api/sync/due` — phone calls this when its hourly alarm finds a
  review due, so the same reminder fires here as a web push.
- `POST /api/profile/picture` — multipart `file` upload, stored in Vercel
  Blob; sets the account's picture.

All the sync routes are append-only / idempotent by design (entries and
reviews are immutable, matched by a client-generated UUID) and scoped to the
authenticated account, so retries and offline gaps are harmless.
