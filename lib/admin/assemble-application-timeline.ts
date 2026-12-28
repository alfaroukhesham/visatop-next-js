import { APPLY_FUNNEL_EVENTS } from "@/lib/analytics/apply-funnel";
import {
  CHECKOUT_LIFECYCLE_LABELS,
  isCheckoutLifecycleFunnelEvent,
} from "@/lib/analytics/checkout-lifecycle-events";
import { FUNNEL_CHECKOUT_CREATED } from "@/lib/analytics/funnel-event-names";
import { ADMIN_FUNNEL_STEPS, EXTRA_FUNNEL_STEPS } from "@/lib/analytics/funnel-metrics";
import { DOCUMENT_UPLOAD_FAILED } from "@/lib/analytics/upload-funnel-event";
import { DOCUMENT_STATUS, EXTRACTION_STATUS } from "@/lib/apply/document-type-constants";
import { formatMinorUnitsAmount } from "@/lib/pricing/format-minor-units";

export { CHECKOUT_LIFECYCLE_EVENTS } from "@/lib/analytics/checkout-lifecycle-events";

const DETAILS_SAVED_MIN_DELTA_MS = 2000;

const FUNNEL_LABELS = new Map<string, string>([
  ...ADMIN_FUNNEL_STEPS.map((step) => [step.eventName, step.label] as const),
  ...EXTRA_FUNNEL_STEPS.map((step) => [step.eventName, step.label] as const),
  [FUNNEL_CHECKOUT_CREATED, "Checkout created"],
]);

const DOCUMENT_FUNNEL_OVERLAP = new Set<string>([
  APPLY_FUNNEL_EVENTS.passportUploaded,
  APPLY_FUNNEL_EVENTS.passportUploadSucceeded,
  APPLY_FUNNEL_EVENTS.photoUploaded,
  APPLY_FUNNEL_EVENTS.bankStatementUploaded,
  APPLY_FUNNEL_EVENTS.otherDocsUploaded,
]);

export type TTimelineApplication = {
  id: string;
  travelerIndex: number;
  travelerRole: string;
  createdAt: Date;
  updatedAt: Date;
};

export type TTimelineDocument = {
  id: string;
  applicationId: string;
  documentType: string | null;
  status: string | null;
  createdAt: Date;
};

export type TTimelineExtraction = {
  id: string;
  applicationId: string;
  documentType: string | null;
  status: string;
  startedAt: Date;
  finishedAt: Date | null;
};

export type TTimelinePayment = {
  id: string;
  provider: string;
  status: string;
  amount: bigint;
  currency: string;
  createdAt: Date;
};

export type TTimelineQuote = {
  id: string;
  currency: string;
  totalAmount: bigint;
  lockedAt: Date | null;
  createdAt: Date;
};

export type TTimelinePaymentEvent = {
  id: string;
  type: string;
  status: string | null;
  receivedAt: Date;
};

export type TTimelineEmail = {
  id: string;
  kind: string;
  createdAt: Date;
};

export type TTimelineFunnelEvent = {
  id: string;
  applicationId: string | null;
  eventName: string;
  occurredAt: Date;
  metadata: unknown;
};

export type TAssembleApplicationTimelineInput = {
  applications: TTimelineApplication[];
  partyUpdatedAt: Date | null;
  documents: TTimelineDocument[];
  extractions: TTimelineExtraction[];
  payments: TTimelinePayment[];
  quotes: TTimelineQuote[];
  paymentEvents: TTimelinePaymentEvent[];
  emails: TTimelineEmail[];
  funnelEvents: TTimelineFunnelEvent[];
};

export type TApplicationTimelineTone = "default" | "alert";

export type TApplicationTimelineItem = {
  id: string;
  at: Date;
  title: string;
  detail: string | null;
  travellerLabel: string | null;
  tone: TApplicationTimelineTone;
};

