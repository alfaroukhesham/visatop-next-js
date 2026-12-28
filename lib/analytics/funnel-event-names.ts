import { APPLY_FUNNEL_EVENTS } from "@/lib/analytics/apply-funnel";
import {
  CHECKOUT_LIFECYCLE_EVENTS,
  isCheckoutLifecycleFunnelEvent,
} from "@/lib/analytics/checkout-lifecycle-events";
import {
  sanitizeCheckoutBoolean,
  sanitizeCheckoutDurationSeconds,
  sanitizeCheckoutExitReason,
  sanitizeCheckoutPaymentMethodType,
  type TCheckoutExitReason,
  type TCheckoutPaymentMethodType,
} from "@/lib/analytics/checkout-lifecycle-metadata";
import {
  sanitizeCheckoutWidgetElapsedMs,
  sanitizeCheckoutWidgetInApp,
  sanitizeCheckoutWidgetPath,
  sanitizeCheckoutWidgetProvider,
  sanitizeFunnelErrorCode,
  sanitizeFunnelHttpStatus,
  sanitizeFunnelReason,
  type TCheckoutWidgetInApp,
  type TCheckoutWidgetPath,
  type TCheckoutWidgetProvider,
} from "@/lib/analytics/funnel-event-metadata";
import { GUEST_LINK_EVENTS } from "@/lib/analytics/guest-link-events";
import {
  DOCUMENT_UPLOAD_CANCELLED,
  DOCUMENT_UPLOAD_FAILED,
} from "@/lib/analytics/upload-funnel-event";

export const FUNNEL_CHECKOUT_CREATED = "checkout_created";

export const CHECKOUT_WIDGET_FUNNEL_EVENTS = [
  "widget_rendered",
  "widget_timeout",
  "widget_launch_failed",
  "script_failed",
] as const;

export type TCheckoutWidgetFunnelEvent = (typeof CHECKOUT_WIDGET_FUNNEL_EVENTS)[number];

const CHECKOUT_WIDGET_FUNNEL_EVENT_SET = new Set<string>(CHECKOUT_WIDGET_FUNNEL_EVENTS);

export const isCheckoutWidgetFunnelEvent = (eventName: string): eventName is TCheckoutWidgetFunnelEvent =>
  CHECKOUT_WIDGET_FUNNEL_EVENT_SET.has(eventName);

const APPLY_PERSISTABLE = Object.values(APPLY_FUNNEL_EVENTS).filter(
  (name) => name !== APPLY_FUNNEL_EVENTS.purchase,
);

const PERSISTABLE = new Set<string>([
  ...APPLY_PERSISTABLE,
  FUNNEL_CHECKOUT_CREATED,
  DOCUMENT_UPLOAD_FAILED,
  DOCUMENT_UPLOAD_CANCELLED,
  ...CHECKOUT_WIDGET_FUNNEL_EVENTS,
  ...Object.values(CHECKOUT_LIFECYCLE_EVENTS),
  ...Object.values(GUEST_LINK_EVENTS),
]);

export const isPersistableFunnelEvent = (eventName: string): boolean =>
  PERSISTABLE.has(eventName);

const CLIENT_FUNNEL_PERSIST_SKIP = new Set<string>([
  APPLY_FUNNEL_EVENTS.visaSelected,
  CHECKOUT_LIFECYCLE_EVENTS.paymentPageLoaded,
  CHECKOUT_LIFECYCLE_EVENTS.paymentPageReopened,
]);

/**
 * Chooser fires visa_selected before an application exists; server create is canonical.
 * Payment page load/reopen are recorded on the server so a client beacon cannot plant them.
 */
export const shouldSkipClientFunnelPersist = (eventName: string): boolean =>
  CLIENT_FUNNEL_PERSIST_SKIP.has(eventName);

export const serverFunnelEventId = (applicationId: string, eventName: string): string =>
  `server:${applicationId}:${eventName}`;

/** One analytics row per application, whatever tab, device, or session sent it. */
export const paymentSucceededDedupEventId = (applicationId: string): string =>
  `payment_succeeded:${applicationId}`;

const SESSION_ID_RE = /^[A-Za-z0-9:_-]{8,80}$/;
const EVENT_ID_RE = /^[A-Za-z0-9:_-]{8,80}$/;
const OPTIONAL_ID_RE = /^[A-Za-z0-9:_-]{1,80}$/;

const FAILURE_REASON_RE =
  /^(timeout|cancelled|file_type|too_large|network|server|corrupt_file|pdf_not_single_page|rate_limited|session_auth|rejected)$/;

export type TBeaconPayload = {
  eventId: string;
  eventName: string;
  sessionId: string;
  applicationId?: string | null;
  nationalityCode?: string | null;
  serviceId?: string | null;
  failureReason?: string | null;
  errorCode?: string;
  httpStatus?: number;
  reason?: string;
  provider?: TCheckoutWidgetProvider;
  inAppBrowser?: TCheckoutWidgetInApp;
  checkoutPath?: TCheckoutWidgetPath;
  elapsedMs?: number;
  durationSeconds?: number;
  inputStarted?: boolean;
  formCompleted?: boolean;
  persisted?: boolean;
  paymentMethodType?: TCheckoutPaymentMethodType;
  exitReason?: TCheckoutExitReason;
};

export type TParseBeaconResult =
  | { ok: true; data: TBeaconPayload }
  | { ok: false; message: string };

