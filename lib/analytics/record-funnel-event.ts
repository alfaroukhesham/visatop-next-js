import { analyticsFunnelEvent, paymentSucceededApplicationUniqueWhere } from "@/lib/db/schema";
import type { DbTransaction } from "@/lib/db";
import { APPLY_FUNNEL_EVENTS } from "@/lib/analytics/apply-funnel";
import { sanitizeAnalyticsDeviceType, type TAnalyticsDeviceType } from "@/lib/analytics/device-type";
import { funnelEventMetadataFromFields } from "@/lib/analytics/funnel-event-metadata";
import { isCheckoutLifecycleFunnelEvent } from "@/lib/analytics/checkout-lifecycle-events";
import { checkoutLifecycleMetadataFromFields } from "@/lib/analytics/checkout-lifecycle-metadata";
import {
  isCheckoutWidgetFunnelEvent,
  isPersistableFunnelEvent,
  paymentSucceededDedupEventId,
  shouldSkipClientFunnelPersist,
} from "@/lib/analytics/funnel-event-names";
import { analyticsCountryForFunnelEvent } from "@/lib/analytics/geo-country";
import { isForeignKeyViolation, isUniqueViolation } from "@/lib/db/pg-errors";
import { logger } from "@/lib/logger";

export type TRecordFunnelEventInput = {
  eventId: string;
  eventName: string;
  sessionId: string;
  applicationId?: string | null;
  nationalityCode?: string | null;
  serviceId?: string | null;
  countryCode?: string | null;
  deviceType?: TAnalyticsDeviceType | string | null;
  failureReason?: string | null;
  errorCode?: string | null;
  httpStatus?: number | null;
  reason?: string | null;
  provider?: string | null;
  inAppBrowser?: string | null;
  checkoutPath?: string | null;
  elapsedMs?: number | null;
  durationSeconds?: number | null;
  inputStarted?: boolean | null;
  formCompleted?: boolean | null;
  persisted?: boolean | null;
  paymentMethodType?: string | null;
  exitReason?: string | null;
  source: "client" | "server";
  occurredAt?: Date;
};

export type TRecordFunnelEventResult = {
  stored: boolean;
  reason: "stored" | "skipped" | "duplicate" | "invalid_application" | "error";
};

const insertRow = async (
  tx: DbTransaction,
  input: TRecordFunnelEventInput,
): Promise<Array<{ eventId: string }>> => {
  const applicationId = input.applicationId ?? null;
  const dedupeOnApplication =
    input.eventName === APPLY_FUNNEL_EVENTS.paymentSucceeded && applicationId !== null;
  const inserted = tx.insert(analyticsFunnelEvent).values({
    eventId: dedupeOnApplication ? paymentSucceededDedupEventId(applicationId) : input.eventId,
    eventName: input.eventName,
    sessionId: input.sessionId,
    applicationId,
    nationalityCode: input.nationalityCode ?? null,
    serviceId: input.serviceId ?? null,
    countryCode: analyticsCountryForFunnelEvent({
      geoCountry: input.countryCode,
      nationalityCode: input.nationalityCode,
    }),
    deviceType: sanitizeAnalyticsDeviceType(input.deviceType),
    failureReason: input.failureReason ?? input.reason ?? null,
    metadata: (() => {
      const base = funnelEventMetadataFromFields({
        errorCode: input.errorCode,
        httpStatus: input.httpStatus,
        reason: input.reason ?? input.failureReason,
        ...(isCheckoutWidgetFunnelEvent(input.eventName)
          ? {
              provider: input.provider,
              inAppBrowser: input.inAppBrowser,
              checkoutPath: input.checkoutPath,
              elapsedMs: input.elapsedMs,
            }
          : {}),
      });
      const checkout = isCheckoutLifecycleFunnelEvent(input.eventName)
        ? checkoutLifecycleMetadataFromFields({
            durationSeconds: input.durationSeconds,
            inputStarted: input.inputStarted,
            formCompleted: input.formCompleted,
            persisted: input.persisted,
            exitReason: input.exitReason,
            paymentMethodType: input.paymentMethodType,
          })
        : null;
      if (!base && !checkout) return null;
      return { ...(base ?? {}), ...(checkout ?? {}) };
    })(),
    source: input.source,
    occurredAt: input.occurredAt ?? new Date(),
  });
  const conflict = dedupeOnApplication
    ? inserted.onConflictDoNothing({
        target: analyticsFunnelEvent.applicationId,
        where: paymentSucceededApplicationUniqueWhere,
      })
    : inserted.onConflictDoNothing({ target: analyticsFunnelEvent.eventId });
  return conflict.returning({ eventId: analyticsFunnelEvent.eventId });
};

/** Nested `tx.transaction` is a SAVEPOINT — analytics errors must not abort the parent. */
const insertInSavepoint = async (
  tx: DbTransaction,
  input: TRecordFunnelEventInput,
): Promise<Array<{ eventId: string }>> => {
  if (typeof tx.transaction !== "function") {
    return insertRow(tx, input);
  }
  return tx.transaction(async (sp) => insertRow(sp, input));
};

/** Insert a funnel row. Never throws — parent mutations must not fail on analytics. */
export const recordFunnelEvent = async (
  tx: DbTransaction,
  input: TRecordFunnelEventInput,
): Promise<TRecordFunnelEventResult> => {
  if (!isPersistableFunnelEvent(input.eventName)) {
    return { stored: false, reason: "skipped" };
  }
  if (input.source === "client" && shouldSkipClientFunnelPersist(input.eventName)) {
    return { stored: false, reason: "skipped" };
  }
  try {
    const rows = await insertInSavepoint(tx, input);
    return rows.length > 0
      ? { stored: true, reason: "stored" }
      : { stored: false, reason: "duplicate" };
  } catch (err) {
    if (isUniqueViolation(err)) {
      return { stored: false, reason: "duplicate" };
    }
    if (isForeignKeyViolation(err) && input.applicationId) {
      try {
        const rows = await insertInSavepoint(tx, { ...input, applicationId: null });
        return rows.length > 0
          ? { stored: true, reason: "invalid_application" }
          : { stored: false, reason: "duplicate" };
      } catch (retryErr) {
        if (isUniqueViolation(retryErr)) {
          return { stored: false, reason: "duplicate" };
        }
        logger.warn({ err: retryErr, eventName: input.eventName }, "funnel event insert failed");
        return { stored: false, reason: "error" };
      }
    }
    logger.warn({ err, eventName: input.eventName }, "funnel event insert failed");
    return { stored: false, reason: "error" };
  }
};
