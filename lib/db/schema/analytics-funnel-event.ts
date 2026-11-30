import { relations, sql } from "drizzle-orm";
import { index, jsonb, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { application } from "./applications";

/**
 * Partial unique predicate for payment_succeeded.
 * Must match drizzle/0043_payment_succeeded_once_per_application.sql exactly,
 * including the ON CONFLICT WHERE clause in recordFunnelEvent.
 */
export const paymentSucceededApplicationUniqueWhere = sql.raw(
  `"event_name" = 'payment_succeeded' AND "application_id" IS NOT NULL`,
);

export const analyticsFunnelEvent = pgTable(
  "analytics_funnel_event",
  {
    id: text("id")
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    eventId: text("event_id").notNull(),
    occurredAt: timestamp("occurred_at").defaultNow().notNull(),
    eventName: text("event_name").notNull(),
    sessionId: text("session_id").notNull(),
    applicationId: text("application_id").references(() => application.id, { onDelete: "set null" }),
    nationalityCode: text("nationality_code"),
    serviceId: text("service_id"),
    /** ISO2 from a trusted edge geo header, else nationality. Never PII. */
    countryCode: text("country_code"),
    /** mobile | tablet | desktop from User-Agent. */
    deviceType: text("device_type"),
    metadata: jsonb("metadata"),
    source: text("source").notNull(),
    failureReason: text("failure_reason"),
  },
  (t) => [
    uniqueIndex("analytics_funnel_event_eventId_uidx").on(t.eventId),
    uniqueIndex("analytics_funnel_event_payment_succeeded_app_uidx")
      .on(t.applicationId)
      .where(paymentSucceededApplicationUniqueWhere),
    index("analytics_funnel_event_occurredAt_idx").on(t.occurredAt),
    index("analytics_funnel_event_eventName_idx").on(t.eventName),
    index("analytics_funnel_event_applicationId_idx").on(t.applicationId),
    index("analytics_funnel_event_sessionId_idx").on(t.sessionId),
    index("analytics_funnel_event_countryCode_idx").on(t.countryCode),
    index("analytics_funnel_event_deviceType_idx").on(t.deviceType),
  ],
);

export const analyticsFunnelEventRelations = relations(analyticsFunnelEvent, ({ one }) => ({
  application: one(application, {
    fields: [analyticsFunnelEvent.applicationId],
    references: [application.id],
  }),
}));
