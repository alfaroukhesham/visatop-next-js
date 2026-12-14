import { trackClarityCheckout, type TClarityCheckoutEvent } from "@/lib/analytics/clarity-checkout";
import type { TInAppBrowser } from "@/lib/payments/in-app-browser";

export type TFincraCheckoutPath = "inline" | "hosted";

export type TFincraCheckoutReportEvent =
  | "widget_launch_failed"
  | "widget_timeout"
  | "script_failed"
  | "fallback_hosted"
  | "hosted_redirect";

const clarityEventFor = (event: TFincraCheckoutReportEvent): TClarityCheckoutEvent => {
  if (event === "script_failed") return "widget_launch_failed";
  return event;
};

/**
 * Widget launch failures, timeouts, and which checkout path ran.
 * Tags stay coarse: no amounts, emails, or payment links.
 */
export const reportFincraCheckout = (params: {
  event: TFincraCheckoutReportEvent;
  path: TFincraCheckoutPath;
  inApp: TInAppBrowser | null;
}): void => {
  const inApp = params.inApp ?? "none";
  trackClarityCheckout(clarityEventFor(params.event), "fincra", {
    path: params.path,
    inApp,
  });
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
