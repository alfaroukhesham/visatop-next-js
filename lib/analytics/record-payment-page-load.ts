import { and, eq } from "drizzle-orm";
import type { DbTransaction } from "@/lib/db";
import { analyticsFunnelEvent } from "@/lib/db/schema";
import { CHECKOUT_LIFECYCLE_EVENTS } from "@/lib/analytics/checkout-lifecycle-events";
import { serverFunnelEventId } from "@/lib/analytics/funnel-event-names";
import {
  recordFunnelEvent,
  type TRecordFunnelEventInput,
  type TRecordFunnelEventResult,
} from "@/lib/analytics/record-funnel-event";
import type { TAnalyticsDeviceType } from "@/lib/analytics/device-type";

type TRecordFn = (
  tx: DbTransaction,
  input: TRecordFunnelEventInput,
) => Promise<TRecordFunnelEventResult>;

export type TRecordPaymentPageLoadInput = {
  applicationId: string;
  nationalityCode?: string | null;
  serviceId?: string | null;
  countryCode?: string | null;
  deviceType?: TAnalyticsDeviceType | string | null;
  record?: TRecordFn;
};

const reopenEventId = (applicationId: string): string => {
  const suffix =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  return `server:${applicationId}:payment_page_reopened:${suffix}`.slice(0, 80);
};

/** Server-side payment page open/reopen. Works with DNT and ad blockers. Never throws. */
export const recordPaymentPageLoad = async (
  tx: DbTransaction,
  input: TRecordPaymentPageLoadInput,
): Promise<{ eventName: string; result: TRecordFunnelEventResult }> => {
  const record = input.record ?? recordFunnelEvent;
  let alreadyLoaded = false;
  try {
    const existing = await tx
      .select({ eventId: analyticsFunnelEvent.eventId })
      .from(analyticsFunnelEvent)
      .where(
        and(
          eq(analyticsFunnelEvent.applicationId, input.applicationId),
          eq(analyticsFunnelEvent.eventName, CHECKOUT_LIFECYCLE_EVENTS.paymentPageLoaded),
          eq(analyticsFunnelEvent.source, "server"),
        ),
      )
      .limit(1);
    alreadyLoaded = existing.length > 0;
  } catch {
    alreadyLoaded = false;
  }

  const eventName = alreadyLoaded
    ? CHECKOUT_LIFECYCLE_EVENTS.paymentPageReopened
    : CHECKOUT_LIFECYCLE_EVENTS.paymentPageLoaded;
  const eventId = alreadyLoaded
    ? reopenEventId(input.applicationId)
    : serverFunnelEventId(input.applicationId, CHECKOUT_LIFECYCLE_EVENTS.paymentPageLoaded);

  const result = await record(tx, {
    eventId,
    eventName,
    sessionId: `server:${input.applicationId}`,
    applicationId: input.applicationId,
    nationalityCode: input.nationalityCode,
    serviceId: input.serviceId,
    countryCode: input.countryCode,
    deviceType: input.deviceType,
    source: "server",
  });
  return { eventName, result };
};
