-- Runs in a separate transaction from 0007 (see scripts/migrate.ts), so the
-- ACCESS EXCLUSIVE lock held while adding the constraint is released before
-- this validation scan. 0007 already committed, so new violating rows are
-- rejected; delete the pre-existing born-expired rows the NOT VALID
-- constraint skipped, then validate. Those rows are dead credentials (no
-- table references sessions, and extending the expiry would invent a TTL
-- the login never had), so delete rather than clamp.
--
-- Audit what will be removed on a deployment with existing data:
--   SELECT id, user_id, expires_at, created_at FROM sessions
--   WHERE expires_at <= created_at;
DELETE FROM "sessions" WHERE "expires_at" <= "created_at";--> statement-breakpoint
ALTER TABLE "sessions" VALIDATE CONSTRAINT "sessions_expires_after_created";
