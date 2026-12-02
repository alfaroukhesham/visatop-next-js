import { readClarity } from "@/lib/analytics/clarity";

export type TClarityCheckoutProvider = "fincra" | "ziina";

export type TClarityCheckoutEvent =
  | "checkout_open"
  | "widget_opened"
  | "widget_closed"
  | "3ds_started"
  | "3ds_finished";

let lastSignature: string | null = null;

/**
 * Clarity event plus tags for the checkout widget. No payment amounts or personal data.
 * Fires once per provider/event transition so retries of the same state do not duplicate.
 */
export const trackClarityCheckout = (
  event: TClarityCheckoutEvent,
  provider: TClarityCheckoutProvider,
): void => {
  const signature = `${provider}:${event}`;
  if (signature === lastSignature) return;

  const clarity = readClarity();
  if (!clarity) return;
  lastSignature = signature;
  clarity("event", event);
  clarity("set", "checkout_event", event);
  clarity("set", "checkout_provider", provider);
};

export const resetClarityCheckoutTrackingForTests = (): void => {
  lastSignature = null;
};
