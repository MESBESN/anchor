// Run once after attaching a Vercel Postgres (Neon) database:
//   vercel env pull .env.local
//   npm run init-db
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { neon } from "@neondatabase/serverless";

const connectionString =
  process.env.DATABASE_URL ?? process.env.POSTGRES_URL ?? process.env.DATABASE_URL_UNPOOLED;
if (!connectionString) {
  console.error("DATABASE_URL (or POSTGRES_URL) is not set. Run `vercel env pull .env.local` first.");
  process.exit(1);
}

const sql = neon(connectionString);

const schemaPath = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "lib",
  "schema.sql",
);
const schema = readFileSync(schemaPath, "utf8");

// Strip full-line "--" comments before splitting on ";" — otherwise a
// semicolon inside a comment (even just describing this exact behavior)
// silently breaks a statement in two.
const withoutComments = schema
  .split("\n")
  .filter((line) => !line.trim().startsWith("--"))
  .join("\n");

const statements = withoutComments
  .split(";")
  .map((s) => s.trim())
  .filter(Boolean);

for (const statement of statements) {
  await sql(statement);
}

console.log(`Applied ${statements.length} schema statements.`);
