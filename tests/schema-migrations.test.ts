import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// The schema in src/db/schema.ts is the source of truth, but the constraints
// only reach a deployed database through the SQL in ./drizzle. If a CHECK is
// added to the schema without a migration (or a migration adds one the schema
// no longer declares), the running app and the database disagree. These tests
// guard that invariant without needing a live Postgres.
const repoRoot = fileURLToPath(new URL("..", import.meta.url));
const schemaPath = join(repoRoot, "src/db/schema.ts");
const drizzleDir = join(repoRoot, "drizzle");

function schemaCheckNames(): string[] {
  const source = readFileSync(schemaPath, "utf8");
  return [...source.matchAll(/check\(\s*"([^"]+)"/g)].map((match) => match[1]);
}

function migrationCheckNames(): string[] {
  // Migrations run in filename order (drizzle prefixes them 0000_, 0001_, ...).
  // Replay ADD/DROP operations in that order so a constraint dropped by a later
  // migration is not reported as still active. Only the final state matters;
  // applied migration history is never rewritten.
  const files = readdirSync(drizzleDir)
    .filter((file) => file.endsWith(".sql"))
    .sort();
  const active = new Set<string>();
  const operation =
    /ADD CONSTRAINT\s+"([^"]+)"\s+CHECK|DROP CONSTRAINT\s+(?:IF EXISTS\s+)?"([^"]+)"/gi;
  for (const file of files) {
    const sql = readFileSync(join(drizzleDir, file), "utf8");
    for (const match of sql.matchAll(operation)) {
      if (match[1]) {
        active.add(match[1]);
      } else if (match[2]) {
        active.delete(match[2]);
      }
    }
  }
  return [...active];
}

describe("schema and migrations agree on CHECK constraints", () => {
  it("declares CHECK constraints in the schema", () => {
    expect(schemaCheckNames().length).toBeGreaterThan(0);
  });

  it("has a migration for every CHECK constraint declared in the schema", () => {
    const migrated = new Set(migrationCheckNames());
    const missing = schemaCheckNames().filter((name) => !migrated.has(name));
    expect(missing).toEqual([]);
  });

  it("has no CHECK constraint in migrations that the schema does not declare", () => {
    const declared = new Set(schemaCheckNames());
    const orphaned = migrationCheckNames().filter(
      (name) => !declared.has(name),
    );
    expect(orphaned).toEqual([]);
  });
});

describe("sessions expiry migration ordering", () => {
  // The NOT VALID constraint must be installed (and committed by the
  // per-migration runner) before born-expired rows are deleted, and the
  // deletion must precede validation: a cleanup-first order lets a
  // concurrent writer slip a violating row in before the constraint exists.
  it("adds the constraint before deleting violating rows, then validates", () => {
    const files = readdirSync(drizzleDir)
      .filter((file) => file.endsWith(".sql"))
      .sort();
    const sql = files
      .map((file) => readFileSync(join(drizzleDir, file), "utf8"))
      .join("\n");
    const add = sql.indexOf('ADD CONSTRAINT "sessions_expires_after_created"');
    const del = sql.indexOf('DELETE FROM "sessions" WHERE "expires_at" <= "created_at"');
    const validate = sql.indexOf('VALIDATE CONSTRAINT "sessions_expires_after_created"');
    expect(add).toBeGreaterThanOrEqual(0);
    expect(add).toBeLessThan(del);
    expect(del).toBeLessThan(validate);
  });

  it("runs each migration in its own transaction", () => {
    // scripts/migrate.ts must not use Drizzle's migrate(), which batches all
    // pending migrations into one transaction and would hold ACCESS
    // EXCLUSIVE across the VALIDATE scan in 0008.
    const script = readFileSync(join(repoRoot, "scripts/migrate.ts"), "utf8");
    expect(script).not.toMatch(/from "drizzle-orm\/node-postgres\/migrator"/);
    expect(script).toContain('"BEGIN"');
    expect(script).toContain('"COMMIT"');
  });
});
