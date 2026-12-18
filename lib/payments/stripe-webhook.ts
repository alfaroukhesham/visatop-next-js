import crypto from "node:crypto";
import type { NormalizedPaymentWebhookEvent } from "@/lib/payments/normalized-webhook";

const DEFAULT_TOLERANCE_SEC = 300;

const timingSafeEqualHex = (a: string, b: string): boolean => {
  try {
    const left = Buffer.from(a, "hex");
    const right = Buffer.from(b, "hex");
    if (left.length === 0 || left.length !== right.length) return false;
    return crypto.timingSafeEqual(left, right);
  } catch {
    return false;
  }
};

/**
 * Stripe-Signature: `t=<unix>,v1=<hex hmac sha256 of `${t}.${rawBody}`>`.
 * Multiple v1 values are accepted when one matches. Timestamp must be within tolerance.
 */
export const verifyStripeWebhookSignature = (
  rawBody: string,
  signatureHeader: string | null,
  secret: string,
  nowMs: number = Date.now(),
  toleranceSec: number = DEFAULT_TOLERANCE_SEC,
): boolean => {
  if (!secret || !signatureHeader) return false;
  let timestamp = "";
  const signatures: string[] = [];
  for (const part of signatureHeader.split(",")) {
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    const key = part.slice(0, eq).trim();
    const value = part.slice(eq + 1).trim();
    if (key === "t") timestamp = value;
    if (key === "v1" && value) signatures.push(value);
  }
  if (!/^\d+$/.test(timestamp) || signatures.length === 0) return false;
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(nowMs / 1000 - ts) > toleranceSec) return false;
  const expected = crypto.createHmac("sha256", secret).update(`${timestamp}.${rawBody}`, "utf8").digest("hex");
  return signatures.some((sig) => timingSafeEqualHex(expected, sig));
};

export type TStripeParsedWebhook =
  | { kind: "ignored"; reason: string }
  | {
      kind: "completed" | "failed" | "refunded";
      eventId: string;
      sessionId: string | null;
      paymentIntentId: string | null;
      amountMinor: number | null;
      currency: string | null;
      event: NormalizedPaymentWebhookEvent;
    };

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;

const asString = (value: unknown): string | null =>
  typeof value === "string" && value.trim() ? value.trim() : null;

const asMinor = (value: unknown): number | null =>
  typeof value === "number" && Number.isInteger(value) ? value : null;

const metadataOf = (object: Record<string, unknown>): Record<string, string> => {
  const raw = asRecord(object.metadata);
  if (!raw) return {};
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value === "string") out[key] = value;
  }
  return out;
};

export const parseStripeWebhook = (rawBody: string): TStripeParsedWebhook => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return { kind: "ignored", reason: "invalid_json" };
  }
  const root = asRecord(parsed);
  if (!root) return { kind: "ignored", reason: "invalid_shape" };
  const eventType = asString(root.type) ?? "";
  const eventId = asString(root.id) ?? "";
  const data = asRecord(root.data);
  const object = data ? asRecord(data.object) : null;
  if (!object) return { kind: "ignored", reason: "missing_object" };

  if (eventType === "charge.refunded") {
    const paymentIntentId = asString(object.payment_intent);
    const currency = asString(object.currency)?.toUpperCase() ?? null;
    const amountMinor = asMinor(object.amount_refunded) ?? asMinor(object.amount);
    return {
      kind: "refunded",
      eventId,
      sessionId: null,
      paymentIntentId,
      amountMinor,
      currency,
      event: {
        provider: "stripe",
        kind: "payment_failed",
        providerPaymentId: paymentIntentId ?? "",
        amountMinor: amountMinor ?? 0,
        currency: currency ?? "",
        metadata: metadataOf(object),
        rawEventType: eventType,
        providerEventId: eventId || null,
      },
    };
  }

  const sessionEvents = new Set([
    "checkout.session.completed",
    "checkout.session.async_payment_succeeded",
    "checkout.session.async_payment_failed",
    "checkout.session.expired",
  ]);
  if (!sessionEvents.has(eventType)) {
    return { kind: "ignored", reason: `unsupported_event:${eventType || "missing"}` };
  }

  const sessionId = asString(object.id);
  const paymentIntentId = asString(object.payment_intent);
  const currency = asString(object.currency)?.toUpperCase() ?? null;
  const amountMinor = asMinor(object.amount_total);
  const paymentStatus = asString(object.payment_status);
  const metadata = metadataOf(object);
  if (paymentIntentId) metadata.paymentIntentId = paymentIntentId;
  if (sessionId) metadata.sessionId = sessionId;

  const failed = eventType === "checkout.session.async_payment_failed" || eventType === "checkout.session.expired";
  const paid =
    eventType === "checkout.session.async_payment_succeeded" ||
    (eventType === "checkout.session.completed" && paymentStatus === "paid");
  if (!failed && !paid) {
    return { kind: "ignored", reason: `pending:${paymentStatus ?? "unknown"}` };
  }

  const kind = paid ? "completed" : "failed";
  return {
    kind,
    eventId,
    sessionId,
    paymentIntentId,
    amountMinor,
    currency,
    event: {
      provider: "stripe",
      kind: paid ? "payment_completed" : "payment_failed",
      providerPaymentId: paymentIntentId || sessionId || "",
      amountMinor: amountMinor ?? 0,
      currency: currency ?? "",
      metadata,
      rawEventType: eventType,
      providerEventId: eventId || null,
    },
  };
};

