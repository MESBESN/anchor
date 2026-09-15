// Loads the goal ladders from content/goals into the database.
//
// Same reasoning as seed-books: the ladder lives in the repo because it is
// version-controlled, diffable, and worth arguing with in an editor rather
// than typing into a form. This is the step that carries it across.
//
// The ladder travels as one document on the goal row rather than as a table of
// steps, which is where this differs from seed-books. A book's sections are
// rows because reading state points at them and a section has to exist to be
// pointed at. A goal's step is addressed by its number, which is stable in a
// way a row id is not, and nothing ever queries inside the ladder -- a page
// reads the whole thing. Mirroring the file as ten columns would invent a
// second shape to keep in step with the first, for no question anybody asks.
//
// Re-seeding overwrites the ladder and touches no state. Rewording a step,
// changing its books, or improving its drills is therefore just an edit and a
// re-seed.
//
// The one thing that must not change under an existing row is the *count and
// order* of a step's proof criteria, since goal_criteria stores the position.
// check-goals asserts that; run it before seeding.
//
// Usage: npm run seed-goals [-- --dry] [-- --user <email>]

import { neon } from "@neondatabase/serverless";

import { GOALS } from "../../content/goals/catalog.mjs";

const argv = process.argv.slice(2);
const dry = argv.includes("--dry");
const emailAt = argv.indexOf("--user");
const onlyEmail = emailAt >= 0 ? argv[emailAt + 1] : null;

const connectionString =
  process.env.DATABASE_URL ?? process.env.POSTGRES_URL ?? process.env.DATABASE_URL_UNPOOLED;
if (!connectionString) {
  console.error("DATABASE_URL (or POSTGRES_URL) is not set. Run `vercel env pull .env.local` first.");
  process.exit(1);
}
const sql = neon(connectionString);

async function seedForUser(userId, email) {
  let written = 0;
  for (const goal of GOALS) {
    if (!dry) {
      await sql`
        INSERT INTO goals (user_id, slug, title, subtitle, ladder)
        VALUES (
          ${userId}, ${goal.slug}, ${goal.title}, ${goal.subtitle ?? null},
          ${JSON.stringify({ groups: goal.groups, steps: goal.steps })}
        )
        ON CONFLICT (user_id, slug) DO UPDATE SET
          title = EXCLUDED.title,
          subtitle = EXCLUDED.subtitle,
          ladder = EXCLUDED.ladder,
          updated_at = now(),
          seq = nextval(pg_get_serial_sequence('goals', 'seq'))
      `;
    }
    written += 1;
  }
  console.log(`${email}: ${written} goal${written === 1 ? "" : "s"}${dry ? " (dry)" : ""}`);
}

const users = onlyEmail
  ? await sql`SELECT id, email FROM users WHERE email = ${onlyEmail}`
  : await sql`SELECT id, email FROM users`;

if (users.length === 0) {
  console.error(onlyEmail ? `No user with email ${onlyEmail}.` : "No users yet.");
  process.exit(1);
}

for (const user of users) {
  await seedForUser(user.id, user.email);
}

console.log("done.");
