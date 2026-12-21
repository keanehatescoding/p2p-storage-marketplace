-- Separate transaction from 0010 so the ACCESS EXCLUSIVE lock taken while
-- adding the constraint is released before this validation scan.
--
-- Backfill paid payouts that never recorded paid_at. The row is a real
-- money movement, so it must not be deleted or flipped back to pending;
-- updated_at is the best surviving record of when it was marked paid
-- (status transitions are the last write a paid payout receives).
--
-- Audit what will be changed on a deployment with existing data:
--   SELECT id, status, paid_at, updated_at FROM payouts
--   WHERE status = 'paid' AND paid_at IS NULL;
UPDATE "payouts" SET "paid_at" = "updated_at" WHERE "status" = 'paid' AND "paid_at" IS NULL;--> statement-breakpoint
ALTER TABLE "payouts" VALIDATE CONSTRAINT "payouts_paid_has_paid_at";