export type TStripeChargeMatch = "match" | "amount_mismatch" | "currency_mismatch" | "missing_amount";

export type TStripeRefundClass = "full" | "partial" | "currency_mismatch" | "missing";

/** Full only when the refunded amount covers the stored charge in the same currency. */
export const classifyStripeRefund = (params: {
  expectedAmountMinor: bigint;
  expectedCurrency: string;
  refundedAmountMinor: number | null;
  refundedCurrency: string | null;
}): TStripeRefundClass => {
  const expectedCurrency = params.expectedCurrency.trim().toUpperCase();
  const refundedCurrency = (params.refundedCurrency ?? "").trim().toUpperCase();
  if (!refundedCurrency || refundedCurrency !== expectedCurrency) return "currency_mismatch";
  if (params.refundedAmountMinor === null || params.refundedAmountMinor < 0) return "missing";
  if (BigInt(params.refundedAmountMinor) >= params.expectedAmountMinor) return "full";
  return "partial";
};

export const matchStripeChargeToPayment = (params: {
  expectedAmountMinor: bigint;
  expectedCurrency: string;
  chargedAmountMinor: number | null;
  chargedCurrency: string | null;
}): TStripeChargeMatch => {
  const expectedCurrency = params.expectedCurrency.trim().toUpperCase();
  const chargedCurrency = (params.chargedCurrency ?? "").trim().toUpperCase();
  if (!chargedCurrency || chargedCurrency !== expectedCurrency) return "currency_mismatch";
  if (params.chargedAmountMinor === null) return "missing_amount";
  if (BigInt(params.chargedAmountMinor) !== params.expectedAmountMinor) return "amount_mismatch";
  return "match";
};

export type TStripeWebhookPlan =
  | "duplicate"
  | "ignore"
  | "mismatch"
  | "unknown_payment"
  | "mark_paid"
  | "mark_failed"
  | "mark_refunded"
  | "already_settled";

/** Pure decision for a verified Stripe event. `alreadyStored` is the idempotency gate. */
export const planStripeWebhookEffect = (input: {
  alreadyStored: boolean;
  parsedKind: "completed" | "failed" | "refunded" | "ignored";
  hasPayment: boolean;
  chargeMatch: TStripeChargeMatch | "skipped";
  paymentStatus: string;
}): TStripeWebhookPlan => {
  if (input.alreadyStored) return "duplicate";
  if (input.parsedKind === "ignored") return "ignore";
  if (!input.hasPayment) return "unknown_payment";
  if (input.parsedKind === "completed") {
    if (input.paymentStatus === "paid") return "already_settled";
    if (input.chargeMatch !== "match") return "mismatch";
    return "mark_paid";
  }
  if (input.parsedKind === "refunded") {
    if (input.paymentStatus === "refunded") return "already_settled";
    return "mark_refunded";
  }
  if (input.paymentStatus === "paid" || input.paymentStatus === "refunded") return "already_settled";
  return "mark_failed";
};
