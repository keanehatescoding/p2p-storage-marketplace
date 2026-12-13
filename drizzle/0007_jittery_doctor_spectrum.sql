-- A session expiring at or before its creation can never be valid, so
-- pre-existing born-expired rows are dead credentials: delete them rather
-- than clamp their expiry (no table references sessions, and extending the
-- expiry would invent a TTL the login never had).
--
-- Audit what will be removed on a deployment with existing data:
--   SELECT id, user_id, expires_at, created_at FROM sessions
--   WHERE expires_at <= created_at;
DELETE FROM "sessions" WHERE "expires_at" <= "created_at";--> statement-breakpoint
-- NOT VALID avoids holding ACCESS EXCLUSIVE while scanning existing rows;
-- 0008 validates it in a separate transaction.
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_expires_after_created" CHECK ("sessions"."expires_at" > "sessions"."created_at") NOT VALID;