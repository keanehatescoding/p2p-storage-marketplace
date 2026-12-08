-- The fee is the platform's commission taken out of the payout amount, so
-- it must never exceed that amount (the host's net payout would go
-- negative). Remediate pre-existing rows before adding the constraint, the
-- same way 0004_chemical_lockheed handles negative values: clamp the fee
-- down to the payout amount in place, preserving the otherwise-valid row.
--
-- Audit what will be changed on a deployment with existing data:
--   SELECT id, amount_kes, fee_kes FROM payouts WHERE fee_kes > amount_kes;
UPDATE "payouts" SET "fee_kes" = "amount_kes" WHERE "fee_kes" > "amount_kes";--> statement-breakpoint
-- NOT VALID avoids holding ACCESS EXCLUSIVE while scanning existing rows;
-- 0006 validates it in a separate transaction.
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_fee_not_exceed_amount" CHECK ("payouts"."fee_kes" <= "payouts"."amount_kes") NOT VALID;