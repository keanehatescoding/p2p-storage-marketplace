-- Install the constraint NOT VALID first, and commit it (scripts/migrate.ts
-- runs each migration in its own transaction) before 0008 deletes any
-- pre-existing born-expired rows. A NOT VALID check is still enforced for
-- new INSERTs/UPDATEs, so no violating row can slip in between installing
-- the constraint and the cleanup + validation in 0008. NOT VALID also
-- avoids holding ACCESS EXCLUSIVE while scanning existing rows.
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_expires_after_created" CHECK ("sessions"."expires_at" > "sessions"."created_at") NOT VALID;
