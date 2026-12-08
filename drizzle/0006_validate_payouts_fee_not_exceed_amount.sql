-- Separate transaction from 0005 so the ACCESS EXCLUSIVE held while adding
-- the constraint is released before the validating scan runs.
ALTER TABLE "payouts" VALIDATE CONSTRAINT "payouts_fee_not_exceed_amount";
