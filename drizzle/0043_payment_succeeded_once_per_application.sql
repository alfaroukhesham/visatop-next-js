-- One payment_succeeded row per application.
-- Existing revisits (new event_id each page view) are deleted down to the
-- earliest occurred_at, then id, before the partial unique index is created.
-- Null application_id rows are left in place; the index does not cover them.
-- Additive: no column or table is dropped.

DELETE FROM "analytics_funnel_event" AS dup
WHERE dup."event_name" = 'payment_succeeded'
  AND dup."application_id" IS NOT NULL
  AND dup."id" <> (
    SELECT keep."id"
    FROM "analytics_funnel_event" AS keep
    WHERE keep."event_name" = 'payment_succeeded'
      AND keep."application_id" = dup."application_id"
    ORDER BY keep."occurred_at" ASC, keep."id" ASC
    LIMIT 1
  );
--> statement-breakpoint
CREATE UNIQUE INDEX "analytics_funnel_event_payment_succeeded_app_uidx"
  ON "analytics_funnel_event" ("application_id")
  WHERE "event_name" = 'payment_succeeded' AND "application_id" IS NOT NULL;