const FORBIDDEN_KEYS = new Set([
  "email",
  "guestEmail",
  "fullName",
  "passport",
  "passportNumber",
  "phone",
  "address",
  "filename",
  "fileName",
  "file_name",
  "originalFilename",
  "original_filename",
  "cardNumber",
  "card_number",
  "cvc",
  "cvv",
  "pan",
  "iban",
]);

export const parseBeaconPayload = (raw: unknown): TParseBeaconResult => {
  if (typeof raw !== "object" || raw === null) {
    return { ok: false, message: "Invalid body" };
  }
  const rec = raw as Record<string, unknown>;
  for (const key of Object.keys(rec)) {
    if (FORBIDDEN_KEYS.has(key)) {
      return { ok: false, message: "PII fields are not allowed" };
    }
  }
  const eventId = typeof rec.eventId === "string" ? rec.eventId.trim() : "";
  const eventName = typeof rec.eventName === "string" ? rec.eventName.trim() : "";
  const sessionId = typeof rec.sessionId === "string" ? rec.sessionId.trim() : "";
  if (!EVENT_ID_RE.test(eventId) || !SESSION_ID_RE.test(sessionId)) {
    return { ok: false, message: "Invalid eventId or sessionId" };
  }
  if (!isPersistableFunnelEvent(eventName)) {
    return { ok: false, message: "Unknown event name" };
  }
  const applicationId =
    typeof rec.applicationId === "string" && rec.applicationId.trim()
      ? rec.applicationId.trim()
      : null;
  const nationalityCode =
    typeof rec.nationalityCode === "string" && rec.nationalityCode.trim()
      ? rec.nationalityCode.trim().toUpperCase()
      : null;
  const serviceId =
    typeof rec.serviceId === "string" && rec.serviceId.trim() ? rec.serviceId.trim() : null;
  if (applicationId && !OPTIONAL_ID_RE.test(applicationId)) {
    return { ok: false, message: "Invalid applicationId" };
  }
  if (nationalityCode && !/^[A-Z]{2}$/.test(nationalityCode)) {
    return { ok: false, message: "Invalid nationalityCode" };
  }
  if (serviceId && !OPTIONAL_ID_RE.test(serviceId)) {
    return { ok: false, message: "Invalid serviceId" };
  }
  const failureRaw = typeof rec.failureReason === "string" ? rec.failureReason.trim() : "";
  const failureReason = FAILURE_REASON_RE.test(failureRaw) ? failureRaw : null;
  const errorCode = sanitizeFunnelErrorCode(rec.errorCode ?? rec.error_code);
  const httpStatus = sanitizeFunnelHttpStatus(rec.httpStatus ?? rec.http_status);
  const reason = sanitizeFunnelReason(rec.reason ?? rec.failure_reason ?? failureReason);
  const checkoutWidget = isCheckoutWidgetFunnelEvent(eventName);
  const provider = checkoutWidget ? sanitizeCheckoutWidgetProvider(rec.provider) : undefined;
  const inAppBrowser = checkoutWidget
    ? sanitizeCheckoutWidgetInApp(rec.inAppBrowser ?? rec.in_app_browser)
    : undefined;
  const checkoutPath = checkoutWidget
    ? sanitizeCheckoutWidgetPath(rec.checkoutPath ?? rec.checkout_path)
    : undefined;
  const elapsedMs = checkoutWidget
    ? sanitizeCheckoutWidgetElapsedMs(rec.elapsedMs ?? rec.elapsed_ms)
    : undefined;
  const checkoutLifecycle = isCheckoutLifecycleFunnelEvent(eventName);
  const durationSeconds = checkoutLifecycle
    ? sanitizeCheckoutDurationSeconds(rec.durationSeconds ?? rec.duration_seconds)
    : undefined;
  const inputStarted = checkoutLifecycle
    ? sanitizeCheckoutBoolean(rec.inputStarted ?? rec.input_started)
    : undefined;
  const formCompleted = checkoutLifecycle
    ? sanitizeCheckoutBoolean(rec.formCompleted ?? rec.form_completed)
    : undefined;
  const persisted = checkoutLifecycle
    ? sanitizeCheckoutBoolean(rec.persisted)
    : undefined;
  const paymentMethodType = checkoutLifecycle
    ? sanitizeCheckoutPaymentMethodType(rec.paymentMethodType ?? rec.payment_method_type)
    : undefined;
  const exitReason = checkoutLifecycle
    ? sanitizeCheckoutExitReason(rec.exitReason ?? rec.exit_reason ?? rec.reason)
    : undefined;
  return {
    ok: true,
    data: {
      eventId,
      eventName,
      sessionId,
      applicationId,
      nationalityCode,
      serviceId,
      failureReason,
      ...(errorCode ? { errorCode } : {}),
      ...(httpStatus !== undefined ? { httpStatus } : {}),
      ...(reason && !checkoutLifecycle ? { reason } : {}),
      ...(provider ? { provider } : {}),
      ...(inAppBrowser ? { inAppBrowser } : {}),
      ...(checkoutPath ? { checkoutPath } : {}),
      ...(elapsedMs !== undefined ? { elapsedMs } : {}),
      ...(durationSeconds !== undefined ? { durationSeconds } : {}),
      ...(inputStarted !== undefined ? { inputStarted } : {}),
      ...(formCompleted !== undefined ? { formCompleted } : {}),
      ...(persisted !== undefined ? { persisted } : {}),
      ...(paymentMethodType ? { paymentMethodType } : {}),
      ...(exitReason ? { exitReason } : {}),
    },
  };
};
