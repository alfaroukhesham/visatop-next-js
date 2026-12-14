import { sendFunnelBeacon } from "@/lib/analytics/funnel-beacon-client";
import type { TCheckoutWidgetFunnelEvent } from "@/lib/analytics/funnel-event-names";
import type { TCheckoutWidgetPath, TCheckoutWidgetProvider } from "@/lib/analytics/funnel-event-metadata";

/** Persist a checkout widget signal on the existing analytics beacon. */
export const persistCheckoutWidgetEvent = (params: {
  event: TCheckoutWidgetFunnelEvent;
  applicationId: string;
  provider: TCheckoutWidgetProvider;
  inAppBrowser: string;
  checkoutPath: TCheckoutWidgetPath;
  elapsedMs?: number;
}): void => {
  const applicationId = params.applicationId.trim();
  if (!applicationId) return;
  sendFunnelBeacon(params.event, {
    applicationId,
    provider: params.provider,
    inAppBrowser: params.inAppBrowser,
    checkoutPath: params.checkoutPath,
    elapsedMs: params.elapsedMs,
  });
};
