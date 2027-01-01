import { relations, sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const listingKindEnum = pgEnum("listing_kind", [
  "garage",
  "spare_room",
  "basement",
  "warehouse",
  "self_storage_unit",
  "backyard",
]);
export const bookingStatusEnum = pgEnum("booking_status", [
  "requested",
  "accepted",
  "declined",
  "active",
  "ended",
  "cancelled",
]);
export const payoutStatusEnum = pgEnum("payout_status", ["pending", "paid", "failed"]);

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email").notNull(),
    name: text("name").notNull(),
    phone: text("phone"),
    passwordHash: text("password_hash").notNull(),
    emailVerifiedAt: timestamp("email_verified_at", { withTimezone: true }),
    // KYC gate: hosts must upload ID before payouts; renters must verify before booking.
    kycVerifiedAt: timestamp("kyc_verified_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [uniqueIndex("users_email_lower_idx").on(sql`lower(${t.email})`)],
);

export const sessions = pgTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("sessions_user_idx").on(t.userId),
    // A session that expires at or before it was created can never be valid;
    // that is always a bug (e.g. a negative TTL), never a usable credential.
    check("sessions_expires_after_created", sql`${t.expiresAt} > ${t.createdAt}`),
  ],
);

export const listings = pgTable(
  "listings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    hostId: uuid("host_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: listingKindEnum("kind").notNull(),
    title: text("title").notNull(),
    description: text("description").notNull(),
    neighbourhood: text("neighbourhood").notNull(),
    town: text("town").notNull(),
    sizeSquareMetres: integer("size_square_metres").notNull(),
    // Monthly price in KES. Day/week pricing derives from this.
    monthlyPriceKes: integer("monthly_price_kes").notNull(),
    pricePerDayKes: integer("price_per_day_kes"),
    hasCctv: boolean("has_cctv").notNull().default(false),
    hasGate: boolean("has_gate").notNull().default(false),
    accessHours: text("access_hours").notNull().default("24/7"),
    maxItems: integer("max_items"),
    published: boolean("published").notNull().default(false),
    ...timestamps,
  },
  (t) => [
    index("listings_town_published_idx").on(t.town, t.published),
    index("listings_host_idx").on(t.hostId),
    check("listings_size_non_negative", sql`${t.sizeSquareMetres} >= 0`),
    check("listings_monthly_price_non_negative", sql`${t.monthlyPriceKes} >= 0`),
    check(
      "listings_price_per_day_non_negative",
      sql`${t.pricePerDayKes} IS NULL OR ${t.pricePerDayKes} >= 0`,
    ),
    check("listings_max_items_non_negative", sql`${t.maxItems} IS NULL OR ${t.maxItems} >= 0`),
  ],
);

