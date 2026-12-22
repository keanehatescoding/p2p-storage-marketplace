-- Install the constraint NOT VALID first and commit it (scripts/migrate.ts
-- runs each migration in its own transaction) before 0011 backfills
-- pre-existing violating rows, following the 0007/0008 pattern. A NOT VALID
-- check is still enforced for new INSERTs/UPDATEs, so no paid payout without
-- paid_at can slip in between installing the constraint and validating it.
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_paid_has_paid_at" CHECK ("payouts"."status" <> 'paid' OR "payouts"."paid_at" IS NOT NULL) NOT VALID;
