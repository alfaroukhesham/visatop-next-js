import { trackClarityCheckout, type TClarityCheckoutEvent } from "@/lib/analytics/clarity-checkout";
import type { TCheckoutWidgetFunnelEvent } from "@/lib/analytics/funnel-event-names";
import { persistCheckoutWidgetEvent } from "@/lib/payments/checkout-widget-event";
import type { TInAppBrowser } from "@/lib/payments/in-app-browser";

export type TFincraCheckoutPath = "inline" | "hosted";

export type TFincraCheckoutReportEvent =
  | "widget_launch_failed"
  | "widget_rendered"
  | "widget_timeout"
  | "script_failed"
  | "fallback_hosted"
  | "hosted_redirect";

const clarityEventFor = (event: TFincraCheckoutReportEvent): TClarityCheckoutEvent => {
  if (event === "script_failed") return "widget_launch_failed";
  return event;
};

const isPersistedCheckoutEvent = (
  event: TFincraCheckoutReportEvent,
): event is TCheckoutWidgetFunnelEvent =>
  event === "widget_rendered" ||
  event === "widget_timeout" ||
  event === "widget_launch_failed" ||
  event === "script_failed";

/**
 * Widget launch failures, timeouts, and which checkout path ran.
 * Tags stay coarse: no amounts, emails, or payment links.
 */
export const reportFincraCheckout = (params: {
  event: TFincraCheckoutReportEvent;
  path: TFincraCheckoutPath;
  inApp: TInAppBrowser | null;
  applicationId?: string;
  elapsedMs?: number;
}): void => {
  const inApp = params.inApp ?? "none";
  const elapsedMs =
    params.event === "widget_rendered" && params.elapsedMs !== undefined ? params.elapsedMs : undefined;
  trackClarityCheckout(clarityEventFor(params.event), "fincra", {
    path: params.path,
    inApp,
    ...(elapsedMs !== undefined ? { renderMs: elapsedMs } : {}),
  });
  if (isPersistedCheckoutEvent(params.event) && params.applicationId) {
    persistCheckoutWidgetEvent({
      event: params.event,
      applicationId: params.applicationId,
      provider: "fincra",
      inAppBrowser: inApp,
      checkoutPath: params.path,
      ...(elapsedMs !== undefined ? { elapsedMs } : {}),
    });
  }
  if (params.event === "widget_rendered") return;
  const level = params.event === "hosted_redirect" || params.event === "fallback_hosted" ? "info" : "warning";
  void import("@sentry/nextjs")
    .then((Sentry) => {
      Sentry.captureMessage(`fincra.checkout.${params.event}`, {
        level,
        tags: {
          payment_provider: "fincra",
          checkout_path: params.path,
          in_app_browser: inApp,
          fincra_checkout_event: params.event,
        },
      });
    })
    .catch(() => undefined);
};
