-- Stripe webhook health key. Payment rows already store provider as text, so no payment columns change.
-- Expand-contract: the previous slot ignores the new key; the new app records Stripe webhook time.

INSERT INTO "platform_setting" ("key", "value")
VALUES ('last_webhook_received_at_stripe', '')
ON CONFLICT ("key") DO NOTHING;--> statement-breakpoint

DROP POLICY IF EXISTS "platform_setting_select_webhook_health" ON "platform_setting";--> statement-breakpoint
DROP POLICY IF EXISTS "platform_setting_system_update_webhook_health" ON "platform_setting";--> statement-breakpoint

CREATE POLICY "platform_setting_select_webhook_health" ON "platform_setting"
  FOR SELECT
  USING (
    app_actor_type() = 'admin'
    AND app_has_permission('settings.read')
    AND "key" IN (
      'last_webhook_received_at_ziina',
      'last_webhook_received_at_paddle',
      'last_webhook_received_at_fincra',
      'last_webhook_received_at_stripe'
    )
  );--> statement-breakpoint

CREATE POLICY "platform_setting_system_update_webhook_health" ON "platform_setting"
  FOR UPDATE
  USING (
    app_actor_type() = 'system'
    AND "key" IN (
      'last_webhook_received_at_ziina',
      'last_webhook_received_at_paddle',
      'last_webhook_received_at_fincra',
      'last_webhook_received_at_stripe'
    )
  )
  WITH CHECK (
    "key" IN (
      'last_webhook_received_at_ziina',
      'last_webhook_received_at_paddle',
      'last_webhook_received_at_fincra',
      'last_webhook_received_at_stripe'
    )
  );