const TIMELINE_DETAIL_LABELS: Record<string, string> = {
  file_too_large: "File too large",
  apple_pay: "Apple Pay",
  google_pay: "Google Pay",
  amazon_pay: "Amazon Pay",
  paypal: "PayPal",
  klarna: "Klarna",
  card: "Card",
  link: "Link",
  route_change: "Left checkout",
  pagehide: "Tab closed",
  needs_manual: "Needs manual review",
  blocked_invalid_doc: "Blocked: invalid document",
  rejected: "Rejected",
  retained: "Retained",
  uploaded_temp: "Uploaded",
  succeeded: "Succeeded",
  failed: "Failed",
  started: "Started",
  running: "Running",
  not_started: "Not started",
  checkout_created: "Checkout created",
  unpaid: "Unpaid",
  paid: "Paid",
  refund_pending: "Refund pending",
  refunded: "Refunded",
  timeout: "Timed out",
  cancelled: "Cancelled",
  network_error: "Network error",
  server_error: "Server error",
  upload_rejected: "Upload rejected",
  upload_failed: "Upload failed",
  file_type: "Unsupported file type",
  corrupt_file: "Corrupt file",
  pdf_not_single_page: "PDF is not a single page",
  rate_limited: "Rate limited",
  session_auth: "Session expired",
  payment_receipt: "Payment receipt",
  stripe: "Stripe",
  ziina: "Ziina",
  fincra: "Fincra",
  paddle: "Paddle",
};

const ALERT_EXTRACTION_STATUSES = new Set<string>([
  EXTRACTION_STATUS.NEEDS_MANUAL,
  EXTRACTION_STATUS.BLOCKED_INVALID_DOC,
  EXTRACTION_STATUS.FAILED,
]);

const ALERT_PAYMENT_STATUSES = new Set<string>(["failed", "mismatch"]);

const ALERT_WEBHOOK_STATUSES = new Set<string>([
  "failed",
  "failure",
  "declined",
  "expired",
  "canceled",
  "cancelled",
  "error",
]);

const ALERT_FUNNEL_EVENTS = new Set<string>([
  APPLY_FUNNEL_EVENTS.passportUploadFailed,
  APPLY_FUNNEL_EVENTS.ocrReviewRequired,
  DOCUMENT_UPLOAD_FAILED,
  "widget_timeout",
  "widget_launch_failed",
  "script_failed",
  "link_after_auth_fail",
]);

export const humanizeTimelineToken = (raw: string): string => {
  const key = raw.trim();
  if (!key) return raw;
  const mapped = TIMELINE_DETAIL_LABELS[key] ?? TIMELINE_DETAIL_LABELS[key.toLowerCase()];
  if (mapped) return mapped;
  const spaced = key.replaceAll("_", " ").replaceAll(".", " ").replaceAll("-", " ").trim();
  if (!spaced) return raw;
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
};

const timelineToneForAlert = (alert: boolean): TApplicationTimelineTone =>
  alert ? "alert" : "default";

const travellerLabelFor = (
  applications: TTimelineApplication[],
  applicationId: string | null | undefined,
): string | null => {
  if (applications.length < 2 || !applicationId) return null;
  const app = applications.find((row) => row.id === applicationId);
  if (!app) return null;
  return `Traveller ${app.travelerIndex + 1}`;
};

const formatDocType = (documentType: string | null): string => {
  switch (documentType) {
    case "passport_copy":
      return "Passport copy";
    case "personal_photo":
      return "Personal photo";
    case "bank_statement_6m":
      return "Bank statement";
    case "supporting":
      return "Supporting document";
    case "admin_step_attachment":
      return "Admin step attachment";
    case "outcome_approval":
      return "Outcome (approval)";
    case "outcome_authority_rejection":
      return "Outcome (UAE rejection)";
    default:
      return documentType?.replaceAll("_", " ") || "Document";
  }
};

const ocrNoun = (documentType: string | null): string =>
  documentType === "passport_copy" ? "Passport OCR" : `${formatDocType(documentType)} extraction`;

const metadataRecord = (metadata: unknown): Record<string, unknown> | null => {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return null;
  return metadata as Record<string, unknown>;
};

const metadataBoolean = (
  rec: Record<string, unknown>,
  snake: string,
  camel: string,
): boolean | undefined => {
  if (rec[snake] === true || rec[camel] === true) return true;
  if (rec[snake] === false || rec[camel] === false) return false;
  return undefined;
};

