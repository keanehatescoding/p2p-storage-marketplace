-- Remediation for pre-existing negative values, applied before the CHECK
-- constraints below. Each UPDATE corrects every violating row in place, so
-- no violating row remains when a constraint is added.
--
-- Policy per field:
--   - bookings.monthly_price_kes, bookings.deposit_kes: NOT NULL money
--     fields, so they cannot be nulled; clamp negatives to 0.
--   - listing_photos.sort_order: NOT NULL; clamp negatives to 0.
--   - listings.size_square_metres, listings.monthly_price_kes: NOT NULL;
--     clamp negatives to 0.
--   - listings.price_per_day_kes, listings.max_items: nullable; clear
--     negatives to NULL, which the constraints already permit.
--   - payouts.amount_kes, payouts.fee_kes: NOT NULL money fields; clamp
--     negatives to 0.
--
-- Rows are corrected in place rather than archived and deleted the way
-- 0001_reviews_rating_range does for invalid ratings: bookings and listings
-- are referenced with ON DELETE RESTRICT (by payouts and bookings
-- respectively), so deleting an offending row can fail mid-migration on a
-- deployed database and block the release - the very failure this constraint
-- is meant to avoid. Clamping preserves the otherwise-valid row and only
-- corrects the invalid numeric field.
--
-- Audit what will be changed on a deployment with existing data:
--   SELECT 'bookings' AS table_name, count(*) AS invalid_rows
--   FROM bookings WHERE monthly_price_kes < 0 OR deposit_kes < 0
--   UNION ALL
--   SELECT 'listing_photos', count(*) FROM listing_photos WHERE sort_order < 0
--   UNION ALL
--   SELECT 'listings', count(*) FROM listings
--     WHERE size_square_metres < 0 OR monthly_price_kes < 0
--        OR price_per_day_kes < 0 OR max_items < 0
--   UNION ALL
--   SELECT 'payouts', count(*) FROM payouts WHERE amount_kes < 0 OR fee_kes < 0;

-- bookings: NOT NULL money fields, clamp negatives to 0.
UPDATE "bookings" SET "monthly_price_kes" = 0 WHERE "monthly_price_kes" < 0;--> statement-breakpoint
UPDATE "bookings" SET "deposit_kes" = 0 WHERE "deposit_kes" < 0;--> statement-breakpoint

-- listing_photos: NOT NULL sort_order, clamp negatives to 0.
UPDATE "listing_photos" SET "sort_order" = 0 WHERE "sort_order" < 0;--> statement-breakpoint

-- listings: NOT NULL fields clamp to 0; optional fields are cleared to NULL.
UPDATE "listings" SET "size_square_metres" = 0 WHERE "size_square_metres" < 0;--> statement-breakpoint
UPDATE "listings" SET "monthly_price_kes" = 0 WHERE "monthly_price_kes" < 0;--> statement-breakpoint
UPDATE "listings" SET "price_per_day_kes" = NULL WHERE "price_per_day_kes" < 0;--> statement-breakpoint
UPDATE "listings" SET "max_items" = NULL WHERE "max_items" < 0;--> statement-breakpoint

-- payouts: NOT NULL money fields, clamp negatives to 0.
UPDATE "payouts" SET "amount_kes" = 0 WHERE "amount_kes" < 0;--> statement-breakpoint
UPDATE "payouts" SET "fee_kes" = 0 WHERE "fee_kes" < 0;--> statement-breakpoint

-- No violating row remains for any constrained column; add the constraints.
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_monthly_price_non_negative" CHECK ("bookings"."monthly_price_kes" >= 0);--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_deposit_non_negative" CHECK ("bookings"."deposit_kes" >= 0);--> statement-breakpoint
ALTER TABLE "listing_photos" ADD CONSTRAINT "listing_photos_sort_order_non_negative" CHECK ("listing_photos"."sort_order" >= 0);--> statement-breakpoint
ALTER TABLE "listings" ADD CONSTRAINT "listings_size_non_negative" CHECK ("listings"."size_square_metres" >= 0);--> statement-breakpoint
ALTER TABLE "listings" ADD CONSTRAINT "listings_monthly_price_non_negative" CHECK ("listings"."monthly_price_kes" >= 0);--> statement-breakpoint
ALTER TABLE "listings" ADD CONSTRAINT "listings_price_per_day_non_negative" CHECK ("listings"."price_per_day_kes" IS NULL OR "listings"."price_per_day_kes" >= 0);--> statement-breakpoint
ALTER TABLE "listings" ADD CONSTRAINT "listings_max_items_non_negative" CHECK ("listings"."max_items" IS NULL OR "listings"."max_items" >= 0);--> statement-breakpoint
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_amount_non_negative" CHECK ("payouts"."amount_kes" >= 0);--> statement-breakpoint
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_fee_non_negative" CHECK ("payouts"."fee_kes" >= 0);
