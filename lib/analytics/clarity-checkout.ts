import { readClarity } from "@/lib/analytics/clarity";

export type TClarityCheckoutProvider = "fincra" | "ziina";

export type TClarityCheckoutEvent =
  | "checkout_open"
  | "widget_opened"
  | "widget_closed"
  | "widget_launch_failed"
  | "widget_timeout"
  | "fallback_hosted"
  | "hosted_redirect"
  | "3ds_started"
  | "3ds_finished";

export type TClarityCheckoutContext = {
  path?: "inline" | "hosted";
  inApp?: string;
};

let lastSignature: string | null = null;

/**
 * Clarity event plus tags for the checkout widget. No payment amounts or personal data.
 * Fires once per provider/event transition so retries of the same state do not duplicate.
 */
export const trackClarityCheckout = (
  event: TClarityCheckoutEvent,
  provider: TClarityCheckoutProvider,
  context?: TClarityCheckoutContext,
): void => {
  const path = context?.path;
  const inApp = context?.inApp;
  const signature =
    path || inApp ? `${provider}:${event}:${path ?? ""}:${inApp ?? ""}` : `${provider}:${event}`;
  if (signature === lastSignature) return;

  const clarity = readClarity();
  if (!clarity) return;
  lastSignature = signature;
  clarity("event", event);
  clarity("set", "checkout_event", event);
  clarity("set", "checkout_provider", provider);
  if (path) clarity("set", "checkout_path", path);
  if (inApp) clarity("set", "in_app_browser", inApp);
};

export const resetClarityCheckoutTrackingForTests = (): void => {
  lastSignature = null;
};