const funnelDetail = (metadata: unknown): string | null => {
  const rec = metadataRecord(metadata);
  if (!rec) return null;
  const parts: string[] = [];
  const paymentMethodType =
    typeof rec.payment_method_type === "string" && rec.payment_method_type
      ? rec.payment_method_type
      : typeof rec.paymentMethodType === "string" && rec.paymentMethodType
        ? rec.paymentMethodType
        : null;
  if (paymentMethodType) parts.push(humanizeTimelineToken(paymentMethodType));
  if (typeof rec.duration_seconds === "number") {
    parts.push(`${rec.duration_seconds}s`);
  } else if (typeof rec.durationSeconds === "number") {
    parts.push(`${rec.durationSeconds}s`);
  }
  const inputStarted = metadataBoolean(rec, "input_started", "inputStarted");
  if (inputStarted === true) parts.push("Input started");
  else if (inputStarted === false) parts.push("No input yet");
  const formCompleted = metadataBoolean(rec, "form_completed", "formCompleted");
  if (formCompleted === true) parts.push("Form completed");
  const exitReason =
    typeof rec.exit_reason === "string"
      ? rec.exit_reason
      : typeof rec.exitReason === "string"
        ? rec.exitReason
        : null;
  if (exitReason) parts.push(humanizeTimelineToken(exitReason));
  if (rec.persisted === true) parts.push("Restored from back/forward cache");
  if (typeof rec.reason === "string" && rec.reason) parts.push(humanizeTimelineToken(rec.reason));
  if (parts.length === 0) return null;
  return parts.join(" · ");
};

const funnelTitle = (eventName: string): string => {
  if (isCheckoutLifecycleFunnelEvent(eventName)) {
    return CHECKOUT_LIFECYCLE_LABELS[eventName];
  }
  return FUNNEL_LABELS.get(eventName) ?? humanizeTimelineToken(eventName);
};

const isAlertFunnelEvent = (eventName: string): boolean =>
  ALERT_FUNNEL_EVENTS.has(eventName) || /(?:^|_)(?:failed|failure|rejected|timeout)$/.test(eventName);

const isAlertWebhook = (type: string, status: string | null): boolean => {
  if (status && ALERT_WEBHOOK_STATUSES.has(status.toLowerCase())) return true;
  return /fail|declin|expired|error/i.test(type);
};

const hasDocumentOfType = (
  documents: TTimelineDocument[],
  applicationId: string | null,
  types: string[],
): boolean =>
  documents.some(
    (doc) =>
      doc.status !== DOCUMENT_STATUS.DELETED &&
      (!applicationId || doc.applicationId === applicationId) &&
      doc.documentType !== null &&
      types.includes(doc.documentType),
  );

const shouldSkipFunnelEvent = (
  event: TTimelineFunnelEvent,
  input: TAssembleApplicationTimelineInput,
): boolean => {
  if (event.eventName === APPLY_FUNNEL_EVENTS.applicationStarted) return true;
  if (event.eventName === FUNNEL_CHECKOUT_CREATED && input.payments.length > 0) return true;
  if (!DOCUMENT_FUNNEL_OVERLAP.has(event.eventName)) return false;
  if (
    event.eventName === APPLY_FUNNEL_EVENTS.passportUploaded ||
    event.eventName === APPLY_FUNNEL_EVENTS.passportUploadSucceeded
  ) {
    return hasDocumentOfType(input.documents, event.applicationId, ["passport_copy"]);
  }
  if (event.eventName === APPLY_FUNNEL_EVENTS.photoUploaded) {
    return hasDocumentOfType(input.documents, event.applicationId, ["personal_photo"]);
  }
  if (event.eventName === APPLY_FUNNEL_EVENTS.bankStatementUploaded) {
    return hasDocumentOfType(input.documents, event.applicationId, ["bank_statement_6m"]);
  }
  if (event.eventName === APPLY_FUNNEL_EVENTS.otherDocsUploaded) {
    return hasDocumentOfType(input.documents, event.applicationId, ["supporting"]);
  }
  return false;
};

const pushItem = (
  items: TApplicationTimelineItem[],
  item: TApplicationTimelineItem,
): void => {
  items.push(item);
};

