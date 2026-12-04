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
  return readdirSync(drizzleDir)
    .filter((file) => file.endsWith(".sql"))
    .flatMap((file) => {
      const sql = readFileSync(join(drizzleDir, file), "utf8");
      return [...sql.matchAll(/ADD CONSTRAINT\s+"([^"]+)"\s+CHECK/g)].map(
        (match) => match[1],
      );
    });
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
    const orphaned = migrationCheckNames().filter((name) => !declared.has(name));
    expect(orphaned).toEqual([]);
  });
});