-- Runs in a separate transaction from 0009 (see scripts/migrate.ts), so the
-- ACCESS EXCLUSIVE lock held while adding the constraint is released before
-- this validation scan. 0009 already committed, so new violating rows are
-- rejected; archive pre-existing rows with an invalid kind that the NOT VALID
-- constraint skipped, then validate. The kind is a discriminator with only two
-- meaningful values (move_in, move_out); any other value is unusable by the
-- application, so archive rather than guess a replacement.
--
-- Audit what will be moved on a deployment with existing data:
--   SELECT id, booking_id, kind FROM inspections
--   WHERE kind NOT IN ('move_in', 'move_out');
CREATE TABLE IF NOT EXISTS "inspections_invalid_kind_archive" (
  "id" uuid PRIMARY KEY,
  "booking_id" uuid NOT NULL,
  "kind" text NOT NULL,
  "performed_at" timestamptz NOT NULL,
  "notes" text NOT NULL,
  "photos" text[] NOT NULL,
  "signed_by_host" boolean NOT NULL,
  "signed_by_renter" boolean NOT NULL,
  "archived_at" timestamptz NOT NULL DEFAULT now()
);--> statement-breakpoint

-- One statement: DELETE RETURNING feeds exactly the rows it removed into
-- the archive, so a concurrent writer cannot slip a row between the two
-- snapshots under READ COMMITTED.
WITH removed AS (
  DELETE FROM "inspections" WHERE "kind" NOT IN ('move_in', 'move_out')
  RETURNING "id", "booking_id", "kind", "performed_at", "notes", "photos", "signed_by_host", "signed_by_renter"
)
INSERT INTO "inspections_invalid_kind_archive"
  ("id", "booking_id", "kind", "performed_at", "notes", "photos", "signed_by_host", "signed_by_renter")
SELECT "id", "booking_id", "kind", "performed_at", "notes", "photos", "signed_by_host", "signed_by_renter"
  FROM removed;--> statement-breakpoint
ALTER TABLE "inspections" VALIDATE CONSTRAINT "inspections_kind_valid";
