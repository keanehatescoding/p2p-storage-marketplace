-- Separate transaction from 0007 so the ACCESS EXCLUSIVE held while adding
-- the constraint is released before the validating scan runs.
ALTER TABLE "sessions" VALIDATE CONSTRAINT "sessions_expires_after_created";
