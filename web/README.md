# Anchor — web

The companion site for the Anchor app: add lessons/quotes from a browser,
browse everything you've written, and get the same review reminder as a
desktop/browser notification. Deploys free on Vercel.

The phone app stays fully offline-first and is the source of truth for the
review schedule. This site only adds entries and displays a synced copy —
see the root `README.md` for how the two talk to each other.

## Deploy (one-time setup)

1. **Push this repo to GitHub**, then [import it on Vercel](https://vercel.com/new),
   setting the project root to `web/`.

2. **Attach a database.** In the Vercel project → Storage tab → Create →
   Postgres (free tier, Neon-backed). This automatically sets `POSTGRES_URL`
   and related env vars for you.

3. **Set the rest of the env vars** (Project Settings → Environment Variables).
   See `.env.example` for the full list:
   - `ANCHOR_PASSCODE` — pick something long and random. This is both your
     website login and the value you'll paste into the Android app's sync
     settings.
   - `ANCHOR_SESSION_SECRET` — another random string, only used to sign the
     login cookie.
   - `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` — run `npm run generate-vapid`
     locally and paste the output in.
   - `VAPID_SUBJECT` — `mailto:` + an email address (required by the push spec).

4. **Initialize the database schema** once, from your machine:
   ```sh
   cd web
   npm install
   vercel env pull .env.local   # pulls POSTGRES_URL etc. from the project
   npm run init-db
   ```

5. Redeploy (or it'll deploy automatically once env vars are set). Visit the
   site, enter your passcode, and you're in.

## Local dev

```sh
cd web
npm install
vercel env pull .env.local
npm run dev
```

## API surface used by the Android app

- `POST /api/sync/push` — phone pushes new entries/reviews it created
  locally. `Authorization: Bearer <ANCHOR_PASSCODE>`.
- `GET /api/sync/pull?since=<ISO8601>` — phone pulls entries/reviews created
  elsewhere (i.e. on the website) since its last sync.
- `POST /api/sync/due` — phone calls this when its hourly alarm finds a
  review due, so the same reminder fires here as a web push.

All three are append-only / idempotent by design (entries and reviews are
immutable, matched by a client-generated UUID), so retries and offline gaps
are harmless.
