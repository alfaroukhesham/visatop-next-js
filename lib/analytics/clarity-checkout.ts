import { readClarity } from "@/lib/analytics/clarity";

export type TClarityCheckoutProvider = "fincra" | "ziina";

export type TClarityCheckoutEvent =
  | "checkout_open"
  | "widget_opened"
  | "widget_closed"
  | "widget_launch_failed"
  | "widget_rendered"
  | "widget_timeout"
  | "fallback_hosted"
  | "hosted_redirect"
  | "3ds_started"
  | "3ds_finished";

export type TClarityCheckoutContext = {
  path?: "inline" | "hosted";
  inApp?: string;
  /** Milliseconds from initialize (or iframe load) until the widget painted. */
  renderMs?: number;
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
  const renderMs =
    typeof context?.renderMs === "number" && Number.isFinite(context.renderMs) && context.renderMs >= 0
      ? Math.round(context.renderMs)
      : undefined;
  const base =
    path || inApp ? `${provider}:${event}:${path ?? ""}:${inApp ?? ""}` : `${provider}:${event}`;
  const signature = renderMs === undefined ? base : `${base}:${renderMs}`;
  if (signature === lastSignature) return;

  const clarity = readClarity();
  if (!clarity) return;
  lastSignature = signature;
  clarity("event", event);
  clarity("set", "checkout_event", event);
  clarity("set", "checkout_provider", provider);
  if (path) clarity("set", "checkout_path", path);
  if (inApp) clarity("set", "in_app_browser", inApp);
  if (renderMs !== undefined) clarity("set", "widget_render_ms", String(renderMs));
};

export const resetClarityCheckoutTrackingForTests = (): void => {
  lastSignature = null;
};
