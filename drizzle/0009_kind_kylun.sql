-- Install the constraint NOT VALID first, and commit it (scripts/migrate.ts
-- runs each migration in its own transaction) before 0010 removes any
-- pre-existing rows with an invalid kind. A NOT VALID check is still enforced
-- for new INSERTs/UPDATEs, so no violating row can slip in between installing
-- the constraint and the cleanup + validation in 0010. NOT VALID also avoids
-- holding ACCESS EXCLUSIVE while scanning existing rows.
ALTER TABLE "inspections" ADD CONSTRAINT "inspections_kind_valid" CHECK ("inspections"."kind" in ('move_in', 'move_out')) NOT VALID;
