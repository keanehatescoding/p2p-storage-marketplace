-- Runs in a separate transaction from 0009 (see scripts/migrate.ts), so the
-- ACCESS EXCLUSIVE lock held while adding the constraint is released before
-- this validation scan. 0009 already committed, so new violating rows are
-- rejected; remove pre-existing rows with an invalid kind that the NOT VALID
-- constraint skipped, then validate. The kind is a discriminator with only two
-- meaningful values (move_in, move_out); any other value is unusable by the
-- application, so delete rather than guess a replacement.
--
-- Audit what will be removed on a deployment with existing data:
--   SELECT id, booking_id, kind FROM inspections
--   WHERE kind NOT IN ('move_in', 'move_out');
DELETE FROM "inspections" WHERE "kind" NOT IN ('move_in', 'move_out');--> statement-breakpoint
ALTER TABLE "inspections" VALIDATE CONSTRAINT "inspections_kind_valid";
