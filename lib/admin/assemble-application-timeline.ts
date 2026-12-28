import { APPLY_FUNNEL_EVENTS } from "@/lib/analytics/apply-funnel";
import {
  CHECKOUT_LIFECYCLE_LABELS,
  isCheckoutLifecycleFunnelEvent,
} from "@/lib/analytics/checkout-lifecycle-events";
import { FUNNEL_CHECKOUT_CREATED } from "@/lib/analytics/funnel-event-names";
import { ADMIN_FUNNEL_STEPS, EXTRA_FUNNEL_STEPS } from "@/lib/analytics/funnel-metrics";
import { DOCUMENT_STATUS } from "@/lib/apply/document-type-constants";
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

export type TApplicationTimelineItem = {
  id: string;
  at: Date;
  title: string;
  detail: string | null;
  travellerLabel: string | null;
};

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

const funnelDetail = (metadata: unknown): string | null => {
  const rec = metadataRecord(metadata);
  if (!rec) return null;
  const parts: string[] = [];
  if (typeof rec.payment_method_type === "string" && rec.payment_method_type) {
    parts.push(rec.payment_method_type);
  }
  if (typeof rec.duration_seconds === "number") {
    parts.push(`${rec.duration_seconds}s`);
  }
  if (rec.input_started === true) parts.push("input started");
  if (rec.input_started === false) parts.push("no input yet");
  if (rec.form_completed === true) parts.push("form completed");
  if (typeof rec.exit_reason === "string") parts.push(rec.exit_reason);
  if (rec.persisted === true) parts.push("bfcache");
  if (typeof rec.reason === "string" && rec.reason) parts.push(rec.reason);
  if (parts.length === 0) return null;
  return parts.join(" · ");
};

const funnelTitle = (eventName: string): string => {
  if (isCheckoutLifecycleFunnelEvent(eventName)) {
    return CHECKOUT_LIFECYCLE_LABELS[eventName];
  }
  return FUNNEL_LABELS.get(eventName) ?? eventName.replaceAll("_", " ");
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
    });
    if (app.updatedAt.getTime() - app.createdAt.getTime() >= DETAILS_SAVED_MIN_DELTA_MS) {
      pushItem(items, {
        id: `app-updated:${app.id}`,
        at: app.updatedAt,
        title: "Details last saved",
        detail: "Last saved applicant details (not every keystroke)",
        travellerLabel: travellerLabelFor(apps, app.id),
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
      });
    }
  }

  for (const doc of input.documents) {
    if (doc.status === DOCUMENT_STATUS.DELETED) continue;
    pushItem(items, {
      id: `doc:${doc.id}`,
      at: doc.createdAt,
      title: `${formatDocType(doc.documentType)} uploaded`,
      detail: doc.status,
      travellerLabel: travellerLabelFor(apps, doc.applicationId),
    });
  }

  for (const extraction of input.extractions) {
    const noun = ocrNoun(extraction.documentType);
    pushItem(items, {
      id: `ocr-start:${extraction.id}`,
      at: extraction.startedAt,
      title: `${noun} started`,
      detail: extraction.status === "started" ? "started" : null,
      travellerLabel: travellerLabelFor(apps, extraction.applicationId),
    });
    if (extraction.finishedAt) {
      pushItem(items, {
        id: `ocr-finish:${extraction.id}`,
        at: extraction.finishedAt,
        title: `${noun} finished (${extraction.status})`,
        detail: extraction.status,
        travellerLabel: travellerLabelFor(apps, extraction.applicationId),
      });
    }
  }

  for (const payment of input.payments) {
    pushItem(items, {
      id: `pay:${payment.id}`,
      at: payment.createdAt,
      title: "Checkout created",
      detail: `${payment.provider} · ${formatMinorUnitsAmount(payment.amount, payment.currency)} ${payment.currency} · ${payment.status}`,
      travellerLabel: null,
    });
  }

  for (const quote of input.quotes) {
    if (!quote.lockedAt) continue;
    pushItem(items, {
      id: `quote:${quote.id}`,
      at: quote.lockedAt,
      title: "Quote locked",
      detail: `${formatMinorUnitsAmount(quote.totalAmount, quote.currency)} ${quote.currency}`,
      travellerLabel: null,
    });
  }

  for (const event of input.paymentEvents) {
    pushItem(items, {
      id: `pe:${event.id}`,
      at: event.receivedAt,
      title: "Payment webhook received",
      detail: [event.type, event.status].filter(Boolean).join(" · "),
      travellerLabel: null,
    });
  }

  for (const email of input.emails) {
    pushItem(items, {
      id: `email:${email.id}`,
      at: email.createdAt,
      title: "Email sent",
      detail: email.kind,
      travellerLabel: null,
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
    });
  }

  return items.sort((a, b) => {
    const delta = a.at.getTime() - b.at.getTime();
    if (delta !== 0) return delta;
    return a.id.localeCompare(b.id);
  });
};
