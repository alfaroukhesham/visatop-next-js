import crypto from "node:crypto";

export type PaymentEventHashProvider = "paddle" | "ziina" | "fincra" | "stripe";

/**
 * Dedupe key for `payment_event.payload_hash` (spec §5.3).
 * `rawBody` must be the exact webhook POST body string used for signature verification.
 */
export function computePaymentEventPayloadHash(
  provider: PaymentEventHashProvider,
  rawBody: string,
): string {
  const input = `${provider}\n${rawBody}`;
  return crypto.createHash("sha256").update(input, "utf8").digest("hex");
}

/** Idempotency key for scheduled Ziina reconcile probes (5m / 10m / 15m / return). */
export function computeZiinaReconcilePayloadHash(
  paymentId: string,
  source: string,
  intentStatus: string,
): string {
  const input = `ziina-reconcile\n${paymentId}\n${source}\n${intentStatus}`;
  return crypto.createHash("sha256").update(input, "utf8").digest("hex");
}

/** Records that a reconcile probe ran for a slot without applying a terminal transition. */
export function computeZiinaReconcileProbePayloadHash(paymentId: string, slot: string): string {
  const input = `ziina-reconcile-probe\n${paymentId}\n${slot}`;
  return crypto.createHash("sha256").update(input, "utf8").digest("hex");
}

/** Once per payment: checkout-session returned an open Ziina widget URL to a live page. */
export const computeZiinaWidgetOpenedPayloadHash = (paymentId: string): string => {
  const input = `ziina-widget-opened\n${paymentId}`;
  return crypto.createHash("sha256").update(input, "utf8").digest("hex");
};

export const computeFincraReconcilePayloadHash = (
  paymentId: string,
  source: string,
  verifyStatus: string,
): string => {
  const input = `fincra-reconcile\n${paymentId}\n${source}\n${verifyStatus}`;
  return crypto.createHash("sha256").update(input, "utf8").digest("hex");
};

export const computeFincraReconcileProbePayloadHash = (paymentId: string, slot: string): string => {
  const input = `fincra-reconcile-probe\n${paymentId}\n${slot}`;
  return crypto.createHash("sha256").update(input, "utf8").digest("hex");
};

export const computeFincraUnderpayPayloadHash = (paymentId: string, receivedMinor: string): string => {
  const input = `fincra-underpay\n${paymentId}\n${receivedMinor}`;
  return crypto.createHash("sha256").update(input, "utf8").digest("hex");
};
