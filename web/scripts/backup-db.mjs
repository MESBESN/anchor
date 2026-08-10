// Dumps every table to a timestamped JSON file. Run before any migration:
//   node --env-file=.env.local scripts/backup-db.mjs
import { writeFileSync, mkdirSync } from "node:fs";
import { neon } from "@neondatabase/serverless";

const connectionString =
  process.env.DATABASE_URL ?? process.env.POSTGRES_URL ?? process.env.DATABASE_URL_UNPOOLED;
if (!connectionString) {
  console.error("DATABASE_URL is not set. Run with --env-file=.env.local");
  process.exit(1);
}

const sql = neon(connectionString, { fetchOptions: { cache: "no-store" } });

const tables = await sql`
  SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename
`;

const dump = { takenAt: new Date().toISOString(), tables: {} };
for (const { tablename } of tables) {
  dump.tables[tablename] = await sql(`SELECT * FROM "${tablename}"`);
  console.log(`${tablename}: ${dump.tables[tablename].length} rows`);
}

mkdirSync("backups", { recursive: true });
const file = `backups/anchor-${dump.takenAt.replace(/[:.]/g, "-")}.json`;
writeFileSync(file, JSON.stringify(dump, null, 2));
console.log(`\nWrote ${file}`);
