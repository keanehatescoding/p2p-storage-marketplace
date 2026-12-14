import { readMigrationFiles } from "drizzle-orm/migrator";
import { Pool } from "pg";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error("DATABASE_URL is not set");
}

const pool = new Pool({ connectionTimeoutMillis: 5_000, connectionString: databaseUrl });
const client = await pool.connect();

try {
  // Serialize concurrent runners: each migration commits separately below,
  // so without this lock two runners could apply the same migration.
  await client.query("SELECT pg_advisory_lock($1, $2)", [0x7073706d, 0x6d696724]);

  // Same bookkeeping table Drizzle's migrator uses, so databases migrated
  // before this script existed are seen as already up to date.
  await client.query('CREATE SCHEMA IF NOT EXISTS "drizzle"');
  await client.query(
    'CREATE TABLE IF NOT EXISTS "drizzle"."__drizzle_migrations" (' +
      "id SERIAL PRIMARY KEY, hash text NOT NULL, created_at bigint)",
  );
  const { rows } = await client.query<{ created_at: string | null }>(
    'SELECT "created_at" FROM "drizzle"."__drizzle_migrations" ORDER BY "created_at" DESC LIMIT 1',
  );
  const lastApplied = rows[0]?.created_at == null ? null : Number(rows[0].created_at);

  // Drizzle's migrate() runs every pending migration in ONE transaction,
  // which would hold the ACCESS EXCLUSIVE lock from an ADD CONSTRAINT...
  // NOT VALID migration across the following VALIDATE scan. Run each
  // migration in its own transaction instead so locks are released between
  // migrations (e.g. 0007 commits before 0008 validates).
  for (const migration of readMigrationFiles({ migrationsFolder: "./drizzle" })) {
    if (lastApplied !== null && migration.folderMillis <= lastApplied) {
      continue;
    }
    await client.query("BEGIN");
    try {
      for (const statement of migration.sql) {
        await client.query(statement);
      }
      await client.query(
        'INSERT INTO "drizzle"."__drizzle_migrations" ("hash", "created_at") VALUES ($1, $2)',
        [migration.hash, migration.folderMillis],
      );
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    }
  }
  console.log("Migrations applied");
} finally {
  await client.query("SELECT pg_advisory_unlock($1, $2)", [0x7073706d, 0x6d696724]).catch(() => undefined);
  client.release();
  await pool.end();
}
