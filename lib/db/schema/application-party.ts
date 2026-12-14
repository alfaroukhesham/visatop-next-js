import { sql } from "drizzle-orm";
import { pgTable, text, timestamp, date, boolean, index, uniqueIndex } from "drizzle-orm/pg-core";
import { user } from "./auth";
import { nationality } from "./visa";

export const TRAVELER_ROLE = { PRIMARY: "primary", ADDITIONAL: "additional" } as const;

export const applicationParty = pgTable(
  "application_party",
  {
    id: text("id").primaryKey().default(sql`gen_random_uuid()`),
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    isGuest: boolean("is_guest").default(true).notNull(),
    guestEmail: text("guest_email"),
    nationalityCode: text("nationality_code")
      .notNull()
      .references(() => nationality.code),
    catalogCurrency: text("catalog_currency").default("USD").notNull(),
    resumeTokenHash: text("resume_token_hash"),
    previousResumeTokenHash: text("previous_resume_token_hash"),
    previousResumeTokenExpiresAt: timestamp("previous_resume_token_expires_at"),
    draftExpiresAt: timestamp("draft_expires_at"),
    paymentStatus: text("payment_status").notNull(),
    /** Last document/details screen the customer confirmed. No personal data. */
    wizardCursorScreen: text("wizard_cursor_screen"),
    wizardCursorTravellerId: text("wizard_cursor_traveller_id"),
    /** Calendar date in Asia/Dubai. Null until the customer flow writes it. */
    travelDate: date("travel_date"),
    /** 'standard' | 'fast_track'. Null until the customer saves a trip or checkout quotes one. */
    processingSpeed: text("processing_speed"),
    /**
     * Who set `processing_speed`: 'system' (the Standard default) or 'customer'.
     * A later travel-date change must not overwrite a customer choice.
     */
    processingSpeedSource: text("processing_speed_source"),
    /**
     * SHA-256 of email + nationality + primary visa. Set only on the live unpaid
     * draft inside the reuse window. Never store the raw email here.
     */
    draftReuseKey: text("draft_reuse_key"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [
    index("application_party_resumeTokenHash_idx").on(t.resumeTokenHash),
    uniqueIndex("application_party_resume_token_hash_uidx").on(t.resumeTokenHash),
    index("application_party_previousResumeTokenHash_idx").on(t.previousResumeTokenHash),
    index("application_party_guestEmail_idx").on(t.guestEmail),
    uniqueIndex("application_party_draft_reuse_key_uidx")
      .on(t.draftReuseKey)
      .where(sql`"draft_reuse_key" is not null`),
  ],
);