export const listingPhotos = pgTable(
  "listing_photos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    listingId: uuid("listing_id")
      .notNull()
      .references(() => listings.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    caption: text("caption").notNull().default(""),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (t) => [
    index("listing_photos_listing_idx").on(t.listingId),
    check("listing_photos_sort_order_non_negative", sql`${t.sortOrder} >= 0`),
  ],
);

export const bookings = pgTable(
  "bookings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    listingId: uuid("listing_id")
      .notNull()
      .references(() => listings.id, { onDelete: "restrict" }),
    renterId: uuid("renter_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    status: bookingStatusEnum("status").notNull().default("requested"),
    startsOn: date("starts_on", { mode: "string" }).notNull(),
    // Open-ended rentals: null `endsOn` means month-to-month.
    endsOn: date("ends_on", { mode: "string" }),
    monthlyPriceKes: integer("monthly_price_kes").notNull(),
    depositKes: integer("deposit_kes").notNull().default(0),
    inventoryManifest: text("inventory_manifest").notNull().default(""),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    index("bookings_listing_idx").on(t.listingId, t.startsOn),
    index("bookings_renter_idx").on(t.renterId, t.startsOn),
    check("bookings_date_range", sql`${t.endsOn} IS NULL OR ${t.endsOn} >= ${t.startsOn}`),
    check("bookings_monthly_price_non_negative", sql`${t.monthlyPriceKes} >= 0`),
    check("bookings_deposit_non_negative", sql`${t.depositKes} >= 0`),
    // Drizzle cannot declare EXCLUDE constraints, so
    // "bookings_no_overlapping_commitments" lives only in
    // drizzle/0009_bookings_no_overlap.sql: no two accepted/active bookings
    // of one listing may overlap in date range.
  ],
);

/** Walk-through at move-in and move-out, with photos. Protects both parties on claims. */
export const inspections = pgTable(
  "inspections",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    bookingId: uuid("booking_id")
      .notNull()
      .references(() => bookings.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    performedAt: timestamp("performed_at", { withTimezone: true }).notNull(),
    notes: text("notes").notNull().default(""),
    photos: text("photos").array().notNull().default(sql`'{}'::text[]`),
    signedByHost: boolean("signed_by_host").notNull().default(false),
    signedByRenter: boolean("signed_by_renter").notNull().default(false),
  },
  (t) => [
    index("inspections_booking_idx").on(t.bookingId),
    check("inspections_kind_valid", sql`${t.kind} in ('move_in', 'move_out')`),
  ],
);

// Rows whose kind falls outside the allowed values are archived here by
// migration 0010 before the CHECK constraint is validated, so no existing
// inspection evidence is silently lost.
export const inspectionsInvalidKindArchive = pgTable(
  "inspections_invalid_kind_archive",
  {
    id: uuid("id").primaryKey(),
    bookingId: uuid("booking_id").notNull(),
    kind: text("kind").notNull(),
    performedAt: timestamp("performed_at", { withTimezone: true }).notNull(),
    notes: text("notes").notNull(),
    photos: text("photos").array().notNull(),
    signedByHost: boolean("signed_by_host").notNull(),
    signedByRenter: boolean("signed_by_renter").notNull(),
    archivedAt: timestamp("archived_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
);

export const payouts = pgTable(
  "payouts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    hostId: uuid("host_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    bookingId: uuid("booking_id")
      .notNull()
      .references(() => bookings.id, { onDelete: "restrict" }),
    status: payoutStatusEnum("status").notNull().default("pending"),
    amountKes: integer("amount_kes").notNull(),
    feeKes: integer("fee_kes").notNull().default(0),
    channel: text("channel").notNull().default("mpesa"),
    externalRef: text("external_ref"),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    index("payouts_host_idx").on(t.hostId, t.createdAt),
    check("payouts_amount_non_negative", sql`${t.amountKes} >= 0`),
    check("payouts_fee_non_negative", sql`${t.feeKes} >= 0`),
    // The fee is the platform's commission taken out of the payout amount,
    // so it can never exceed that amount (the host's net would go negative).
    check("payouts_fee_not_exceed_amount", sql`${t.feeKes} <= ${t.amountKes}`),
    // A payout marked paid must record when the money went out, or it cannot
    // be reconciled against the M-Pesa statement or shown to the host.
    check("payouts_paid_has_paid_at", sql`${t.status} <> 'paid' OR ${t.paidAt} IS NOT NULL`),
  ],
);

export const reviews = pgTable(
  "reviews",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    bookingId: uuid("booking_id")
      .notNull()
      .references(() => bookings.id, { onDelete: "cascade" }),
    authorId: uuid("author_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    rating: integer("rating").notNull(),
    body: text("body").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("reviews_booking_author_idx").on(t.bookingId, t.authorId),
    check("reviews_rating_range", sql`${t.rating} between 1 and 5`),
  ],
);

// Rows whose rating falls outside 1..5 are archived here by migration 0001
// before the CHECK constraint is added, so no existing review is silently
// rewritten or lost.
export const reviewsInvalidRatingArchive = pgTable(
  "reviews_invalid_rating_archive",
  {
    id: uuid("id").primaryKey(),
    bookingId: uuid("booking_id").notNull(),
    authorId: uuid("author_id").notNull(),
    rating: integer("rating").notNull(),
    body: text("body").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    archivedAt: timestamp("archived_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
);

export const listingRelations = relations(listings, ({ one, many }) => ({
  host: one(users, { fields: [listings.hostId], references: [users.id] }),
  photos: many(listingPhotos),
  bookings: many(bookings),
}));

export const bookingRelations = relations(bookings, ({ one, many }) => ({
  listing: one(listings, { fields: [bookings.listingId], references: [listings.id] }),
  renter: one(users, { fields: [bookings.renterId], references: [users.id] }),
  inspections: many(inspections),
  payouts: many(payouts),
  reviews: many(reviews),
}));

export type Listing = typeof listings.$inferSelect;
export type Booking = typeof bookings.$inferSelect;
export type Inspection = typeof inspections.$inferSelect;
export type Payout = typeof payouts.$inferSelect;
export type Review = typeof reviews.$inferSelect;