export const assembleApplicationTimeline = (
  input: TAssembleApplicationTimelineInput,
): TApplicationTimelineItem[] => {
  const items: TApplicationTimelineItem[] = [];
  const apps = [...input.applications].sort((a, b) => a.travelerIndex - b.travelerIndex);

  for (const app of apps) {
    pushItem(items, {
      id: `app-created:${app.id}`,
      at: app.createdAt,
      title: "Application created",
      detail: null,
      travellerLabel: travellerLabelFor(apps, app.id),
      tone: "default",
    });
    if (app.updatedAt.getTime() - app.createdAt.getTime() >= DETAILS_SAVED_MIN_DELTA_MS) {
      pushItem(items, {
        id: `app-updated:${app.id}`,
        at: app.updatedAt,
        title: "Details last saved",
        detail: "Last saved applicant details (not every keystroke)",
        travellerLabel: travellerLabelFor(apps, app.id),
        tone: "default",
      });
    }
  }

  if (
    input.partyUpdatedAt &&
    apps.length > 0 &&
    input.partyUpdatedAt.getTime() - apps[0]!.createdAt.getTime() >= DETAILS_SAVED_MIN_DELTA_MS
  ) {
    const latestAppUpdate = Math.max(...apps.map((app) => app.updatedAt.getTime()));
    if (input.partyUpdatedAt.getTime() > latestAppUpdate) {
      pushItem(items, {
        id: "party-updated",
        at: input.partyUpdatedAt,
        title: "Trip details last saved",
        detail: "Last saved party / trip details",
        travellerLabel: null,
        tone: "default",
      });
    }
  }

  for (const doc of input.documents) {
    if (doc.status === DOCUMENT_STATUS.DELETED) continue;
    pushItem(items, {
      id: `doc:${doc.id}`,
      at: doc.createdAt,
      title: `${formatDocType(doc.documentType)} uploaded`,
      detail: doc.status ? humanizeTimelineToken(doc.status) : null,
      travellerLabel: travellerLabelFor(apps, doc.applicationId),
      tone: timelineToneForAlert(doc.status === DOCUMENT_STATUS.REJECTED),
    });
  }

  for (const extraction of input.extractions) {
    const noun = ocrNoun(extraction.documentType);
    pushItem(items, {
      id: `ocr-start:${extraction.id}`,
      at: extraction.startedAt,
      title: `${noun} started`,
      detail: null,
      travellerLabel: travellerLabelFor(apps, extraction.applicationId),
      tone: "default",
    });
    if (extraction.finishedAt) {
      pushItem(items, {
        id: `ocr-finish:${extraction.id}`,
        at: extraction.finishedAt,
        title: `${noun} finished (${humanizeTimelineToken(extraction.status)})`,
        detail: null,
        travellerLabel: travellerLabelFor(apps, extraction.applicationId),
        tone: timelineToneForAlert(ALERT_EXTRACTION_STATUSES.has(extraction.status)),
      });
    }
  }

  for (const payment of input.payments) {
    pushItem(items, {
      id: `pay:${payment.id}`,
      at: payment.createdAt,
      title: "Checkout created",
      detail: `${humanizeTimelineToken(payment.provider)} · ${formatMinorUnitsAmount(payment.amount, payment.currency)} · ${humanizeTimelineToken(payment.status)}`,
      travellerLabel: null,
      tone: timelineToneForAlert(ALERT_PAYMENT_STATUSES.has(payment.status)),
    });
  }

  for (const quote of input.quotes) {
    if (!quote.lockedAt) continue;
    pushItem(items, {
      id: `quote:${quote.id}`,
      at: quote.lockedAt,
      title: "Quote locked",
      detail: formatMinorUnitsAmount(quote.totalAmount, quote.currency),
      travellerLabel: null,
      tone: "default",
    });
  }

  for (const event of input.paymentEvents) {
    pushItem(items, {
      id: `pe:${event.id}`,
      at: event.receivedAt,
      title: "Payment webhook received",
      detail: [event.type, event.status]
        .filter((part): part is string => Boolean(part))
        .map(humanizeTimelineToken)
        .join(" · "),
      travellerLabel: null,
      tone: timelineToneForAlert(isAlertWebhook(event.type, event.status)),
    });
  }

  for (const email of input.emails) {
    pushItem(items, {
      id: `email:${email.id}`,
      at: email.createdAt,
      title: "Email sent",
      detail: humanizeTimelineToken(email.kind),
      travellerLabel: null,
      tone: "default",
    });
  }

  for (const event of input.funnelEvents) {
    if (shouldSkipFunnelEvent(event, input)) continue;
    pushItem(items, {
      id: `funnel:${event.id}`,
      at: event.occurredAt,
      title: funnelTitle(event.eventName),
      detail: funnelDetail(event.metadata),
      travellerLabel: travellerLabelFor(apps, event.applicationId),
      tone: timelineToneForAlert(isAlertFunnelEvent(event.eventName)),
    });
  }

  return items.sort((a, b) => {
    const delta = a.at.getTime() - b.at.getTime();
    if (delta !== 0) return delta;
    return a.id.localeCompare(b.id);
  });
};
